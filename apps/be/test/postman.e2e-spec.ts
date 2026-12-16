import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { strict as assert } from 'node:assert';

interface EventScript {
  listen: string;
  script: { exec: string[] };
}
interface Item {
  name: string;
  request: { url: { path: string[] } };
  event: EventScript[];
}
const collection = JSON.parse(
  readFileSync(
    join(__dirname, '../postman/user-api.postman_collection.json'),
    'utf8',
  ),
) as { event: EventScript[]; item: { item: Item[]; event?: EventScript[] }[] };
const requests = collection.item.flatMap((folder) => folder.item);
const original = {
  resetCode: '123456',
  resetVerificationId: 'old',
  resetToken: 'previous',
  resetTokenExpiresAt: 'old deadline',
  resetExpiresAt: 'old deadline',
  resetResendAvailableAt: 'old cooldown',
  resetAccount: 'member@example.org',
  verificationId: 'previous',
  verificationCode: '012345',
  expiresAt: 'old deadline',
  resendAvailableAt: 'old cooldown',
  userId: 1,
  accessToken: 'existing',
  currentPasswordPlain: 'existing password',
};
const metadata = {
  verificationId: 'next',
  expiresAt: '2026-12-16T01:00:00Z',
  resendAvailableAt: '2026-12-16T00:01:00Z',
};
const pending = {
  ...metadata,
  result: 'EMAIL_VERIFICATION_REQUIRED',
  status: 'CREATED',
};
const active = {
  result: 'AUTHENTICATED',
  status: 'ACTIVE',
  userId: 2,
  accessToken: 'replacement',
  accessTokenExpiresAt: metadata.expiresAt,
  createdAt: metadata.expiresAt,
  updatedAt: metadata.expiresAt,
  deletedAt: null,
};
const ok = (data: unknown) => ({ status: 200, data, error: null });
const failure = (status: number, code: string, message = '테스트 오류') => ({
  status,
  data: null,
  error: { code, message },
});

// Execute the collection's scripts, not copies of the decisions under test.
// Postman records assertion failures and continues running the remaining script.
function run(
  item: Item,
  body: ReturnType<typeof ok> | ReturnType<typeof failure>,
  cookie = false,
  initial: Record<string, unknown> = original,
  recoveryLoginId = 'member@example.org',
) {
  const vars = new Map<string, unknown>(Object.entries(initial));
  const local = new Map<string, unknown>([
    ['loginId', 'member@example.org'],
    ['recoveryLoginId', recoveryLoginId],
    ['newPasswordPlain', 'new test password'],
    ['otherLoginIdOverride', 'other@example.org'],
    ['passwordPlain', 'test password'],
  ]);
  const failed: string[] = [];
  const type = (value: unknown) =>
    Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  let skipped = false;
  const pm = {
    execution: {
      skipRequest: () => {
        skipped = true;
      },
    },
    info: { requestName: item.name },
    request: item.request,
    variables: {
      get: (k: string) => local.get(k) ?? vars.get(k),
      set: (k: string, v: unknown) => local.set(k, v),
    },
    collectionVariables: {
      get: (k: string) => vars.get(k),
      set: (k: string, v: unknown) => vars.set(k, v),
      unset: (k: string) => vars.delete(k),
    },
    response: {
      code: body.status,
      json: () => body,
      headers: {
        has: () => cookie,
        get: () => (cookie ? 'member.sid=test; HttpOnly' : null),
      },
      to: { have: { status: (n: number) => assert.equal(body.status, n) } },
    },
    test(name: string, check: () => void) {
      try {
        check();
      } catch (error) {
        if (!(error instanceof assert.AssertionError)) throw error;
        failed.push(name);
      }
    },
    expect(value: unknown) {
      const eql = (other: unknown) =>
        assert.deepEqual(structuredClone(value), structuredClone(other));
      const a = (expected: string) => assert.equal(type(value), expected);
      return {
        to: { eql, deep: { eql }, be: { a, an: a } },
        not: {
          to: {
            have: {
              property: (key: string) =>
                assert.equal(Object.hasOwn(value as object, key), false),
            },
          },
        },
      };
    },
  };
  const folder = collection.item.find((group) => group.item.includes(item));
  for (const event of [
    ...collection.event,
    ...(folder?.event ?? []),
    ...item.event,
  ]) {
    if (
      event.listen === 'test' ||
      (event.listen === 'prerequest' &&
        (item.name === '01 회원가입' || collection.item[7].item.includes(item)))
    )
      new Script(event.script.exec.join('\n')).runInNewContext({ pm });
    if (skipped) return { failed: ['skipped'], vars: Object.fromEntries(vars) };
  }
  return { failed, vars: Object.fromEntries(vars) };
}

