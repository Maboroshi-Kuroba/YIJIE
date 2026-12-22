import { contextBridge, ipcRenderer } from 'electron';
import type { UpdateConfig, UpdateState } from './src/update-types';

contextBridge.exposeInMainWorld('desktop', {
  getVersion: () => ipcRenderer.invoke('app:version') as Promise<string>,
  // 自动更新：主进程负责检查 / 下载 / 安装，渲染层只订阅状态并发起命令
  update: {
    getState: () => ipcRenderer.invoke('app:update-state') as Promise<UpdateState>,
    check: () => ipcRenderer.invoke('app:update-check') as Promise<UpdateState>,
    download: () => ipcRenderer.invoke('app:update-download') as Promise<UpdateState>,
    install: () => ipcRenderer.invoke('app:update-install') as Promise<UpdateState>,
    setConfig: (patch: Partial<UpdateConfig>) => ipcRenderer.invoke('app:update-config', patch) as Promise<UpdateState>,
    onState: (cb: (state: UpdateState) => void) => {
      ipcRenderer.removeAllListeners('app:update-state');
      ipcRenderer.on('app:update-state', (_e, state: UpdateState) => cb(state));
    },
  },
  // F11 / Alt+Enter 由主进程拦掉原生全屏后转发，渲染层只管切换沉浸界面
  onImmersiveKey: (cb: () => void) => {
    ipcRenderer.removeAllListeners('app:immersive-key');
    ipcRenderer.on('app:immersive-key', () => cb());
  },
  setFullScreen: (on: boolean) => ipcRenderer.invoke('app:set-fullscreen', on) as Promise<boolean>,
  minimizeWindow: () => ipcRenderer.invoke('app:window-minimize') as Promise<boolean>,
  closeWindow: () => ipcRenderer.invoke('app:window-close') as Promise<boolean>,
  // Esc 由主进程转发，和 DOM keydown 走同一套「先关浮层、再退出全屏」逻辑
  onEscapeKey: (cb: () => void) => {
    ipcRenderer.removeAllListeners('app:escape-key');
    ipcRenderer.on('app:escape-key', () => cb());
  },
});
