const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const {
  developmentRendererUrl,
  productionRendererUrl,
  isAllowedNavigation,
} = require('../dist/renderer-url.js');

test('기본 localhost, 로컬 HTTP와 배포 HTTPS 주소를 검증합니다', () => {
  assert.equal(productionRendererUrl(), 'http://localhost:5173/');
  for (const value of [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://[::1]:5173',
  ]) {
    assert.equal(productionRendererUrl(value), new URL(value).href);
  }
  assert.equal(developmentRendererUrl, 'http://localhost:5173/');
  assert.equal(
    productionRendererUrl('https://members.example.com'),
    'https://members.example.com/',
  );
  assert.equal(
    productionRendererUrl('https://members.example.com/login'),
    'https://members.example.com/login',
  );
  for (const value of [
    '',
    'invalid',
    'http://members.example.com',
    'file:///index.html',
    'https://user:password@members.example.com',
  ]) {
    assert.throws(() => productionRendererUrl(value));
  }
});

test('같은 Origin의 경로 이동만 허용합니다', () => {
  const base = 'https://members.example.com/login';
  for (const target of [
    'https://members.example.com/users',
    'https://members.example.com/login?next=/dashboard#form',
  ]) {
    assert.equal(isAllowedNavigation(target, base), true);
  }
  for (const target of [
    'https://members.example.com.attacker.test',
    'https://attacker.test',
    'http://members.example.com',
    'https://members.example.com:444',
    'javascript:alert(1)',
    'blob:https://members.example.com/id',
    'file:///tmp/index.html',
    'https://user@members.example.com',
    'invalid',
  ]) {
    assert.equal(isAllowedNavigation(target, base), false);
  }
});

test('패키징 설정은 배포 주소를 검증하고 플랫폼별 타깃을 정의합니다', () => {
  const configPath = path.resolve(__dirname, '../electron-builder.cjs');
  const valid = spawnSync(
    process.execPath,
    [
      '-e',
      'process.stdout.write(JSON.stringify(require(process.argv[1])))',
      configPath,
    ],
    {
      env: {
        ...process.env,
        ELECTRON_RENDERER_URL: 'https://members.example.com',
      },
      encoding: 'utf8',
    },
  );
  assert.equal(valid.status, 0, valid.stderr);
  const config = JSON.parse(valid.stdout);
  assert.equal(
    config.extraMetadata.rendererUrl,
    'https://members.example.com/',
  );
  assert.deepEqual(config.win.target, [{ target: 'nsis', arch: ['x64'] }]);
  assert.deepEqual(config.mac.target, [
    { target: 'dmg', arch: ['arm64', 'x64'] },
    { target: 'zip', arch: ['arm64', 'x64'] },
  ]);
  for (const address of ['', 'http://members.example.com']) {
    const invalid = spawnSync(
      process.execPath,
      ['-e', 'require(process.argv[1])', configPath],
      {
        env: { ...process.env, ELECTRON_RENDERER_URL: address },
        encoding: 'utf8',
      },
    );
    assert.notEqual(invalid.status, 0);
  }
});
