import { MailService } from '../src/mail/mail.service';
import { VerificationRepository } from '../src/verification/verification.repository';
import { VerificationService } from '../src/verification/verification.service';
import { testMailbox, verificationStub } from './helpers/verification';
import { AuthCryptoService } from '../src/auth/auth-crypto.service';
import { SessionRedisService } from '../src/session/session-redis.service';
import { createSessionStoreStub } from './session-store.stub';
import { Test } from '@nestjs/testing';
import {
  ServiceUnavailableException,
  type INestApplication,
} from '@nestjs/common';
import request from 'supertest';
import { DataSource, EntityManager } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module';
import { User, UserRole } from '../src/user/user.entity';
import { UserRepository } from '../src/user/user.repository';
import { createTestDatabase } from './helpers/test-database';

process.env.LOG_LEVEL = 'silent';
const csrf = {
  Origin: 'http://127.0.0.1:5173',
};

const member = {
  loginId: 'member@example.com',
  password: 'test password 12345',
  name: '홍길동',
  phone: '01012345678',
  role: 'MEMBER',
};

function expectPublicProfile(profile: object) {
  expect(Object.keys(profile).sort()).toEqual([
    'createdAt',
    'deletedAt',
    'loginId',
    'name',
    'phone',
    'role',
    'status',
    'updatedAt',
    'userId',
  ]);
}

