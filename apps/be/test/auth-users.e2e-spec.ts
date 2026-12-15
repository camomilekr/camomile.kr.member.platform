import { SessionRedisService } from '../src/session/session-redis.service';
import { createSessionStoreStub } from './session-store.stub';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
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
const password = createHash('sha256').update('password').digest('hex');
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
  const register = (loginId = body.loginId) =>
    request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ ...body, loginId });
  const cookieOf = (response: { headers: Record<string, unknown> }) =>
    (response.headers['set-cookie'] as string[])[0].split(';')[0];
  const me = (cookie?: string) => {
    const req = request(app.getHttpServer()).get('/api/auth/me');
    return cookie ? req.set('Cookie', cookie) : req;
  };
  const users = (path: string, token?: string) => {
    const req = request(app.getHttpServer()).get('/api/users' + path);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('issues an opaque HttpOnly cookie, stores only its hash and returns me from the session', async () => {
    const response = await register().expect(200);
    const cookie = cookieOf(response);
    expect(cookie).toMatch(/^member_session=[a-f0-9]{64}$/);
    const setCookie = (
      response.headers['set-cookie'] as unknown as string[]
    )[0];
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/api/auth');
    const session = await db.manager.findOneByOrFail(UserRefreshSession, {
      userId: response.body.data.userId,
    });
    expect(session.sessionIdHash).toBe(
      createHash('sha256').update(cookie.split('=')[1]).digest('hex'),
    );
    expect(session.sessionIdHash).not.toBe(cookie.split('=')[1]);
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
    await me(cookieOf(response)).expect(200);
    await users('', expired).expect(401);
  });

  it.each([
    undefined,
    'member_session=invalid',
    'member_session=' + 'a'.repeat(64),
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

  it('login rotates the opaque cookie and invalidates previous browser sessions', async () => {
    const first = await register();
    const second = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ loginId: body.loginId, password })
      .expect(200);
    expect(cookieOf(second)).not.toBe(cookieOf(first));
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
    const session = await db.manager.findOneByOrFail(UserRefreshSession, {
      userId: id,
    });
    if (mode === 'expired-session')
      await db.manager.update(UserRefreshSession, id, {
        expiresAt: new Date(0),
      });
    else if (mode === 'missing-session')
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
      await db.manager.update(User, id, { refreshToken: token });
      await db.manager.update(UserRefreshSession, id, {
        refreshToken: token,
        expiresAt: session.expiresAt,
      });
    }
    await me(cookieOf(response)).expect(401);
  });

  it('profile/token updates keep the browser session bound to its newly rotated refreshToken', async () => {
    const response = await register();
    await request(app.getHttpServer())
      .put(`/api/users/${response.body.data.userId}`)
      .set('Authorization', `Bearer ${response.body.data.accessToken}`)
      .send({ name: '수정' })
      .expect(200);
    expect((await me(cookieOf(response)).expect(200)).body.data.name).toBe(
      '수정',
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
    ).toContain('member_session=;');
    await me(cookieOf(response)).expect(401);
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
    for (const profile of [...list.items, detail]) {
      expect(profile).not.toHaveProperty('password');
      expect(profile).not.toHaveProperty('accessToken');
      expect(profile).not.toHaveProperty('refreshToken');
    }
    await request(app.getHttpServer())
      .put(`/api/users/${second.userId}`)
      .set('Authorization', `Bearer ${first.accessToken}`)
      .send({ name: '거부' })
      .expect(401);
    await request(app.getHttpServer())
      .delete(`/api/users/${second.userId}`)
      .set('Authorization', `Bearer ${first.accessToken}`)
      .expect(401);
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
