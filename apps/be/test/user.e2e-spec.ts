import { SessionRedisService } from '../src/session/session-redis.service';
import { createSessionStoreStub } from './session-store.stub';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource, EntityManager } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module';
import { User, UserRole } from '../src/user/user.entity';
import { UserRefreshSession } from '../src/auth/auth-session.entity';
import { UserRepository } from '../src/user/user.repository';
import { createTestDatabase } from './helpers/test-database';

process.env.LOG_LEVEL = 'silent';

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
    'updatedAt',
    'userId',
  ]);
}

describe('User API with PostgreSQL (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  beforeAll(async () => {
    db = await createTestDatabase().initialize();
    await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SessionRedisService)
      .useValue(createSessionStoreStub())
      .overrideProvider(DataSource)
      .useValue(db)
      .compile();
    app = module.createNestApplication();
    await app.init();
  }, 30000);
  beforeEach(async () => {
    await db.query('TRUNCATE users RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    if (app) await app.close();
    else if (db?.isInitialized) await db.destroy();
  });
  const register = (body = member) =>
    request(app.getHttpServer()).post('/api/auth/register').send(body);
  const login = (password = member.password) =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ loginId: member.loginId, password });
  const update = (
    id: number | string,
    token?: string,
    body: object = { name: '수정됨' },
  ) => {
    const req = request(app.getHttpServer()).put(`/api/users/${id}`).send(body);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('registers, hashes the password, persists refresh session and issues tokens with the specified lifetime', async () => {
    const result = await register().expect(200);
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
    const jwt = app.get(JwtService);
    for (const [token, seconds, type] of [
      [user.accessToken, 86400, 'access'],
      [user.refreshToken, 2592000, 'refresh'],
    ] as const) {
      const payload = jwt.decode(token!) as {
        exp: number;
        iat: number;
        type: string;
      };
      expect(payload.exp - payload.iat).toBe(seconds);
      expect(payload.type).toBe(type);
      expect(token!.length).toBeLessThanOrEqual(400);
    }
    expect(
      (await db.manager.findOneByOrFail(UserRefreshSession, { userId: 1 }))
        .refreshToken,
    ).toBe(user.refreshToken);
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
    const response = await register(body as typeof member).expect(400);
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
      await register({ ...member, password }).expect(200);
      await login(password).expect(200);
      await login(password.trim()).expect(401);
    },
  );
  it('returns conflict for existing login IDs', async () => {
    await register().expect(200);
    const result = await register().expect(409);
    expect(result.body.error).toEqual({
      code: 'CONFLICT',
      message: '이미 존재하는 회원입니다.',
    });
  });

  it('validates login fields, unknown accounts and wrong passwords', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ loginId: member.loginId })
      .expect(400);
    const missing = await login().expect(401);
    expect(missing.body).toEqual({
      status: 401,
      data: null,
      error: { code: 'UNAUTHORIZED', message: '로그인 정보가 잘못되었습니다.' },
    });
    await register().expect(200);
    const wrong = await login('wrong password value').expect(401);
    expect(wrong.body).toEqual(missing.body);
  });

  it('logs in, preserves valid refresh token and replaces the access token', async () => {
    const first = (await register()).body.data;
    const second = (await login().expect(200)).body.data;
    expect(second.refreshToken).toBe(first.refreshToken);
    expect(second.accessToken).not.toBe(first.accessToken);
    await update(first.userId, first.accessToken).expect(401);
    await update(first.userId, second.accessToken).expect(200);
  });

  it('replaces absent and expired refresh tokens on login', async () => {
    await register();
    for (const token of [
      null,
      await app.get(JwtService).signAsync(
        { userId: 1, type: 'refresh' },
        {
          secret: process.env.JWT_SECRET,
          expiresIn: -1,
          issuer: 'member-platform',
          audience: 'member-platform',
        },
      ),
    ]) {
      await db.manager.update(User, 1, { refreshToken: token });
      const result = await login().expect(200);
      expect(result.body.data.refreshToken).toBeTruthy();
      expect(result.body.data.refreshToken).not.toBe(token);
    }
  });

  it('logs out, removes session and immediately rejects revoked access tokens', async () => {
    const user = (await register()).body.data;
    const logout = () =>
      request(app.getHttpServer())
        .put('/api/auth/logout')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ loginId: member.loginId, password: member.password });
    expect((await logout().expect(200)).body).toEqual({
      status: 200,
      data: {},
      error: null,
    });
    expect(
      await db.manager.findOneBy(UserRefreshSession, { userId: user.userId }),
    ).toBeNull();
    expect(
      await db.manager.findOneBy(User, { userId: user.userId }),
    ).toMatchObject({ accessToken: null, refreshToken: null });
    await logout().expect(401);
    await update(user.userId, user.accessToken).expect(401);
  });

  it('requires logout credentials and rejects wrong password, unknown target, and another account', async () => {
    const user = (await register()).body.data;
    const logout = (body: object) =>
      request(app.getHttpServer())
        .put('/api/auth/logout')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send(body);
    await logout({}).expect(400);
    await logout({
      loginId: member.loginId,
      password: 'wrong password value',
    }).expect(401);
    await logout({
      loginId: 'missing@example.com',
      password: member.password,
    }).expect(403);
    await register({ ...member, loginId: 'other@example.com' });
    await logout({
      loginId: 'other@example.com',
      password: member.password,
    }).expect(403);
    await request(app.getHttpServer())
      .put('/api/auth/logout')
      .send({ loginId: member.loginId, password: member.password })
      .expect(401);
  });

  it('updates member profile and password, rotates both tokens and refresh session', async () => {
    const user = (await register()).body.data;
    const result = (
      await update(user.userId, user.accessToken, {
        name: '홍길딩',
        phone: '01098765432',
        password: 'new password 78900',
      }).expect(200)
    ).body.data;
    expect(result).toMatchObject({
      name: '홍길딩',
      phone: '01098765432',
      loginId: member.loginId,
    });
    expect(result).not.toHaveProperty('password');
    expectPublicProfile(result);
    const stored = await db.manager.findOneByOrFail(User, {
      userId: user.userId,
    });
    expect(stored.accessToken).not.toBe(user.accessToken);
    expect(stored.refreshToken).not.toBe(user.refreshToken);
    expect(
      (
        await db.manager.findOneByOrFail(UserRefreshSession, {
          userId: user.userId,
        })
      ).refreshToken,
    ).toBe(stored.refreshToken);
    await update(user.userId, user.accessToken).expect(401);
    await login().expect(401);
    await login('new password 78900').expect(200);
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

  it('does not create a session when ADMIN edits a logged-out member', async () => {
    const admin = (await register()).body.data;
    await db.manager.update(User, admin.userId, { role: UserRole.ADMIN });
    const target = (
      await register({ ...member, loginId: 'target@example.com' })
    ).body.data;
    await request(app.getHttpServer())
      .put('/api/auth/logout')
      .set('Authorization', 'Bearer ' + target.accessToken)
      .send({ loginId: target.loginId, password: member.password })
      .expect(200);
    const response = await update(target.userId, admin.accessToken, {
      phone: '1234',
      role: 'ADMIN',
    }).expect(200);
    expectPublicProfile(response.body.data);
    expect(
      await db.manager.findOneByOrFail(User, { userId: target.userId }),
    ).toMatchObject({ accessToken: null, refreshToken: null });
    expect(
      await db.manager.findOneBy(UserRefreshSession, { userId: target.userId }),
    ).toBeNull();
  });

  it('uses the current DB role for admin updates and updates the target user tokens', async () => {
    const admin = (await register()).body.data;
    await db.manager.update(User, admin.userId, { role: UserRole.ADMIN });
    const target = (await register({ ...member, loginId: 'other@example.com' }))
      .body.data;
    const result = (
      await update(target.userId, admin.accessToken, {
        role: 'ADMIN',
        password: 'new test password',
      }).expect(200)
    ).body.data;
    expectPublicProfile(result);
    expect(result).toMatchObject({ userId: target.userId, role: 'ADMIN' });
    expect(
      (
        await db.manager.findOneByOrFail(User, { userId: admin.userId })
      ).passwordChangedAt!.toISOString(),
    ).toBe(admin.passwordChangedAt);
    await update(target.userId, target.accessToken).expect(401);
    await update(9999, admin.accessToken).expect(404);
    await db.manager.update(User, admin.userId, { role: UserRole.MEMBER });
    await update(target.userId, admin.accessToken).expect(403);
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

  it('rejects absent, malformed, forged, expired and refresh bearer tokens', async () => {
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
    for (const token of [
      undefined,
      'malformed',
      forged,
      expired,
      user.refreshToken,
    ])
      await update(user.userId, token).expect(401);
    await update('invalid', user.accessToken).expect(400);
  });

  it('rolls back user and session together when persistence fails and masks internal errors', async () => {
    const repository = app.get(UserRepository);
    const spy = jest
      .spyOn(repository, 'save')
      .mockRejectedValueOnce(new Error('internal secret'));
    try {
      const result = await register().expect(500);
      expect(result.body).toEqual({
        status: 500,
        data: null,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: '서버에서 오류가 발생했습니다.',
        },
      });
      expect(await db.manager.count(User)).toBe(0);
      expect(await db.manager.count(UserRefreshSession)).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('returns the common error envelope even for malformed JSON', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{')
      .expect(400);
    expect(response.body).toEqual({
      status: 400,
      data: null,
      error: { code: 'BAD_REQUEST', message: '로그인 정보가 잘못되었습니다.' },
    });
  });

  it('enforces unique login IDs, foreign keys and role constraints in the database', async () => {
    await register();
    await expect(
      db.query("UPDATE users SET role = 'UNKNOWN' WHERE user_id = 1"),
    ).rejects.toThrow();
    await expect(
      db.query(
        "INSERT INTO user_refresh_sessions (user_id, refresh_token, expires_at) VALUES (9999, 'token', now())",
      ),
    ).rejects.toThrow();
    await expect(
      db.query(
        'INSERT INTO users (login_id, password, name, phone, role) SELECT login_id, password, name, phone, role FROM users LIMIT 1',
      ),
    ).rejects.toThrow();
  });

  it('blocks direct reads of user credentials and sessions by a public DB role', async () => {
    await register();
    await db.query('CREATE ROLE public_api_test');
    await db.query('GRANT USAGE ON SCHEMA public TO public_api_test');
    await db.query(
      'GRANT SELECT ON users, user_refresh_sessions TO public_api_test',
    );
    const runner = db.createQueryRunner();
    await runner.startTransaction();
    try {
      await runner.query('SET LOCAL ROLE public_api_test');
      expect(await runner.query('SELECT * FROM users')).toEqual([]);
      expect(await runner.query('SELECT * FROM user_refresh_sessions')).toEqual(
        [],
      );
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
    const user = (await register().expect(200)).body.data;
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

  const remove = (id: number | string, token?: string) => {
    const req = request(app.getHttpServer()).delete(`/api/users/${id}`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('soft-deletes a member, preserves the row, clears tokens and removes sessions', async () => {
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
    expect(deleted.createdAt.toISOString()).toBe(user.createdAt);
    expect(deleted.updatedAt.getTime()).toBeGreaterThan(
      Date.parse(user.updatedAt),
    );
    expect(deleted.accessToken).toBeNull();
    expect(deleted.refreshToken).toBeNull();
    expect(
      await db.manager.findOneBy(UserRefreshSession, { userId: user.userId }),
    ).toBeNull();
    await login().expect(401);
    await register().expect(409);
    await update(user.userId, user.accessToken).expect(401);
    await remove(user.userId, user.accessToken).expect(401);
    await request(app.getHttpServer())
      .put('/api/auth/logout')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ loginId: member.loginId, password: member.password })
      .expect(401);
  });

  it('rejects malformed IDs, absent/expired/refresh tokens and MEMBER deletion of another user', async () => {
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
    for (const token of [undefined, 'invalid', expired, user.refreshToken])
      await remove(user.userId, token).expect(401);
    await remove(other.userId, user.accessToken).expect(403);
    expect(await db.manager.count(User)).toBe(2);
  });

  it('allows ADMIN deletion of another user and hides deleted targets', async () => {
    const admin = (await register()).body.data;
    await db.manager.update(User, admin.userId, { role: UserRole.ADMIN });
    const target = (
      await register({ ...member, loginId: 'target@example.com' })
    ).body.data;
    await remove(target.userId, admin.accessToken).expect(200);
    await remove(target.userId, admin.accessToken).expect(404);
    await remove(2147483647, admin.accessToken).expect(404);
    await update(target.userId, admin.accessToken).expect(404);
    await update(target.userId, target.accessToken).expect(401);
    await request(app.getHttpServer())
      .put('/api/auth/logout')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ loginId: target.loginId, password: member.password })
      .expect(403);
    expect(
      await db.manager.findOneBy(User, { userId: admin.userId }),
    ).not.toBeNull();
  });

  it('denies deleted actors even when a valid token remains in their row', async () => {
    const user = (await register()).body.data;
    await db.manager.softDelete(User, user.userId);
    await remove(user.userId, user.accessToken).expect(401);
    await update(user.userId, user.accessToken).expect(401);
    await login().expect(401);
  });

  it('rolls back token clearing and session removal if soft deletion fails', async () => {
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
      expect(
        (
          await db.manager.findOneByOrFail(UserRefreshSession, {
            userId: user.userId,
          })
        ).refreshToken,
      ).toBe(user.refreshToken);
    } finally {
      spy.mockRestore();
    }
  });

  it('reverts and reapplies the migrations', async () => {
    await register().expect(200);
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
    expect(await db.query("SELECT to_regclass('users') AS table_name")).toEqual(
      [{ table_name: null }],
    );
    await db.runMigrations();
    await register().expect(200);
  });
});
