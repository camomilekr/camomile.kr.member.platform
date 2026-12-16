import { Store, type SessionData } from 'express-session';
import { SessionRedisService } from '../src/session/session-redis.service';
import { createSessionStoreStub } from './session-store.stub';
import { Test } from '@nestjs/testing';
import { HttpException, type INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module';
import { User } from '../src/user/user.entity';
import { UserRepository } from '../src/user/user.repository';
import { UserRefreshSession } from '../src/auth/auth-session.entity';
import { createTestDatabase } from './helpers/test-database';

process.env.LOG_LEVEL = 'silent';
const password = ' test password 유니코드 ';
const body = {
  loginId: 'auth@example.com',
  password,
  name: '인증 사용자',
  phone: '01012345678',
  role: 'MEMBER',
};

describe('Separated auth/users APIs and refresh sessions', () => {
  let app: INestApplication;
  let db: DataSource;
  let store: Store;
  const sessionIds = new Set<string>();
  const sessionIdOf = (cookie: string) =>
    decodeURIComponent(cookie.split('=')[1]).slice(2).split('.')[0];
  const readSession = (id: string) =>
    new Promise<SessionData | null | undefined>((resolve, reject) =>
      store.get(id, (error: unknown, data) =>
        error ? reject(error) : resolve(data),
      ),
    );
  const writeSession = (id: string, data: SessionData) =>
    new Promise<void>((resolve, reject) =>
      store.set(id, data, (error?: unknown) =>
        error ? reject(error) : resolve(),
      ),
    );
  const removeSession = (id: string) =>
    new Promise<void>((resolve, reject) =>
      store.destroy(id, (error?: unknown) =>
        error ? reject(error) : resolve(),
      ),
    );
  async function cleanSessions() {
    for (const row of await db.query(
      'SELECT redis_session_id FROM user_refresh_sessions WHERE redis_session_id IS NOT NULL',
    ))
      sessionIds.add(row.redis_session_id);
    for (const id of sessionIds) await removeSession(id);
    sessionIds.clear();
  }
  beforeAll(async () => {
    db = await createTestDatabase().initialize();
    await db.runMigrations();
    const builder = Test.createTestingModule({ imports: [AppModule] });
    if (!process.env.AUTH_TEST_REDIS_URL)
      builder
        .overrideProvider(SessionRedisService)
        .useValue(createSessionStoreStub());
    const module = await builder
      .overrideProvider(DataSource)
      .useValue(db)
      .compile();
    app = module.createNestApplication();
    await app.init();
    store = app.get(SessionRedisService).store;
  }, 30000);
  beforeEach(async () => {
    await cleanSessions();
    await db.query('TRUNCATE users RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    if (app) {
      await cleanSessions();
      await app.close();
    } else if (db?.isInitialized) await db.destroy();
  });
  const register = (loginId = body.loginId) =>
    request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ ...body, loginId });
  const cookieOf = (response: { headers: Record<string, unknown> }) => {
    const value = (response.headers['set-cookie'] as string[])[0].split(';')[0];
    sessionIds.add(sessionIdOf(value));
    return value;
  };
  const me = (cookie?: string) => {
    const req = request(app.getHttpServer()).get('/api/auth/me');
    return cookie ? req.set('Cookie', cookie) : req;
  };
  const users = (path: string, token?: string) => {
    const req = request(app.getHttpServer()).get('/api/users' + path);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('issues a signed HttpOnly Redis session cookie, persists refreshToken in the session and returns me', async () => {
    const response = await register().expect(200);
    const cookie = cookieOf(response);
    expect(cookie).toMatch(/^member\.sid=s%3A/);
    const setCookie = (
      response.headers['set-cookie'] as unknown as string[]
    )[0];
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
    const session = await db.manager.findOneByOrFail(UserRefreshSession, {
      userId: response.body.data.userId,
    });
    expect(session.sessionIdHash).toBe(
      createHash('sha256').update(sessionIdOf(cookie)).digest('hex'),
    );
    expect(session.redisSessionId).toBe(sessionIdOf(cookie));
    expect((await readSession(sessionIdOf(cookie)))?.auth?.refreshToken).toBe(
      response.body.data.refreshToken,
    );
    const result = await me(cookie).expect(200);
    expect(result.body).toMatchObject({
      status: 200,
      error: null,
      data: { userId: response.body.data.userId, loginId: body.loginId },
    });
    expect(result.body.data).not.toHaveProperty('password');
    expect(result.headers['cache-control']).toBe('no-store');
  });

  it('me accepts a valid refresh session after accessToken expiration', async () => {
    const response = await register();
    const expired = await app.get(JwtService).signAsync(
      { userId: response.body.data.userId, type: 'access' },
      {
        secret: process.env.JWT_SECRET,
        issuer: 'member-platform',
        audience: 'member-platform',
        expiresIn: -1,
      },
    );
    await db.manager.update(User, response.body.data.userId, {
      accessToken: expired,
    });
    const cookie = cookieOf(response);
    const sessionBefore = await readSession(sessionIdOf(cookie));
    const refreshed = (await me(cookie).expect(200)).body.data;
    const jwt = app.get(JwtService);
    const claims = await jwt.verifyAsync(refreshed.accessToken, {
      secret: process.env.JWT_SECRET,
      issuer: 'member-platform',
      audience: 'member-platform',
      algorithms: ['HS256'],
    });
    expect(claims.exp - claims.iat).toBe(86400);
    expect(Math.abs(claims.iat - Math.floor(Date.now() / 1000))).toBeLessThan(
      5,
    );
    expect(claims).toMatchObject({ userId: refreshed.userId, type: 'access' });
    expect(refreshed.accessToken).not.toBe(expired);
    expect(refreshed.refreshToken).toBe(response.body.data.refreshToken);
    expect((await readSession(sessionIdOf(cookie)))?.auth).toEqual(
      sessionBefore?.auth,
    );
    expect(
      (await db.manager.findOneByOrFail(User, { userId: refreshed.userId }))
        .accessToken,
    ).toBe(refreshed.accessToken);
    await users('', refreshed.accessToken).expect(200);
    await users('', expired).expect(401);
    const next = (await me(cookie).expect(200)).body.data;
    expect(next.accessToken).not.toBe(refreshed.accessToken);
    await users('', refreshed.accessToken).expect(401);
    await users('', next.accessToken).expect(200);
  });

  it.each([
    undefined,
    'member.sid=invalid',
    'member.sid=' + 'a'.repeat(64),
    'other=value',
  ])('me rejects absent or invalid session cookie %p', async (cookie) => {
    const result = await me(cookie).expect(401);
    expect(result.body).toEqual({
      status: 401,
      data: null,
      error: { code: 'UNAUTHORIZED', message: '권한이 없습니다.' },
    });
  });

  it('me requires a session cookie even with a valid accessToken header', async () => {
    const response = await register();
    await me()
      .set('Authorization', `Bearer ${response.body.data.accessToken}`)
      .expect(401);
  });

  it('me ignores another user or invalid Authorization header when the Redis session is valid', async () => {
    const first = await register();
    const second = await register('other-session@example.com');
    for (const header of [
      'Bearer invalid',
      'Bearer ' + second.body.data.accessToken,
    ]) {
      expect(
        (await me(cookieOf(first)).set('Authorization', header).expect(200))
          .body.data.userId,
      ).toBe(first.body.data.userId);
    }
  });

  it('me rejects a deleted Redis key even with a valid accessToken and DB refresh record', async () => {
    const response = await register();
    const cookie = cookieOf(response);
    await removeSession(sessionIdOf(cookie));
    await me(cookie)
      .set('Authorization', 'Bearer ' + response.body.data.accessToken)
      .expect(401);
  });

  it('me rejects a Redis session without refreshToken instead of falling back to Authorization', async () => {
    const response = await register();
    const cookie = cookieOf(response);
    const data = (await readSession(sessionIdOf(cookie)))!;
    delete data.auth!.refreshToken;
    await writeSession(sessionIdOf(cookie), data);
    await me(cookie)
      .set('Authorization', 'Bearer ' + response.body.data.accessToken)
      .expect(401);
  });

  it('returns 503 for Redis read failure even with valid Authorization, then recovers', async () => {
    const response = await register();
    const cookie = cookieOf(response);
    const spy = jest
      .spyOn(store, 'get')
      .mockImplementationOnce((_id, callback) =>
        callback(new Error('injected Redis read failure')),
      );
    try {
      expect(
        (
          await me(cookie)
            .set('Authorization', 'Bearer ' + response.body.data.accessToken)
            .expect(503)
        ).body.error.code,
      ).toBe('SERVICE_UNAVAILABLE');
    } finally {
      spy.mockRestore();
    }
    await me(cookie).expect(200);
  });

  it('rolls back database registration when Redis session persistence fails', async () => {
    const spy = jest
      .spyOn(store, 'set')
      .mockImplementationOnce((_id, _data, callback) => {
        callback?.(new Error('injected Redis write failure'));
      });
    try {
      expect((await register().expect(503)).body.error.code).toBe(
        'SERVICE_UNAVAILABLE',
      );
      expect(await db.manager.count(User)).toBe(0);
      expect(await db.manager.count(UserRefreshSession)).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('login rotates the opaque cookie and invalidates previous browser sessions', async () => {
    const first = await register();
    const second = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ loginId: body.loginId, password })
      .expect(200);
    expect(cookieOf(second)).not.toBe(cookieOf(first));
    expect(await readSession(sessionIdOf(cookieOf(first)))).toBeFalsy();
    await me(cookieOf(first)).expect(401);
    await me(cookieOf(second)).expect(200);
  });

  it.each([
    'expired-session',
    'missing-session',
    'invalid-signature',
    'expired-jwt',
    'token-mismatch',
    'wrong-type',
    'wrong-user',
  ])('me rejects %s', async (mode) => {
    const response = await register();
    const id = response.body.data.userId;
    const cookie = cookieOf(response);
    const redisData = (await readSession(sessionIdOf(cookie)))!;
    const session = await db.manager.findOneByOrFail(UserRefreshSession, {
      userId: id,
    });
    if (mode === 'expired-session') {
      redisData.auth!.expiresAt = 0;
      await writeSession(sessionIdOf(cookie), redisData);
    } else if (mode === 'missing-session')
      await db.manager.delete(UserRefreshSession, id);
    else if (mode === 'token-mismatch')
      await db.manager.update(User, id, { refreshToken: null });
    else {
      const token =
        mode === 'invalid-signature'
          ? 'invalid-refresh-token'
          : await app.get(JwtService).signAsync(
              {
                userId: mode === 'wrong-user' ? id + 1 : id,
                type: mode === 'wrong-type' ? 'access' : 'refresh',
              },
              {
                secret: process.env.JWT_SECRET,
                issuer: 'member-platform',
                audience: 'member-platform',
                expiresIn: mode === 'expired-jwt' ? -1 : '30d',
              },
            );
      redisData.auth!.refreshToken = token;
      await writeSession(sessionIdOf(cookie), redisData);
      await db.manager.update(User, id, { refreshToken: token });
      await db.manager.update(UserRefreshSession, id, {
        refreshToken: token,
        expiresAt: session.expiresAt,
      });
    }
    await me(cookieOf(response)).expect(401);
  });

  it('profile changes preserve the access token and the Redis session', async () => {
    const response = await register();
    const { userId, accessToken, refreshToken } = response.body.data;
    const cookie = cookieOf(response);
    const id = sessionIdOf(cookie);
    const before = await readSession(id);
    const changed = await request(app.getHttpServer())
      .put('/api/users/' + userId)
      .set('Authorization', 'Bearer ' + accessToken)
      .send({ name: '수정', phone: '12345678' })
      .expect(200);
    expect(changed.headers['set-cookie']).toBeUndefined();
    const profile = (await users('/' + userId, accessToken).expect(200)).body
      .data;
    expect(profile).toMatchObject({ name: '수정', phone: '12345678' });
    expect(changed.body.data).toEqual(profile);
    expect(await readSession(id)).toEqual(before);
    expect((await me(cookie).expect(200)).body.data.refreshToken).toBe(
      refreshToken,
    );
  });

  it('logout clears the browser cookie and revokes the server session', async () => {
    const response = await register();
    const loggedOut = await request(app.getHttpServer())
      .put('/api/auth/logout')
      .set('Authorization', `Bearer ${response.body.data.accessToken}`)
      .send({ loginId: body.loginId, password })
      .expect(200);
    expect(
      (loggedOut.headers['set-cookie'] as unknown as string[])[0],
    ).toContain('member.sid=;');
    expect(await readSession(sessionIdOf(cookieOf(response)))).toBeFalsy();
    await me(cookieOf(response)).expect(401);
  });

  it('self deletion removes its Redis session and me cannot reuse the cookie', async () => {
    const response = await register();
    const cookie = cookieOf(response);
    await request(app.getHttpServer())
      .delete(`/api/users/${response.body.data.userId}`)
      .set('Authorization', 'Bearer ' + response.body.data.accessToken)
      .expect(200);
    expect(await readSession(sessionIdOf(cookie))).toBeFalsy();
    await me(cookie).expect(401);
  });

  it('soft-deleted users cannot use me even if an old refresh session remains', async () => {
    const response = await register();
    await db.manager.softDelete(User, response.body.data.userId);
    await me(cookieOf(response)).expect(401);
  });

  it('all authenticated MEMBERs can list users and view other users without credentials', async () => {
    const first = (await register()).body.data;
    const second = (await register('other@example.com')).body.data;
    const list = (await users('', first.accessToken).expect(200)).body.data;
    expect(list).toMatchObject({ total: 2, page: 1, limit: 20 });
    expect(list.items.map((item: { userId: number }) => item.userId)).toEqual([
      first.userId,
      second.userId,
    ]);
    const detail = (
      await users(`/${second.userId}`, first.accessToken).expect(200)
    ).body.data;
    expect(detail.userId).toBe(second.userId);
    for (const profile of [...list.items, detail])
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
    await request(app.getHttpServer())
      .put(`/api/users/${second.userId}`)
      .set('Authorization', `Bearer ${first.accessToken}`)
      .send({ name: '거부' })
      .expect(403)
      .expect({
        status: 403,
        data: null,
        error: { code: 'FORBIDDEN', message: '권한이 없습니다.' },
      });
    await request(app.getHttpServer())
      .delete(`/api/users/${second.userId}`)
      .set('Authorization', `Bearer ${first.accessToken}`)
      .expect(403)
      .expect({
        status: 403,
        data: null,
        error: { code: 'FORBIDDEN', message: '권한이 없습니다.' },
      });
  });

  it('paginates deterministically, excludes deleted users and returns detail 404', async () => {
    const first = (await register()).body.data;
    const second = (await register('second@example.com')).body.data;
    const third = (await register('third@example.com')).body.data;
    expect(
      (await users('?page=2&limit=1', first.accessToken).expect(200)).body.data,
    ).toMatchObject({
      items: [{ userId: second.userId }],
      total: 3,
      page: 2,
      limit: 1,
    });
    await db.manager.softDelete(User, third.userId);
    expect(
      (await users('', first.accessToken).expect(200)).body.data.total,
    ).toBe(2);
    await users(`/${third.userId}`, first.accessToken).expect(404);
    await users('/2147483647', first.accessToken).expect(404);
    expect(
      (await users('?page=5&limit=1', first.accessToken).expect(200)).body.data
        .items,
    ).toEqual([]);
  });

  it.each([
    '?page=0',
    '?page=-1',
    '?limit=101',
    '?limit=0',
    '?page=a',
    '?page=1.5',
    '?page=1&page=2',
    '?unknown=1',
    '/invalid',
    '/2147483648',
  ])('rejects invalid user query %s', async (path) => {
    const user = (await register()).body.data;
    const result = await users(path, user.accessToken).expect(400);
    expect(result.body.error.code).toBe('BAD_REQUEST');
  });

  it('requires valid accessToken for user reads, not just a browser cookie', async () => {
    const response = await register();
    for (const path of ['', '/' + response.body.data.userId]) {
      await users(path).expect(401);
      await users(path, 'invalid').expect(401);
      await users(path, response.body.data.refreshToken).expect(401);
      await users(path).set('Cookie', cookieOf(response)).expect(401);
    }
  });

  it.each(['ECONNREFUSED', '08006', '57P01', 'ETIMEDOUT'])(
    'maps database outages to a masked 503 (%s)',
    async (code) => {
      const spy = jest
        .spyOn(app.get(UserRepository), 'transaction')
        .mockRejectedValueOnce(
          Object.assign(new Error('private host'), { code }),
        );
      try {
        const response = await request(app.getHttpServer())
          .post('/api/auth/login')
          .send({ loginId: body.loginId, password })
          .expect(503);
        expect(response.body).toEqual({
          status: 503,
          data: null,
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: '인증 저장소에 연결할 수 없습니다.',
          },
        });
        expect(response.headers['cache-control']).toBe('no-store');
      } finally {
        spy.mockRestore();
      }
    },
  );

  it('preserves a 429 from the application in the common envelope', async () => {
    const spy = jest
      .spyOn(app.get(UserRepository), 'transaction')
      .mockRejectedValueOnce(
        new HttpException('요청 횟수를 초과했습니다.', 429),
      );
    try {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ loginId: body.loginId, password })
        .expect(429)
        .expect({
          status: 429,
          data: null,
          error: {
            code: 'TOO_MANY_REQUESTS',
            message: '요청 횟수를 초과했습니다.',
          },
        });
    } finally {
      spy.mockRestore();
    }
  });

  it('returns common 500 responses for me, list and detail storage failures', async () => {
    const response = await register();
    const repository = app.get(UserRepository);
    for (const operation of [
      () => me(cookieOf(response)),
      () => users('', response.body.data.accessToken),
      () =>
        users('/' + response.body.data.userId, response.body.data.accessToken),
    ]) {
      const spy = jest
        .spyOn(repository, 'transaction')
        .mockRejectedValueOnce(new Error('private storage error'));
      try {
        expect((await operation().expect(500)).body).toEqual({
          status: 500,
          data: null,
          error: {
            code: 'INTERNAL_SERVER_ERROR',
            message: '서버에서 오류가 발생했습니다.',
          },
        });
      } finally {
        spy.mockRestore();
      }
    }
  });

  it('old auth/user routes are absent', async () => {
    await request(app.getHttpServer())
      .post('/api/user/login')
      .send({ loginId: body.loginId, password })
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/users/register')
      .send(body)
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/user/register')
      .send(body)
      .expect(404);
  });
});
