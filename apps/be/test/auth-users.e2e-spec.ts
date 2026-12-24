import { VerificationPurpose } from '../src/verification/verification.types';
import { MailService } from '../src/mail/mail.service';
import { VerificationRepository } from '../src/verification/verification.repository';
import { testMailbox, verificationStub } from './helpers/verification';
import { AuthCryptoService } from '../src/auth/auth-crypto.service';
import { ConfigService } from '@nestjs/config';
import { randomBytes, randomUUID } from 'node:crypto';
import { SessionRedisService } from '../src/session/session-redis.service';
import { createSessionStoreStub } from './session-store.stub';
import { Test } from '@nestjs/testing';
import {
  ServiceUnavailableException,
  HttpException,
  type INestApplication,
} from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module';
import { User, UserStatus, UserRole } from '../src/user/user.entity';
import { UserRepository } from '../src/user/user.repository';
import { createTestDatabase } from './helpers/test-database';

process.env.LOG_LEVEL = 'silent';
const csrf = {
  Origin: 'http://127.0.0.1:5173',
};
const password = ' test password 유니코드 ';
const body = {
  loginId: 'auth@example.com',
  password,
  name: '인증 사용자',
  phone: '01012345678',
  role: 'MEMBER',
};

describe('Separated auth/users APIs and refresh sessions', () => {
  const mailbox = testMailbox();
  const verification = verificationStub();
  let app: INestApplication;
  let db: DataSource;
  let store: SessionRedisService;
  const stub = createSessionStoreStub();
  const keys = new Set<string>();
  async function cleanSessions() {
    stub.resetRates();
    if (keys.size) {
      await store.client.del([...keys]);
      keys.clear();
    }
    for (const { userId } of await db.manager.find(User, {
      withDeleted: true,
    })) {
      if (store.client) {
        const records = app.get(VerificationRepository);
        const pending = await records.current(
          userId,
          VerificationPurpose.ACCOUNT_ACTIVATION,
        );
        if (pending) await records.remove(pending);
      }
      await store.clearLoginFailures(userId);
      const current = await store.read(userId);
      if (current) await store.revoke(userId, current.sessionHash);
    }
  }
  beforeAll(async () => {
    db = await createTestDatabase().initialize();
    await db.runMigrations();
    const builder = Test.createTestingModule({ imports: [AppModule] });
    if (!process.env.AUTH_TEST_REDIS_URL)
      builder.overrideProvider(SessionRedisService).useValue(stub);
    else
      builder.overrideProvider(SessionRedisService).useValue(
        new SessionRedisService(
          new ConfigService({
            NODE_ENV: 'test-' + randomUUID(),
            REDIS_URL: process.env.AUTH_TEST_REDIS_URL,
            SESSION_SECRET: process.env.SESSION_SECRET,
          }),
        ),
      );
    builder.overrideProvider(MailService).useValue(mailbox.mail);
    if (!process.env.AUTH_TEST_REDIS_URL)
      builder.overrideProvider(VerificationRepository).useValue(verification);
    const module = await builder
      .overrideProvider(DataSource)
      .useValue(db)
      .compile();
    app = module.createNestApplication();
    await app.init();
    store = app.get(SessionRedisService);
    if (store.client) {
      const consume = store.consume.bind(store);
      store.consume = (key, ...args) => {
        keys.add(store.ratePrefix + key);
        return consume(key, ...args);
      };
    }
  }, 30000);
  beforeEach(async () => {
    verification.records.clear();
    mailbox.codes.clear();
    mailbox.notices.length = 0;
    await cleanSessions();
    await db.query('TRUNCATE users RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    if (app) {
      await cleanSessions();
      await app.close();
    } else if (db?.isInitialized) await db.destroy();
  });
  const register = (loginId = body.loginId, expected = 200) =>
    mailbox.registerAndActivate(app, csrf, { ...body, loginId }, expected);
  const cookieOf = (response: { headers: Record<string, unknown> }) => {
    const value = (response.headers['set-cookie'] as string[])[0].split(';')[0];
    return value;
  };
  const me = (token?: string) => {
    const req = request(app.getHttpServer()).get('/api/auth/me');
    return token ? req.auth(token, { type: 'bearer' }) : req;
  };
  const refresh = (cookie: string) =>
    request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set(csrf)
      .set('Cookie', cookie);
  const logout = (cookie: string) =>
    request(app.getHttpServer())
      .put('/api/auth/logout')
      .set(csrf)
      .set('Cookie', cookie);
  const users = (path: string, token?: string) => {
    const req = request(app.getHttpServer()).get('/api/users' + path);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('logs in with Origin and JSON only, refreshes its cookie and logs out', async () => {
    await register();
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set(csrf)
      .send({ loginId: body.loginId, password })
      .expect(200);
    expect(login.body.data.result).toBe('AUTHENTICATED');
    const cookie = cookieOf(login);
    await refresh(cookie).expect(200);
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set(csrf)
      .expect(401);
    await logout(cookie).expect(200);
    await request(app.getHttpServer())
      .put('/api/auth/logout')
      .set(csrf)
      .expect(200);
  });

  describe('Dashboard authorization and query contracts', () => {
    const paths = [
      'summary',
      'user-status',
      'registrations',
      'recent-users',
      'recent-logins',
    ];
    const get = (path: string, token?: string) => {
      const req = request(app.getHttpServer()).get('/api/dashboard/' + path);
      return token ? req.auth(token, { type: 'bearer' }) : req;
    };

    it.each(paths)(
      'checks the session and current DB permissions on %s',
      async (path) => {
        const registered = await register();
        const { userId, accessToken } = registered.body.data;
        const denied = async (status: number, code: string, token?: string) => {
          const result = await get(path, token)
            .expect(status)
            .expect('Cache-Control', 'no-store');
          expect(result.body).toEqual({
            status,
            data: null,
            error: { code, message: expect.any(String) },
          });
        };
        await denied(401, 'UNAUTHORIZED');
        await denied(401, 'UNAUTHORIZED', 'invalid');
        await get(path, accessToken)
          .expect(200)
          .expect('Cache-Control', 'no-store');
        await db.manager.update(User, userId, { role: UserRole.ADMIN });
        const jwt = app.get(JwtService);
        const expired = jwt.sign(
          { ...jwt.decode<Record<string, unknown>>(accessToken), exp: 1 },
          { secret: process.env.JWT_SECRET },
        );
        await denied(401, 'UNAUTHORIZED', expired);
        const result = await get(path, accessToken)
          .expect(200)
          .expect('Cache-Control', 'no-store');
        expect(result.body).toEqual({
          status: 200,
          error: null,
          data: expect.any(Object),
        });
        const read = jest
          .spyOn(store, 'read')
          .mockRejectedValueOnce(new ServiceUnavailableException());
        try {
          await denied(503, 'SERVICE_UNAVAILABLE', accessToken);
        } finally {
          read.mockRestore();
        }
        await db.manager.update(User, userId, { role: UserRole.MEMBER });
        await get(path, accessToken).expect(200);
        await db.manager.update(User, userId, { status: UserStatus.CREATED });
        await denied(401, 'UNAUTHORIZED', accessToken);
        await db.manager.update(User, userId, {
          role: UserRole.ADMIN,
          status: UserStatus.PAUSED,
        });
        await denied(401, 'UNAUTHORIZED', accessToken);
        await db.manager.update(User, userId, { status: UserStatus.ACTIVE });
        await db.manager.softDelete(User, userId);
        await denied(401, 'UNAUTHORIZED', accessToken);
        await db.manager.restore(User, userId);
        await get(path, accessToken).expect(200);
        await logout(cookieOf(registered)).expect(200);
        await denied(401, 'UNAUTHORIZED', accessToken);
      },
    );

    it('validates days and limits and exposes only the selected fields', async () => {
      const { userId, accessToken } = (await register()).body.data;
      await db.manager.update(User, userId, { role: UserRole.ADMIN });
      await db.query(`INSERT INTO users (login_id,name,phone,password,role,status,last_login_at)
        SELECT n || '@example.org','회원','123','unused','MEMBER','ACTIVE',now() FROM generate_series(1,21) n`);
      const invalid = async (path: string) => {
        const result = await get(path, accessToken).expect(400);
        expect(result.body).toMatchObject({
          status: 400,
          data: null,
          error: { code: 'BAD_REQUEST' },
        });
      };
      await invalid('summary?days=7');
      await invalid('user-status?limit=1');
      for (const days of [undefined, 7, 14, 30, 90]) {
        const { body } = await get(
          days ? 'registrations?days=' + days : 'registrations',
          accessToken,
        ).expect(200);
        expect(body.data.days).toBe(days ?? 7);
        expect(body.data.items).toHaveLength(days ?? 7);
      }
      for (const value of [
        '',
        '0',
        '-1',
        '7.1',
        '7e0',
        '07',
        '8',
        '7&days=7',
        'abc',
      ])
        await invalid('registrations?days=' + value);
      for (const path of ['recent-users', 'recent-logins']) {
        for (const value of [
          '',
          '0',
          '-1',
          '1.5',
          '01',
          '21',
          '5&limit=5',
          'abc',
        ])
          await invalid(path + '?limit=' + value);
        for (const limit of [undefined, 1, 20]) {
          const { body } = await get(
            limit ? path + '?limit=' + limit : path,
            accessToken,
          ).expect(200);
          expect(body.data.items).toHaveLength(limit ?? 5);
          const field = path === 'recent-users' ? 'createdAt' : 'lastLoginAt';
          for (const item of body.data.items) {
            expect(Object.keys(item).sort()).toEqual(
              ['userId', 'loginId', 'name', 'role', 'status', field].sort(),
            );
            expect(new Date(item[field]).toISOString()).toBe(item[field]);
          }
        }
      }
    });
  });

  it('sets a signed cookie with a 30-day deadline and a read-only Bearer me', async () => {
    const r = await register();
    const cookie = cookieOf(r);
    const header = r.headers['set-cookie'][0];
    expect(header.includes('Domain=')).toBe(false);
    expect(header.startsWith('member.sid=s%3A')).toBe(true);
    for (const attr of ['HttpOnly', 'SameSite=Lax', 'Path=/'])
      expect(header.includes(attr)).toBe(true);
    const {
      accessToken,
      accessTokenExpiresAt,
      result: outcome,
      ...profile
    } = r.body.data;
    expect(outcome).toBe('AUTHENTICATED');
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
    const session = await store.read(profile.userId);
    const claims = app.get(JwtService).decode(accessToken);
    expect(claims.sessionHash).toBe(session?.sessionHash);
    expect(Date.parse(accessTokenExpiresAt)).toBe(claims.exp * 1000);
    const id = decodeURIComponent(cookie).split('.')[2];
    expect(JSON.stringify([claims, r.body, session]).includes(id)).toBe(false);
    const expiry = Date.parse(header.split('Expires=')[1].split(';')[0]);
    expect(expiry).toBe(session?.expiresAt);
    expect(Math.abs(expiry - Date.now() - 2592000000)).toBeLessThan(5000);
    await me().set('Cookie', cookie).expect(401);
    await me('wrong').set('Cookie', cookie).expect(401);
    await refresh(cookie + 'x').expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set(csrf)
      .auth(accessToken, { type: 'bearer' })
      .expect(401);
    const result = await me(accessToken).expect(200);
    expect(result.body.data).toEqual(profile);
    expect(result.headers['set-cookie']).toBeUndefined();
    await users('', accessToken).expect(200);
    expect(await store.read(profile.userId)).toEqual(session);
  });

  it('keeps old and concurrent access tokens valid without rotating the session', async () => {
    const r = await register();
    const cookie = cookieOf(r);
    const { accessToken, userId } = r.body.data;
    const session = await store.read(userId);
    const responses = await Promise.all([
      refresh(cookie).expect(200),
      refresh(cookie).expect(200),
    ]);
    const tokens = [accessToken];
    for (const res of responses) {
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(Object.keys(res.body.data).sort()).toEqual([
        'accessToken',
        'accessTokenExpiresAt',
      ]);
      tokens.push(res.body.data.accessToken);
    }
    expect(new Set(tokens).size).toBe(3);
    for (const token of tokens) await me(token).expect(200);
    expect(await store.read(userId)).toEqual(session);
  });

  it('rejects expired access but accepts cookie refresh and idempotent logout', async () => {
    const r = await register();
    const cookie = cookieOf(r);
    const { accessToken } = r.body.data;
    const jwt = app.get(JwtService);
    const expired = jwt.sign(
      { ...jwt.decode<Record<string, unknown>>(accessToken), exp: 1 },
      { secret: process.env.JWT_SECRET },
    );
    await me(expired).expect(401);
    const renewed = await refresh(cookie).expect(200);
    const result = await logout(cookie)
      .auth(expired, { type: 'bearer' })
      .expect(200);
    expect(result.headers['set-cookie'][0]).toMatch(/^member.sid=;/);
    for (const attr of [
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      'Expires=Thu, 01 Jan 1970',
    ])
      expect(result.headers['set-cookie'][0].includes(attr)).toBe(true);
    await logout(cookie).expect(200);
    await me(accessToken).expect(401);
    await me(renewed.body.data.accessToken).expect(401);
    await refresh(cookie).expect(401);
  });

  it('replaces the session and ignores delayed logout from a previous login', async () => {
    const r = await register();
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set(csrf)
      .send({ loginId: body.loginId, password })
      .expect(200);
    expect(cookieOf(login) === cookieOf(r)).toBe(false);
    await me(r.body.data.accessToken).expect(401);
    await refresh(cookieOf(r)).expect(401);
    const stale = await logout(cookieOf(r)).expect(200);
    expect(stale.headers['set-cookie']).toBeUndefined();
    await refresh(cookieOf(login)).expect(200);
    await me(login.body.data.accessToken).expect(200);
  });

  it('keeps the new password login when an older login reaches Redis late', async () => {
    await register();
    const nextPassword = 'changed password during login';
    const replace = store.replace.bind(store);
    let latest!: request.Response;
    const delayed = jest
      .spyOn(store, 'replace')
      .mockImplementationOnce(async (...args) => {
        await mailbox.changePassword(app, csrf, body.loginId, nextPassword);
        latest = await request(app.getHttpServer())
          .post('/api/auth/login')
          .set(csrf)
          .send({ loginId: body.loginId, password: nextPassword })
          .expect(200);
        return replace(...args);
      });
    try {
      const stale = await request(app.getHttpServer())
        .post('/api/auth/login')
        .set(csrf)
        .send({ loginId: body.loginId, password })
        .expect(401);
      expect(stale.headers['set-cookie']).toBeUndefined();
      await me(latest.body.data.accessToken).expect(200);
      await refresh(cookieOf(latest)).expect(200);
    } finally {
      delayed.mockRestore();
    }
  });

  it('keeps the newer cookie in one browser when login responses finish in reverse order', async () => {
    await register();
    const browser = request.agent(app.getHttpServer());
    const login = () =>
      browser
        .post('/api/auth/login')
        .set(csrf)
        .send({ loginId: body.loginId, password });
    const crypto = app.get(AuthCryptoService);
    const issue = crypto.issue.bind(crypto);
    let latest!: request.Response;
    const delayed = jest
      .spyOn(crypto, 'issue')
      .mockImplementationOnce(async (session) => {
        const tokens = await issue(session);
        latest = await login().expect(200);
        return tokens;
      });
    try {
      const stale = await login();
      const restored = await browser.post('/api/auth/refresh').set(csrf);
      expect([
        stale.status,
        Boolean(stale.headers['set-cookie']),
        restored.status,
      ]).toEqual([401, false, 200]);
      await me(latest.body.data.accessToken).expect(200);
      await me(restored.body.data.accessToken).expect(200);
    } finally {
      delayed.mockRestore();
    }
  });

  it('denies deleted users and expired records even if Redis still has data', async () => {
    const r = await register();
    const { userId, accessToken } = r.body.data;
    const current = await store.read(userId);
    const expired = { ...current!, expiresAt: Date.now() - 1 };
    const read = jest.spyOn(store, 'read').mockResolvedValue(expired);
    try {
      await refresh(cookieOf(r)).expect(401);
      await me(accessToken).expect(401);
    } finally {
      read.mockRestore();
    }
    await db.manager.softDelete(User, userId);
    await refresh(cookieOf(r)).expect(401);
    await me(accessToken).expect(401);
  });

  it('fails closed on read, save and delete outages, including post-commit failure', async () => {
    const r = await register();
    const { userId, accessToken } = r.body.data;
    const cookie = cookieOf(r);
    const outage = new HttpException('unavailable', 503);
    try {
      jest
        .spyOn(store, 'read')
        .mockRejectedValueOnce(outage)
        .mockRejectedValueOnce(outage);
      await me(accessToken).expect(503);
      await refresh(cookie).expect(503);
      jest.spyOn(store, 'replace').mockRejectedValueOnce(outage);
      const result = await register('failed@example.com', 503);
      expect(result.headers['set-cookie']).toBeUndefined();
      expect(await db.manager.count(User)).toBe(2);
      jest
        .spyOn(store, 'revoke')
        .mockRejectedValueOnce(outage)
        .mockRejectedValueOnce(outage);
      expect(
        (await logout(cookie).expect(503)).headers['set-cookie'],
      ).toBeUndefined();
      const before = await db.manager.findOneByOrFail(User, { userId });
      await mailbox.changePassword(
        app,
        csrf,
        body.loginId,
        'A changed password',
        503,
      );
      expect(
        (await db.manager.findOneByOrFail(User, { userId })).password ===
          before.password,
      ).toBe(false);
      expect(await store.read(userId)).not.toBeNull();
    } finally {
      jest.restoreAllMocks();
    }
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
        'status',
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
      .send({ reason: '탈퇴 권한 검증' })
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

  it('searches visible profiles before counting and paginating', async () => {
    const first = (await register()).body.data;
    const second = (await register('find+me@example.com')).body.data;
    const hidden = (await register('find-hidden@example.com')).body.data;
    const deleted = (await register('find-deleted@example.com')).body.data;
    await db.manager.softDelete(User, deleted.userId);
    await db.manager.update(User, first.userId, {
      name: 'Find_100% 회원',
      phone: '01099990000',
    });
    await db.manager.update(User, hidden.userId, {
      status: UserStatus.PAUSED,
      name: 'Find_100%',
      phone: '01099990000',
    });
    const search = async (term: string, page = 1) =>
      (
        await users(
          '?keyword=' + encodeURIComponent(term) + '&limit=1&page=' + page,
          first.accessToken,
        ).expect(200)
      ).body.data;
    for (const term of ['회원', '9999', '%', '_', '  FIND_  '])
      expect(await search(term)).toMatchObject({
        total: 1,
        items: [{ userId: first.userId }],
      });
    expect(await search('FIND+Me')).toMatchObject({
      total: 1,
      items: [{ userId: second.userId }],
    });
    expect(await search('find', 2)).toMatchObject({
      total: 2,
      items: [{ userId: second.userId }],
    });
    expect(await search('hidden')).toMatchObject({ total: 0, items: [] });
    expect(await search('  ')).toMatchObject({ total: 2 });
    await db.manager.update(User, first.userId, { role: UserRole.ADMIN });
    expect(await search('find', 3)).toMatchObject({
      total: 3,
      items: [{ userId: hidden.userId }],
    });
  });

  it.each([
    '?keyword=a&keyword=b',
    '?keyword=%00',
    '?keyword=' + 'a'.repeat(501),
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

      await users(path).set('Cookie', cookieOf(response)).expect(401);
    }
  });

  it.each(['ECONNREFUSED', '08006', '57P01', 'ETIMEDOUT'])(
    'maps database outages to a masked 503 (%s)',
    async (code) => {
      const spy = jest
        .spyOn(app.get(UserRepository), 'findCredentials')
        .mockRejectedValueOnce(
          Object.assign(new Error('private host'), { code }),
        );
      try {
        const response = await request(app.getHttpServer())
          .post('/api/auth/login')
          .set(csrf)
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
      .spyOn(app.get(UserRepository), 'findCredentials')
      .mockRejectedValueOnce(
        new HttpException('요청 횟수를 초과했습니다.', 429),
      );
    try {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .set(csrf)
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
      () => me(response.body.data.accessToken),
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

  const login = (loginId: string, password: string) =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .set(csrf)
      .send({ loginId, password });
  const count = (userId: number) => store.loginFailures(userId, 5, 'check');

  describe('operator admin API', () => {
    const path = '/api/ops/admins';
    const key = randomBytes(32).toString('hex');
    const authorization = 'ApiKey ' + key;
    const admin = {
      loginId: ' Admin+1@Example.com ',
      password,
      name: body.name,
      phone: body.phone,
    };
    const post = () => request(app.getHttpServer()).post(path);
    const create = (data: object = admin) =>
      post().set('Authorization', authorization).send(data);
    const promote = (id: number) =>
      request(app.getHttpServer())
        .put(path + '/' + id)
        .set('Authorization', authorization);
    const policy = () =>
      app.get(ConfigService).getOrThrow<{ key?: string }>('opsPolicy');
    beforeEach(() => {
      policy().key = key;
    });
    afterEach(() => {
      delete policy().key;
    });

    it('hides disabled endpoints and only accepts the dedicated Authorization scheme', async () => {
      const missing = await request(app.getHttpServer())
        .get('/api/ops/invalid')
        .query({ opsApiKey: key })
        .expect(404);
      expect(JSON.stringify(missing.body).includes(key)).toBe(false);
      delete policy().key;
      await create()
        .expect(404)
        .expect((r) => expect(r.body.error.code).toBe('NOT_FOUND'));
      await promote(1).expect(404);
      policy().key = key;
      const member = (await register()).body.data;
      await post()
        .query({ opsApiKey: key })
        .send({ ...admin, apiKey: key })
        .expect(401);
      for (const value of [
        'ApiKey ' + randomBytes(32).toString('hex'),
        'Bearer ' + member.accessToken,
        'ApiKey ' + member.accessToken,
        'Bearer ' + key,
      ]) {
        const r = await post()
          .set('Authorization', value)
          .send(admin)
          .expect(401);
        expect(r.body.error.code).toBe('UNAUTHORIZED');
        expect(JSON.stringify(r.body).includes(key)).toBe(false);
      }
      await users('').set('Authorization', authorization).expect(401);
      await me(key).expect(401);
    });

    it('counts even rejected requests across both routes separately from login and fails closed', async () => {
      const spy = jest
        .spyOn(store, 'consume')
        .mockRejectedValueOnce(new ServiceUnavailableException());
      try {
        await create().expect(503);
      } finally {
        spy.mockRestore();
      }
      for (let i = 0; i < 30; i++) await post().expect(401);
      const r = await promote(1).expect(429);
      expect(r.body.error.code).toBe('TOO_MANY_REQUESTS');
      expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
      await login(body.loginId, password).expect(401);
    });

    it('creates multiple active admins without verification or session and permits normal admin login', async () => {
      for (const patch of [
        { role: 'ADMIN' },
        { role: 'MEMBER' },
        { status: 'ACTIVE' },
        { phone: 'x' },
        { password: 'short' },
        { loginId: 'invalid' },
      ])
        await create({ ...admin, ...patch }).expect(400);
      const r = await create().expect(200);
      const { userId, loginId } = r.body.data;
      expect(r.body.data).toMatchObject({
        loginId: 'admin+1@example.com',
        role: 'ADMIN',
        status: 'ACTIVE',
      });
      expect(Object.keys(r.body.data).sort()).toEqual([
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
      expect(r.headers['set-cookie']).toBeUndefined();
      expect(await store.read(userId)).toBeNull();
      expect(
        await app
          .get(VerificationRepository)
          .current(userId, VerificationPurpose.ACCOUNT_ACTIVATION),
      ).toBeNull();
      expect(mailbox.codes.size).toBe(0);
      const row = await db.manager.findOneByOrFail(User, { userId });
      expect(row.password.startsWith('$argon2id$')).toBe(true);
      expect(row.passwordChangedAt).toBeInstanceOf(Date);
      expect(row.lastLoginAt).toBeNull();
      await create({ ...admin, loginId, name: 'overwrite' }).expect(409);
      expect(await db.manager.findOneByOrFail(User, { userId })).toEqual(row);
      await create({ ...admin, loginId: 'second@example.com' }).expect(200);
      const actor = (await login(loginId, password).expect(200)).body.data;
      expect(actor.role).toBe('ADMIN');
      const member = (await register()).body.data;
      await request(app.getHttpServer())
        .put('/api/users/' + member.userId)
        .auth(actor.accessToken, { type: 'bearer' })
        .send({ role: 'ADMIN' })
        .expect(200);
    });

    it('rejects invalid promotion targets and creates a fresh admin for a withdrawn email', async () => {
      await promote(0).expect(400);
      await promote(1).send({ role: 'ADMIN' }).expect(400);
      await promote(1).expect(404);
      const { userId } = (await register()).body.data;
      for (const status of [UserStatus.CREATED, UserStatus.PAUSED]) {
        await db.manager.update(User, { userId }, { status });
        const r = await promote(userId).expect(409);
        expect(r.body.error.code).toBe('INVALID_ADMIN_TARGET');
        expect((await db.manager.findOneByOrFail(User, { userId })).role).toBe(
          'MEMBER',
        );
      }
      await db.manager.softDelete(User, { userId });
      await promote(userId).expect(404);
      const replacement = await create({
        ...admin,
        loginId: body.loginId,
      }).expect(200);
      expect(replacement.body.data.userId).not.toBe(userId);
      expect(replacement.body.data.role).toBe('ADMIN');
      expect(await db.manager.count(User, { withDeleted: true })).toBe(2);
    });

    it('rolls back a failed revocation and safely retries without touching other sessions', async () => {
      const first = await register();
      const { userId, accessToken } = first.body.data;
      const other = (await register('other@example.com')).body.data;
      const before = await db.manager.findOneByOrFail(User, { userId });
      const previous = await store.read(userId);
      const spy = jest
        .spyOn(store, 'revoke')
        .mockRejectedValueOnce(new ServiceUnavailableException());
      try {
        const failed = await promote(userId).expect(503);
        expect(failed.body.error.code).toBe('SERVICE_UNAVAILABLE');
        expect(failed.body.data).toBeNull();
        expect(await db.manager.findOneByOrFail(User, { userId })).toEqual(
          before,
        );
        expect(await store.read(userId)).toEqual(previous);
        await me(accessToken).expect(200);
        await refresh(cookieOf(first)).expect(200);
        await promote(userId).expect(200);
        await me(accessToken).expect(401);
        await refresh(cookieOf(first)).expect(401);
        await me(other.accessToken).expect(200);
      } finally {
        spy.mockRestore();
      }
    });

    it('rejects a delayed pre-promotion login and serializes simultaneous promotions', async () => {
      const first = await register();
      const { userId } = first.body.data;
      const replace = store.replace.bind(store);
      let entered!: () => void;
      let resume!: () => void;
      const waiting = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const gate = new Promise<void>((resolve) => {
        resume = resolve;
      });
      const spy = jest
        .spyOn(store, 'replace')
        .mockImplementationOnce(async (...args) => {
          entered();
          await gate;
          return replace(...args);
        });
      const pending = login(body.loginId, password).then((r) => r);
      try {
        await waiting;
        await Promise.all([
          promote(userId).expect(200),
          promote(userId).expect(200),
        ]);
        resume();
        const delayed = await pending;
        expect(delayed.status).toBe(401);
        expect(delayed.headers['set-cookie']).toBeUndefined();
        expect(await store.read(userId)).toBeNull();
        const fresh = await login(body.loginId, password).expect(200);
        expect(fresh.body.data.role).toBe('ADMIN');
        await promote(userId).expect(200);
        await me(fresh.body.data.accessToken).expect(200);
        await refresh(cookieOf(fresh)).expect(200);
      } finally {
        resume();
        await pending;
        spy.mockRestore();
      }
    });

    it('changes only role, revokes only the old target session and leaves repeated promotions untouched', async () => {
      const first = await register();
      const { userId, accessToken } = first.body.data;
      const other = (await register('other@example.com')).body.data;
      await login(body.loginId, 'wrong').expect(401);
      const row = () => db.manager.findOneByOrFail(User, { userId });
      const before = await row();
      const r = await promote(userId).expect(200);
      expect(r.headers['set-cookie']).toBeUndefined();
      expect(r.body.data).not.toHaveProperty('accessToken');
      expect(await row()).toEqual({
        ...before,
        role: 'ADMIN',
        updatedAt: expect.any(Date),
      });
      expect(await count(userId)).toBe(1);
      expect(await store.read(userId)).toBeNull();
      await me(accessToken).expect(401);
      await refresh(cookieOf(first)).expect(401);
      await me(other.accessToken).expect(200);
      const actor = (await login(body.loginId, password).expect(200)).body.data;
      expect(actor.role).toBe('ADMIN');
      const current = await row();
      await promote(userId).expect(200);
      expect(await row()).toEqual(current);
      await me(actor.accessToken).expect(200);
    });
  });
  it('counts concurrent mismatches exactly once up to the lock and leaves the current session intact', async () => {
    const active = await register();
    const responses = await Promise.all(
      Array.from({ length: 7 }, () => login(body.loginId, 'wrong')),
    );
    expect(responses.filter((r) => r.status === 401)).toHaveLength(4);
    expect(
      responses.filter((r) => r.body.error.code === 'PASSWORD_LOCKED'),
    ).toHaveLength(3);
    expect(await count(1)).toBe(5);
    const spy = jest.spyOn(app.get(AuthCryptoService), 'matches');
    try {
      for (const id of [body.loginId, body.loginId.toUpperCase()]) {
        const locked = await login(id, password).expect(403);
        expect(locked.headers['set-cookie']).toBeUndefined();
        expect(locked.body).toEqual({
          status: 403,
          data: null,
          error: {
            code: 'PASSWORD_LOCKED',
            message:
              '비밀번호를 5회 연속 잘못 입력하여 로그인이 제한되었습니다. 비밀번호를 재설정해 주세요.',
          },
        });
      }
      for (let i = 0; i < 7; i++)
        await login('absent@example.com', 'wrong').expect(401);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
    await me(active.body.data.accessToken).expect(200);
    await refresh(cookieOf(active)).expect(200);
    await logout(cookieOf(active)).expect(200);
    expect(await count(1)).toBe(5);
  });

  it('checks the lock again at session replacement when a fifth mismatch overtakes a correct login', async () => {
    const original = await register();
    for (let i = 0; i < 4; i++) await login(body.loginId, 'wrong').expect(401);
    const replace = store.replace.bind(store);
    const spy = jest
      .spyOn(store, 'replace')
      .mockImplementationOnce(async (...args) => {
        await login(body.loginId, 'wrong').expect(403);
        return replace(...args);
      });
    try {
      const late = await login(body.loginId, password).expect(403);
      expect(late.body.error.code).toBe('PASSWORD_LOCKED');
      expect(late.headers['set-cookie']).toBeUndefined();
      expect(await count(1)).toBe(5);
      await me(original.body.data.accessToken).expect(200);
    } finally {
      spy.mockRestore();
    }
  });

  it('preserves a new mismatch when the correct login wins the session swap first', async () => {
    await register();
    for (let i = 0; i < 4; i++) await login(body.loginId, 'wrong').expect(401);
    const replace = store.replace.bind(store);
    const spy = jest
      .spyOn(store, 'replace')
      .mockImplementationOnce(async (...args) => {
        const result = await replace(...args);
        await login(body.loginId, 'wrong').expect(401);
        return result;
      });
    try {
      const active = await login(body.loginId, password).expect(200);
      expect(await count(1)).toBe(1);
      await me(active.body.data.accessToken).expect(200);
    } finally {
      spy.mockRestore();
    }
  });

  it('does not count an unsupported stored password as a failed Argon2 check', async () => {
    await register();
    await db.manager.update(User, 1, { password: 'legacy' });
    await login(body.loginId, 'wrong').expect(401);
    expect(await count(1)).toBe(0);
  });

  it('does not count malformed, blocked, stale or failed verification requests', async () => {
    await register();
    await login(body.loginId, '').expect(400);
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .set(csrf)
      .send({ loginId: body.loginId })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ loginId: body.loginId, password: 'wrong' })
      .expect(403);
    expect(await count(1)).toBe(0);
    await login(body.loginId, 'wrong').expect(401);
    const crypto = app.get(AuthCryptoService);
    const users = app.get(UserRepository);
    try {
      jest
        .spyOn(crypto, 'matches')
        .mockRejectedValueOnce(new Error('verification failed'));
      await login(body.loginId, 'wrong').expect(500);
      jest
        .spyOn(users, 'findCredentials')
        .mockRejectedValueOnce(
          Object.assign(new Error(), { code: 'ECONNREFUSED' }),
        );
      await login(body.loginId, 'wrong').expect(503);
      const apply = store.loginFailures.bind(store);
      jest
        .spyOn(store, 'loginFailures')
        .mockImplementationOnce(apply)
        .mockRejectedValueOnce(new ServiceUnavailableException());
      await login(body.loginId, 'wrong').expect(503);
      expect(await count(1)).toBe(1);
      jest.spyOn(crypto, 'matches').mockImplementationOnce(async () => {
        await mailbox.changePassword(
          app,
          csrf,
          body.loginId,
          'changed before mismatch',
        );
        return false;
      });
      await login(body.loginId, 'wrong').expect(401);
      expect(await count(1)).toBe(0);
    } finally {
      jest.restoreAllMocks();
    }
  });

  it('rejects direct password edits by members and administrators, including mixed payloads', async () => {
    const first = (await register()).body.data;
    const admin = (await register('other@example.com')).body.data;
    await db.manager.update(User, admin.userId, { role: UserRole.ADMIN });
    const before = await db.manager.findOneByOrFail(User, {
      userId: first.userId,
    });
    for (const actor of [first, admin]) {
      for (const input of [{ password }, { password, name: 'changed' }]) {
        await request(app.getHttpServer())
          .put('/api/users/' + first.userId)
          .auth(actor.accessToken, { type: 'bearer' })
          .send(input)
          .expect(400);
      }
    }
    expect(
      await db.manager.findOneByOrFail(User, { userId: first.userId }),
    ).toEqual(before);
    await me(first.accessToken).expect(200);
    expect(mailbox.notices).toHaveLength(0);
  });

  it('separates invalid refresh IPs, active sessions and Bearer reads', async () => {
    const first = await register();
    const second = await register('other@example.com');
    for (let i = 0; i < 30; i++)
      await refresh('member.sid=bad' + i).expect(401);
    await refresh('member.sid=bad').expect(429);
    for (let i = 0; i < 30; i++) await refresh(cookieOf(first)).expect(200);
    await refresh(cookieOf(first)).expect(429);
    await refresh(cookieOf(second)).expect(200);
    await me(first.body.data.accessToken).expect(200);
    await logout(cookieOf(first)).expect(200);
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
