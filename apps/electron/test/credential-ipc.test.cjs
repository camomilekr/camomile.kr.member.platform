const assert = require('node:assert/strict');
const { test } = require('node:test');
const { mkdtempSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const directory = mkdtempSync(path.join(os.tmpdir(), 'credential-ipc-'));
const handlers = new Map();
const electronPath = require.resolve('electron');
require.cache[electronPath] = {
  id: electronPath,
  filename: electronPath,
  loaded: true,
  exports: {
    app: { getPath: () => directory },
    BrowserWindow: { fromWebContents: (sender) => (sender.owned ? {} : null) },
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    safeStorage: { isAsyncEncryptionAvailable: async () => false },
    dialog: { showMessageBox: async () => ({ response: 0 }) },
  },
};
const {
  registerCredentialIpc,
  trustedCredentialSender,
} = require('../dist/credential-ipc');
const base = 'http://localhost:5173/';
function event(url = base) {
  const frame = { url };
  return {
    sender: { isDestroyed: () => false, owned: true, mainFrame: frame },
    senderFrame: frame,
  };
}
test('저장소 접근은 앱의 최상위 프레임과 설정한 Origin으로 제한합니다', () => {
  assert.equal(trustedCredentialSender(event(), base), true);
  for (const url of [
    'http://localhost:5174',
    'http://127.0.0.1:5173',
    'https://evil.example',
    'file:///tmp/index.html',
  ])
    assert.equal(trustedCredentialSender(event(url), base), false);
  const iframe = event();
  iframe.senderFrame = { url: base };
  assert.equal(trustedCredentialSender(iframe, base), false);
  const detached = event();
  detached.senderFrame = null;
  assert.equal(trustedCredentialSender(detached, base), false);
  const foreign = event();
  foreign.sender.owned = false;
  assert.equal(trustedCredentialSender(foreign, base), false);
});
test('모든 IPC 채널에서 출처를 확인하고 상세 오류를 반환하지 않습니다', async () => {
  registerCredentialIpc(base);
  for (const name of [
    'credentials:read',
    'credentials:save',
    'credentials:remove',
  ]) {
    await assert.rejects(
      async () => handlers.get(name)(event('https://evil.example'), {}),
      /허용되지/,
    );
  }
  assert.deepEqual(await handlers.get('credentials:read')(event()), {
    available: false,
    credentials: null,
  });
  assert.equal(await handlers.get('credentials:remove')(event()), true);
  rmSync(directory, { recursive: true, force: true });
});
