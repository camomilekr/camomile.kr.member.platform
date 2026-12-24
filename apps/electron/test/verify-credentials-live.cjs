// Electron 프로세스에서 실제 OS 보안 저장소를 사용합니다. 서버·회원 데이터는 사용하지 않습니다.
const { app, safeStorage } = require('electron');
const { mkdtemp, readdir, readFile, rm } = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { CredentialStore } = require('../dist/credential-store');
let directory;
app
  .whenReady()
  .then(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'credential-os-'));
    const cipher = {
      available: () => safeStorage.isAsyncEncryptionAvailable(),
      encrypt: (value) => safeStorage.encryptStringAsync(value),
      decrypt: (value) => safeStorage.decryptStringAsync(value),
    };
    const check = (ok, name) => {
      if (!ok) throw new Error(name);
      console.log(`PASS ${name}`);
    };
    check(await cipher.available(), 'OS encryption available');
    const credentials = {
      loginId: 'os-smoke@example.invalid',
      password: 'Synthetic fixture only 12345',
    };
    const store = new CredentialStore(
      directory,
      'https://credential-smoke.invalid',
      cipher,
    );
    check(await store.save(credentials), 'save with OS encryption');
    const names = await readdir(path.join(directory, 'credentials'));
    const bytes = await readFile(path.join(directory, 'credentials', names[0]));
    check(
      !bytes.includes(Buffer.from(credentials.loginId)) &&
        !bytes.includes(Buffer.from(credentials.password)),
      'no plaintext credentials on disk',
    );
    const reopened = new CredentialStore(
      directory,
      'https://credential-smoke.invalid/login',
      cipher,
    );
    const result = await reopened.read();
    check(
      result.credentials?.loginId === credentials.loginId &&
        result.credentials?.password === credentials.password,
      'restore from persisted OS ciphertext',
    );
    check(await reopened.remove(), 'delete credentials');
    check(
      (await store.read()).credentials === null,
      'deleted credentials stay absent',
    );
  })
  .catch(() => {
    console.error('FAIL OS credential smoke (no credential details logged)');
    process.exitCode = 1;
  })
  .finally(async () => {
    if (directory) await rm(directory, { recursive: true, force: true });
    app.exit(process.exitCode ?? 0);
  });
