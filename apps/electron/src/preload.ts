import { contextBridge, ipcRenderer } from 'electron';
import type { Credentials } from './credential-store';

// sandbox preload에서는 로컬 모듈을 require하지 않고 Electron만 사용합니다.
// 전체 ipcRenderer나 파일·암복호화 API를 웹 페이지에 노출하지 않습니다.
if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('desktopCredentials', {
    read: () => ipcRenderer.invoke('credentials:read'),
    save: (credentials: Credentials) =>
      ipcRenderer.invoke('credentials:save', credentials),
    remove: () => ipcRenderer.invoke('credentials:remove'),
  });
}
