/* eslint-disable @typescript-eslint/no-require-imports -- Verify the compiled CommonJS Nest entrypoint with real PostgreSQL. */
/* Live HTTP verification against the configured development PostgreSQL database.
 * Uses only run-specific users; restores injected methods and removes its users.
 * --keep-running leaves the verified Nest server listening after the tests.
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
    'updatedAt',
    'userId',
  ]);
}
function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        /password|token|cookie/i.test(k) ? '[Redacted]' : redact(v),
      ]),
    );
  return value;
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
  app.useLogger(app.get(Logger));
  app.useGlobalInterceptors(new LoggerErrorInterceptor());
  app.enableShutdownHooks(['SIGINT', 'SIGTERM']);
  const db = app.get(DataSource);
  const repository = app.get(UserRepository);
  const jwt = app.get(JwtService);
  const { ConfigService } = require('@nestjs/config');
  const config = app.get(ConfigService);
  const reportPath = resolve(__dirname, 'reports/user-live.latest.json');
  let fatal;
  let cleanup;
  let metadata;
  await app.listen(port, '127.0.0.1');
  console.log(`LIVE_SERVER_READY ${origin}`);

  async function http(path, body, token, method = 'POST', raw = false, cookie) {
    const response = await fetch(origin + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
        ...(token !== undefined ? { Authorization: token } : {}),
      },
      body: raw ? body : JSON.stringify(body),
    });
    const json = await response.json();
    const cookieHeader = response.headers.getSetCookie()[0];
    if (response.status === 200 && cookieHeader && json.data?.loginId)
      sessionCookies.set(json.data.loginId, cookieHeader.split(';')[0]);
    return { status: response.status, body: json };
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
      const response = await work();
      results.push({
        name,
        passed: true,
        ...(response?.body ? { response: redact(response) } : {}),
      });
      console.log(`PASS ${name}`);
      return response;
    } catch (error) {
      results.push({
        name,
        passed: false,
        error: `${error.name}: ${error.message}`,
      });
      console.log(`FAIL ${name}: ${error.name}`);
      return undefined;
    }
  }
  const bearer = (user) => `Bearer ${user.accessToken}`;
  const register = (body, status = 200, message) =>
    expectHttp('/api/auth/register', body, status, message);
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
  const logout = (
    user,
    body,
    status = 200,
    message,
    authorization = bearer(user),
  ) =>
    expectHttp('/api/auth/logout', body, status, message, authorization, 'PUT');
  const credentials = (user) => ({
    loginId: user.loginId,
    password: oldPassword,
  });
  const sign = (userId, type = 'access', extra = {}, overrides = {}) =>
    jwt.signAsync(
      { userId, type, ...extra },
      {
        secret: config.getOrThrow('JWT_SECRET'),
        algorithm: 'HS256',
        issuer: 'member-platform',
        audience: 'member-platform',
        jwtid: randomUUID(),
        expiresIn: '1d',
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
    repository.save = async function () {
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
    assert.equal(metadata.tables.length, 2);
    assert.ok(metadata.tables.every((row) => row.rowsecurity));
    const aBody = fixture('member-a');
    const bBody = fixture('member-b');
    const adminBody = fixture('admin');
    let a = (
      await test('register / 200 / MEMBER registration', () => register(aBody))
    )?.body.data;
    let b = (
      await test('register / 200 / second MEMBER', () => register(bBody))
    )?.body.data;
    let admin = (
      await test('register / 200 / admin fixture initially MEMBER', () =>
        register(adminBody))
    )?.body.data;
    assert.ok(a && b && admin, 'Fixture registration must succeed');
    await db.query(
      'UPDATE users SET role=$1, updated_at=CURRENT_TIMESTAMP WHERE user_id=$2 AND login_id=$3',
      ['ADMIN', admin.userId, admin.loginId],
    );
    await test('register / JWT 1d and 30d, Argon2id hash and session persisted', async () => {
      for (const [token, seconds, type] of [
        [a.accessToken, 86400, 'access'],
        [a.refreshToken, 2592000, 'refresh'],
      ]) {
        const claims = jwt.decode(token);
        assert.equal(claims.exp - claims.iat, seconds);
        assert.equal(claims.type, type);
      }
      const state = await snapshot(a.userId);
      assert.ok(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/.test(state.password));
      assert.ok(await require('argon2').verify(state.password, oldPassword));
      const sessions = await db.query(
        'SELECT refresh_token FROM user_refresh_sessions WHERE user_id=$1',
        [a.userId],
      );
      assert.equal(sessions[0].refresh_token, a.refreshToken);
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
    const first = a;
    const loggedIn =
      await test('login / 200 / issue access and preserve refresh', async () => {
        const response = await login(credentials(a));
        assert.notEqual(response.body.data.accessToken, a.accessToken);
        assert.equal(response.body.data.refreshToken, a.refreshToken);
        assert.ok(
          new Date(response.body.data.lastLoginAt) >= new Date(a.lastLoginAt),
        );
        return response;
      });
    a = loggedIn.body.data;
    await test('update / 401 / previous login accessToken revoked', () =>
      update(first, { name: '거부' }, 401, messages.unauthorized));
    for (const [label, token] of [
      ['missing', null],
      ['expired', await sign(a.userId, 'refresh', {}, { expiresIn: -1 })],
      ['invalid', 'invalid-refresh'],
      ['wrong user', b.refreshToken],
    ]) {
      await db.query(
        'UPDATE users SET refresh_token=$1, updated_at=CURRENT_TIMESTAMP WHERE user_id=$2',
        [token, a.userId],
      );
      const response =
        await test(`login / 200 / replaces ${label} refreshToken`, async () => {
          const r = await login(credentials(a));
          assert.notEqual(r.body.data.refreshToken, token);
          return r;
        });
      if (response) a = response.body.data;
    }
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
      ['refresh as access', `Bearer ${a.refreshToken}`],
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
      ['valid JWT absent from DB', `Bearer ${await sign(a.userId)}`],
    ];
    for (const [label, header] of badHeaders) {
      const auth = header === null ? undefined : header;
      await test(`logout / 401 / ${label}`, () =>
        expectHttp(
          '/api/auth/logout',
          credentials(a),
          401,
          messages.unauthorized,
          auth,
          'PUT',
        ));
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
    for (const field of ['loginId', 'password'])
      for (const mode of ['missing', 'null', 'empty']) {
        const body = credentials(a);
        if (mode === 'missing') delete body[field];
        else body[field] = mode === 'null' ? null : '';
        await test(`logout / 400 / ${field} ${mode}`, () =>
          logout(a, body, 400, messages.bad));
      }
    await test('logout / 400 / oversized password', () =>
      logout(
        a,
        { ...credentials(a), password: 'z'.repeat(129) },
        400,
        messages.bad,
      ));
    await test('logout / 401 / password mismatch', () =>
      logout(
        a,
        { ...credentials(a), password: 'wrong password' },
        401,
        messages.unauthorized,
      ));
    await test('logout / 403 / another user', () =>
      logout(a, credentials(b), 403, messages.unauthorized));
    await test('logout / 403 / nonexistent loginId', () =>
      logout(
        a,
        { loginId: absent.loginId, password: oldPassword },
        403,
        messages.unauthorized,
      ));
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
    for (const endpoint of ['login', 'logout', 'update']) {
      const before = await snapshot(a.userId);
      const sessionsBefore = await db.query(
        'SELECT * FROM user_refresh_sessions WHERE user_id=$1',
        [a.userId],
      );
      await fault(
        `${endpoint} / 500 / injected storage failure preserves user and session`,
        () =>
          endpoint === 'login'
            ? login(credentials(a), 500, messages.internal)
            : endpoint === 'logout'
              ? logout(a, credentials(a), 500, messages.internal)
              : update(
                  a,
                  { name: '롤백', password: newPassword },
                  500,
                  messages.internal,
                ),
        async () => {
          assert.deepEqual(await snapshot(a.userId), before);
          assert.deepEqual(
            await db.query(
              'SELECT * FROM user_refresh_sessions WHERE user_id=$1',
              [a.userId],
            ),
            sessionsBefore,
          );
        },
      );
    }
    await test('update / 200 / profile changes preserve credentials', async () => {
      const response = await update(a, {
        name: 'profile',
        phone: '01012345677',
      });
      assertProfile(response.body.data);
      const state = await snapshot(a.userId);
      assert.equal(state.access_token, a.accessToken);
      assert.equal(state.refresh_token, a.refreshToken);
      return response;
    });
    await test('update / 200 / MEMBER changes own profile/password, rotates both tokens', async () => {
      const response = await update(a, {
        name: '정보 수정 완료',
        phone: '01098765432',
        password: newPassword,
      });
      const value = response.body.data;
      assert.equal(value.name, '정보 수정 완료');
      assert.equal(value.phone, '01098765432');
      assert.equal(value.loginId, a.loginId);
      assertProfile(value);
      const state = await snapshot(a.userId);
      assert.notEqual(state.access_token, a.accessToken);
      assert.notEqual(state.refresh_token, a.refreshToken);
      assert.ok(
        new Date(state.password_changed_at) > new Date(a.passwordChangedAt),
      );
      assert.equal(
        (
          await db.query(
            'SELECT refresh_token FROM user_refresh_sessions WHERE user_id=$1',
            [a.userId],
          )
        )[0].refresh_token,
        state.refresh_token,
      );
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
    b = (await login(credentials(b))).body.data;
    await db.query(
      'UPDATE users SET role=$1, updated_at=CURRENT_TIMESTAMP WHERE user_id=$2',
      ['MEMBER', admin.userId],
    );
    await test('update / 403 / current DB role overrides old administrator session', () =>
      update(admin, { name: '거부' }, 403, messages.unauthorized, b.userId));
    const loggedOut =
      await test('logout / 200 / nulls both tokens and deletes refresh session', async () => {
        const r = await logout(a, {
          loginId: a.loginId,
          password: newPassword,
        });
        assert.deepEqual(r.body.data, {});
        const state = await snapshot(a.userId);
        assert.equal(state.access_token, null);
        assert.equal(state.refresh_token, null);
        assert.equal(
          (
            await db.query(
              'SELECT count(*)::int AS count FROM user_refresh_sessions WHERE user_id=$1',
              [a.userId],
            )
          )[0].count,
          0,
        );
        return r;
      });
    assert.ok(loggedOut);
    await test('logout / 401 / logged-out accessToken cannot be reused', () =>
      logout(
        a,
        { loginId: a.loginId, password: newPassword },
        401,
        messages.unauthorized,
      ));
    await test('update / 401 / logged-out accessToken cannot update profile', () =>
      update(a, { name: '거부' }, 401, messages.unauthorized));
    await test('login / 200 / re-login after logout creates fresh refreshToken', async () => {
      const r = await login({ loginId: a.loginId, password: newPassword });
      assert.notEqual(r.body.data.refreshToken, a.refreshToken);
      return r;
    });
    a = (await login({ loginId: a.loginId, password: newPassword })).body.data;
    const sessionCookie = sessionCookies.get(a.loginId);
    async function refreshMe(authorization) {
      const previous = a.accessToken;
      const response = await expectHttp(
        '/api/auth/me',
        undefined,
        200,
        undefined,
        authorization,
        'GET',
        false,
        sessionCookie,
      );
      const next = response.body.data;
      const claims = await jwt.verifyAsync(next.accessToken, {
        secret: config.getOrThrow('JWT_SECRET'),
        algorithms: ['HS256'],
        issuer: 'member-platform',
        audience: 'member-platform',
      });
      assert.equal(claims.exp - claims.iat, 86400);
      assert.ok(Math.abs(claims.iat - Math.floor(Date.now() / 1000)) < 5);
      assert.notEqual(next.accessToken, previous);
      assert.equal(next.refreshToken, a.refreshToken);
      assert.equal((await snapshot(a.userId)).access_token, next.accessToken);
      a = next;
      return response;
    }
    await test('auth/me / 200 / renews accessToken for one day using the Redis session', () =>
      refreshMe());
    await test('auth/me / 401 / session cookie missing', () =>
      expectHttp(
        '/api/auth/me',
        undefined,
        401,
        messages.unauthorized,
        undefined,
        'GET',
      ));
    await test('auth/me / 401 / invalid session cookie', () =>
      expectHttp(
        '/api/auth/me',
        undefined,
        401,
        messages.unauthorized,
        undefined,
        'GET',
        false,
        'member.sid=' + 'a'.repeat(64),
      ));
    await test('users list / 200 / MEMBER may query all profiles without credentials', async () => {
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
      return {
        ...r,
        body: {
          ...r.body,
          data: {
            ...r.body.data,
            items: r.body.data.items.filter((profile) =>
              [a.userId, b.userId, admin.userId].includes(profile.userId),
            ),
          },
        },
      };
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
    const redis = app.get(SessionRedisService);
    const sessionId = decodeURIComponent(sessionCookie.split('=')[1])
      .slice(2)
      .split('.')[0];
    const redisKey = `member-platform:development:session:${sessionId}`;
    const redisData = JSON.parse(await redis.client.get(redisKey));
    await test('Redis session / stores the refreshToken server-side with bounded TTL', async () => {
      assert.equal(redisData.auth.refreshToken, a.refreshToken);
      assert.equal(redisData.auth.userId, String(a.userId));
      const ttl = await redis.client.ttl(redisKey);
      assert.ok(ttl > 0 && ttl <= 2592000);
    });
    await test('auth/me / 200 / ignores invalid Authorization when the Redis cookie is valid', () =>
      refreshMe('Bearer invalid'));
    await test('auth/me / 200 / ignores another users Authorization identity', () =>
      refreshMe(bearer(b)));
    await test('auth/me / 401 / missing Redis session cannot fall back to valid Authorization', () =>
      expectHttp(
        '/api/auth/me',
        undefined,
        401,
        messages.unauthorized,
        bearer(a),
        'GET',
      ));
    await test('auth/me / 401 / Redis refresh JWT expiry is enforced', async () => {
      const invalid = {
        ...redisData,
        auth: {
          ...redisData.auth,
          refreshToken: await sign(a.userId, 'refresh', {}, { expiresIn: -1 }),
        },
      };
      await redis.client.set(redisKey, JSON.stringify(invalid), {
        KEEPTTL: true,
      });
      try {
        return await expectHttp(
          '/api/auth/me',
          undefined,
          401,
          messages.unauthorized,
          bearer(a),
          'GET',
          false,
          sessionCookie,
        );
      } finally {
        await redis.client.set(redisKey, JSON.stringify(redisData), {
          KEEPTTL: true,
        });
      }
    });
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
        return await refreshMe();
      });
    }
    await test('lifecycle / timestamps are present and creation time is preserved', async () => {
      assert.equal(typeof a.createdAt, 'string');
      assert.equal(typeof a.updatedAt, 'string');
      assert.equal(a.createdAt, first.createdAt);
      assert.equal(a.deletedAt, null);
      assert.ok(Date.parse(a.updatedAt) > Date.parse(first.updatedAt));
    });
    await test('delete / 400 / invalid userId', () =>
      expectHttp(
        '/api/users/invalid',
        undefined,
        400,
        messages.bad,
        bearer(a),
        'DELETE',
      ));
    await test('delete / 401 / missing authorization', () =>
      expectHttp(
        `/api/users/${a.userId}`,
        undefined,
        401,
        messages.unauthorized,
        undefined,
        'DELETE',
      ));
    await test('delete / 403 / MEMBER deleting another user', () =>
      expectHttp(
        `/api/users/${b.userId}`,
        undefined,
        403,
        messages.unauthorized,
        bearer(a),
        'DELETE',
      ));
    await fault(
      'delete / 500 / failed storage preserves live user/session',
      () =>
        expectHttp(
          `/api/users/${a.userId}`,
          undefined,
          500,
          messages.internal,
          bearer(a),
          'DELETE',
        ),
      async () => {
        assert.equal((await snapshot(a.userId)).deleted_at, null);
        assert.equal((await snapshot(a.userId)).access_token, a.accessToken);
        assert.equal(
          (
            await db.query(
              'SELECT count(*)::int AS count FROM user_refresh_sessions WHERE user_id=$1',
              [a.userId],
            )
          )[0].count,
          1,
        );
      },
    );
    await test('delete / 200 / ADMIN deletes another user and preserves the row', async () => {
      const r = await expectHttp(
        `/api/users/${admin.userId}`,
        undefined,
        200,
        undefined,
        bearer(b),
        'DELETE',
      );
      assert.deepEqual(r.body.data, {});
      assert.ok((await snapshot(admin.userId)).deleted_at);
      return r;
    });
    await test('delete / 404 / ADMIN target already deleted', () =>
      expectHttp(
        `/api/users/${admin.userId}`,
        undefined,
        404,
        messages.missing,
        bearer(b),
        'DELETE',
      ));
    await test('delete / 200 / MEMBER self delete revokes tokens and refresh session', async () => {
      const r = await expectHttp(
        `/api/users/${a.userId}`,
        undefined,
        200,
        undefined,
        bearer(a),
        'DELETE',
      );
      assert.deepEqual(r.body.data, {});
      const row = await snapshot(a.userId);
      assert.ok(row.deleted_at);
      assert.equal(row.access_token, null);
      assert.equal(row.refresh_token, null);
      assert.equal(
        (
          await db.query(
            'SELECT count(*)::int AS count FROM user_refresh_sessions WHERE user_id=$1',
            [a.userId],
          )
        )[0].count,
        0,
      );
      return r;
    });
    await test('auth/me / 401 / soft-deleted server session revoked', () =>
      expectHttp(
        '/api/auth/me',
        undefined,
        401,
        messages.unauthorized,
        undefined,
        'GET',
        false,
        sessionCookie,
      ));
    await test('login / 401 / soft-deleted account excluded', () =>
      login(
        { loginId: a.loginId, password: newPassword },
        401,
        messages.login401,
      ));
    await test('register / 409 / deleted email remains reserved', () =>
      register(aBody, 409, messages.conflict));
    await test('update / 401 / deleted actor token rejected', () =>
      update(a, { name: '거부' }, 401, messages.unauthorized));
    await test('delete / 401 / deleted actor token rejected', () =>
      expectHttp(
        `/api/users/${a.userId}`,
        undefined,
        401,
        messages.unauthorized,
        bearer(a),
        'DELETE',
      ));
  } catch (error) {
    fatal = `${error.name}: ${error.message}`;
    console.log(`LIVE_TEST_FATAL ${error.name}`);
  } finally {
    try {
      const fixtureSessions = await db.query(
        'SELECT s.redis_session_id FROM user_refresh_sessions s JOIN users u ON u.user_id=s.user_id WHERE u.login_id=ANY($1::varchar[])',
        [[...emails]],
      );
      for (const record of fixtureSessions)
        if (record.redis_session_id)
          await new Promise((resolve, reject) =>
            app
              .get(SessionRedisService)
              .store.destroy(record.redis_session_id, (error) =>
                error ? reject(error) : resolve(),
              ),
          );
      const deleted = await db.query(
        'WITH deleted AS (DELETE FROM users WHERE login_id = ANY($1::varchar[]) RETURNING user_id) SELECT user_id FROM deleted',
        [[...emails]],
      );
      const remaining = await db.query(
        'SELECT count(*)::int AS count FROM users WHERE login_id = ANY($1::varchar[])',
        [[...emails]],
      );
      const orphans = await db.query(
        'SELECT count(*)::int AS count FROM user_refresh_sessions WHERE user_id = ANY($1::int[])',
        [deleted.map((row) => row.user_id)],
      );
      cleanup = {
        deletedUsers: deleted.length,
        remainingTestUsers: remaining[0].count,
        remainingTestSessions: orphans[0].count,
      };
      assert.equal(cleanup.remainingTestUsers, 0);
      assert.equal(cleanup.remainingTestSessions, 0);
    } catch (error) {
      cleanup = { error: `${error.name}: ${error.message}` };
      fatal ||= 'Cleanup failed';
    }
    const summary = {
      runId,
      completedAt: new Date().toISOString(),
      origin,
      database: 'configured development PostgreSQL (real connection)',
      failure500Method:
        'Temporary repository.save failure injection in this process only; restored after each case',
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
  console.error(`LIVE_TEST_STARTUP_FAILED ${error.name}: ${error.message}`);
  process.exitCode = 1;
});
