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
  event: EventScript[];
}
const collection = JSON.parse(
  readFileSync(
    join(__dirname, '../postman/user-api.postman_collection.json'),
    'utf8',
  ),
) as { event: EventScript[]; item: { item: Item[] }[] };
const requests = collection.item.flatMap((folder) => folder.item);
const original = {
  resetCode: '123456',
  resetVerificationId: 'old',
  resetToken: 'previous',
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
) {
  const vars = new Map<string, unknown>(Object.entries(original));
  const local = new Map<string, unknown>([
    ['loginId', 'member@example.org'],
    ['otherLoginIdOverride', 'other@example.org'],
    ['passwordPlain', 'test password'],
  ]);
  const failed: string[] = [];
  const type = (value: unknown) =>
    Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  const pm = {
    info: { requestName: item.name },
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
  for (const event of [...collection.event, ...item.event]) {
    if (
      event.listen === 'test' ||
      (event.listen === 'prerequest' && item.name === '01 회원가입')
    )
      new Script(event.script.exec.join('\n')).runInNewContext({ pm });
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
  expect(proof.vars).not.toHaveProperty('resetVerificationId');
  const reset = run(byName('새 비밀번호 설정'), ok({}));
  expect(reset.failed).toEqual([]);
  expect(reset.vars).not.toHaveProperty('resetToken');
});
