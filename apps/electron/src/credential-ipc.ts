import { app, BrowserWindow, dialog, ipcMain, safeStorage } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import { CredentialStore } from './credential-store';
import { isAllowedNavigation } from './renderer-url';

export function trustedCredentialSender(
  event: IpcMainInvokeEvent,
  rendererUrl: string,
): boolean {
  return (
    !event.sender.isDestroyed() &&
    BrowserWindow.fromWebContents(event.sender) !== null &&
    event.senderFrame === event.sender.mainFrame &&
    isAllowedNavigation(event.senderFrame.url, rendererUrl)
  );
}

export function registerCredentialIpc(rendererUrl: string) {
  const store = new CredentialStore(app.getPath('userData'), rendererUrl, {
    available: () =>
      ['darwin', 'win32'].includes(process.platform)
        ? safeStorage.isAsyncEncryptionAvailable()
        : Promise.resolve(false),
    encrypt: (value) => safeStorage.encryptStringAsync(value),
    decrypt: (value) => safeStorage.decryptStringAsync(value),
  });
  const assertSender = (event: IpcMainInvokeEvent) => {
    if (!trustedCredentialSender(event, rendererUrl))
      throw new Error('로그인 정보 접근이 허용되지 않습니다.');
  };
  ipcMain.handle('credentials:read', (event) => {
    assertSender(event);
    return store.read();
  });
  ipcMain.handle('credentials:save', async (event, value: unknown) => {
    assertSender(event);
    const saved = await store.save(value);
    if (!saved && !event.sender.isDestroyed()) {
      const window = BrowserWindow.fromWebContents(event.sender);
      if (window)
        await dialog.showMessageBox(window, {
          type: 'warning',
          title: '로그인 정보 저장 실패',
          message: '로그인은 완료됐지만 아이디·비밀번호를 저장하지 못했습니다.',
          detail: 'OS 보안 저장소의 접근 권한을 확인해 주세요.',
        });
    }
    return saved;
  });
  ipcMain.handle('credentials:remove', (event) => {
    assertSender(event);
    return store.remove();
  });
}