describe('User API with PostgreSQL (e2e)', () => {
  const mailbox = testMailbox();
  const verification = verificationStub();
  let app: INestApplication;
  let db: DataSource;
  const store = createSessionStoreStub();
  beforeAll(async () => {
    db = await createTestDatabase().initialize();
    await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue(mailbox.mail)
      .overrideProvider(VerificationRepository)
      .useValue(verification)
      .overrideProvider(SessionRedisService)
      .useValue(store)
      .overrideProvider(DataSource)
      .useValue(db)
      .compile();
    app = module.createNestApplication();
    await app.init();
  }, 30000);
  beforeEach(async () => {
    verification.records.clear();
    mailbox.codes.clear();
    store.reset();
    await db.query('TRUNCATE users RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    if (app) await app.close();
    else if (db?.isInitialized) await db.destroy();
  });
  const register = (body = member) =>
    mailbox.registerAndActivate(app, csrf, body);
  const signup = (body = member) =>
    request(app.getHttpServer())
      .post('/api/auth/register')
      .set(csrf)
      .send(body);
  const login = (password = member.password) =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .set(csrf)
      .send({ loginId: member.loginId, password });
  const update = (
    id: number | string,
    token?: string,
    body: object = { name: '수정됨' },
  ) => {
    const req = request(app.getHttpServer()).put(`/api/users/${id}`).send(body);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('registers, hashes the password, keeps tokens out of PostgreSQL', async () => {
    const result = await register();
    expect(result.body).toMatchObject({
      status: 200,
      error: null,
      data: { userId: 1, loginId: member.loginId, role: 'MEMBER' },
    });
    expect(result.body.data).not.toHaveProperty('password');
    const user = await db.manager.findOneByOrFail(User, { userId: 1 });
    expect(user.password).not.toContain(member.password);
    expect(user.password).toMatch(/^\$argon2id\$/);
    expect(user.passwordChangedAt).toBeInstanceOf(Date);
    expect(user).not.toHaveProperty('accessToken');
    expect(user).not.toHaveProperty('refreshToken');
    expect(result.body.data).not.toHaveProperty('refreshToken');
  });
  it.each([
    {},
    { ...member, loginId: 'invalid' },
    { ...member, password: 'a'.repeat(14) },
    { ...member, password: '😀'.repeat(129) },
    { ...member, password: 'a'.repeat(15) + '\ud800' },
    { ...member, name: '' },
    { ...member, phone: '010-1234-5678' },
    { ...member, role: 'UNKNOWN' },
    { ...member, role: 'ADMIN' },
    { ...member, userId: 10 },
    { ...member, name: 'a'.repeat(201) },
  ])('rejects invalid registration %j', async (body) => {
    const response = await signup(body as typeof member).expect(400);
    expect(response.body).toEqual({
      status: 400,
      data: null,
      error: { code: 'BAD_REQUEST', message: '입력한 정보가 잘못되었습니다.' },
    });
  });

  it.each([15, 128])(
    'accepts %i code points including whitespace and emoji',
    async (length) => {
      const password = ' ' + '😀'.repeat(length - 2) + ' ';
      await register({ ...member, password });
      await login(password).expect(200);
      await login(password.trim()).expect(401);
    },
  );
  it('returns conflict for existing login IDs', async () => {
    await register();
    const result = await signup().expect(409);
    expect(result.body.error).toEqual({
      code: 'CONFLICT',
      message: '이미 존재하는 회원입니다.',
    });
  });

  it('validates login fields, unknown accounts and wrong passwords', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .set(csrf)
      .send({ loginId: member.loginId })
      .expect(400);
    const missing = await login().expect(401);
    expect(missing.body).toEqual({
      status: 401,
      data: null,
      error: { code: 'UNAUTHORIZED', message: '로그인 정보가 잘못되었습니다.' },
    });
    await register();
    const wrong = await login('wrong password value').expect(401);
    expect(wrong.body).toEqual(missing.body);
  });

  it('rechecks the password after verification before creating a new session', async () => {
    const member = await register();
    const crypto = app.get(AuthCryptoService);
    const verified = crypto.matches.bind(crypto);
    const spy = jest
      .spyOn(crypto, 'matches')
      .mockImplementationOnce(async (password, stored) => {
        const ok = await verified(password, stored);
        await mailbox.changePassword(
          app,
          csrf,
          member.body.data.loginId,
          'new password changed',
        );
        return ok;
      });
    try {
      const rejected = await login().expect(401);
      expect(rejected.headers['set-cookie']).toBeUndefined();
      expect(
        await app.get(SessionRedisService).read(member.body.data.userId),
      ).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('rejects an unverified password before hashing', async () => {
    const registered = await register();
    const spy = jest.spyOn(app.get(AuthCryptoService), 'hash');
    try {
      await update(
        registered.body.data.userId,
        registered.body.data.accessToken,
        { password: 'new password changed' },
      ).expect(400);
      expect(spy).not.toHaveBeenCalled();
      await login().expect(200);
    } finally {
      spy.mockRestore();
    }
  });

  it('preserves a fresh login when post-commit revocation is delayed', async () => {
    const { userId, accessToken } = (await register()).body.data;
    const redis = app.get(SessionRedisService);
    const revoke = redis.revoke.bind(redis);
    const password = 'password after commit';
    let token: string | undefined;
    const spy = jest
      .spyOn(redis, 'revoke')
      .mockImplementationOnce(async (id, hash) => {
        const r = await login(password).expect(200);
        token = r.body.data.accessToken;
        return revoke(id, hash);
      });
    try {
      await mailbox.changePassword(app, csrf, member.loginId, password);
      await update(userId, accessToken).expect(401);
      await update(userId, token).expect(200);
    } finally {
      spy.mockRestore();
    }
  });

  it('hashes changed passwords and invalidates the old login', async () => {
    const user = (await register()).body.data;
    const password = ' changed 유니코드 password ';
    await mailbox.changePassword(app, csrf, member.loginId, password);
    await update(user.userId, user.accessToken).expect(401);
    await login().expect(401);
    await login(password).expect(200);
  });
  it('denies member updates to other accounts and any role changes', async () => {
    const user = (await register()).body.data;
    const other = (await register({ ...member, loginId: 'other@example.com' }))
      .body.data;
    await update(other.userId, user.accessToken).expect(403);
    await update(user.userId, user.accessToken, { role: 'ADMIN' }).expect(403);
    await update(user.userId, user.accessToken, { role: 'MEMBER' }).expect(403);
  });

  it('preserves the target session for ADMIN profile edits and an unchanged role', async () => {
    const admin = (await register()).body.data;
    await db.manager.update(User, admin.userId, { role: UserRole.ADMIN });
    const target = (
      await register({ ...member, loginId: 'target@example.com' })
    ).body.data;
    const { body } = await update(target.userId, admin.accessToken, {
      name: 'changed',
      role: 'MEMBER',
    }).expect(200);
    expectPublicProfile(body.data);
    await update(target.userId, target.accessToken).expect(200);
    const promoted = await update(target.userId, admin.accessToken, {
      role: 'ADMIN',
    }).expect(200);
    expectPublicProfile(promoted.body.data);
    await update(target.userId, target.accessToken).expect(401);
  });

  it('keeps MEMBER on role revocation failure and invalidates only the target on retry', async () => {
    const admin = (await register()).body.data;
    await db.manager.update(User, admin.userId, { role: UserRole.ADMIN });
    const target = await register({ ...member, loginId: 'target@example.com' });
    const { userId, accessToken } = target.body.data;
    const before = await db.manager.findOneByOrFail(User, { userId });
    const spy = jest
      .spyOn(store, 'revoke')
      .mockRejectedValueOnce(new ServiceUnavailableException());
    try {
      const failed = await update(userId, admin.accessToken, {
        role: 'ADMIN',
      }).expect(503);
      expect(failed.body.error.code).toBe('SERVICE_UNAVAILABLE');
      expect(await db.manager.findOneByOrFail(User, { userId })).toEqual(
        before,
      );
      await update(userId, accessToken).expect(200);
      await update(userId, admin.accessToken, { role: 'ADMIN' }).expect(200);
      await update(userId, accessToken).expect(401);
      await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set(csrf)
        .set('Cookie', target.headers['set-cookie'][0].split(';')[0])
        .expect(401);
      await update(admin.userId, admin.accessToken).expect(200);
    } finally {
      spy.mockRestore();
    }
  });

  it('does not create a session for a logged out target', async () => {
    const admin = (await register()).body.data;
    await db.manager.update(User, admin.userId, { role: UserRole.ADMIN });
    const target = await register({ ...member, loginId: 'other@example.com' });
    await request(app.getHttpServer())
      .put('/api/auth/logout')
      .set(csrf)
      .set('Cookie', target.headers['set-cookie'])
      .expect(200);
    expectPublicProfile(
      (
        await update(target.body.data.userId, admin.accessToken, {
          role: 'ADMIN',
        }).expect(200)
      ).body.data,
    );
    expect(
      await app.get(SessionRedisService).read(target.body.data.userId),
    ).toBeNull();
  });
  it.each([
    {},
    { userId: 1, name: '이름' },
    { loginId: 'other@example.com' },
    { name: null },
    { password: 'a'.repeat(14) },
    { password: 'a'.repeat(129) },
    { accessToken: 'bad' },
    { phone: '1234567890123' },
  ])('rejects invalid update %j', async (body) => {
    const user = (await register()).body.data;
    await update(user.userId, user.accessToken, body).expect(400);
  });

  it('rejects absent, malformed, forged, and expired bearer tokens', async () => {
    const user = (await register()).body.data;
    const jwt = app.get(JwtService);
    const expired = await jwt.signAsync(
      { userId: user.userId, type: 'access' },
      {
        secret: process.env.JWT_SECRET,
        expiresIn: -1,
        issuer: 'member-platform',
        audience: 'member-platform',
      },
    );
    const forged = await jwt.signAsync(
      { userId: user.userId, type: 'access' },
      { secret: 'incorrect-secret', expiresIn: '1d' },
    );
    for (const token of [undefined, 'malformed', forged, expired])
      await update(user.userId, token).expect(401);
    await update('invalid', user.accessToken).expect(400);
  });

  it('rolls back user and session together when persistence fails and masks internal errors', async () => {
    const repository = app.get(UserRepository);
    const spy = jest
      .spyOn(repository, 'save')
      .mockRejectedValueOnce(new Error('internal secret'));
    try {
      const result = await signup().expect(500);
      expect(result.body).toEqual({
        status: 500,
        data: null,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: '서버에서 오류가 발생했습니다.',
        },
      });
      expect(await db.manager.count(User)).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('returns the common error envelope even for malformed JSON', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set(csrf)
      .set('Content-Type', 'application/json')
      .send('{')
      .expect(400);
    expect(response.body).toEqual({
      status: 400,
      data: null,
      error: { code: 'BAD_REQUEST', message: '로그인 정보가 잘못되었습니다.' },
    });
  });

  it('enforces unique login IDs and role constraints in the database', async () => {
    await register();
    await expect(
      db.query("UPDATE users SET role = 'UNKNOWN' WHERE user_id = 1"),
    ).rejects.toThrow();
    await expect(
      db.query(
        'INSERT INTO users (login_id, password, name, phone, role) SELECT login_id, password, name, phone, role FROM users LIMIT 1',
      ),
    ).rejects.toThrow();
  });

  it('blocks direct reads of user credentials by a public DB role', async () => {
    await register();
    await db.query('CREATE ROLE public_api_test');
    await db.query('GRANT USAGE ON SCHEMA public TO public_api_test');
    await db.query('GRANT SELECT ON users TO public_api_test');
    const runner = db.createQueryRunner();
    await runner.startTransaction();
    try {
      await runner.query('SET LOCAL ROLE public_api_test');
      expect(await runner.query('SELECT * FROM users')).toEqual([]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('requires lifecycle metadata on every registered entity and maintains creation/update timestamps', async () => {
    for (const metadata of db.entityMetadatas) {
      expect(metadata.createDateColumn?.propertyName).toBe('createdAt');
      expect(metadata.updateDateColumn?.propertyName).toBe('updatedAt');
      expect(metadata.deleteDateColumn?.propertyName).toBe('deletedAt');
    }
    const user = (await register()).body.data;
    expect(user.deletedAt).toBeNull();
    expect(Number.isNaN(Date.parse(user.createdAt))).toBe(false);
    expect(Number.isNaN(Date.parse(user.updatedAt))).toBe(false);
    const changed = (await update(user.userId, user.accessToken).expect(200))
      .body.data;
    expect(changed.createdAt).toBe(user.createdAt);
    expect(Date.parse(changed.updatedAt)).toBeGreaterThan(
      Date.parse(user.updatedAt),
    );
  });

  const reason = '서비스를 더 이상 이용하지 않습니다.';
  const remove = (
    id: number | string,
    token?: string,
    body: unknown = { reason },
  ) => {
    const req = request(app.getHttpServer())
      .delete(`/api/users/${id}`)
      .send(body as object);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('soft-deletes a member, preserves the row, removes sessions', async () => {
    const user = (await register()).body.data;
    expect(
      (await remove(user.userId, user.accessToken).expect(200)).body,
    ).toEqual({ status: 200, data: {}, error: null });
    expect(
      await db.manager.findOneBy(User, { userId: user.userId }),
    ).toBeNull();
    const deleted = await db.manager.findOneOrFail(User, {
      where: { userId: user.userId },
      withDeleted: true,
    });
    expect(deleted.deletedAt).toBeInstanceOf(Date);
    expect(deleted.withdrawalReason).toBeUndefined();
    expect(
      await db.query('SELECT withdrawal_reason FROM users WHERE user_id=$1', [
        user.userId,
      ]),
    ).toEqual([{ withdrawal_reason: reason }]);
    expect(deleted.createdAt.toISOString()).toBe(user.createdAt);
    expect(deleted.updatedAt.getTime()).toBeGreaterThan(
      Date.parse(user.updatedAt),
    );

    expect(await app.get(SessionRedisService).read(user.userId)).toBeNull();
    await login().expect(401);
    const rejoined = await signup().expect(200);
    expect(rejoined.body.data.result).toBe('EMAIL_VERIFICATION_REQUIRED');
    expect(
      await db.manager.findOneByOrFail(User, { loginId: member.loginId }),
    ).toMatchObject({ status: 'CREATED', deletedAt: null });
    await update(user.userId, user.accessToken).expect(401);
    await remove(user.userId, user.accessToken).expect(401);
  });

  it('rejects malformed IDs, absent/expired tokens and MEMBER deletion of another user', async () => {
    const user = (await register()).body.data;
    const other = (await register({ ...member, loginId: 'other@example.com' }))
      .body.data;
    for (const id of ['bad', '0', '-1', '2147483648'])
      await remove(id, user.accessToken).expect(400);
    const expired = await app.get(JwtService).signAsync(
      { userId: user.userId, type: 'access' },
      {
        secret: process.env.JWT_SECRET,
        issuer: 'member-platform',
        audience: 'member-platform',
        expiresIn: -1,
      },
    );
    for (const token of [undefined, 'invalid', expired])
      await remove(user.userId, token).expect(401);
    await remove(other.userId, user.accessToken).expect(403);
    expect(await db.manager.count(User)).toBe(2);
    expect(
      await db.query('SELECT withdrawal_reason FROM users ORDER BY user_id'),
    ).toEqual([{ withdrawal_reason: null }, { withdrawal_reason: null }]);
  });

  it('creates a new MEMBER identity and isolates old credentials after normalized email reuse', async () => {
    const oldResponse = await register();
    const old = oldResponse.body.data;
    await db.manager.update(User, old.userId, { role: UserRole.ADMIN });
    const post = (path: string, body: object) =>
      request(app.getHttpServer())
        .post('/api/auth/' + path)
        .set(csrf)
        .send(body);
    const forgot = await post('password/forgot', {
      loginId: member.loginId,
    }).expect(200);
    await app.get(VerificationService).waitForDelivery();
    const proof = await post('password/verify', {
      verificationId: forgot.body.data.verificationId,
      code: mailbox.codes.get(member.loginId),
    }).expect(200);
    await remove(old.userId, old.accessToken).expect(200);
    const oldRow = (
      await db.query(
        'SELECT to_jsonb(u) AS row FROM users u WHERE user_id=$1',
        [old.userId],
      )
    )[0].row;
    const password = 'new identity password 123';
    const pending = await signup({
      ...member,
      loginId: '  MEMBER@EXAMPLE.COM  ',
      password,
    }).expect(200);
    expect(pending.headers['set-cookie']).toBeUndefined();
    const next = (
      await post('activate', {
        verificationId: pending.body.data.verificationId,
        code: mailbox.codes.get(member.loginId),
      }).expect(200)
    ).body.data;
    expect(next.userId).not.toBe(old.userId);
    expect(next.role).toBe('MEMBER');
    await login().expect(401);
    await update(next.userId, old.accessToken).expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set(csrf)
      .set('Cookie', oldResponse.headers['set-cookie'][0].split(';')[0])
      .expect(401);
    await post('password/reset', {
      resetToken: proof.body.data.resetToken,
      newPassword: 'must not change new user',
    }).expect(400);
    const newForgot = await post('password/forgot', {
      loginId: member.loginId,
    }).expect(200);
    await app.get(VerificationService).invalidate(old.userId, member.loginId);
    expect(
      await verification.find(newForgot.body.data.verificationId),
    ).not.toBeNull();
    await login(password).expect(200);
    expect(
      (
        await db.query(
          'SELECT to_jsonb(u) AS row FROM users u WHERE user_id=$1',
          [old.userId],
        )
      )[0].row,
    ).toEqual(oldRow);
  });

  it('enforces live email uniqueness in the database when two re-registrations pass the precheck', async () => {
    const old = (await register()).body.data;
    await remove(old.userId, old.accessToken).expect(200);
    const spy = jest
      .spyOn(app.get(UserRepository), 'existsByLoginId')
      .mockResolvedValue(false);
    try {
      const responses = await Promise.all([signup(), signup()]);
      expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await db.manager.count(User)).toBe(1);
      expect(await db.manager.count(User, { withDeleted: true })).toBe(2);
    } finally {
      spy.mockRestore();
    }
  });

  it('refuses rolling back email reuse when duplicates exist without removing records or the index', async () => {
    const old = (await register()).body.data;
    await remove(old.userId, old.accessToken).expect(200);
    await signup().expect(200);
    await expect(db.undoLastMigration()).rejects.toThrow(
      'Cannot restore global email uniqueness',
    );
    expect(await db.manager.count(User, { withDeleted: true })).toBe(2);
    expect(
      await db.query(
        "SELECT to_regclass('users_live_login_id_unique') AS name",
      ),
    ).toEqual([{ name: 'users_live_login_id_unique' }]);
    await signup().expect(409);
  });

  it.each([
    {},
    { reason: '' },
    { reason: ' \n\t ' },
    { reason: null },
    { reason: 12 },
    { reason: ['text'] },
    { reason: 'a'.repeat(1001) },
    { reason: '\0' },
    { reason: '\ud800' },
    { reason: 'text', userId: 9 },
  ])('rejects invalid withdrawal body %j without changes', async (body) => {
    const user = (await register()).body.data;
    await remove(user.userId, user.accessToken, body).expect(400);
    expect(await db.manager.count(User)).toBe(1);
    expect(await db.query('SELECT withdrawal_reason FROM users')).toEqual([
      { withdrawal_reason: null },
    ]);
    await update(user.userId, user.accessToken).expect(200);
  });

  it('requires a reason even when no DELETE body is sent', async () => {
    const user = (await register()).body.data;
    await request(app.getHttpServer())
      .delete(`/api/users/${user.userId}`)
      .auth(user.accessToken, { type: 'bearer' })
      .expect(400);
    expect(await db.manager.count(User)).toBe(1);
  });

  it.each(['  직접 입력한 사유\n두 번째 줄  ', '😀'.repeat(1000)])(
    'preserves free text and accepts Unicode code-point limits',
    async (reason) => {
      const user = (await register()).body.data;
      await remove(user.userId, user.accessToken, { reason }).expect(200);
      expect(await db.query('SELECT withdrawal_reason FROM users')).toEqual([
        { withdrawal_reason: reason.trim() },
      ]);
    },
  );

  it('allows ADMIN deletion of another user and hides deleted targets', async () => {
    const admin = (await register()).body.data;
    await db.manager.update(User, admin.userId, { role: UserRole.ADMIN });
    const target = (
      await register({ ...member, loginId: 'target@example.com' })
    ).body.data;
    await remove(target.userId, admin.accessToken).expect(200);
    await remove(target.userId, admin.accessToken).expect(404);
    expect(
      await db.query('SELECT withdrawal_reason FROM users WHERE user_id=$1', [
        target.userId,
      ]),
    ).toEqual([{ withdrawal_reason: reason }]);
    await remove(2147483647, admin.accessToken).expect(404);
    await update(target.userId, admin.accessToken).expect(404);
    await update(target.userId, target.accessToken).expect(401);
    expect(
      await db.manager.findOneBy(User, { userId: admin.userId }),
    ).not.toBeNull();
  });

  it('denies deleted actors even when their Redis session remains', async () => {
    const user = (await register()).body.data;
    await db.manager.softDelete(User, user.userId);
    await remove(user.userId, user.accessToken).expect(401);
    await update(user.userId, user.accessToken).expect(401);
    await login().expect(401);
  });

  it('keeps the first withdrawal reason when ADMIN requests race', async () => {
    const admin = (await register()).body.data;
    await db.manager.update(User, admin.userId, { role: UserRole.ADMIN });
    const target = (
      await register({ ...member, loginId: 'target@example.com' })
    ).body.data;
    const reasons = ['첫 번째 탈퇴 요청', '두 번째 탈퇴 요청'];
    const responses = await Promise.all(
      reasons.map((reason) =>
        remove(target.userId, admin.accessToken, { reason }),
      ),
    );
    expect(responses.map((res) => res.status).sort()).toEqual([200, 404]);
    expect(
      await db.query('SELECT withdrawal_reason FROM users WHERE user_id=$1', [
        target.userId,
      ]),
    ).toEqual([
      {
        withdrawal_reason:
          reasons[responses.findIndex((res) => res.status === 200)],
      },
    ]);
  });

  it('retains reason and deletion on post-commit session-store failure', async () => {
    const user = (await register()).body.data;
    const spy = jest
      .spyOn(store, 'revoke')
      .mockRejectedValueOnce(new ServiceUnavailableException());
    try {
      await remove(user.userId, user.accessToken).expect(503);
      const [row] = await db.query(
        'SELECT withdrawal_reason, deleted_at FROM users WHERE user_id=$1',
        [user.userId],
      );
      expect(row.withdrawal_reason).toBe(reason);
      expect(row.deleted_at).toBeInstanceOf(Date);
      await update(user.userId, user.accessToken).expect(401);
    } finally {
      spy.mockRestore();
    }
  });

  it('preserves existing and already deleted users through the reason migration', async () => {
    await register();
    const other = (await register({ ...member, loginId: 'old@example.com' }))
      .body.data;
    await db.manager.softDelete(User, other.userId);
    const before = await db.query(
      'SELECT user_id, login_id, password, created_at, updated_at, deleted_at FROM users ORDER BY user_id',
    );
    await db.undoLastMigration();
    await db.undoLastMigration();
    await db.runMigrations();
    expect(
      await db.query(
        'SELECT user_id, login_id, password, created_at, updated_at, deleted_at FROM users ORDER BY user_id',
      ),
    ).toEqual(before);
    expect(
      await db.query('SELECT withdrawal_reason FROM users ORDER BY user_id'),
    ).toEqual([{ withdrawal_reason: null }, { withdrawal_reason: null }]);
    for (const invalid of ['', 'a'.repeat(1001)]) {
      await expect(
        db.query('UPDATE users SET withdrawal_reason=$1 WHERE user_id=1', [
          invalid,
        ]),
      ).rejects.toThrow();
    }
  });

  it('keeps the session if soft deletion fails', async () => {
    const user = (await register()).body.data;
    const original = await db.manager.findOneByOrFail(User, {
      userId: user.userId,
    });
    const spy = jest
      .spyOn(EntityManager.prototype, 'softDelete')
      .mockRejectedValueOnce(new Error('injected soft-delete failure'));
    try {
      expect(
        (await remove(user.userId, user.accessToken).expect(500)).body,
      ).toEqual({
        status: 500,
        data: null,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: '서버에서 오류가 발생했습니다.',
        },
      });
      expect(
        await db.manager.findOneByOrFail(User, { userId: user.userId }),
      ).toEqual(original);
      expect(await db.query('SELECT withdrawal_reason FROM users')).toEqual([
        { withdrawal_reason: null },
      ]);

      await update(user.userId, user.accessToken).expect(200);
    } finally {
      spy.mockRestore();
    }
  });

  it('reverts and reapplies the migrations', async () => {
    await register();

    expect(
      await db.query("SELECT to_regclass('user_refresh_sessions') AS sessions"),
    ).toEqual([{ sessions: null }]);
    expect(
      await db.query(
        "SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name IN ('access_token','refresh_token')",
      ),
    ).toEqual([]);
    await db.undoLastMigration();
    await db.undoLastMigration();
    expect(
      await db.query(
        "SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='withdrawal_reason'",
      ),
    ).toEqual([]);
    await db.undoLastMigration();
    await db.undoLastMigration();
    expect(
      await db.query('SELECT access_token, refresh_token FROM users'),
    ).toEqual([{ access_token: null, refresh_token: null }]);
    await db.query('SELECT redis_session_id FROM user_refresh_sessions');
    await db.undoLastMigration();
    const redisColumns = await db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='user_refresh_sessions'",
    );
    expect(
      redisColumns.map((row: { column_name: string }) => row.column_name),
    ).not.toContain('redis_session_id');
    await db.undoLastMigration();
    const sessionColumns = await db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='user_refresh_sessions'",
    );
    expect(
      sessionColumns.map((row: { column_name: string }) => row.column_name),
    ).not.toContain('session_id_hash');
    await db.undoLastMigration();
    const columns = await db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='users'",
    );
    expect(
      columns.map((row: { column_name: string }) => row.column_name),
    ).not.toContain('created_at');
    expect(
      (await db.query('SELECT count(*)::int AS count FROM users'))[0].count,
    ).toBe(1);
    await db.runMigrations();
    expect(await db.manager.findOneByOrFail(User, { userId: 1 })).toMatchObject(
      {
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        deletedAt: null,
      },
    );
    await db.undoLastMigration();
    await db.undoLastMigration();
    await db.undoLastMigration();
    await db.undoLastMigration();
    await db.undoLastMigration();
    await db.undoLastMigration();
    await db.undoLastMigration();
    await db.undoLastMigration();
    expect(await db.query("SELECT to_regclass('users') AS table_name")).toEqual(
      [{ table_name: null }],
    );
    await db.runMigrations();
    store.reset();
    await register();
  });
});
