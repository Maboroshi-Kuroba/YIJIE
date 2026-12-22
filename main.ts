import { app, BrowserWindow, Menu, ipcMain, shell } from 'electron';
import * as path from 'node:path';
import { initUpdater } from './updater';
import { ensureShortcuts } from './src/shortcut';

const createWindow = () => {
  const win = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 900,
    minHeight: 640,
    title: 'YIJIE 弈界',
    backgroundColor: '#f5f6f8',
    autoHideMenuBar: true,
    fullscreen: true,   // 默认就是全屏，主页与游戏共用同一整窗状态
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // F11 / Alt+Enter 交给渲染层的「沉浸全屏模式」：先拦掉 Chromium 自带的整窗全屏，
  // 否则按键被系统吃掉，界面不会切换成只有棋盘的样子。
  // Esc 也转发：系统全屏下 Esc 可能被窗口管理器直接吞掉，导致窗口已退出、界面还留在沉浸态。
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const immersiveKey = input.key === 'F11' || (input.alt && (input.key === 'Enter' || input.key === 'Return'));
    if (immersiveKey) {
      event.preventDefault();
      win.webContents.send('app:immersive-key');
      return;
    }
    if (input.key === 'Escape') {
      event.preventDefault();
      win.webContents.send('app:escape-key');
    }
  });
  win.loadFile(path.join(__dirname, '..', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
};

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);   // 完全移除默认菜单，不再显示 File/Edit/View/Window
  initUpdater();
  ensureShortcuts();               // 补建桌面/开始菜单快捷方式（跟随桌面重定向，不依赖安装器）
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('app:set-fullscreen', (_e, on: boolean) => {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  if (!win) return false;
  win.setFullScreen(!!on);
  return win.isFullScreen();
});
// 系统全屏 + 隐藏菜单后窗口没有标题栏，沉浸态靠右上角按钮完成最小化 / 关闭
ipcMain.handle('app:window-minimize', () => {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  if (!win) return false;
  win.minimize();
  return true;
});
ipcMain.handle('app:window-close', () => {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  if (!win) return false;
  win.close();
  return true;
});
