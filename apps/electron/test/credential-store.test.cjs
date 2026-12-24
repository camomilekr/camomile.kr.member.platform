const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  mkdtemp,
  readdir,
  readFile,
  writeFile,
  copyFile,
  rm,
  stat,
} = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const { CredentialStore } = require('../dist/credential-store');

// OS 암호화 자체는 Electron 실제 프로세스에서 별도로 검증합니다.
function cipherDouble() {
  const values = new Map();
  return {
    enabled: true,
    fail: false,
    rotate: false,
    writes: 0,
    async available() {
      return this.enabled;
    },
    async encrypt(value) {
      if (this.fail) throw new Error('encryption unavailable');
      this.writes++;
      const token = randomUUID();
      values.set(token, value);
      return Buffer.from(token);
    },
    async decrypt(value) {
      const result = values.get(value.toString());
      if (!result) throw new Error('invalid data');
      return { result, shouldReEncrypt: this.rotate };
    },
  };
}
async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'credential-unit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cipher = cipherDouble();
  const store = new CredentialStore(
    root,
    'https://member.example/login',
    cipher,
  );
  const file = async () =>
    path.join(
      root,
      'credentials',
      (await readdir(path.join(root, 'credentials')))[0],
    );
  return { root, cipher, store, file };
}
const credentials = {
  loginId: 'test@example.invalid',
  password: ' 공백과 Unicode 비밀번호 12345 ',
};

test('OS 암호화 결과만 저장하고 재시작·같은 Origin 경로에서 복원합니다', async (t) => {
  const { root, cipher, store, file } = await fixture(t);
  assert.deepEqual(await store.read(), { available: true, credentials: null });
  assert.equal(await store.save(credentials), true);
  const bytes = await readFile(await file());
  assert.equal(bytes.includes(Buffer.from(credentials.loginId)), false);
  assert.equal(bytes.includes(Buffer.from(credentials.password)), false);
  if (process.platform !== 'win32')
    assert.equal((await stat(await file())).mode & 0o777, 0o600);
  const restarted = new CredentialStore(
    root,
    'https://member.example/other',
    cipher,
  );
  assert.deepEqual((await restarted.read()).credentials, credentials);
});

test('Origin·포트별 격리와 다른 Origin 파일 복사 거부', async (t) => {
  const { root, cipher, store, file } = await fixture(t);
  await store.save(credentials);
  const first = await file();
  const other = new CredentialStore(root, 'https://member.example:444', cipher);
  assert.equal((await other.read()).credentials, null);
  await other.save({ ...credentials, loginId: 'other@example.invalid' });
  const second = (await readdir(path.join(root, 'credentials')))
    .map((name) => path.join(root, 'credentials', name))
    .find((name) => name !== first);
  await copyFile(first, second);
  assert.equal((await other.read()).credentials, null);
  assert.ok((await other.read()).error);
});

test('암호화 불가·입력 오류·암호화 실패 시 평문 저장 없이 기존 값을 보존합니다', async (t) => {
  const { cipher, store } = await fixture(t);
  cipher.enabled = false;
  assert.equal(await store.save(credentials), false);
  assert.deepEqual(await store.read(), { available: false, credentials: null });
  cipher.enabled = true;
  await store.save(credentials);
  for (const input of [
    null,
    {},
    { loginId: 'a', password: '' },
    { loginId: 'a', password: 'x'.repeat(129) },
  ])
    assert.equal(await store.save(input), false);
  cipher.fail = true;
  assert.equal(
    await store.save({ ...credentials, password: 'replacement' }),
    false,
  );
  assert.deepEqual((await store.read()).credentials, credentials);
});

test('저장 손상과 키 교체를 처리하고 삭제를 반복할 수 있습니다', async (t) => {
  const { cipher, store, file } = await fixture(t);
  await store.save(credentials);
  cipher.rotate = true;
  assert.deepEqual((await store.read()).credentials, credentials);
  assert.equal(cipher.writes, 2);
  await writeFile(await file(), 'corrupt');
  assert.equal((await store.read()).credentials, null);
  assert.ok((await store.read()).error);
  assert.equal(await store.remove(), true);
  assert.equal(await store.remove(), true);
  assert.equal((await store.read()).credentials, null);
});

test('동시 저장·삭제는 호출 순서로 처리하고 임시 파일을 남기지 않습니다', async (t) => {
  const { root, store } = await fixture(t);
  assert.deepEqual(
    await Promise.all([store.save(credentials), store.remove()]),
    [true, true],
  );
  assert.equal((await store.read()).credentials, null);
  assert.deepEqual(await readdir(path.join(root, 'credentials')), []);
});
