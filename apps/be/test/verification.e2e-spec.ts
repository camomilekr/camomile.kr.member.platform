import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  type INestApplication,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { User, UserRole, UserStatus } from '../src/user/user.entity';
import { MailService } from '../src/mail/mail.service';
import { SessionRedisService } from '../src/session/session-redis.service';
import { VerificationRepository } from '../src/verification/verification.repository';
import { VerificationPurpose } from '../src/verification/verification.types';
import { createTestDatabase } from './helpers/test-database';
import { testMailbox, verificationStub } from './helpers/verification';
import { createSessionStoreStub } from './session-store.stub';

process.env.LOG_LEVEL = 'silent';
const csrf = {
  Origin: 'http://127.0.0.1:5173',
  'X-Requested-With': 'XMLHttpRequest',
};
const loginId = 'member+test@example.com';
const password = ' test Password 123 ';
const member = {
  loginId,
  password,
  name: '회원',
  phone: '01012345678',
  role: 'MEMBER',
};
const purpose = VerificationPurpose.ACCOUNT_ACTIVATION;

describe('Email activation', () => {
  let app: INestApplication;
  let db: DataSource;
  let records: VerificationRepository;
  const mock = verificationStub();
  const mailbox = testMailbox();
  const sessions = createSessionStoreStub();
  const real = process.env.AUTH_TEST_REDIS_URL;
  const namespace = 'verification-test-' + randomUUID();
  const redis = real
    ? new SessionRedisService(
        new ConfigService({ NODE_ENV: namespace, REDIS_URL: real }),
      )
    : undefined;
  const post = (path: string, body: object) =>
    request(app.getHttpServer())
      .post('/api/' + path)
      .set(csrf)
      .send(body);
  const signup = async (data = member) =>
    (await post('auth/register', data).expect(200)).body.data
      .verificationId as string;
  const login = (id = loginId, pass = password) =>
    post('auth/login', { loginId: id, password: pass });
  const activate = (
    verificationId: string,
    code = mailbox.codes.get(loginId),
  ) => post('auth/activate', { verificationId, code });
  const resend = (verificationId: string) =>
    post('verification/resend', { verificationId });
  const update = (id: number, token: string, body: object) =>
    request(app.getHttpServer())
      .put('/api/users/' + id)
      .auth(token, { type: 'bearer' })
      .send(body);
  const get = (path: string, token: string) =>
    request(app.getHttpServer())
      .get('/api/' + path)
      .auth(token, { type: 'bearer' });
  const wrong = () =>
    mailbox.codes.get(loginId) === '000000' ? '000001' : '000000';
  async function failures() {
    const prefix = 'VERIFICATION_FAILURE:';
    if (!redis) return sessions.countReservations(prefix);
    const keys = await redis.client.keys(redis.ratePrefix + prefix + '*');
    return keys.length ? redis.client.sCard(keys[0]) : 0;
  }
  async function clear() {
    sessions.reset();
    mock.records.clear();
    mailbox.codes.clear();
    if (redis) {
      const keys = await redis.client.keys(
        'member-platform:' + namespace + ':*',
      );
      if (keys.length) await redis.client.del(keys);
    }
  }
  async function allowResend() {
    const current = (await records.current(1, purpose))!;
    expect(
      await records.replace(
        { ...current, resendAvailableAt: Date.now() - 1 },
        current.verificationId,
      ),
    ).toBe(true);
  }
  beforeAll(async () => {
    db = await createTestDatabase().initialize();
    await db.runMigrations();
    const builder = Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue(mailbox.mail)
      .overrideProvider(SessionRedisService)
      .useValue(redis ?? sessions)
      .overrideProvider(DataSource)
      .useValue(db);
    if (!redis) builder.overrideProvider(VerificationRepository).useValue(mock);
    app = (await builder.compile()).createNestApplication();
    await app.init();
    records = app.get(VerificationRepository);
  }, 30000);
  beforeEach(async () => {
    await clear();
    await db.query('TRUNCATE users RESTART IDENTITY');
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    if (app) {
      await clear();
      await app.close();
    } else if (db?.isInitialized) await db.destroy();
  });

  it('normalizes signup, duplicate, login and consecutive failures without touching passwords', async () => {
    await post('auth/register', { ...member, status: 'ACTIVE' }).expect(400);
    const id = await signup({
      ...member,
      loginId: '  ' + loginId.toUpperCase() + ' ',
    });
    const user = await db.manager.findOneByOrFail(User, { userId: 1 });
    expect(user).toMatchObject({
      loginId,
      status: 'CREATED',
      lastLoginAt: null,
    });
    expect(await app.get(SessionRedisService).read(1)).toBeNull();
    expect(mailbox.codes.has(loginId)).toBe(true);
    await post('auth/register', {
      ...member,
      password: 'different password',
    }).expect(409);
    const resumed = await login(loginId.toUpperCase()).expect(200);
    expect(resumed.headers['set-cookie']).toBeUndefined();
    expect(Object.keys(resumed.body.data).sort()).toEqual([
      'expiresAt',
      'resendAvailableAt',
      'result',
      'status',
      'verificationId',
    ]);
    expect(resumed.body.data).toMatchObject({
      status: 'CREATED',
      result: 'EMAIL_VERIFICATION_REQUIRED',
      verificationId: id,
    });
    const stored = (await records.current(1, purpose))!;
    expect(stored.expiresAt - stored.createdAt).toBe(3600000);
    expect(stored.resendAvailableAt - stored.createdAt).toBe(60000);
    expect(stored).not.toHaveProperty('code');
    if (redis) {
      expect(
        await redis.client.pExpireTime(
          redis.verificationPrefix + 'current:' + purpose + ':1',
        ),
      ).toBe(stored.expiresAt);
      expect(
        await redis.client.pExpireTime(
          redis.verificationPrefix + 'request:' + id,
        ),
      ).toBe(stored.expiresAt);
    }
    expect(stored.codeHash).toMatch(/^[a-f0-9]{64}$/);
    const store = app.get(SessionRedisService);
    const count = () => store.loginFailures(1, 5, 'check');
    for (let i = 0; i < 4; i++)
      await login(' ' + loginId.toUpperCase(), password.trim()).expect(401);
    expect(await count()).toBe(4);
    expect((await login().expect(200)).body.data.verificationId).toBe(id);
    expect(await count()).toBe(0);
    await login(loginId, password.trim()).expect(401);
    await allowResend();
    const fresh = await resend(id).expect(200);
    await activate(fresh.body.data.verificationId).expect(200);
    expect(await count()).toBe(1);
  });
  it('refunds a correct code and its concurrent replay after both have reserved slots', async () => {
    const id = await signup();
    const consume = records.consume.bind(records);
    // Hold one request just before Lua so the other consumes the same code first.
    jest.spyOn(records, 'consume').mockImplementationOnce(async (...args) => {
      expect(await failures()).toBe(1);
      await activate(id).expect(200);
      expect(await failures()).toBe(1);
      return consume(...args);
    });
    const loser = await activate(id).expect(400);
    expect(loser.body.error.code).toBe('VERIFICATION_EXPIRED');
    expect(loser.headers['set-cookie']).toBeUndefined();
    expect(await failures()).toBe(0);
  });

  it('refunds the reservation when the request disappears after lookup', async () => {
    const id = await signup();
    const consume = records.consume.bind(records);
    jest.spyOn(records, 'consume').mockImplementationOnce(async (...args) => {
      await records.remove(args[0]);
      return consume(...args);
    });
    const expired = await activate(id, wrong()).expect(400);
    expect(expired.body.error.code).toBe('VERIFICATION_EXPIRED');
    expect(await failures()).toBe(0);
  });

  it('keeps prior mistakes but refunds a request replaced during verification', async () => {
    const id = await signup();
    await activate(id, wrong()).expect(400);
    expect(await failures()).toBe(1);
    await allowResend();
    const consume = records.consume.bind(records);
    jest.spyOn(records, 'consume').mockImplementationOnce(async (...args) => {
      expect(await failures()).toBe(2);
      await resend(id).expect(200);
      return consume(...args);
    });
    const invalid = await activate(id).expect(400);
    expect(invalid.body.error.code).toBe('VERIFICATION_EXPIRED');
    expect(await failures()).toBe(1);
    const next = (await records.current(1, purpose))!;
    expect(next.attempts).toBe(0);
    await activate(next.verificationId).expect(200);
    expect(await failures()).toBe(1);
  });

  it('rotates on resend once, enforces cooldown, consumes only once and rejects overrides', async () => {
    const id = await signup();
    const old = mailbox.codes.get(loginId);
    const limited = await resend(id).expect(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    await post('verification/resend', { verificationId: id, userId: 2 }).expect(
      400,
    );
    await allowResend();
    const attempts = await Promise.all([resend(id), resend(id)]);
    expect(attempts.filter((r) => r.status === 200)).toHaveLength(1);
    const next = attempts.find((r) => r.status === 200)!.body.data
      .verificationId;
    expect(next).not.toBe(id);
    await activate(id, old).expect(400);
    await activate(next, old).expect(400);
    const result = await Promise.all([activate(next), activate(next)]);
    expect(result.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(result.filter((r) => r.headers['set-cookie'])).toHaveLength(1);
    expect(result.find((r) => r.status === 200)!.body.data).toMatchObject({
      status: 'ACTIVE',
      result: 'AUTHENTICATED',
    });
    await activate(next).expect(400);
    await resend(next).expect(400);
  });
  it('counts failed attempts across rotations and retires exhausted codes', async () => {
    let id = await signup();
    for (let round = 0; round < 2; round++) {
      for (let n = 1; n <= 5; n++) {
        const result = await activate(id, wrong()).expect(400);
        expect(result.body.error.code).toBe(
          n === 5 ? 'VERIFICATION_EXPIRED' : 'INVALID_VERIFICATION_CODE',
        );
        expect(await failures()).toBe(round * 5 + n);
      }
      await activate(id).expect(400);
      await resend(id).expect(400);
      await login().expect(429);
      await allowResend();
      id = (await login().expect(200)).body.data.verificationId;
    }
    await activate(id).expect(429);
  });
  it('restarts expired requests only after credential verification', async () => {
    const id = await signup();
    const record = (await records.current(1, purpose))!;
    if (redis) {
      await redis.client.pExpire(
        redis.verificationPrefix + 'current:' + purpose + ':1',
        1,
      );
      await redis.client.pExpire(redis.verificationPrefix + 'request:' + id, 1);
      await new Promise((resolve) => setTimeout(resolve, 15));
    } else mock.records.delete(record.userId);
    await resend(id).expect(400);
    await activate(id).expect(400);
    const fresh = await login().expect(200);
    expect(fresh.body.data.verificationId).not.toBe(id);
  });
  it('recovers after mail failure without overwriting a pending registration', async () => {
    jest
      .spyOn(mailbox.mail, 'send')
      .mockRejectedValueOnce(new ServiceUnavailableException());
    await post('auth/register', member).expect(503);
    expect(await records.current(1, purpose)).toBeNull();
    await post('auth/register', member).expect(409);
    const pending = await login().expect(200);
    await activate(pending.body.data.verificationId).expect(200);
  });
  it('rejects a consumed credential proof after the stored password changes', async () => {
    const id = await signup();
    const other = await mailbox.registerAndActivate(app, csrf, {
      ...member,
      loginId: 'admin@example.org',
    });
    await db.manager.update(User, 2, { role: UserRole.ADMIN });
    const consume = records.consume.bind(records);
    jest.spyOn(records, 'consume').mockImplementationOnce(async (...args) => {
      const result = await consume(...args);
      await update(1, other.body.data.accessToken, {
        password: 'changed by administrator',
      }).expect(200);
      return result;
    });
    await activate(id).expect(400);
    await login().expect(401);
    expect(
      (await login(loginId, 'changed by administrator').expect(200)).body.data
        .status,
    ).toBe('CREATED');
  });
  it('restricts state transitions, visibility, total, pagination and old sessions', async () => {
    const account = async (id: string) =>
      await mailbox.registerAndActivate(app, csrf, { ...member, loginId: id });
    const a = (await account('admin@example.org')).body.data.accessToken;
    await db.manager.update(User, 1, { role: UserRole.ADMIN });
    const b = (await account('other@example.org')).body.data.accessToken;
    const r = await account(loginId);
    const token = r.body.data.accessToken;
    await signup({ ...member, loginId: 'pending@example.org' });
    await update(1, a, { status: 'PAUSED' }).expect(403);
    await update(2, b, { status: 'ACTIVE' }).expect(403);
    await update(4, a, { status: 'ACTIVE' }).expect(409);
    await update(4, a, { status: 'PAUSED' }).expect(409);
    await update(3, a, { status: 'CREATED' }).expect(409);
    await update(3, a, { status: 'PAUSED' }).expect(200);
    expect(await app.get(SessionRedisService).read(3)).toBeNull();
    await get('auth/me', token).expect(401);
    await post('auth/refresh', {})
      .set('Cookie', r.headers['set-cookie'][0].split(';')[0])
      .expect(401);
    await login(loginId, 'wrong').expect(401);
    expect((await login().expect(403)).body.error.code).toBe('ACCOUNT_PAUSED');
    for (const id of [3, 4]) {
      await get('users/' + id, b).expect(404);
      await get('users/' + id, a).expect(200);
    }
    expect((await get('users', a).expect(200)).body.data.total).toBe(4);
    expect(
      (await get('users?page=2&limit=1', b).expect(200)).body.data,
    ).toMatchObject({ total: 2, items: [{ userId: 2, status: 'ACTIVE' }] });
    await update(3, a, { status: 'ACTIVE' }).expect(200);
    await get('auth/me', token).expect(401);
    await login().expect(200);
  });
  it('blocks migrated sessions on every authenticated path and revokes on refresh', async () => {
    const r = await mailbox.registerAndActivate(app, csrf, member);
    const token = r.body.data.accessToken;
    await db.manager.update(User, 1, { status: UserStatus.CREATED });
    await get('users', token).expect(401);
    await update(1, token, { name: 'blocked' }).expect(401);
    await update(1, token, { password: 'blocked password' }).expect(401);
    await post('auth/refresh', {})
      .set('Cookie', r.headers['set-cookie'][0].split(';')[0])
      .expect(401);
    expect(await app.get(SessionRedisService).read(1)).toBeNull();
  });
  it('enforces the send quota even if the mail provider rejects each request', async () => {
    jest
      .spyOn(mailbox.mail, 'send')
      .mockRejectedValue(new ServiceUnavailableException());
    await post('auth/register', member).expect(503);
    for (let i = 1; i < 5; i++) await login().expect(503);
    const blocked = await login().expect(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(await records.current(1, purpose)).toBeNull();
  });
  it('does not activate when Redis cannot consume the request', async () => {
    const id = await signup();
    jest
      .spyOn(records, 'consume')
      .mockRejectedValueOnce(new ServiceUnavailableException());
    const failed = await activate(id).expect(503);
    expect(await failures()).toBe(0);
    expect(failed.headers['set-cookie']).toBeUndefined();
    expect((await db.manager.findOneByOrFail(User, { userId: 1 })).status).toBe(
      'CREATED',
    );
    await activate(id).expect(200);
  });
  it('does not delete the replacement when the previous resend fails late', async () => {
    const id = await signup();
    const previous = (await records.current(1, purpose))!;
    await allowResend();
    const next = await resend(id).expect(200);
    await records.remove(previous);
    await activate(next.body.data.verificationId).expect(200);
  });
  it('removes failed resends and allows a fresh login', async () => {
    const id = await signup();
    await allowResend();
    jest
      .spyOn(mailbox.mail, 'send')
      .mockRejectedValueOnce(new ServiceUnavailableException());
    await resend(id).expect(503);
    await activate(id).expect(400);
    const resumed = await login().expect(200);
    await activate(resumed.body.data.verificationId).expect(200);
  });

  it('aborts migration on a deleted duplicate and normalizes existing rows after resolution', async () => {
    await db.undoLastMigration();
    const insert =
      "INSERT INTO users(login_id,password,name,phone,role,deleted_at) VALUES($1,'test','test','1','MEMBER',$2)";
    await db.query(insert, [' Original@Example.org ', null]);
    await db.query(insert, ['original@example.org', new Date()]);
    await expect(db.runMigrations()).rejects.toThrow(
      'Duplicate normalized loginId',
    );
    expect(await db.query('SELECT count(*)::int AS n FROM users')).toEqual([
      { n: 2 },
    ]);
    await db.query(
      "UPDATE users SET login_id='Other@Example.org',updated_at=CURRENT_TIMESTAMP WHERE deleted_at IS NOT NULL",
    );
    await db.runMigrations();
    expect(
      await db.query('SELECT login_id,status FROM users ORDER BY user_id'),
    ).toEqual([
      { login_id: 'original@example.org', status: 'CREATED' },
      { login_id: 'other@example.org', status: 'CREATED' },
    ]);
  });
});
