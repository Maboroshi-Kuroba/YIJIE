/**
 * 启动自修复：确保系统里能找到本游戏。
 *
 * 背景：NSIS 安装器负责建快捷方式，但在某些机器上这一步会被跳过或被安全软件拦掉，
 * 导致程序装上了、卸载项也在，桌面和开始菜单却没有图标。
 *
 * 这里改用 Electron 官方 API：app.getPath('desktop') 走系统 Shell 接口拿到真实桌面
 * （跟随华为/OneDrive 的桌面重定向），shell.writeShortcutLink 直接写 .lnk，
 * 不需要管理员权限、不依赖安装器。每次启动检查一次，缺了就补建，
 * 所以安装器没建成 / 图标被误删 / 安全软件清理后都能自愈。
 */
import { app, shell } from 'electron';
import * as path from 'node:path';
import * as fs from 'node:fs';

const SHORTCUT_NAME = 'YIJIE 弈界';
// 保留原 AppID，确保从 1.1.x「棋类游戏合集」安装版原地自动更新到 YIJIE
const APP_ID = 'cn.marco.chess';

/** 便携版运行时 electron-builder 会注入这个环境变量；便携版不写系统快捷方式/卸载项。 */
const isPortable = () => !!process.env.PORTABLE_EXECUTABLE_FILE;

/** 在指定目录建一个指向当前 exe 的快捷方式；已存在且指向正确就不动。 */
function ensureLink(dir: string, name: string, exe: string): boolean {
  try {
    if (!dir || !fs.existsSync(dir)) return false;
    const link = path.join(dir, `${name}.lnk`);
    const opts: Electron.ShortcutDetails = {
      target: exe,
      icon: exe,
      iconIndex: 0,
      description: 'YIJIE 弈界 · 19 board & card games',
      cwd: path.dirname(exe),
      appUserModelId: APP_ID,
    };
    // 已存在则读出现有目标，正确就跳过，避免每次启动都重写
    try {
      const cur = shell.readShortcutLink(link);
      if (cur && path.normalize(cur.target).toLowerCase() === path.normalize(exe).toLowerCase()) return true;
    } catch { /* 不存在或读失败 → 重建 */ }
    shell.writeShortcutLink(link, 'create', opts);
    return fs.existsSync(link);
  } catch {
    return false;
  }
}

/** 应用启动后调用：补建桌面与开始菜单快捷方式。仅打包后的安装版执行。 */
export function ensureShortcuts(): void {
  if (!app.isPackaged || isPortable()) return;
  const exe = process.execPath;
  // app.getPath 走 Shell Known Folder，跟随华为/OneDrive 的桌面重定向，拿到真实桌面
  let desktop = '';
  let startMenu = '';
  try { desktop = app.getPath('desktop'); } catch { /* 拿不到就跳过 */ }
  // Electron 的 getPath 没有 startMenu；开始菜单很少被重定向，按标准位置拼（跟随 APPDATA）
  try {
    const appData = app.getPath('appData');
    if (appData) startMenu = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  } catch { /* 拿不到就跳过 */ }

  ensureLink(desktop, SHORTCUT_NAME, exe);

  // 开始菜单：放一层同名文件夹，与普通安装程序一致
  if (startMenu) {
    const menuDir = path.join(startMenu, SHORTCUT_NAME);
    try { fs.mkdirSync(menuDir, { recursive: true }); } catch { /* 忽略 */ }
    ensureLink(menuDir, SHORTCUT_NAME, exe);
  }
}