function byName(name: string) {
  const item = requests.find((x) => x.name === name);
  if (!item) throw new Error('Missing Postman request: ' + name);
  return item;
}
const resend = byName('인증번호 재발송 (60초 이후)');
const signup = byName('01 회원가입');
const login = byName('02 로그인');

it('parses all scripts and reports unexpected errors without exceptions or variable changes', () => {
  for (const event of [
    ...collection.event,
    ...requests.flatMap((item) => item.event),
  ])
    new Script(event.script.exec.join('\n'));
  for (const item of requests) {
    const result = run(item, failure(503, 'SERVICE_UNAVAILABLE'));
    expect(result.failed).toContainEqual(expect.stringMatching(/^HTTP /));
    expect(result.failed).not.toContain('오류 응답 형식');
    expect(result.vars).toEqual(original);
    const invalid = run(item, ok(null));
    expect(invalid.failed.length).toBeGreaterThan(0);
    expect(invalid.vars).toEqual(original);
  }
});
it('checks expected conflicts and rejects unexpected conflicts without clearing the prior request', () => {
  const duplicate = failure(409, 'CONFLICT', '이미 존재하는 회원입니다.');
  expect(run(byName('register 409 - 이메일 중복'), duplicate)).toEqual({
    vars: original,
    failed: [],
  });
  expect(run(signup, duplicate)).toEqual({
    vars: original,
    failed: ['HTTP 200'],
  });
});
it('preserves the old verification on cooldown, expiration and malformed success', () => {
  for (const response of [
    failure(429, 'TOO_MANY_REQUESTS'),
    failure(400, 'VERIFICATION_EXPIRED'),
    ok(null),
    ok({}),
    ok({ ...metadata, expiresAt: 'invalid' }),
  ]) {
    const result = run(resend, response);
    expect(result.failed).toHaveLength(1);
    expect(result.vars).toEqual(original);
  }
  const result = run(resend, ok(metadata));
  expect(result.failed).toEqual([]);
  expect(result.vars).toMatchObject(metadata);
  expect(result.vars).not.toHaveProperty('verificationCode');
});
it('keeps pending and authenticated login fields separate', () => {
  const waiting = run(login, ok(pending));
  expect(waiting.failed).toEqual([]);
  expect(waiting.vars).toMatchObject({
    ...metadata,
    userId: original.userId,
    accessToken: original.accessToken,
  });
  const signedIn = run(login, ok(active), true);
  expect(signedIn.failed).toEqual([]);
  expect(signedIn.vars).toMatchObject({
    userId: active.userId,
    accessToken: active.accessToken,
  });
  expect(run(login, ok({ ...active, accessToken: '' }), true).vars).toEqual(
    original,
  );
  expect(run(signup, ok(pending)).vars).toMatchObject(metadata);
  expect(
    run(byName('01b 이메일 활성화'), failure(400, 'INVALID_VERIFICATION_CODE'))
      .vars,
  ).toEqual(original);
  expect(
    run(byName('01b 이메일 활성화'), ok(active), true).vars,
  ).not.toHaveProperty('verificationId');
});

it.each(['01b 이메일 활성화', '06b 두 번째 회원 이메일 활성화'])(
  'clears only consumed activation data on PASSWORD_LOCKED for %s',
  (name) => {
    const item = byName(name);
    const locked = failure(
      403,
      'PASSWORD_LOCKED',
      '비밀번호를 5회 연속 잘못 입력하여 로그인이 제한되었습니다. 비밀번호를 재설정해 주세요.',
    );
    const remaining = { ...original } as Record<string, unknown>;
    for (const key of [
      'verificationId',
      'verificationCode',
      'expiresAt',
      'resendAvailableAt',
    ])
      delete remaining[key];
    expect(run(item, locked)).toEqual({ failed: [], vars: remaining });
    expect(run(item, locked, true).vars).toEqual(original);
    const forbidden = run(item, failure(403, 'FORBIDDEN'));
    expect(forbidden.failed).toHaveLength(1);
    expect(forbidden.vars).toEqual(original);
  },
);

