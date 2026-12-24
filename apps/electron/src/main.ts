import { app, BrowserWindow, dialog, session } from 'electron';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { registerCredentialIpc } from './credential-ipc';
import {
  developmentRendererUrl,
  isAllowedNavigation,
  productionRendererUrl,
} from './renderer-url';

// 표시 이름 변경으로 기존 쿠키와 저장한 로그인 정보의 위치가 바뀌지 않게 합니다.
const userDataPath = path.join(
  app.getPath('appData'),
  app.isPackaged ? 'Member Platform' : '@member-platform/electron',
);
mkdirSync(userDataPath, { recursive: true });
app.setPath('userData', userDataPath);
app.setName('Camomile');

function getRendererUrl(): string {
  if (!app.isPackaged) return developmentRendererUrl;
  const metadata = JSON.parse(
    readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8'),
  ) as { rendererUrl?: unknown };
  return productionRendererUrl(metadata.rendererUrl);
}

async function createWindow(rendererUrl: string) {
  const window = new BrowserWindow({
    title: 'Camomile',
    width: 1280,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const guardNavigation = (event: Electron.Event, url: string) => {
    if (!isAllowedNavigation(url, rendererUrl)) event.preventDefault();
  };
  window.webContents.on('will-navigate', guardNavigation);
  window.webContents.on('will-redirect', guardNavigation);
  window.webContents.on('will-attach-webview', (event) =>
    event.preventDefault(),
  );

  // 연결이 끊긴 경우 빈 창으로 남지 않도록 재시도 또는 종료를 안내합니다.
  window.webContents.on(
    'did-fail-load',
    async (_event, code, _description, _url, isMainFrame) => {
      if (!isMainFrame || code === -3 || window.isDestroyed()) return;
      const { response } = await dialog.showMessageBox(window, {
        type: 'error',
        title: '서버 연결 실패',
        message: '화면을 불러오지 못했습니다.',
        detail: '네트워크 연결과 서버 상태를 확인한 뒤 다시 시도해 주세요.',
        buttons: ['다시 시도', '종료'],
        defaultId: 0,
        cancelId: 1,
      });
      if (window.isDestroyed()) return;
      if (response === 0) void window.loadURL(rendererUrl).catch(() => {});
      else window.close();
    },
  );
  // 실패 안내는 did-fail-load에서 처리합니다.
  await window.loadURL(rendererUrl).catch(() => {});
}

app
  .whenReady()
  .then(async () => {
    const rendererUrl = getRendererUrl();
    registerCredentialIpc(rendererUrl);
    session.defaultSession.setPermissionRequestHandler(
      (_contents, _permission, callback) => callback(false),
    );
    session.defaultSession.setPermissionCheckHandler(() => false);
    await createWindow(rendererUrl);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0)
        void createWindow(rendererUrl);
    });
  })
  .catch(() => {
    dialog.showErrorBox(
      '앱 시작 실패',
      '배포 FE 주소 설정을 확인한 뒤 앱을 다시 빌드해 주세요.',
    );
    app.quit();
  });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
