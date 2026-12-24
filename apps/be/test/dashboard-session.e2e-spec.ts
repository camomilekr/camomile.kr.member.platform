import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  Logger,
  ServiceUnavailableException,
  type INestApplication,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, randomUUID } from 'node:crypto';
import timers from 'node:timers/promises';
import request from 'supertest';
import { DataSource, type EntityManager } from 'typeorm';
import { AppModule } from '../src/app.module';
import { AuthCryptoService } from '../src/auth/auth-crypto.service';
import { IdentityService } from '../src/auth/identity.service';
import { DashboardRepository } from '../src/dashboard/dashboard.repository';
import { DashboardService } from '../src/dashboard/dashboard.service';
import { MailService } from '../src/mail/mail.service';
import { SessionRedisService } from '../src/session/session-redis.service';
import { SessionService } from '../src/session/session.service';
import { User, UserRole, UserStatus } from '../src/user/user.entity';
import { UserRepository } from '../src/user/user.repository';
import { dashboardDatabase } from './helpers/dashboard-database';
import { createSessionStoreStub } from './session-store.stub';

process.env.LOG_LEVEL = 'silent';
const csrf = {
  Origin: 'http://127.0.0.1:5173',
};
const password = 'dashboard regression password';
const paths = [
  'summary',
  'user-status',
  'registrations',
  'recent-users',
  'recent-logins',
] as const;
function latch() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