it('only replaces the access token on a valid refresh response', () => {
  const refresh = byName('04 쿠키로 Access Token 갱신');
  expect(run(refresh, ok({ accessToken: active.accessToken })).vars).toEqual(
    original,
  );
  const result = run(
    refresh,
    ok({
      accessToken: active.accessToken,
      accessTokenExpiresAt: active.accessTokenExpiresAt,
    }),
  );
  expect(result.failed).toEqual([]);
  expect(result.vars).toEqual({ ...original, accessToken: active.accessToken });
});

it('keeps recovery variables separate and updates them only on valid success', () => {
  for (const name of ['비밀번호 찾기', '재설정 인증번호 재발송']) {
    const item = byName(name);
    expect(run(item, failure(429, 'TOO_MANY_REQUESTS')).vars).toEqual(original);
    const result = run(item, ok(metadata));
    expect(result.failed).toEqual([]);
    expect(result.vars).toMatchObject({
      verificationId: original.verificationId,
      resetVerificationId: metadata.verificationId,
      resetExpiresAt: metadata.expiresAt,
    });
    expect(result.vars).not.toHaveProperty('resetCode');
  }
  const verify = byName('재설정 인증번호 확인');
  expect(
    run(verify, ok({ resetToken: 'bad', expiresAt: metadata.expiresAt })).vars,
  ).toEqual(original);
  const proof = run(
    verify,
    ok({ resetToken: 'a'.repeat(43), expiresAt: metadata.expiresAt }),
  );
  expect(proof.failed).toEqual([]);
  expect(proof.vars.resetToken).toBe('a'.repeat(43));
  expect(proof.vars.resetTokenExpiresAt).toBe(metadata.expiresAt);
  expect(proof.vars).not.toHaveProperty('resetVerificationId');
  const reset = run(byName('새 비밀번호 설정'), ok({}));
  expect(reset.failed).toEqual([]);
  expect(
    Object.keys(reset.vars).filter((key) => key.startsWith('reset')),
  ).toEqual([]);
});

it('discards old grants only on valid forgot success and blocks cross-account reuse', () => {
  const forgot = byName('비밀번호 찾기');
  const address = '  Second@Example.org ';
  for (const error of [
    failure(429, 'TOO_MANY_REQUESTS'),
    failure(503, 'SERVICE_UNAVAILABLE'),
    ok({}),
  ]) {
    expect(run(forgot, error, false, original, address).vars).toEqual(original);
  }
  for (const item of collection.item[7].item.slice(1)) {
    expect(run(item, ok({}), false, original, address)).toEqual({
      failed: ['skipped'],
      vars: original,
    });
  }
  const started = run(forgot, ok(metadata), false, original, address);
  expect(started.failed).toEqual([]);
  expect(started.vars).toMatchObject({
    resetAccount: 'second@example.org',
    resetVerificationId: metadata.verificationId,
    resetExpiresAt: metadata.expiresAt,
    resetResendAvailableAt: metadata.resendAvailableAt,
  });
  for (const key of ['resetToken', 'resetTokenExpiresAt', 'resetCode'])
    expect(started.vars).not.toHaveProperty(key);
  const waiting = { ...started.vars, resetCode: '012345' };
  const resent = run(
    byName('재설정 인증번호 재발송'),
    failure(429, 'TOO_MANY_REQUESTS'),
    false,
    waiting,
    address,
  );
  expect(resent.vars).toEqual(waiting);
  const verified = run(
    byName('재설정 인증번호 확인'),
    ok({ resetToken: 'b'.repeat(43), expiresAt: metadata.expiresAt }),
    false,
    waiting,
    address,
  );
  expect(verified.failed).toEqual([]);
  expect(verified.vars.resetToken).toBe('b'.repeat(43));
  expect(run(byName('새 비밀번호 설정'), ok({}), false, verified.vars)).toEqual(
    { failed: ['skipped'], vars: verified.vars },
  );
  const done = run(
    byName('새 비밀번호 설정'),
    ok({}),
    false,
    verified.vars,
    address,
  );
  expect(done.failed).toEqual([]);
  expect(Object.keys(done.vars).some((key) => key.startsWith('reset'))).toBe(
    false,
  );
});

it('validates the login lock envelope and leaves variables intact', () => {
  const locked = failure(
    403,
    'PASSWORD_LOCKED',
    '비밀번호를 5회 연속 잘못 입력하여 로그인이 제한되었습니다. 비밀번호를 재설정해 주세요.',
  );
  expect(run(login, locked)).toEqual({ failed: ['HTTP 200'], vars: original });
  expect(run(login, { ...locked, status: 401 }).failed).toContain(
    '오류 응답 형식',
  );
});

