import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  Logger,
  type INestApplication,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID, createHash } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AuthCryptoService } from '../src/auth/auth-crypto.service';
import { AppModule } from '../src/app.module';
import { User, UserRole, UserStatus } from '../src/user/user.entity';
import { UserRepository } from '../src/user/user.repository';
import { MailService } from '../src/mail/mail.service';
import { SessionRedisService } from '../src/session/session-redis.service';
import { VerificationRepository } from '../src/verification/verification.repository';
import { RateLimitService } from '../src/session/rate-limit.service';
import { VerificationService } from '../src/verification/verification.service';
import { createTestDatabase } from './helpers/test-database';
import { testMailbox, verificationStub } from './helpers/verification';
import { createSessionStoreStub } from './session-store.stub';

process.env.LOG_LEVEL = 'silent';
const csrf = {
  Origin: 'http://127.0.0.1:5173',
};
const loginId = 'member+reset@example.org';
const password = ' existing password ';
const next = '  새 비밀번호 Test 1234 😀 ';
const member = {
  loginId,
  password,
  name: '사용자',
  phone: '01012345678',
  role: 'MEMBER',
};

describe('Password recovery', () => {
  let app: INestApplication;
  let db: DataSource;
  let records: VerificationRepository;
  const mock = verificationStub();
  const mailbox = testMailbox();
  const sessions = createSessionStoreStub();
  const namespace = 'reset-test-' + randomUUID();
  const redis = process.env.AUTH_TEST_REDIS_URL
    ? new SessionRedisService(
        new ConfigService({
          NODE_ENV: namespace,
          REDIS_URL: process.env.AUTH_TEST_REDIS_URL,
        }),
      )
    : undefined;
  const post = (path: string, body: object) =>
    request(app.getHttpServer())
      .post('/api/' + path)
      .set(csrf)
      .send(body);
  const signup = (email = loginId) =>
    mailbox.registerAndActivate(app, csrf, { ...member, loginId: email });
  const login = (pass: string) =>
    post('auth/login', { loginId, password: pass });
  const forgot = (email = loginId) =>
    post('auth/password/forgot', { loginId: email });
  const verify = (verificationId: string, code = mailbox.codes.get(loginId)) =>
    post('auth/password/verify', { verificationId, code });
  const reset = (resetToken: string, newPassword = next) =>
    post('auth/password/reset', { resetToken, newPassword });
  const resend = (verificationId: string) =>
    post('verification/resend', { verificationId });
  const me = (token: string) =>
    request(app.getHttpServer())
      .get('/api/auth/me')
      .auth(token, { type: 'bearer' });
  const update = (token: string, body: object) =>
    request(app.getHttpServer())
      .put('/api/users/1')
      .auth(token, { type: 'bearer' })
      .send(body);
  const drain = () => app.get(VerificationService).waitForDelivery();
  async function start() {
    const response = await forgot(' ' + loginId.toUpperCase() + ' ').expect(
      200,
    );
    expect(response.headers['set-cookie']).toBeUndefined();
    await drain();
    return response.body.data.verificationId as string;
  }
  async function issue() {
    const result = await verify(await start()).expect(200);
    expect(result.headers['set-cookie']).toBeUndefined();
    expect(Object.keys(result.body.data).sort()).toEqual([
      'expiresAt',
      'resetToken',
    ]);
    expect(Date.parse(result.body.data.expiresAt) - Date.now()).toBeGreaterThan(
      590000,
    );
    return result.body.data.resetToken as string;
  }
  async function clear() {
    await drain();
    mock.records.clear();
    mock.grants.clear();
    sessions.reset();
    mailbox.codes.clear();
    mailbox.notices.length = 0;
    if (redis) {
      const keys = await redis.client.keys(
        'member-platform:' + namespace + ':*',
      );
      if (keys.length) await redis.client.del(keys);
    }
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
  afterEach(async () => {
    await drain();
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    if (app) {
      await clear();
      await app.close();
    } else if (db?.isInitialized) await db.destroy();
  });

  const failureKey = (id = 1) =>
    'member-platform:' + namespace + ':login-failure:' + id;
  async function failureCount(id = 1) {
    if (!redis) return sessions.failures.get(id);
    const value = await redis.client.get(failureKey(id));
    return value === null ? undefined : Number(value);
  }
  async function lock() {
    for (let i = 1; i < 5; i++) {
      expect((await login('wrong').expect(401)).body.error.code).toBe(
        'UNAUTHORIZED',
      );
      expect(await failureCount()).toBe(i);
    }
    const last = await login('wrong').expect(403);
    expect(last.body.error.code).toBe('PASSWORD_LOCKED');
    expect((await login(password).expect(403)).body.error.code).toBe(
      'PASSWORD_LOCKED',
    );
    expect(await failureCount()).toBe(5);
    if (redis) expect(await redis.client.ttl(failureKey())).toBe(-1);
  }

  it.each([0, 4])(
    'activates, signs in and preserves %i prior password failures',
    async (failures) => {
      const { verificationId } = (
        await post('auth/register', member).expect(200)
      ).body.data;
      for (let i = 0; i < failures; i++) await login('wrong').expect(401);
      const activated = await post('auth/activate', {
        verificationId,
        code: mailbox.codes.get(loginId),
      }).expect(200);
      expect(activated.body.data).toMatchObject({
        result: 'AUTHENTICATED',
        status: 'ACTIVE',
      });
      expect(activated.headers['set-cookie']).toBeDefined();
      await me(activated.body.data.accessToken).expect(200);
      expect(
        (await db.manager.findOneByOrFail(User, { userId: 1 })).lastLoginAt,
      ).toBeInstanceOf(Date);
      expect(await failureCount()).toBe(failures || undefined);
      await login(password).expect(200);
      expect(await failureCount()).toBeUndefined();
    },
  );

  it.each([false, true])(
    'commits activation while locked and preserves any existing session (prior session %s)',
    async (existing) => {
      const { verificationId } = (
        await post('auth/register', member).expect(200)
      ).body.data;
      const proof = { verificationId, code: mailbox.codes.get(loginId) };
      const store = app.get(SessionRedisService);
      // 마이그레이션으로 CREATED가 된 기존 회원에게는 세션과 마지막 로그인 시각이 남아 있을 수 있습니다.
      const lastLoginAt = existing ? new Date('2026-01-01T00:00:00Z') : null;
      if (existing) {
        await db.manager.update(User, 1, { lastLoginAt });
        await store.replace(
          {
            userId: 1,
            sessionHash: 'a'.repeat(64),
            expiresAt: Date.now() + 60000,
          },
          null,
        );
      }
      const prior = await store.read(1);
      await lock();
      const locked = await login(password).expect(403);
      const issueJwt = jest.spyOn(app.get(AuthCryptoService), 'issue');
      const response = await post('auth/activate', proof).expect(403);
      expect(response.body).toEqual(locked.body);
      expect(response.body.error.code).toBe('PASSWORD_LOCKED');
      expect(response.body.data).toBeNull();
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(issueJwt).not.toHaveBeenCalled();
      expect(await store.read(1)).toEqual(prior);
      expect(await failureCount()).toBe(5);
      expect(await records.find(verificationId)).toBeNull();
      expect(
        (await post('auth/activate', proof).expect(400)).body.error.code,
      ).toBe('VERIFICATION_EXPIRED');
      const user = await db.manager.findOneByOrFail(User, { userId: 1 });
      expect(user.status).toBe(UserStatus.ACTIVE);
      expect(user.lastLoginAt).toEqual(lastLoginAt);
      await reset(await issue()).expect(200);
      expect(await failureCount()).toBeUndefined();
      expect((await login(next).expect(200)).body.data).toMatchObject({
        result: 'AUTHENTICATED',
        status: 'ACTIVE',
      });
    },
  );

  it.each(['ACTIVE', 'CREATED'])(
    'unlocks %s via recovery without changing status',
    async (status) => {
      if (status === 'ACTIVE') await signup();
      else await post('auth/register', member).expect(200);
      expect(await failureCount()).toBeUndefined();
      await lock();
      const token = await issue();
      expect(await failureCount()).toBe(5);
      await reset(token, 'short').expect(400);
      expect(await failureCount()).toBe(5);
      await reset(token).expect(200);
      expect(await failureCount()).toBeUndefined();
      await login(password).expect(401);
      expect(await failureCount()).toBe(1);
      const response = await login(next).expect(200);
      expect(response.body.data).toMatchObject({
        status,
        result:
          status === 'ACTIVE' ? 'AUTHENTICATED' : 'EMAIL_VERIFICATION_REQUIRED',
      });
      expect(await failureCount()).toBeUndefined();
    },
  );

  it('retains the IP budget through login, password changes and recovery, then restores only the IP budget', async () => {
    await signup();
    const other = 'other@example.org';
    await signup(other);
    for (let i = 0; i < 4; i++) await login('wrong').expect(401);
    await login(password).expect(200);
    expect(await failureCount()).toBeUndefined();
    await login('wrong').expect(401);
    await reset(await issue()).expect(200);
    expect(await failureCount()).toBeUndefined();
    await login('wrong').expect(401);
    await reset(await issue(), password).expect(200);
    expect(await failureCount()).toBeUndefined();
    await lock();
    // 정상 형식 로그인은 총 13회(4+1+1+1+6)입니다. 형식이 잘못된 요청도 IP별 횟수에 포함됩니다.
    for (let i = 13; i < 100; i++) await post('auth/login', {}).expect(400);
    const blocked = await post('auth/login', {
      loginId: other,
      password: 'wrong',
    }).expect(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(await failureCount(2)).toBeUndefined();
    if (redis) {
      const [key] = await redis.client.keys(redis.ratePrefix + 'LOGIN:*');
      expect(Number(await redis.client.get(key))).toBe(101);
      expect(await redis.client.ttl(key)).toBeGreaterThan(0);
      await redis.client.pExpire(key, 1);
      await new Promise((resolve) => setTimeout(resolve, 15));
    } else sessions.resetRates();
    expect((await login(password).expect(403)).body.error.code).toBe(
      'PASSWORD_LOCKED',
    );
    expect(await failureCount()).toBe(5);
  });

  it('keeps the lock independent of suspension, role and profile, and prioritizes suspension for valid credentials', async () => {
    await signup();
    const admin = await signup('admin@example.org');
    const token = admin.body.data.accessToken;
    await db.manager.update(User, 2, { role: UserRole.ADMIN });
    await lock();
    await update(token, { name: '업데이트' }).expect(200);
    await update(token, { role: 'ADMIN' }).expect(200);
    await update(token, { status: 'PAUSED' }).expect(200);
    expect((await login(password).expect(403)).body.error.code).toBe(
      'ACCOUNT_PAUSED',
    );
    expect((await login('wrong').expect(403)).body.error.code).toBe(
      'PASSWORD_LOCKED',
    );
    await update(token, { status: 'ACTIVE' }).expect(200);
    expect((await login(password).expect(403)).body.error.code).toBe(
      'PASSWORD_LOCKED',
    );
    expect(await failureCount()).toBe(5);
  });

  it('only clears the target after commit and skips absent and deleted accounts', async () => {
    await login('wrong').expect(401);
    expect(await failureCount()).toBeUndefined();
    await signup();
    const admin = await signup('admin@example.org');
    const bearer = admin.body.data.accessToken;
    await db.manager.update(User, 2, { role: UserRole.ADMIN });
    await login('wrong').expect(401);
    await post('auth/login', {
      loginId: 'admin@example.org',
      password: 'wrong',
    }).expect(401);
    jest
      .spyOn(app.get(UserRepository), 'save')
      .mockRejectedValueOnce(new Error('rollback'));
    await reset(await issue()).expect(500);
    expect(await failureCount()).toBe(1);
    await reset(await issue()).expect(200);
    expect(await failureCount()).toBeUndefined();
    await login('wrong').expect(401);
    await update(bearer, { password }).expect(400);
    expect(await failureCount()).toBe(1);
    await reset(await issue(), password).expect(200);
    expect(await failureCount()).toBeUndefined();
    expect(await failureCount(2)).toBe(1);
    await login('wrong').expect(401);
    await request(app.getHttpServer())
      .delete('/api/users/1')
      .send({ reason: '탈퇴 후 인증 권한 폐기 검증' })
      .auth(bearer, { type: 'bearer' })
      .expect(200);
    expect(await failureCount()).toBeUndefined();
    await login('wrong').expect(401);
    expect(await failureCount()).toBeUndefined();
    expect(await failureCount(2)).toBe(1);
  });

  it('isolates purposes, allows only one concurrent proof and one concurrent reset, revokes JWT and cookie', async () => {
    const initial = await signup();
    const cookie = initial.headers['set-cookie'][0].split(';')[0];
    const id = await start();
    const code = mailbox.codes.get(loginId);
    await post('auth/activate', { verificationId: id, code }).expect(400);
    const pair = await Promise.all([verify(id), verify(id)]);
    expect(pair.map((r) => r.status).sort()).toEqual([200, 400]);
    const resetToken = pair.find((r) => r.status === 200)!.body.data.resetToken;
    expect(typeof resetToken === 'string' && resetToken.length === 43).toBe(
      true,
    );
    await me(resetToken).expect(401);
    await me(initial.body.data.accessToken).expect(200);
    await reset(resetToken, 'short').expect(400);
    await reset(resetToken, '😀'.repeat(129)).expect(400);
    await post('auth/password/reset', {
      resetToken,
      newPassword: next,
      userId: 2,
    }).expect(400);
    const results = await Promise.all([reset(resetToken), reset(resetToken)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    const success = results.find((r) => r.status === 200)!;
    expect(success.body).toEqual({ status: 200, data: {}, error: null });
    expect(success.headers['set-cookie']).toBeUndefined();
    expect((await reset(resetToken).expect(400)).body.error.code).toBe(
      'INVALID_RESET_TOKEN',
    );
    await me(initial.body.data.accessToken).expect(401);
    await post('auth/refresh', {}).set('Cookie', cookie).expect(401);
    await login(password).expect(401);
    await login(next.trim()).expect(401);
    await login(next).expect(200);
    await drain();
    expect(mailbox.notices).toHaveLength(1);
    expect(mailbox.notices[0].to).toBe(loginId);
    expect(mailbox.notices[0].text.includes(next)).toBe(false);
    const changed = await db.manager.findOneByOrFail(User, { userId: 1 });
    expect(mailbox.notices[0].text).toContain(
      changed.passwordChangedAt!.toISOString(),
    );
  });
  it('keeps CREATED and invalidates both pending purposes without automatic activation', async () => {
    const activation = (await post('auth/register', member).expect(200)).body
      .data.verificationId;
    const code = mailbox.codes.get(loginId);
    await verify(activation, code).expect(400);
    const token = await issue();
    const pending = await start();
    await reset(token).expect(200);
    expect(await records.find(pending)).toBeNull();
    expect(await records.find(activation)).toBeNull();
    await post('auth/activate', { verificationId: activation, code }).expect(
      400,
    );
    await login(password).expect(401);
    const resumed = await login(next).expect(200);
    expect(resumed.body.data).toMatchObject({
      status: 'CREATED',
      result: 'EMAIL_VERIFICATION_REQUIRED',
    });
    expect(resumed.headers['set-cookie']).toBeUndefined();
  });
  it('uses identical contracts, cooldown and wrong-code errors for inactive, deleted and absent accounts', async () => {
    await signup();
    await signup('paused@example.org');
    await signup('deleted@example.org');
    await db.manager.update(User, 2, { status: UserStatus.PAUSED });
    await db.manager.softDelete(User, 3);
    mailbox.codes.clear();
    const send = jest.spyOn(mailbox.mail, 'send');
    for (const email of [
      loginId,
      'absent@example.org',
      'paused@example.org',
      'deleted@example.org',
    ]) {
      const r = await forgot(email).expect(200);
      expect(Object.keys(r.body.data).sort()).toEqual([
        'expiresAt',
        'resendAvailableAt',
        'verificationId',
      ]);
      await drain();
      const id = r.body.data.verificationId;
      await forgot(email.toUpperCase()).expect(429);
      await resend(id).expect(429);
      const wrong =
        mailbox.codes.get(loginId) === '000000' ? '000001' : '000000';
      expect((await verify(id, wrong).expect(400)).body.error.code).toBe(
        'INVALID_VERIFICATION_CODE',
      );
      const record = (await records.find(id))!;
      await records.replace(
        { ...record, resendAvailableAt: Date.now() - 1 },
        id,
      );
      const renewed = await resend(id).expect(200);
      expect(renewed.body.data.verificationId).not.toBe(id);
      await verify(id, wrong).expect(400);
      await drain();
    }
    expect(send).toHaveBeenCalledTimes(2);
    expect([...mailbox.codes.keys()]).toEqual([loginId]);
  });
  it('overwrites older grants and rejects expired opaque tokens stored only as hashes', async () => {
    await signup();
    const previous = await issue();
    const token = await issue();
    await reset(previous).expect(400);
    const hash = createHash('sha256').update(token).digest('hex');
    const grant = (await records.grant(hash))!;
    expect(grant.userId).toBe(1);
    expect(JSON.stringify(grant).includes(token)).toBe(false);
    if (redis) {
      const key = redis.verificationPrefix + 'reset:token:' + hash;
      expect(await redis.client.pExpireTime(key)).toBe(grant.expiresAt);
      await redis.client.pExpire(key, 1);
      await new Promise((resolve) => setTimeout(resolve, 15));
    } else grant.expiresAt = Date.now() - 1;
    await reset(token).expect(400);
    await login(password).expect(200);
  });
  it.each(['reset', 'pause', 'delete'])(
    'invalidates outstanding rights on %s',
    async (mode) => {
      await signup();
      const admin = await signup('admin@example.org');
      await db.manager.update(User, 2, { role: UserRole.ADMIN });
      const token = await issue();
      const pending = await start();
      const bearer = admin.body.data.accessToken;
      if (mode === 'delete')
        await request(app.getHttpServer())
          .delete('/api/users/1')
          .send({ reason: '탈퇴 후 인증 권한 폐기 검증' })
          .auth(bearer, { type: 'bearer' })
          .expect(200);
      else if (mode === 'pause') {
        await update(bearer, { status: 'PAUSED' }).expect(200);
        await reset(token).expect(400);
        await update(bearer, { status: 'ACTIVE' }).expect(200);
      } else {
        await reset(token).expect(200);
        await drain();
        expect(mailbox.notices.map((m) => m.to)).toEqual([loginId]);
      }
      expect(await records.find(pending)).toBeNull();
      await reset(token).expect(400);
    },
  );
  it('does not await delivery or expose mail provider errors', async () => {
    await signup();
    const log = jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
    let release!: () => void;
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    jest.spyOn(mailbox.mail, 'send').mockImplementationOnce(async () => {
      await wait;
      throw new Error('private');
    });
    try {
      await forgot().timeout(2000).expect(200);
    } finally {
      release();
    }
    await drain();
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls).includes('private')).toBe(false);
  });
  it('does not roll back a committed password on notice failure', async () => {
    await signup();
    const token = await issue();
    jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
    jest
      .spyOn(mailbox.mail, 'send')
      .mockRejectedValueOnce(new Error('private'));
    await reset(token).expect(200);
    await drain();
    await login(next).expect(200);
  });
  it('fails closed on Redis outage and rolls back on DB failure with a spent token', async () => {
    await signup();
    await login('wrong').expect(401);
    const token = await issue();
    jest
      .spyOn(records, 'revokeGrant')
      .mockRejectedValueOnce(new ServiceUnavailableException());
    await reset(token).expect(503);
    jest
      .spyOn(app.get(UserRepository), 'save')
      .mockRejectedValueOnce(new Error('private'));
    await reset(token).expect(500);
    await reset(token).expect(400);
    expect(await failureCount()).toBe(1);
    await login(password).expect(200);
    expect(mailbox.notices).toHaveLength(0);
  });
  it.each(['pause', 'password'])(
    'rechecks a concurrent %s change after hashing',
    async (mode) => {
      await signup();
      const token = await issue();
      const crypto = app.get(AuthCryptoService);
      const hash = crypto.hash.bind(crypto);
      const changed = await hash('another password value');
      jest.spyOn(crypto, 'hash').mockImplementationOnce(async (password) => {
        await db.manager.update(
          User,
          1,
          mode === 'pause'
            ? { status: UserStatus.PAUSED }
            : { password: changed },
        );
        return hash(password);
      });
      expect((await reset(token).expect(400)).body.error.code).toBe(
        'INVALID_RESET_TOKEN',
      );
      const user = await db.manager.findOneByOrFail(User, { userId: 1 });
      if (mode === 'pause') expect(user.status).toBe(UserStatus.PAUSED);
      else await login('another password value').expect(200);
      await login(next).expect(401);
      await drain();
      expect(mailbox.notices).toHaveLength(0);
    },
  );
  it('retains a verified grant when the account rate limit is reached', async () => {
    await signup();
    const token = await issue();
    const rates = app.get(RateLimitService);
    for (let i = 0; i < 5; i++) await rates.consume('PASSWORD', 1);
    await reset(token).expect(429);
    const hash = createHash('sha256').update(token).digest('hex');
    expect(Boolean(await records.grant(hash))).toBe(true);
    await login(password).expect(200);
    await rates.consume('PASSWORD', 2);
  });
  it('limits forgot and reset independently and rejects malformed input', async () => {
    for (let i = 0; i < 10; i++) {
      await forgot('invalid').expect(400);
      await reset('invalid').expect(400);
    }
    for (const result of [
      await forgot().expect(429),
      await reset('invalid').expect(429),
    ])
      expect(Number(result.headers['retry-after'])).toBeGreaterThan(0);
  });
});