describe('Dashboard original-session consistency G1-G7', () => {
  const database = dashboardDatabase(process.env);
  let db: DataSource;
  let app: INestApplication;
  let store: SessionRedisService;
  let repository: DashboardRepository;
  const stub = createSessionStoreStub();
  const reads: jest.SpyInstance[] = [];
  const withOps = process.env.PR15_WITH_OPS === '1';
  const opsKey = randomBytes(32).toString('hex');
  const get = (path: string, token: string) =>
    request(app.getHttpServer())
      .get('/api/dashboard/' + path)
      .auth(token, { type: 'bearer' });
  const login = (loginId: string) =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .set(csrf)
      .send({ loginId, password })
      .expect(200);
  const cookie = (r: { headers: Record<string, unknown> }) =>
    (r.headers['set-cookie'] as string[])[0].split(';')[0];
  const refresh = (r: { headers: Record<string, unknown> }) =>
    request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set(csrf)
      .set('Cookie', cookie(r));
  const promote = (id: number) =>
    request(app.getHttpServer())
      .put('/api/ops/admins/' + id)
      .set('Authorization', 'ApiKey ' + opsKey);
  async function seed(role = UserRole.ADMIN, loginId = 'admin@example.org') {
    const user = await db.manager.save(
      User,
      db.manager.create(User, {
        loginId,
        password: await app.get(AuthCryptoService).hash(password),
        name: '회귀 회원',
        phone: '01012345678',
        role,
        status: UserStatus.ACTIVE,
      }),
    );
    return { user, response: await login(loginId) };
  }
  async function denied(
    path: string,
    token: string,
    status: number,
    code: string,
  ) {
    reads.forEach((spy) => spy.mockClear());
    const r = await get(path, token).expect(status);
    expect(r.body).toEqual({
      status,
      data: null,
      error: { code, message: expect.any(String) },
    });
    reads.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    return r;
  }
  beforeAll(async () => {
    try {
      db = await database.start();
      const builder = Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(DataSource)
        .useValue(db)
        .overrideProvider(MailService)
        .useValue({ send: jest.fn().mockResolvedValue(undefined) });
      builder.overrideProvider(SessionRedisService).useValue(
        process.env.AUTH_TEST_REDIS_URL
          ? new SessionRedisService(
              new ConfigService({
                NODE_ENV: 'test-' + randomUUID(),
                REDIS_URL: process.env.AUTH_TEST_REDIS_URL,
                SESSION_SECRET: process.env.SESSION_SECRET,
              }),
            )
          : stub,
      );
      const module = await builder.compile();
      app = module.createNestApplication();
      await app.init();
      store = app.get(SessionRedisService);
      repository = app.get(DashboardRepository);
      for (const method of [
        'summary',
        'userStatus',
        'registrations',
        'recentUsers',
        'recentLogins',
      ] as const)
        reads.push(jest.spyOn(repository, method));
      if (withOps)
        app.get(ConfigService).getOrThrow<{ key?: string }>('opsPolicy').key =
          opsKey;
      database.activate();
    } catch {
      await database.failInitialization();
      throw new Error(
        `Dashboard test suite initialization failed at ${database.failureStage}; target details omitted`,
      );
    }
  }, 30000);
  async function clean() {
    let users: User[] = [];
    await database.cleanup(async (manager) => {
      users = await manager.find(User, {
        select: { userId: true },
        withDeleted: true,
      });
      await manager.query('TRUNCATE users RESTART IDENTITY');
    });
    if (!database.ready) return;
    for (const { userId } of users) {
      const session = await store.read(userId);
      if (session) await store.revoke(userId, session.sessionHash);
      await store.clearLoginFailures(userId);
    }
    if (store.client) {
      // 이 테스트가 만든 무작위 접두사의 키만 정리합니다. 공유 키는 건드리지 않습니다.
      const keys = await store.client.keys(store.ratePrefix + '*');
      if (keys.length) await store.client.del(keys);
    }
    stub.reset();
  }
  beforeEach(async () => {
    if (!database.ready)
      throw new Error('Dashboard test database is not ready');
    await clean();
    reads.forEach((spy) => spy.mockClear());
  });
  afterAll(async () => {
    try {
      await clean();
    } finally {
      try {
        if (app) await app.close();
      } finally {
        await database.close();
      }
    }
  });

  describe('Dashboard simulation', () => {
    let token: string;
    beforeEach(async () => {
      app.get(ConfigService).set('DEMO_MODE_ENABLED', true);
      token = (await seed()).response.body.data.accessToken;
    });
    afterEach(() => {
      app.get(ConfigService).set('DEMO_MODE_ENABLED', false);
    });

    it('ignores even invalid headers when disabled', async () => {
      app.get(ConfigService).set('DEMO_MODE_ENABLED', false);
      await get('summary', token)
        .set('X-Demo-Mode', 'error')
        .set('X-Demo-Delay', 'bad')
        .expect(200);
    });

    it('checks authentication before demo headers and permits MEMBER simulation', async () => {
      const member = await seed(UserRole.MEMBER, 'member@example.org');
      await request(app.getHttpServer())
        .get('/api/dashboard/summary')
        .set('X-Demo-Mode', 'error')
        .expect(401);
      await get('summary', member.response.body.data.accessToken)
        .set('X-Demo-Mode', 'bad')
        .expect(400);
      await get('summary', member.response.body.data.accessToken)
        .set('X-Demo-Mode', 'error')
        .expect(500);
      await request(app.getHttpServer())
        .get('/api/auth/me')
        .auth(token, { type: 'bearer' })
        .set('X-Demo-Mode', 'error')
        .expect(200);
    });

    it('simulates errors independently on all five routes and recovers without headers', async () => {
      for (const path of paths) {
        const r = await get(path, token)
          .set('X-Demo-Mode', 'error')
          .expect(500);
        expect(r.body).toEqual({
          status: 500,
          data: null,
          error: {
            code: 'INTERNAL_SERVER_ERROR',
            message: '서버에서 오류가 발생했습니다.',
          },
        });
      }
      reads.forEach((spy) => expect(spy).not.toHaveBeenCalled());
      await get('summary', token).expect(200);
    });

    it('rejects invalid modes and delays, including delays without a mode', async () => {
      for (const mode of ['', 'ERROR', 'invalid', 'delay, error'])
        await get('summary', token).set('X-Demo-Mode', mode).expect(400);
      for (const delay of [
        '',
        '99',
        '10001',
        '100.5',
        '-100',
        '1e3',
        '100ms',
        '100, 200',
      ])
        await get('summary', token)
          .set('X-Demo-Mode', 'delay')
          .set('X-Demo-Delay', delay)
          .expect(400);
      await get('summary', token).set('X-Demo-Delay', 'bad').expect(400);
      await get('summary', token)
        .set('X-Demo-Mode', 'error')
        .set('X-Demo-Delay', 'bad')
        .expect(400);
    });

    it.each([
      ['delay', undefined, 2000, 200],
      ['delay', '100', 100, 200],
      ['delay-error', '10000', 10000, 500],
    ] as const)(
      'waits for %s with delay %s without blocking other reads',
      async (mode, delay, ms, status) => {
        const started = latch();
        const finish = latch();
        const timer = jest
          .spyOn(timers, 'setTimeout')
          .mockImplementationOnce(() => {
            started.release();
            return finish.promise;
          });
        const pending = get('summary', token).set('X-Demo-Mode', mode);
        if (delay) pending.set('X-Demo-Delay', delay);
        let settled = false;
        const result = pending.then((response) => {
          settled = true;
          return response;
        });
        try {
          await Promise.race([started.promise, result]);
          expect(timer).toHaveBeenCalledWith(ms);
          await Promise.all(paths.map((path) => get(path, token).expect(200)));
          expect(settled).toBe(false);
          expect(reads[0]).toHaveBeenCalledTimes(1);
        } finally {
          finish.release();
          timer.mockRestore();
        }
        const response = await result;
        expect(response.status).toBe(status);
        if (status === 500)
          expect(response.body.error.code).toBe('INTERNAL_SERVER_ERROR');
        else expect(response.body.data.totalUsers).toBe(1);
        expect(reads[0]).toHaveBeenCalledTimes(status === 500 ? 1 : 2);
      },
    );
  });

  it.each(paths)('G1 ACTIVE ADMIN %s uses one account lookup', async (path) => {
    const { response } = await seed();
    const actor = jest.spyOn(repository, 'actor');
    const find = jest.spyOn(db.manager, 'findOne');
    try {
      const r = await get(path, response.body.data.accessToken).expect(200);
      expect(r.body).toEqual({
        status: 200,
        data: expect.any(Object),
        error: null,
      });
      expect(actor).toHaveBeenCalledTimes(1);
      expect(find).toHaveBeenCalledTimes(1);
    } finally {
      actor.mockRestore();
      find.mockRestore();
    }
  });
  it.each(paths)(
    'G2/G3/G7 permits ACTIVE MEMBER and rejects expired JWT and revoked session on %s',
    async (path) => {
      const { user, response } = await seed(UserRole.MEMBER);
      const token = response.body.data.accessToken as string;
      await get(path, token).expect(200).expect('Cache-Control', 'no-store');
      const jwt = app.get(JwtService);
      const expired = jwt.sign(
        { ...jwt.decode<Record<string, unknown>>(token), exp: 1 },
        { secret: process.env.JWT_SECRET },
      );
      await denied(path, expired, 401, 'UNAUTHORIZED');
      await app.get(SessionService).revoke(await store.read(user.userId));
      await denied(path, token, 401, 'UNAUTHORIZED');
    },
  );
  it.each(['promotion', 'replacement'] as const)(
    'G4/G5/G7 gates the request before DB lookup: %s',
    async (change) => {
      const { user, response } = await seed(
        change === 'promotion' ? UserRole.MEMBER : UserRole.ADMIN,
      );
      const authenticated = latch();
      const reached = latch();
      const resume = latch();
      const identity = app.get(IdentityService);
      const originalIdentity = identity.identity.bind(identity);
      const auth = jest
        .spyOn(identity, 'identity')
        .mockImplementationOnce(async (...args) => {
          const session = await originalIdentity(...args);
          authenticated.release();
          return session;
        });
      const originalActor = repository.actor.bind(repository);
      let observedRole: UserRole | undefined;
      const actor = jest
        .spyOn(repository, 'actor')
        .mockImplementationOnce(async (...args) => {
          await authenticated.promise;
          reached.release();
          await resume.promise;
          const row = await originalActor(...args);
          observedRole = row?.role;
          return row;
        });
      reads.forEach((spy) => spy.mockClear());
      const pending = get('summary', response.body.data.accessToken).then(
        (r) => r,
      );
      try {
        await reached.promise;
        if (change === 'promotion') {
          if (withOps) await promote(user.userId).expect(200);
          else
            await db.transaction(async (manager) => {
              const target = await manager.findOneOrFail(User, {
                where: { userId: user.userId },
                lock: { mode: 'pessimistic_write' },
              });
              await app
                .get(SessionService)
                .revoke(await store.read(target.userId));
              target.role = UserRole.ADMIN;
              await manager.save(target);
            });
          expect(
            (await db.manager.findOneByOrFail(User, { userId: user.userId }))
              .role,
          ).toBe(UserRole.ADMIN);
          expect(await store.read(user.userId)).toBeNull();
        }
        const fresh =
          change === 'replacement' ? await login(user.loginId) : undefined;
        const current = await store.read(user.userId);
        resume.release();
        const result = await pending;
        expect(observedRole).toBe(UserRole.ADMIN);
        expect(result.status).toBe(401);
        expect(result.body).toMatchObject({
          data: null,
          error: { code: 'UNAUTHORIZED' },
        });
        reads.forEach((spy) => expect(spy).not.toHaveBeenCalled());
        expect(await store.read(user.userId)).toEqual(current);
        const active = fresh ?? (await login(user.loginId));
        await get('summary', active.body.data.accessToken).expect(200);
        await refresh(active).expect(200);
      } finally {
        resume.release();
        await pending;
        auth.mockRestore();
        actor.mockRestore();
      }
    },
  );
  it.each([1, 2])('G6/G7 fails closed on Redis check %i', async (check) => {
    const { response } = await seed();
    const original = store.read.bind(store);
    let calls = 0;
    const read = jest
      .spyOn(store, 'read')
      .mockImplementation(async (...args) => {
        if (++calls === check) throw new ServiceUnavailableException();
        return original(...args);
      });
    try {
      await denied(
        'summary',
        response.body.data.accessToken,
        503,
        'SERVICE_UNAVAILABLE',
      );
      expect(calls).toBe(check);
    } finally {
      read.mockRestore();
    }
  });

  (withOps ? describe : describe.skip)(
    'isolated PR14 + PR15 acceptance',
    () => {
      it('15-01/02 registers both modules, creates ACTIVE ADMIN without auto-login', async () => {
        const r = await request(app.getHttpServer())
          .post('/api/ops/admins')
          .set('Authorization', 'ApiKey ' + opsKey)
          .send({
            loginId: 'created@example.org',
            password,
            name: '운영 생성',
            phone: '01012345678',
          })
          .expect(200);
        expect(r.body).toMatchObject({
          status: 200,
          error: null,
          data: { role: 'ADMIN', status: 'ACTIVE' },
        });
        expect(r.headers['set-cookie']).toBeUndefined();
        expect(r.body.data.accessToken).toBeUndefined();
        expect(await store.read(r.body.data.userId)).toBeNull();
        const active = await login('created@example.org');
        for (const path of paths) {
          await get(path, active.body.data.accessToken).expect(200);
          await denied(path, 'invalid', 401, 'UNAUTHORIZED');
        }
        const bad = await request(app.getHttpServer())
          .post('/api/ops/admins')
          .expect(401);
        expect(bad.body).toMatchObject({
          status: 401,
          data: null,
          error: { code: 'UNAUTHORIZED' },
        });
      });
      it('15-03 checks all five HTTP responses against fixed Seoul boundary and tied fixtures', async () => {
        const created = await request(app.getHttpServer())
          .post('/api/ops/admins')
          .set('Authorization', 'ApiKey ' + opsKey)
          .send({
            loginId: 'c@example.org',
            password,
            name: '관리자 C',
            phone: '01012345678',
          })
          .expect(200);
        const active = await login('c@example.org');
        await db.query(
          "UPDATE users SET created_at='2026-12-25 15:00Z',last_login_at='2026-12-31 15:00Z',updated_at=CURRENT_TIMESTAMP WHERE user_id=$1",
          [created.body.data.userId],
        );
        await db.query(`INSERT INTO users (login_id,name,phone,password,role,status,created_at,last_login_at,deleted_at)
          SELECT id || '@example.org','고정 회원','123','unused',role::user_role,status::user_status,
          created::timestamptz,login::timestamptz,CASE WHEN removed THEN now() END FROM (VALUES
          (2,'MEMBER','CREATED','2026-12-31 14:59:59.999Z',NULL,false),
          (3,'MEMBER','PAUSED','2026-12-31 15:00Z','2026-12-31 14:59:59.999Z',false),
          (4,'ADMIN','ACTIVE','2026-12-31 15:00Z','2026-12-31 15:00Z',false),
          (5,'ADMIN','ACTIVE','2026-12-31 15:00Z','2026-12-31 15:00Z',true)
          ) AS fixtures(id,role,status,created,login,removed)`);
        // 통계의 기준 시각만 고정합니다. HTTP·SQL·JWT·Redis 처리는 실제 구현을 사용합니다.
        const service = app.get(DashboardService);
        const now = new Date('2026-12-31T15:00Z');
        const summary = service.summary.bind(service);
        const registrations = service.registrations.bind(service);
        const s = jest
          .spyOn(service, 'summary')
          .mockImplementation(() => summary(now));
        const r = jest
          .spyOn(service, 'registrations')
          .mockImplementation((days) => registrations(days, now));
        try {
          expect(
            (await get('summary', active.body.data.accessToken).expect(200))
              .body.data,
          ).toEqual({
            totalUsers: 4,
            totalAdmins: 2,
            todayRegistrations: 2,
            yesterdayRegistrations: 1,
            monthlyRegistrations: 2,
            todayLoginUsers: 2,
          });
          expect(
            (await get('user-status', active.body.data.accessToken).expect(200))
              .body.data,
          ).toEqual({
            total: 4,
            items: [
              { status: 'CREATED', count: 1 },
              { status: 'ACTIVE', count: 2 },
              { status: 'PAUSED', count: 1 },
            ],
          });
          expect(
            (
              await get('registrations', active.body.data.accessToken).expect(
                200,
              )
            ).body.data,
          ).toEqual({
            days: 7,
            startDate: '2026-12-26',
            endDate: '2027-01-01',
            total: 4,
            items: [1, 0, 0, 0, 0, 1, 2].map((count, i) => ({
              date: new Date(Date.UTC(2026, 11, 26 + i))
                .toISOString()
                .slice(0, 10),
              count,
            })),
          });
          const recent = (
            await get('recent-users', active.body.data.accessToken).expect(200)
          ).body.data.items;
          const logins = (
            await get('recent-logins', active.body.data.accessToken).expect(200)
          ).body.data.items;
          expect(recent.map((u: User) => u.userId)).toEqual([4, 3, 2, 1]);
          expect(logins.map((u: User) => u.userId)).toEqual([4, 1, 3]);
          for (const row of recent)
            expect(Object.keys(row).sort()).toEqual([
              'createdAt',
              'loginId',
              'name',
              'role',
              'status',
              'userId',
            ]);
          for (const row of logins)
            expect(Object.keys(row).sort()).toEqual([
              'lastLoginAt',
              'loginId',
              'name',
              'role',
              'status',
              'userId',
            ]);
          expect(recent[0].createdAt).toBe(now.toISOString());
          expect(logins[0].lastLoginAt).toBe(now.toISOString());
        } finally {
          s.mockRestore();
          r.mockRestore();
        }
      });
      it('15-07 / 14-01/02 rolls back revocation failure and logs success only after committed retry', async () => {
        const a = await seed(UserRole.MEMBER, 'a@example.org');
        const b = await seed(UserRole.MEMBER, 'b@example.org');
        const users = app.get(UserRepository);
        const transaction = users.transaction;
        let committed = false;
        const loggedAfterCommit: boolean[] = [];
        users.transaction = async <T>(
          work: (manager: EntityManager) => Promise<T>,
        ) => {
          const result = (await transaction.call(users, work)) as T;
          committed = true;
          return result;
        };
        const log = jest
          .spyOn(Logger.prototype, 'log')
          .mockImplementation((event: unknown) => {
            if (
              typeof event === 'object' &&
              event !== null &&
              'action' in event &&
              event.action === 'promote-admin'
            )
              loggedAfterCommit.push(committed);
          });
        const revoke = jest
          .spyOn(store, 'revoke')
          .mockRejectedValueOnce(new ServiceUnavailableException());
        const successLogs = () =>
          log.mock.calls.filter(
            ([event]) =>
              typeof event === 'object' &&
              event !== null &&
              'action' in event &&
              event.action === 'promote-admin',
          );
        try {
          const failure = await promote(a.user.userId).expect(503);
          expect(failure.body).toMatchObject({
            data: null,
            error: { code: 'SERVICE_UNAVAILABLE' },
          });
          expect(
            (await db.manager.findOneByOrFail(User, { userId: a.user.userId }))
              .role,
          ).toBe(UserRole.MEMBER);
          expect(successLogs()).toHaveLength(0);
          await promote(a.user.userId).expect(200);
          expect(
            (await db.manager.findOneByOrFail(User, { userId: a.user.userId }))
              .role,
          ).toBe(UserRole.ADMIN);
          expect(successLogs()).toHaveLength(1);
          expect(loggedAfterCommit).toEqual([true]);
          for (const path of paths)
            await denied(
              path,
              a.response.body.data.accessToken,
              401,
              'UNAUTHORIZED',
            );
          await refresh(a.response).expect(401);
          await refresh(b.response).expect(200);
        } finally {
          users.transaction = transaction;
          revoke.mockRestore();
          log.mockRestore();
        }
      });
      it.each(['', '/999'])(
        '15-07 / 14-08 rejects a request paused before account lookup: users%s',
        async (suffix) => {
          const a = await seed(UserRole.MEMBER, 'a@example.org');
          const hidden = await seed(UserRole.MEMBER, 'hidden@example.org');
          await db.manager.update(User, hidden.user.userId, {
            status: UserStatus.CREATED,
          });
          const reached = latch();
          const resume = latch();
          const identity = app.get(IdentityService);
          const original = identity.identity.bind(identity);
          const spy = jest
            .spyOn(identity, 'identity')
            .mockImplementationOnce(async (...args) => {
              const session = await original(...args);
              reached.release();
              await resume.promise;
              return session;
            });
          const path = suffix
            ? '/api/users/' + hidden.user.userId
            : '/api/users';
          const pending = request(app.getHttpServer())
            .get(path)
            .auth(a.response.body.data.accessToken, { type: 'bearer' })
            .then((r) => r);
          try {
            await reached.promise;
            await promote(a.user.userId).expect(200);
            resume.release();
            const r = await pending;
            expect(r.status).toBe(401);
            expect(r.body).toMatchObject({
              data: null,
              error: { code: 'UNAUTHORIZED' },
            });
          } finally {
            resume.release();
            await pending;
            spy.mockRestore();
          }
        },
      );
      it('15-04/05 promotes A, denies all previous credentials and preserves B', async () => {
        const a = await seed(UserRole.MEMBER, 'a@example.org');
        const b = await seed(UserRole.MEMBER, 'b@example.org');
        for (const path of paths)
          await get(path, a.response.body.data.accessToken).expect(200);
        await promote(a.user.userId).expect(200);
        for (const path of paths)
          await denied(
            path,
            a.response.body.data.accessToken,
            401,
            'UNAUTHORIZED',
          );
        await refresh(a.response).expect(401);
        await request(app.getHttpServer())
          .get('/api/auth/me')
          .auth(b.response.body.data.accessToken, { type: 'bearer' })
          .expect(200);
        await refresh(b.response).expect(200);
        const fresh = await login(a.user.loginId);
        for (const path of paths)
          await get(path, fresh.body.data.accessToken).expect(200);
      });
      it.each(['A', 'C'])(
        '15-06 independent two-ADMIN initial state: demote %s',
        async (target) => {
          const a = await seed(UserRole.MEMBER, 'a@example.org');
          await promote(a.user.userId).expect(200);
          const created = await request(app.getHttpServer())
            .post('/api/ops/admins')
            .set('Authorization', 'ApiKey ' + opsKey)
            .send({
              loginId: 'c@example.org',
              password,
              name: '관리자 C',
              phone: '01012345678',
            })
            .expect(200);
          const activeA = await login(a.user.loginId);
          const activeC = await login('c@example.org');
          const victim = target === 'A' ? activeA : activeC;
          const other = target === 'A' ? activeC : activeA;
          expect(await db.manager.countBy(User, { role: UserRole.ADMIN })).toBe(
            2,
          );
          const userId =
            target === 'A' ? a.user.userId : created.body.data.userId;
          await request(app.getHttpServer())
            .put('/api/users/' + userId)
            .auth(other.body.data.accessToken, { type: 'bearer' })
            .send({ role: 'MEMBER' })
            .expect(200);
          for (const path of paths)
            await denied(
              path,
              victim.body.data.accessToken,
              401,
              'UNAUTHORIZED',
            );
          await refresh(victim).expect(401);
          const member = await login(
            target === 'A' ? a.user.loginId : 'c@example.org',
          );
          for (const path of paths)
            await get(path, member.body.data.accessToken).expect(200);
          await get('summary', other.body.data.accessToken).expect(200);
        },
      );
    },
  );
});