it('checks dashboard fields and totals in the actual folder script', () => {
  const summary = byName('01. 회원 요약 통계');
  const data = {
    totalUsers: 2,
    totalAdmins: 1,
    todayRegistrations: 1,
    yesterdayRegistrations: 1,
    monthlyRegistrations: 2,
    todayLoginUsers: 1,
  };
  expect(run(summary, ok(data)).failed).toEqual([]);
  for (const extra of [
    { totalAdmins: -1 },
    { todayLoginUsers: '1' },
    { password: 'hidden' },
  ]) {
    expect(run(summary, ok({ ...data, ...extra })).failed).toContain(
      'Dashboard 응답 형식과 공개 필드',
    );
  }
  const status = byName('02. 회원 상태별 통계');
  const items = ['CREATED', 'ACTIVE', 'PAUSED'].map((status) => ({
    status,
    count: 1,
  }));
  expect(run(status, ok({ items, total: 3 })).failed).toEqual([]);
  expect(run(status, ok({ items, total: 4 })).failed).toContain(
    'Dashboard 응답 형식과 공개 필드',
  );
});

it('stores operator workflow variables only after validating profile, role and authentication state', () => {
  const [create, login, me, promote, relogin, check, demote] =
    collection.item[8].item;
  const profile = {
    userId: 2,
    loginId: 'admin@example.org',
    role: 'ADMIN',
    status: 'ACTIVE',
    name: '테스트',
    phone: '01012345678',
    createdAt: metadata.expiresAt,
    updatedAt: metadata.expiresAt,
    deletedAt: null,
  };
  const initial = {
    adminLoginId: profile.loginId,
    targetUserId: '3',
    adminUserId: 1,
    adminAccessToken: 'previous',
    targetAccessToken: 'previous',
  };
  const created = run(create, ok(profile), false, initial);
  expect(created).toEqual({ failed: [], vars: { ...initial, adminUserId: 2 } });
  const authenticated = run(
    login,
    ok({ ...active, ...profile }),
    true,
    created.vars,
  );
  expect(authenticated).toEqual({
    failed: [],
    vars: { ...created.vars, adminAccessToken: active.accessToken },
  });
  expect(run(me, ok(profile), false, authenticated.vars).failed).toEqual([]);
  const target = { ...profile, userId: 3, loginId: 'other@example.org' };
  const promoted = run(promote, ok(target), false, authenticated.vars);
  expect(promoted).toEqual({
    failed: [],
    vars: { ...authenticated.vars, targetLoginId: target.loginId },
  });
  const renewed = run(
    relogin,
    ok({ ...active, ...target }),
    true,
    promoted.vars,
  );
  expect(renewed).toEqual({
    failed: [],
    vars: { ...promoted.vars, targetAccessToken: active.accessToken },
  });
  expect(run(check, ok(target), false, renewed.vars).failed).toEqual([]);
  const released = run(
    demote,
    ok({ ...target, role: 'MEMBER' }),
    false,
    renewed.vars,
  );
  expect(released.failed).toEqual([]);
  expect(released.vars).not.toHaveProperty('targetAccessToken');
  for (const item of collection.item[8].item)
    expect(
      run(item, failure(401, 'UNAUTHORIZED'), false, initial).vars,
    ).toEqual(initial);
  for (const [item, data] of [
    [create, profile],
    [promote, target],
  ] as const) {
    for (const patch of [
      { accessToken: 'unexpected' },
      { role: 'MEMBER' },
      { status: 'CREATED' },
    ]) {
      const invalid = run(item, ok({ ...data, ...patch }), false, initial);
      expect(invalid.failed).toHaveLength(1);
      expect(invalid.vars).toEqual(initial);
    }
  }
});

it('checks Dashboard Simulation responses without changing collection variables', () => {
  const items = collection.item[10].item;
  const error = failure(500, 'INTERNAL_SERVER_ERROR');
  const success = ok({ totalUsers: 1 });
  const responses = [
    error,
    success,
    error,
    failure(400, 'BAD_REQUEST'),
    success,
  ];
  expect(items).toHaveLength(responses.length);
  items.forEach((item, index) => {
    expect(run(item, responses[index])).toEqual({ vars: original, failed: [] });
  });
});
