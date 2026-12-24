/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS로 빌드한 Nest 앱과 실제 PostgreSQL로 검증합니다. */
/* 설정된 개발 PostgreSQL을 사용해 실제 HTTP 요청을 검증합니다.
 * 이 실행 전용 회원만 사용하고, 바꾼 메서드는 복원하며 생성한 회원은 정리합니다.
 * --keep-running을 지정하면 검증 후에도 Nest 서버를 실행 상태로 둡니다.
 */
require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdirSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { promisify } = require('node:util');
const execFile = promisify(require('node:child_process').execFile);
const {
  SessionRedisService,
} = require('../dist/session/session-redis.service');
const { NestFactory } = require('@nestjs/core');
const { DataSource } = require('typeorm');
const { JwtService } = require('@nestjs/jwt');
const { Logger, LoggerErrorInterceptor } = require('nestjs-pino');
const { AppModule } = require('../dist/app.module');
const { UserRepository } = require('../dist/user/user.repository');

const runId = `live-${Date.now()}-${randomUUID().slice(0, 8)}`;
const port = Number(process.env.LIVE_TEST_PORT || 3001);
const origin = `http://127.0.0.1:${port}`;
const emails = new Set();
const results = [];
const sessionCookies = new Map();
const oldPassword = 'live-test-password';
const newPassword = 'changed-live-test-password';
const messages = {
  login400: '로그인 정보가 잘못되었습니다.',
  login401: '로그인 정보가 잘못되었습니다.',
  bad: '입력한 정보가 잘못되었습니다.',
  unauthorized: '권한이 없습니다.',
  missing: '사용자가 존재하지 않습니다.',
  conflict: '이미 존재하는 회원입니다.',
  internal: '서버에서 오류가 발생했습니다.',
};
const codes = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  500: 'INTERNAL_SERVER_ERROR',
};
function assertProfile(value) {
  assert.deepEqual(Object.keys(value).sort(), [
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
// 검사 실패 메시지에는 쿠키·토큰·비밀번호 해시가 섞일 수 있습니다.
// 콘솔과 보고서에는 미리 정한 오류 분류만 남깁니다.
function failure(error) {
  return error instanceof assert.AssertionError
    ? 'Assertion failed (details redacted)'
    : 'Operation failed (details redacted)';
}
function fixture(label) {
  const loginId = `${runId}-${label}@example.com`;
  emails.add(loginId);
  return {
    loginId,
    password: oldPassword,
    name: '실제 API 검증',
    phone: '01012345678',
    role: 'MEMBER',
  };
}
async function main() {
  if (process.env.NODE_ENV !== 'development')
    throw new Error('Live verification requires NODE_ENV=development');
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    forceCloseConnections: false,
  });
  require('../dist/config/browser-policy').configureCors(app);
  app.useLogger(app.get(Logger));
  app.useGlobalInterceptors(new LoggerErrorInterceptor());
  app.enableShutdownHooks(['SIGINT', 'SIGTERM']);
  const db = app.get(DataSource);
  const repository = app.get(UserRepository);
  const verification = app.get(
    require('../dist/verification/verification.service').VerificationService,
  );
  const records = app.get(
    require('../dist/verification/verification.repository')
      .VerificationRepository,
  );
  let absentRequestId;
  const mail = app.get(require('../dist/mail/mail.service').MailService);
  const sent = new Map();
  // --keep-running을 사용해도 이 검증에서는 실제 이메일을 보내지 않습니다.
  const notices = [];
  mail.send = async ({ to, text, subject }) => {
    if (subject.includes('변경 완료')) {
      notices.push(to);
      return { messageId: 'stub' };
    }
    const code = text.match(/\b[0-9]{6}\b/)?.[0];
    if (!code) throw new Error('Missing test code');
    sent.set(to, code);
    return { messageId: 'stub' };
  };
  const jwt = app.get(JwtService);
  const { ConfigService } = require('@nestjs/config');
  const config = app.get(ConfigService);
  const demoEnabled = config.get('DEMO_MODE_ENABLED');
  if (Number(config.get('DB_POOL_SIZE', 5)) < 2)
    throw new Error('Live tests require two database connections');
  const reportPath = resolve(__dirname, 'reports/user-live.latest.json');
  let fatal;
  let cleanup;
  const redis = app.get(SessionRedisService);
  // 요청 횟수는 이 실행 전용 키에만 기록합니다. --keep-running으로 서버를 남길 때는 원래 키 설정을 복원합니다.
  const rateKeys = new Set();
  const { consume, release } = redis;
  redis.consume = (key, ...args) => {
    rateKeys.add(redis.ratePrefix + runId + ':' + key);
    return consume.call(redis, runId + ':' + key, ...args);
  };
  redis.release = (key, ticket) =>
    release.call(redis, runId + ':' + key, ticket);
  async function clearRates() {
    if (rateKeys.size) await redis.client.del([...rateKeys]);
    rateKeys.clear();
  }
  let metadata;
  await app.listen(port, '127.0.0.1');
  console.log(`LIVE_SERVER_READY ${origin}`);

  async function http(path, body, token, method = 'POST', raw = false, cookie) {
    const response = await fetch(origin + path, {
      method,
      headers: {
        Origin: config.get('browserPolicy').app,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(token !== undefined ? { Authorization: token } : {}),
      },
      body: raw ? body : JSON.stringify(body),
    });
    const json = await response.json();
    const cookieHeader = response.headers.getSetCookie()[0];
    if (response.status === 200 && cookieHeader && json.data?.loginId)
      sessionCookies.set(json.data.loginId, cookieHeader.split(';')[0]);
    return {
      status: response.status,
      body: json,
      retryAfter: Number(response.headers.get('retry-after')),
      cookie: cookieHeader?.split(';')[0],
    };
  }
  async function expectHttp(
    path,
    body,
    expectedStatus,
    expectedMessage,
    token,
    method = 'POST',
    raw = false,
    cookie,
  ) {
    const response = await http(path, body, token, method, raw, cookie);
    assert.equal(response.status, expectedStatus);
    assert.equal(response.body.status, expectedStatus);
    if (expectedStatus === 200) {
      assert.equal(response.body.error, null);
      assert.equal(typeof response.body.data, 'object');
      assert.equal(Object.hasOwn(response.body.data, 'password'), false);
    } else {
      assert.deepEqual(response.body, {
        status: expectedStatus,
        data: null,
        error: { code: codes[expectedStatus], message: expectedMessage },
      });
    }
    return response;
  }
  async function test(name, work) {
    try {
      await clearRates();
      const response = await work();
      results.push({
        name,
        passed: true,
        ...(response?.status ? { status: response.status } : {}),
      });
      console.log(`PASS ${name}`);
      return response;
    } catch (error) {
      results.push({
        name,
        passed: false,
        error: failure(error),
      });
      console.log('FAIL ' + name + ' ' + failure(error));
      return undefined;
    }
  }
  const bearer = (user) => `Bearer ${user.accessToken}`;
  const register = (body, status = 200, message) =>
    expectHttp('/api/auth/register', body, status, message);
  async function signupAndActivate(body) {
    const response = await register({
      ...body,
      loginId: ' ' + body.loginId.toUpperCase() + ' ',
    });
    const { verificationId, status, result } = response.body.data;
    assert.equal(status, 'CREATED');
    assert.equal(result, 'EMAIL_VERIFICATION_REQUIRED');
    assert.equal(response.cookie, undefined);
    assert.ok(!('accessToken' in response.body.data));
    const resume = await login(credentials(body));
    assert.equal(resume.body.data.verificationId, verificationId);
    assert.equal(resume.cookie, undefined);
    const active = await expectHttp(
      '/api/auth/activate',
      { verificationId, code: sent.get(body.loginId) },
      200,
    );
    assert.equal(active.body.data.status, 'ACTIVE');
    assert.equal(active.body.data.result, 'AUTHENTICATED');
    return active;
  }
  const login = (body, status = 200, message) =>
    expectHttp('/api/auth/login', body, status, message);
  const update = (
    user,
    body,
    status = 200,
    message,
    id = user.userId,
    authorization = bearer(user),
  ) =>
    expectHttp(`/api/users/${id}`, body, status, message, authorization, 'PUT');

  const logout = (cookie) =>
    expectHttp(
      '/api/auth/logout',
      undefined,
      200,
      undefined,
      undefined,
      'PUT',
      false,
      cookie,
    );
  const refresh = (cookie, status = 200) =>
    expectHttp(
      '/api/auth/refresh',
      undefined,
      status,
      messages.unauthorized,
      undefined,
      'POST',
      false,
      cookie,
    );
  const me = (user, status = 200) =>
    expectHttp(
      '/api/auth/me',
      undefined,
      status,
      messages.unauthorized,
      bearer(user),
      'GET',
    );
  const credentials = (user) => ({
    loginId: user.loginId,
    password: oldPassword,
  });
  let sessionHashForTests;
  const sign = (userId, type = 'access', extra = {}, overrides = {}) =>
    jwt.signAsync(
      { userId, type, sessionHash: sessionHashForTests, ...extra },
      {
        secret: config.getOrThrow('JWT_SECRET'),
        algorithm: 'HS256',
        issuer: 'member-platform',
        audience: 'member-platform',
        jwtid: randomUUID(),
        expiresIn: '15m',
        ...overrides,
      },
    );
  const snapshot = async (id) =>
    (
      await db.query(
        'SELECT to_jsonb(u) AS value FROM users u WHERE user_id=$1',
        [id],
      )
    )[0]?.value;
  async function fault(name, work, verify) {
    const original = repository.save;
    let injected = 0;
    repository.save = async function (...args) {
      await original.apply(this, args);
      injected++;
      throw new Error('LIVE_TEST_INJECTED_SAVE_FAILURE');
    };
    try {
      await test(name, async () => {
        const response = await work();
        assert.equal(injected, 1);
        await verify();
        return response;
      });
    } finally {
      repository.save = original;
    }
  }

  try {
    metadata = {
      migrations: await db.query('SELECT name FROM migrations ORDER BY id'),
      tables: await db.query(
        "SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename = ANY($1)",
        [['users', 'user_refresh_sessions']],
      ),
    };
    assert.equal(metadata.tables.length, 1);
    assert.ok(metadata.tables.every((row) => row.rowsecurity));
    await test('CSRF / 403 / untrusted origin cannot refresh', async () => {
      const response = await fetch(origin + '/api/auth/refresh', {
        method: 'POST',
        headers: { Origin: 'null' },
      });
      assert.equal(response.status, 403);
      assert.equal((await response.json()).error.code, 'FORBIDDEN');
      return response;
    });
    const policy = config.get('ratePolicy').REGISTER;
    if (policy.limit <= 30)
      await test('register / 429 / shared IP budget and Retry-After', async () => {
        for (let i = 0; i < policy.limit; i++)
          await register({}, 400, messages.bad);
        const response = await http('/api/auth/register', {});
        assert.equal(response.status, 429);
        assert.equal(response.body.error.code, 'TOO_MANY_REQUESTS');
        assert.ok(
          response.retryAfter > 0 && response.retryAfter <= policy.seconds,
        );
        return response;
      });
    const aBody = fixture('member-a');
    const bBody = fixture('member-b');
    const adminBody = fixture('admin');
    let a = (
      await test('register and activate / 200 / MEMBER registration', () =>
        signupAndActivate(aBody))
    )?.body.data;
    let b = (
      await test('register / 200 / second MEMBER', () =>
        signupAndActivate(bBody))
    )?.body.data;
    let admin = (
      await test('register / 200 / admin fixture initially MEMBER', () =>
        signupAndActivate(adminBody))
    )?.body.data;
    assert.ok(a && b && admin, 'Fixture registration must succeed');
    await db.query(
      'UPDATE users SET role=$1, updated_at=CURRENT_TIMESTAMP WHERE user_id=$2 AND login_id=$3',
      ['ADMIN', admin.userId, admin.loginId],
    );

    for (const mode of ['error', 'delay', 'delay-error']) {
      await test('dashboard / simulation / ' + mode, async () => {
        const start = performance.now();
        const response = await fetch(origin + '/api/dashboard/summary', {
          headers: {
            Authorization: bearer(admin),
            'X-Demo-Mode': mode,
            'X-Demo-Delay': '100',
          },
        });
        const elapsed = performance.now() - start;
        const body = await response.json();
        if (demoEnabled && mode !== 'error') assert.ok(elapsed >= 99);
        if (demoEnabled && mode !== 'delay') {
          assert.equal(response.status, 500);
          assert.deepEqual(body, {
            status: 500,
            data: null,
            error: { code: codes[500], message: messages.internal },
          });
        } else {
          assert.equal(response.status, 200);
          assert.ok(body.data.totalUsers >= 3);
        }
        return response;
      });
    }

    for (const path of [
      'summary',
      'user-status',
      'registrations?days=14',
      'recent-users?limit=5',
      'recent-logins?limit=5',
    ]) {
      const url = '/api/dashboard/' + path;
      await test('dashboard / ' + path + ' / ADMIN', async () => {
        const result = await expectHttp(
          url,
          undefined,
          200,
          undefined,
          bearer(admin),
          'GET',
        );
        const data = result.body.data;
        if (path === 'summary') {
          assert.ok(data.totalUsers >= 3 && data.totalAdmins >= 1);
          for (const value of Object.values(data))
            assert.ok(Number.isInteger(value) && value >= 0);
        } else if (path.startsWith('recent-')) {
          const field = path.startsWith('recent-users')
            ? 'createdAt'
            : 'lastLoginAt';
          assert.ok(data.items.length >= 3 && data.items.length <= 5);
          for (const item of data.items) {
            assert.deepEqual(
              Object.keys(item).sort(),
              ['userId', 'loginId', 'name', 'role', 'status', field].sort(),
            );
            assert.equal(new Date(item[field]).toISOString(), item[field]);
          }
        } else {
          assert.equal(data.items.length, path === 'user-status' ? 3 : 14);
          assert.equal(
            data.total,
            data.items.reduce((sum, item) => sum + item.count, 0),
          );
        }
        return result;
      });
      await test('dashboard / ' + path + ' / MEMBER', () =>
        expectHttp(url, undefined, 200, undefined, bearer(a), 'GET'),
      );
      await test('dashboard / ' + path + ' / anonymous', () =>
        expectHttp(
          url,
          undefined,
          401,
          messages.unauthorized,
          undefined,
          'GET',
        ),
      );
    }
    for (const path of [
      'registrations?days=8',
      'recent-users?limit=21',
      'recent-logins?limit=1&limit=2',
    ]) {
      await test('dashboard / 400 / ' + path, () =>
        expectHttp(
          '/api/dashboard/' + path,
          undefined,
          400,
          messages.bad,
          bearer(admin),
          'GET',
        ),
      );
    }

    const opsPath = '/api/ops/admins';
    const { key } = config.getOrThrow('opsPolicy');
    if (!key) {
      await test('ops / disabled by default', async () => {
        const r = await http(opsPath, {});
        assert.equal(r.status, 404);
        assert.equal(r.body.error.code, 'NOT_FOUND');
        return r;
      });
    } else {
      const auth = 'ApiKey ' + key;
      for (const route of ['list', 'detail']) {
        await test(`ops / in-flight ${route} cannot acquire ADMIN visibility through a replacement session`, async () => {
          const input = fixture('ops-read-' + route);
          const original = (await signupAndActivate(input)).body.data;
          const hidden = fixture('hidden-' + route);
          await register(hidden);
          const hiddenId = (
            await db.query('SELECT user_id FROM users WHERE login_id=$1', [
              hidden.loginId,
            ])
          )[0].user_id;
          const path =
            route === 'list'
              ? '/api/users?limit=100'
              : '/api/users/' + hiddenId;
          const normal = await http(path, undefined, bearer(original), 'GET');
          if (route === 'list') {
            assert.equal(normal.status, 200);
            assert.ok(
              normal.body.data.items.every((item) => item.status === 'ACTIVE'),
            );
            assert.equal(
              normal.body.data.total,
              Number(
                (
                  await db.query(
                    "SELECT count(*) FROM users WHERE deleted_at IS NULL AND status='ACTIVE'",
                  )
                )[0].count,
              ),
            );
          } else assert.equal(normal.status, 404);
          const identity = app.get(
            require('../dist/auth/identity.service').IdentityService,
          );
          const authenticateSession = identity.identity;
          let entered;
          let resume;
          const waiting = new Promise((resolve) => {
            entered = resolve;
          });
          const gate = new Promise((resolve) => {
            resume = resolve;
          });
          let paused = false;
          identity.identity = async (...args) => {
            const session = await authenticateSession.apply(identity, args);
            if (!paused && session.userId === original.userId) {
              paused = true;
              entered();
              await gate;
            }
            return session;
          };
          const pending = http(path, undefined, bearer(original), 'GET');
          try {
            await waiting;
            assert.equal(
              (
                await http(
                  opsPath + '/' + original.userId,
                  undefined,
                  auth,
                  'PUT',
                )
              ).status,
              200,
            );
            const fresh = (await login(credentials(input))).body.data;
            const current = await redis.read(original.userId);
            resume();
            const stale = await pending;
            if (stale.status === 200) {
              const exposed =
                route === 'list'
                  ? stale.body.data.items.some(
                      (item) => item.userId === hiddenId,
                    )
                  : stale.body.data.userId === hiddenId;
              console.log(
                `READ_RACE_REPRO ${route} status=200 hiddenVisible=${exposed}`,
              );
            }
            assert.equal(stale.status, 401);
            assert.equal(stale.body.data, null);
            assert.equal(stale.body.error.code, 'UNAUTHORIZED');
            assert.deepEqual(await redis.read(original.userId), current);
            const allowed = await http(path, undefined, bearer(fresh), 'GET');
            assert.equal(allowed.status, 200);
            if (route === 'list') {
              assert.ok(
                allowed.body.data.items.some(
                  (item) => item.userId === hiddenId,
                ),
              );
              assert.equal(
                allowed.body.data.total,
                Number(
                  (
                    await db.query(
                      'SELECT count(*) FROM users WHERE deleted_at IS NULL',
                    )
                  )[0].count,
                ),
              );
            } else assert.equal(allowed.body.data.userId, hiddenId);
            await me(fresh);
          } finally {
            resume();
            await pending;
            identity.identity = authenticateSession;
          }
        });
      }
      await test('ops / concurrent creation reserves one login ID without verification or session', async () => {
        const input = fixture('ops-admin');
        delete input.role;
        const pair = await Promise.all([
          http(opsPath, input, auth),
          http(opsPath, input, auth),
        ]);
        assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409]);
        const created = pair.find((r) => r.status === 200);
        const profile = created.body.data;
        assertProfile(profile);
        assert.equal(profile.role, 'ADMIN');
        assert.equal(profile.status, 'ACTIVE');
        assert.equal(created.cookie, undefined);
        assert.equal(sent.has(input.loginId), false);
        assert.equal(await redis.read(profile.userId), null);
        assert.equal((await login(credentials(input))).body.data.role, 'ADMIN');
        return created;
      });
      await test('ops / revocation failure preserves MEMBER and retry invalidates only target credentials', async () => {
        const original = await signupAndActivate(fixture('ops-retry'));
        const target = original.body.data;
        const before = await db.query('SELECT * FROM users WHERE user_id=$1', [
          target.userId,
        ]);
        const revoke = redis.revoke;
        redis.revoke = async (id, hash) => {
          if (id === target.userId)
            throw new (require('@nestjs/common').ServiceUnavailableException)();
          return revoke.call(redis, id, hash);
        };
        try {
          const failed = await http(
            opsPath + '/' + target.userId,
            undefined,
            auth,
            'PUT',
          );
          assert.equal(failed.status, 503);
          assert.equal(failed.body.error.code, 'SERVICE_UNAVAILABLE');
          assert.equal(failed.body.data, null);
          assert.deepEqual(
            await db.query('SELECT * FROM users WHERE user_id=$1', [
              target.userId,
            ]),
            before,
          );
        } finally {
          redis.revoke = revoke;
        }
        await me(target);
        await me(a);
        const promoted = await http(
          opsPath + '/' + target.userId,
          undefined,
          auth,
          'PUT',
        );
        assert.equal(promoted.status, 200);
        assert.equal(promoted.body.data.role, 'ADMIN');
        await me(target, 401);
        assert.equal(
          (
            await http(
              '/api/auth/refresh',
              undefined,
              undefined,
              'POST',
              false,
              original.cookie,
            )
          ).status,
          401,
        );
        await me(a);
      });
      await test('ops / delayed login with no previous session cannot inherit promoted authority', async () => {
        const input = fixture('ops-delayed');
        const original = await signupAndActivate(input);
        const target = original.body.data;
        await http(
          '/api/auth/logout',
          undefined,
          undefined,
          'PUT',
          false,
          original.cookie,
        );
        const replace = redis.replace;
        let entered;
        let resume;
        const waiting = new Promise((resolve) => {
          entered = resolve;
        });
        const gate = new Promise((resolve) => {
          resume = resolve;
        });
        redis.replace = async (session, ...args) => {
          if (session.userId === target.userId) {
            entered();
            await gate;
          }
          return replace.call(redis, session, ...args);
        };
        const pending = http('/api/auth/login', credentials(input));
        try {
          await waiting;
          const promoted = await http(
            opsPath + '/' + target.userId,
            undefined,
            auth,
            'PUT',
          );
          assert.equal(promoted.status, 200);
          resume();
          const delayed = await pending;
          assert.equal(delayed.status, 401);
          assert.equal(delayed.cookie, undefined);
          assert.equal(await redis.read(target.userId), null);
        } finally {
          resume();
          await pending;
          redis.replace = replace;
        }
        assert.equal((await login(credentials(input))).body.data.role, 'ADMIN');
      });
      await test('ops / concurrent promotions revoke old credentials once and preserve subsequent login', async () => {
        const target = (await signupAndActivate(fixture('ops-target'))).body
          .data;
        const promote = () =>
          expectHttp(
            opsPath + '/' + target.userId,
            undefined,
            200,
            undefined,
            auth,
            'PUT',
          );
        await expectHttp(
          opsPath,
          {},
          401,
          messages.unauthorized,
          bearer(target),
        );
        const [first, second] = await Promise.all([promote(), promote()]);
        assertProfile(first.body.data);
        assert.equal(first.body.data.role, 'ADMIN');
        assert.deepEqual(first.body, second.body);
        assert.equal(first.cookie, undefined);
        assert.equal(second.cookie, undefined);
        await me(target, 401);
        await me(a);
        const renewed = (await login(credentials(target))).body.data;
        assert.equal(renewed.role, 'ADMIN');
        await promote();
        await me(renewed);
        return first;
      });
    }

    const initialCookie = sessionCookies.get(a.loginId);
    sessionHashForTests = jwt.decode(a.accessToken).sessionHash;
    await test('activate / 15 min JWT, Argon2id and 30 day Redis session', async () => {
      const { accessToken, accessTokenExpiresAt, result, ...profile } = a;
      assert.equal(result, 'AUTHENTICATED');
      assertProfile(profile);
      const claims = jwt.verify(accessToken, {
        secret: config.getOrThrow('JWT_SECRET'),
        issuer: 'member-platform',
        audience: 'member-platform',
        algorithms: ['HS256'],
      });
      assert.equal(claims.exp - claims.iat, 900);
      assert.equal(claims.exp * 1000, Date.parse(accessTokenExpiresAt));
      const state = await snapshot(a.userId);
      assert.ok(!('access_token' in state || 'refresh_token' in state));
      assert.ok(state.password.startsWith('$argon2id$'));
      assert.ok(await require('argon2').verify(state.password, oldPassword));
      const session = await redis.read(a.userId);
      assert.equal(session.sessionHash, sessionHashForTests);
      assert.ok(Math.abs(session.expiresAt - Date.now() - 2592000000) < 10000);
    });
    for (const field of ['loginId', 'password', 'name', 'phone', 'role']) {
      for (const mode of ['missing', 'null', 'empty']) {
        const body = { ...aBody };
        if (mode === 'missing') delete body[field];
        else body[field] = mode === 'null' ? null : '';
        await test(`register / 400 / ${field} ${mode}`, () =>
          register(body, 400, messages.bad));
      }
    }
    const invalidRegistrations = [
      ['invalid email', { loginId: 'invalid' }],
      ['email too long', { loginId: 'a'.repeat(501) + '@example.com' }],
      ['short password', { password: '12345' }],
      ['password too long', { password: 'z'.repeat(129) }],
      ['long name', { name: '가'.repeat(201) }],
      ['phone with dashes', { phone: '010-1234-5678' }],
      ['long phone', { phone: '0'.repeat(13) }],
      ['invalid role', { role: 'UNKNOWN' }],
      ['public ADMIN denied', { role: 'ADMIN' }],
      ['numeric phone', { phone: 1012345678 }],
      ['unknown field', { userId: 999 }],
    ];
    for (const [name, patch] of invalidRegistrations)
      await test(`register / 400 / ${name}`, () =>
        register({ ...aBody, ...patch }, 400, messages.bad));
    await test('register / 400 / array body', () =>
      register([], 400, messages.bad));
    await test('register / 400 / malformed JSON', () =>
      expectHttp(
        '/api/auth/register',
        '{',
        400,
        messages.bad,
        undefined,
        'POST',
        true,
      ));
    await test('register / 409 / duplicate loginId', () =>
      register(aBody, 409, messages.conflict));
    const concurrent = fixture('concurrent');
    await test('register / concurrent identical IDs / one 200 and one 409', async () => {
      const responses = await Promise.all([
        http('/api/auth/register', concurrent),
        http('/api/auth/register', concurrent),
      ]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
      assert.deepEqual(responses.find((r) => r.status === 409).body, {
        status: 409,
        data: null,
        error: { code: 'CONFLICT', message: messages.conflict },
      });
      assert.equal(
        (
          await db.query(
            'SELECT count(*)::int AS count FROM users WHERE login_id=$1',
            [concurrent.loginId],
          )
        )[0].count,
        1,
      );
    });
    await test('activation / cooldown and single consumption across simultaneous requests', async () => {
      const pending = await login(credentials(concurrent));
      const { verificationId } = pending.body.data;
      const resend = await http('/api/verification/resend', { verificationId });
      assert.equal(resend.status, 429);
      assert.ok(resend.retryAfter > 0);
      const activate = () =>
        http('/api/auth/activate', {
          verificationId,
          code: sent.get(concurrent.loginId),
        });
      const pair = await Promise.all([activate(), activate()]);
      assert.deepEqual(pair.map((r) => r.status).sort(), [200, 400]);
      assert.equal(pair.filter((r) => r.cookie).length, 1);
      assert.equal((await activate()).status, 400);
    });
    await test('pause / revoke session, restrict visibility and resume', async () => {
      const target = await login(credentials(concurrent));
      const id = target.body.data.userId;
      await update(admin, { status: 'PAUSED' }, 200, undefined, id);
      await me(target.body.data, 401);
      await refresh(target.cookie, 401);
      await expectHttp(
        '/api/users/' + id,
        undefined,
        404,
        messages.missing,
        bearer(a),
        'GET',
      );
      const paused = await http('/api/auth/login', credentials(concurrent));
      assert.equal(paused.status, 403);
      assert.equal(paused.body.error.code, 'ACCOUNT_PAUSED');
      await update(admin, { status: 'ACTIVE' }, 200, undefined, id);
      await me(target.body.data, 401);
    });
    for (const field of ['loginId', 'password'])
      for (const mode of ['missing', 'null', 'empty']) {
        const body = credentials(a);
        if (mode === 'missing') delete body[field];
        else body[field] = mode === 'null' ? null : '';
        await test(`login / 400 / ${field} ${mode}`, () =>
          login(body, 400, messages.login400));
      }
    await test('login / 400 / oversized password', () =>
      login(
        { ...credentials(a), password: 'z'.repeat(129) },
        400,
        messages.login400,
      ));
    await test('login / 400 / malformed JSON', () =>
      expectHttp(
        '/api/auth/login',
        '{',
        400,
        messages.login400,
        undefined,
        'POST',
        true,
      ));
    await test('login / 401 / password mismatch', () =>
      login(
        { ...credentials(a), password: 'wrong password' },
        401,
        messages.login401,
      ));
    const absent = fixture('absent');
    await test('login / 401 / unknown user', () =>
      login(
        { loginId: absent.loginId, password: oldPassword },
        401,
        messages.login401,
      ));
    const crypto = app.get(
      require('../dist/auth/auth-crypto.service').AuthCryptoService,
    );
    async function checkUnlocked(method, work) {
      const original = crypto[method];
      let checked = false;
      crypto[method] = async function (...args) {
        // 별도 DB 연결에서 NOWAIT로 잠금을 시도하면, 요청이 이미 행을 잠근 경우 즉시 실패합니다.
        await db.query(
          'SELECT user_id FROM users WHERE user_id=$1 FOR UPDATE NOWAIT',
          [a.userId],
        );
        checked = true;
        return original.apply(this, args);
      };
      try {
        const response = await work();
        assert.ok(checked);
        return response;
      } finally {
        crypto[method] = original;
      }
    }
    const first = a;
    const loggedIn =
      await test('login / 200 / replace active session', async () => {
        const response = await checkUnlocked('matches', () =>
          login(credentials(a)),
        );
        assert.notEqual(response.body.data.accessToken, a.accessToken);
        assert.notEqual(initialCookie, response.cookie);
        assert.ok(!('refreshToken' in response.body.data));
        return response;
      });
    a = loggedIn.body.data;
    await test('update / 401 / previous login accessToken revoked', () =>
      update(first, { name: '거부' }, 401, messages.unauthorized));

    await test('old logout after login cannot revoke current session', async () => {
      await logout(initialCookie);
      await refresh(initialCookie, 401);
      await me(a);
    });
    sessionHashForTests = jwt.decode(a.accessToken).sessionHash;
    const expired = await sign(a.userId, 'access', {}, { expiresIn: -1 });
    const forged = await sign(
      a.userId,
      'access',
      {},
      { secret: 'wrong-test-signing-secret' },
    );
    const badHeaders = [
      ['missing header', null],
      ['wrong scheme', `Basic ${a.accessToken}`],
      ['empty bearer', 'Bearer '],
      ['malformed token', 'Bearer invalid'],
      ['forged token', `Bearer ${forged}`],
      ['expired token', `Bearer ${expired}`],
      ['invalid type', 'Bearer ' + (await sign(a.userId, 'refresh'))],
      [
        'wrong issuer',
        `Bearer ${await sign(a.userId, 'access', {}, { issuer: 'wrong' })}`,
      ],
      [
        'wrong audience',
        `Bearer ${await sign(a.userId, 'access', {}, { audience: 'wrong' })}`,
      ],
      ['invalid userId claim', `Bearer ${await sign('invalid')}`],
      ['nonexistent actor', `Bearer ${await sign(2147483647)}`],
      [
        'wrong session',
        'Bearer ' +
          (await sign(a.userId, 'access', { sessionHash: 'a'.repeat(64) })),
      ],
    ];
    for (const [label, header] of badHeaders) {
      const auth = header === null ? undefined : header;
      await test(`update / 401 / ${label}`, () =>
        expectHttp(
          `/api/users/${a.userId}`,
          { name: '거부' },
          401,
          messages.unauthorized,
          auth,
          'PUT',
        ));
    }
    const badUpdates = [
      ['empty body', {}],
      ['userId immutable', { userId: a.userId, name: '변경' }],
      ['loginId immutable', { loginId: a.loginId, name: '변경' }],
      ['null name', { name: null }],
      ['empty name', { name: '' }],
      ['long name', { name: '가'.repeat(201) }],
      ['null password', { password: null }],
      ['short password', { password: '12345' }],
      ['password too long', { password: 'z'.repeat(129) }],
      ['empty phone', { phone: '' }],
      ['dashed phone', { phone: '010-1234-5678' }],
      ['long phone', { phone: '0'.repeat(13) }],
      ['invalid role', { role: 'UNKNOWN' }],
      ['null role', { role: null }],
      ['token field denied', { accessToken: 'bad' }],
      ['array body', []],
    ];
    for (const [label, body] of badUpdates)
      await test(`update / 400 / ${label}`, () =>
        update(a, body, 400, messages.bad));
    for (const id of ['invalid', '0', '-1', '1.5', '2147483648'])
      await test(`update / 400 / invalid userId ${id}`, () =>
        update(a, { name: '거부' }, 400, messages.bad, id));
    await test('update / 403 / MEMBER edits another account', () =>
      update(a, { name: '거부' }, 403, messages.unauthorized, b.userId));
    await test('update / 403 / MEMBER promotes self to ADMIN', () =>
      update(a, { role: 'ADMIN' }, 403, messages.unauthorized));
    await test('update / 403 / MEMBER sends even MEMBER role', () =>
      update(a, { role: 'MEMBER' }, 403, messages.unauthorized));
    await test('update / 404 / ADMIN target does not exist', () =>
      update(admin, { name: '없음' }, 404, messages.missing, 2147483647));

    const failBody = fixture('rollback-register');
    await fault(
      'register / 500 / injected storage failure rolls back insert',
      () => register(failBody, 500, messages.internal),
      async () => {
        assert.equal(
          (
            await db.query(
              'SELECT count(*)::int AS count FROM users WHERE login_id=$1',
              [failBody.loginId],
            )
          )[0].count,
          0,
        );
      },
    );

    for (const endpoint of ['login', 'update']) {
      const before = await snapshot(a.userId);
      const session = await redis.read(a.userId);
      await fault(
        endpoint + ' / 500 / rollback preserves session',
        () =>
          endpoint === 'login'
            ? login(credentials(a), 500, messages.internal)
            : update(a, { name: 'rollback' }, 500, messages.internal),
        async () => {
          assert.deepEqual(await snapshot(a.userId), before);
          assert.deepEqual(await redis.read(a.userId), session);
          await me(a);
        },
      );
    }
    await test('update / 200 / profile changes preserve credentials', async () => {
      const response = await update(a, {
        name: 'profile',
        phone: '01012345677',
      });
      assertProfile(response.body.data);
      await me(a);
      await refresh(sessionCookies.get(a.loginId));
      return response;
    });
    await test('update / 400 / rejects password edits even for ADMIN', async () => {
      for (const actor of [a, admin])
        await update(
          actor,
          { name: 'rejected', password: newPassword },
          400,
          messages.bad,
          a.userId,
        );
      assert.equal((await snapshot(a.userId)).name, 'profile');
      await me(a);
    });
    await test('password reset / 200 / verified owner changes password and revokes session', async () => {
      sent.delete(a.loginId);
      const proof = await expectHttp(
        '/api/auth/password/forgot',
        { loginId: a.loginId },
        200,
      );
      await verification.waitForDelivery();
      const verified = await expectHttp(
        '/api/auth/password/verify',
        {
          verificationId: proof.body.data.verificationId,
          code: sent.get(a.loginId),
        },
        200,
      );
      const response = await checkUnlocked('hash', () =>
        expectHttp(
          '/api/auth/password/reset',
          { resetToken: verified.body.data.resetToken, newPassword },
          200,
        ),
      );
      const state = await snapshot(a.userId);

      assert.ok(await require('argon2').verify(state.password, newPassword));
      assert.equal(await redis.read(a.userId), null);
      await refresh(sessionCookies.get(a.loginId), 401);
      return response;
    });
    await test('update / 401 / accessToken before update revoked', () =>
      update(a, { name: '거부' }, 401, messages.unauthorized));
    await test('login / 401 / old password after update', () =>
      login(credentials(a), 401, messages.login401));
    const relogged = await test('login / 200 / new password after update', () =>
      login({ loginId: a.loginId, password: newPassword }));
    if (relogged) a = relogged.body.data;
    const adminBefore = await snapshot(admin.userId);
    await test('update / 200 / ADMIN edits other user and promotes role', async () => {
      const r = await update(
        admin,
        { role: 'ADMIN', name: '관리자 수정' },
        200,
        undefined,
        b.userId,
      );
      assert.equal(r.body.data.userId, b.userId);
      assert.equal(r.body.data.role, 'ADMIN');
      assertProfile(r.body.data);
      assert.deepEqual(await snapshot(admin.userId), adminBefore);
      return r;
    });
    await test('update / 401 / target previous token revoked by ADMIN edit', () =>
      update(b, { name: '거부' }, 401, messages.unauthorized));
    await test('role change / target cookie revoked, admin session retained', async () => {
      await refresh(sessionCookies.get(b.loginId), 401);
      await me(admin);
    });
    b = (await login(credentials(b))).body.data;
    await db.query(
      'UPDATE users SET role=$1, updated_at=CURRENT_TIMESTAMP WHERE user_id=$2',
      ['MEMBER', admin.userId],
    );
    await test('update / 403 / current DB role overrides old administrator session', () =>
      update(admin, { name: '거부' }, 403, messages.unauthorized, b.userId));

    await test('logout / idempotent, cookie only and immediately revokes access', async () => {
      const cookie = sessionCookies.get(a.loginId);
      await logout(cookie);
      await logout(cookie);
      await refresh(cookie, 401);
      await me(a, 401);
    });
    a = (await login({ loginId: a.loginId, password: newPassword })).body.data;
    const sessionCookie = sessionCookies.get(a.loginId);
    await test('parallel refresh / fixed expiry, all tokens still valid', async () => {
      const before = await redis.read(a.userId);
      const responses = await Promise.all(
        Array.from({ length: 8 }, () => refresh(sessionCookie)),
      );
      const tokens = [a, ...responses.map((r) => r.body.data)];
      assert.equal(new Set(tokens.map((t) => t.accessToken)).size, 9);
      await Promise.all(
        tokens.map(async (t) => assertProfile((await me(t)).body.data)),
      );
      assert.deepEqual(await redis.read(a.userId), before);
    });
    await test('parallel login / exactly one active cookie and bearer', async () => {
      const pair = await Promise.all([
        http('/api/auth/login', credentials(concurrent)),
        http('/api/auth/login', credentials(concurrent)),
      ]);
      // 경쟁에서 밀린 로그인은 쿠키를 보내기 전에 거부될 수 있습니다.
      // 첫 응답이 세션 교체 전에 끝났다면 두 요청 모두 성공할 수도 있습니다.
      const active = [];
      for (const r of pair) {
        if (r.status === 401) {
          assert.equal(r.cookie, undefined);
          assert.equal(r.body.data, null);
          assert.equal(r.body.error.code, 'UNAUTHORIZED');
          continue;
        }
        assert.equal(r.status, 200);
        assert.ok(r.cookie);
        const result = await http(
          '/api/auth/me',
          undefined,
          bearer(r.body.data),
          'GET',
        );
        if (result.status === 200) active.push(r);
        else {
          assert.equal(result.status, 401);
          await refresh(r.cookie, 401);
          await logout(r.cookie);
        }
      }
      assert.equal(active.length, 1);
      await refresh(active[0].cookie);
      await me(active[0].body.data);
    });
    const target =
      await test('login / consecutive failures lock only new logins and survive IP window cleanup', async () => {
        const active = await login(credentials(concurrent));
        const key = redis.loginFailurePrefix + active.body.data.userId;
        const limit = config.getOrThrow('LOGIN_MAX_FAILED_ATTEMPTS');
        assert.equal(await redis.client.get(key), null);
        for (let i = 1; i <= limit; i++) {
          const result = await http('/api/auth/login', {
            ...credentials(concurrent),
            password: 'wrong password',
          });
          assert.equal(result.status, i === limit ? 403 : 401);
          assert.equal(
            result.body.error.code,
            i === limit ? 'PASSWORD_LOCKED' : 'UNAUTHORIZED',
          );
          assert.equal(await redis.client.get(key), String(i));
          assert.equal(await redis.client.ttl(key), -1);
        }
        await clearRates();
        const locked = await http('/api/auth/login', credentials(concurrent));
        assert.equal(locked.status, 403);
        assert.equal(locked.body.error.code, 'PASSWORD_LOCKED');
        assert.equal(locked.cookie, undefined);
        await me(active.body.data);
        await refresh(active.cookie);
        return active;
      });
    await test('password recovery / uniform response, one-time verification, reset and unlock', async () => {
      const key = redis.loginFailurePrefix + target.body.data.userId;
      const address = concurrent.loginId;
      const missing = fixture('unknown-reset');
      const forgot = async (loginId) =>
        expectHttp('/api/auth/password/forgot', { loginId }, 200);
      const absent = await forgot(missing.loginId);
      absentRequestId = absent.body.data.verificationId;
      sent.delete(address);
      const request = await forgot(' ' + address.toUpperCase() + ' ');
      assert.deepEqual(Object.keys(request.body.data).sort(), [
        'expiresAt',
        'resendAvailableAt',
        'verificationId',
      ]);
      assert.deepEqual(
        Object.keys(absent.body.data),
        Object.keys(request.body.data),
      );
      assert.equal(request.cookie, undefined);
      await verification.waitForDelivery();
      assert.ok(sent.has(address) && !sent.has(missing.loginId));
      const verificationId = request.body.data.verificationId;
      const verify = () =>
        http('/api/auth/password/verify', {
          verificationId,
          code: sent.get(address),
        });
      const proofs = await Promise.all([verify(), verify()]);
      assert.deepEqual(proofs.map((r) => r.status).sort(), [200, 400]);
      const proof = proofs.find((r) => r.status === 200);
      assert.equal(proof.cookie, undefined);
      const { resetToken } = proof.body.data;
      await me({ accessToken: resetToken }, 401);
      const reset = () =>
        http('/api/auth/password/reset', { resetToken, newPassword });
      const before = notices.length;
      const resets = await Promise.all([reset(), reset()]);
      assert.deepEqual(resets.map((r) => r.status).sort(), [200, 400]);
      assert.deepEqual(resets.find((r) => r.status === 200).body.data, {});
      assert.ok(resets.every((r) => !r.cookie));
      await verification.waitForDelivery();
      assert.deepEqual(notices.slice(before), [address]);
      await me(target.body.data, 401);
      await refresh(target.cookie, 401);
      assert.equal(await redis.client.get(key), null);
      await login(credentials(concurrent), 401, messages.login401);
      assert.equal(await redis.client.get(key), '1');
      await login({ loginId: address, password: newPassword });
      assert.equal(await redis.client.get(key), null);
    });
    await test('users list / 200 / MEMBER may query active profiles without credentials', async () => {
      const r = await expectHttp(
        '/api/users?page=1&limit=100',
        undefined,
        200,
        undefined,
        bearer(a),
        'GET',
      );
      assert.ok(r.body.data.items.some((item) => item.userId === b.userId));
      for (const profile of r.body.data.items) assertProfile(profile);
      return r;
    });
    await test('users search / 200 / case-insensitive email match', async () => {
      const r = await expectHttp(
        '/api/users?keyword=' + encodeURIComponent(b.loginId.toUpperCase()),
        undefined,
        200,
        undefined,
        bearer(a),
        'GET',
      );
      assert.equal(r.body.data.total, 1);
      assert.equal(r.body.data.items[0].userId, b.userId);
      assertProfile(r.body.data.items[0]);
      return r;
    });
    await test('users detail / 200 / MEMBER may query another profile', async () => {
      const r = await expectHttp(
        `/api/users/${b.userId}`,
        undefined,
        200,
        undefined,
        bearer(a),
        'GET',
      );
      assert.equal(r.body.data.userId, b.userId);
      assertProfile(r.body.data);
      return r;
    });
    await test('users list / 401 / missing accessToken', () =>
      expectHttp(
        '/api/users',
        undefined,
        401,
        messages.unauthorized,
        undefined,
        'GET',
      ));
    await test('users detail / 404 / missing target', () =>
      expectHttp(
        '/api/users/2147483647',
        undefined,
        404,
        messages.missing,
        bearer(a),
        'GET',
      ));
    await test('users list / 400 / invalid pagination', () =>
      expectHttp(
        '/api/users?limit=101',
        undefined,
        400,
        messages.bad,
        bearer(a),
        'GET',
      ));
    if (process.argv.includes('--verify-redis-restart')) {
      await test('Redis session / survives Docker Compose Redis restart', async () => {
        await execFile(
          'docker',
          [
            'compose',
            '-f',
            resolve(__dirname, '../../../infra/compose.redis.yaml'),
            'restart',
            'redis',
          ],
          { timeout: 30000 },
        );
        const deadline = Date.now() + 15000;
        while (!redis.client.isReady && Date.now() < deadline)
          await new Promise((resolve) => setTimeout(resolve, 100));
        assert.ok(redis.client.isReady, 'Redis must reconnect after restart');
        return refresh(sessionCookie);
      });
    }
    await test('lifecycle / timestamps are present and creation time is preserved', async () => {
      assert.equal(typeof a.createdAt, 'string');
      assert.equal(typeof a.updatedAt, 'string');
      assert.equal(a.createdAt, first.createdAt);
      assert.equal(a.deletedAt, null);
      assert.ok(Date.parse(a.updatedAt) > Date.parse(first.updatedAt));
    });
    for (const body of [
      undefined,
      {},
      { reason: '' },
      { reason: '   ' },
      { reason: 'a'.repeat(1001) },
      { reason: '정상 사유', unexpected: true },
    ]) {
      await test('delete / 400 / invalid or missing reason', async () => {
        await expectHttp(
          `/api/users/${a.userId}`,
          body,
          400,
          messages.bad,
          bearer(a),
          'DELETE',
        );
        const row = await snapshot(a.userId);
        assert.equal(row.withdrawal_reason, null);
        assert.equal(row.deleted_at, null);
      });
    }
    await test('delete / 400 / invalid userId', () =>
      expectHttp(
        '/api/users/invalid',
        { reason: '직접 입력한 탈퇴 사유' },
        400,
        messages.bad,
        bearer(a),
        'DELETE',
      ));
    await test('delete / 401 / missing authorization', () =>
      expectHttp(
        `/api/users/${a.userId}`,
        { reason: '직접 입력한 탈퇴 사유' },
        401,
        messages.unauthorized,
        undefined,
        'DELETE',
      ));
    await test('delete / 403 / MEMBER deleting another user', () =>
      expectHttp(
        `/api/users/${b.userId}`,
        { reason: '직접 입력한 탈퇴 사유' },
        403,
        messages.unauthorized,
        bearer(a),
        'DELETE',
      ));
    await test('delete / 200 / ADMIN deletes another user and preserves the row', async () => {
      const r = await expectHttp(
        `/api/users/${admin.userId}`,
        { reason: '직접 입력한 탈퇴 사유' },
        200,
        undefined,
        bearer(b),
        'DELETE',
      );
      assert.deepEqual(r.body.data, {});
      assert.ok((await snapshot(admin.userId)).deleted_at);
      assert.equal(
        (await snapshot(admin.userId)).withdrawal_reason,
        '직접 입력한 탈퇴 사유',
      );
      return r;
    });
    await test('delete / 404 / ADMIN target already deleted', () =>
      expectHttp(
        `/api/users/${admin.userId}`,
        { reason: '직접 입력한 탈퇴 사유' },
        404,
        messages.missing,
        bearer(b),
        'DELETE',
      ));
    await test('delete / 200 / MEMBER self delete revokes session', async () => {
      const r = await expectHttp(
        `/api/users/${a.userId}`,
        { reason: '직접 입력한 탈퇴 사유' },
        200,
        undefined,
        bearer(a),
        'DELETE',
      );
      assert.deepEqual(r.body.data, {});
      const row = await snapshot(a.userId);
      assert.ok(row.deleted_at);
      assert.equal(row.withdrawal_reason, '직접 입력한 탈퇴 사유');
      assert.equal(await redis.read(a.userId), null);
      return r;
    });

    await test('deleted member / cookie and bearer rejected', async () => {
      await refresh(sessionCookie, 401);
      await me(a, 401);
    });
    await test('login / 401 / soft-deleted account excluded', () =>
      login(
        { loginId: a.loginId, password: newPassword },
        401,
        messages.login401,
      ));
    await test('register / 200 / reuses deleted email as a new identity', async () => {
      const oldRow = await snapshot(a.userId);
      const response = await signupAndActivate(aBody);
      assert.notEqual(response.body.data.userId, a.userId);
      assert.equal(response.body.data.role, 'MEMBER');
      assert.equal(response.body.data.status, 'ACTIVE');
      assert.deepEqual(await snapshot(a.userId), oldRow);
      assert.equal((await me(a, 401)).body.error.code, 'UNAUTHORIZED');
    });
    await test('update / 401 / deleted actor token rejected', () =>
      update(a, { name: '거부' }, 401, messages.unauthorized));
    await test('delete / 401 / deleted actor token rejected', () =>
      expectHttp(
        `/api/users/${a.userId}`,
        { reason: '직접 입력한 탈퇴 사유' },
        401,
        messages.unauthorized,
        bearer(a),
        'DELETE',
      ));
  } catch (error) {
    fatal = failure(error);
  } finally {
    try {
      Object.assign(redis, { consume, release });
      await clearRates();
      if (absentRequestId) {
        const absent = await records.find(absentRequestId);
        if (absent) await records.remove(absent);
        assert.equal(await records.find(absentRequestId), null);
      }
      const ids = [...emails];
      const rows = await db.query(
        'SELECT user_id,login_id FROM users WHERE login_id=ANY($1)',
        [ids],
      );
      for (const { user_id: id, login_id } of rows) {
        await verification.invalidate(id, login_id);
        await redis.clearLoginFailures(id);
        assert.equal(
          await redis.client.get(redis.loginFailurePrefix + id),
          null,
        );
        const session = await redis.read(id);
        if (session) await redis.revoke(id, session.sessionHash);
        assert.equal(await redis.read(id), null);
      }
      await db.query('DELETE FROM users WHERE login_id=ANY($1)', [ids]);
      const remaining = await db.query(
        'SELECT user_id,login_id FROM users WHERE login_id=ANY($1)',
        [ids],
      );
      assert.equal(remaining.length, 0);
      cleanup = { removed: rows.length, remaining: 0 };
    } catch (error) {
      fatal = failure(error);
      cleanup = { failed: true };
    }
    const summary = {
      runId,
      completedAt: new Date().toISOString(),
      origin,
      database: 'configured development PostgreSQL (real connection)',
      demoEnabled,
      failure500Method:
        'Temporary repository.save failure injection restored after each case, plus Dashboard headers when demoEnabled',
      metadata,
      total: results.length,
      passed: results.filter((r) => r.passed).length,
      failed: results.filter((r) => !r.passed).length,
      fatal: fatal ?? null,
      cleanup,
      results,
    };
    mkdirSync(resolve(__dirname, 'reports'), { recursive: true });
    writeFileSync(reportPath, JSON.stringify(summary, null, 2) + '\n');
    console.log(
      `LIVE_TEST_SUMMARY ${JSON.stringify({ ...summary, results: undefined })}`,
    );
    console.log(`LIVE_TEST_REPORT ${reportPath}`);
    if (process.argv.includes('--keep-running') && !fatal && !summary.failed) {
      console.log(
        `LIVE_SERVER_RUNNING ${origin}; all test fixtures removed; failure injection disabled`,
      );
    } else {
      await app.close();
      process.exitCode = fatal || summary.failed ? 1 : 0;
    }
  }
}
main().catch((error) => {
  console.error('LIVE_TEST_STARTUP_FAILED ' + failure(error));
  process.exitCode = 1;
});
