/**
 * 应用自动更新（主进程部分）
 *
 * 流程：读取更新源里的 latest.json → 比较版本 → 下载对应安装包（安装版下 Setup，便携版下 Portable）
 * → 校验大小与 SHA-256 → 用户确认后静默安装 / 替换并自动重启。
 *
 * 默认更新源锁定 GitHub（raw.githubusercontent.com/.../YIJIE/main/latest.json），
 * 安装包托管在 GitHub Releases 发布页；也支持本地目录 / file:// / 自定义 http(s) 用于开发调试。
 * 优先级：环境变量 YIJIE_UPDATE_FEED（兼容 CHESS_UPDATE_FEED）> 界面里保存的配置 > GitHub 默认源。
 */
import { app, BrowserWindow, ipcMain } from 'electron';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as http from 'node:http';
import * as https from 'node:https';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  DEFAULT_FEED, compareVersions, parseManifest, pickUpdateFile, resolveAsset, resolveFeed, safeFileName,
  type FeedLocation,
} from './src/update-core';
import type { UpdateConfig, UpdateFile, UpdateLatest, UpdateManifest, UpdateMode, UpdateState } from './src/update-types';

const DEFAULT_CONFIG: UpdateConfig = { feed: DEFAULT_FEED, autoCheck: true, autoDownload: true };
const CHECK_TIMEOUT_MS = 15000;
const AUTO_RECHECK_MS = 6 * 60 * 60 * 1000;
const PROGRESS_EMIT_MS = 120;

let config: UpdateConfig = { ...DEFAULT_CONFIG };
let state: UpdateState = blankState();
let checkedManifest: UpdateManifest | null = null;
let pending: { version: string; file: UpdateFile; target: string } | null = null;
let checkPromise: Promise<UpdateState> | null = null;
let downloading = false;
let started = false;
let lastProgressAt = 0;

/* ---------------- 基础信息 ---------------- */

function envFeed(): string {
  return (process.env.YIJIE_UPDATE_FEED || process.env.CHESS_UPDATE_FEED || '').trim();
}
function effectiveFeed(): string {
  return envFeed() || config.feed || DEFAULT_FEED;
}
function appMode(): UpdateMode {
  if (!app.isPackaged) return 'dev';
  return process.env.PORTABLE_EXECUTABLE_FILE ? 'portable' : 'installed';
}
function configPath(): string {
  return path.join(app.getPath('userData'), 'update-config.json');
}
function updatesDir(): string {
  return path.join(app.getPath('userData'), 'updates');
}
function loadConfig(): void {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    const saved = typeof raw.feed === 'string' ? raw.feed.trim() : '';
    // 从 1.1.x 本地更新源迁移到 GitHub；用户手填的自定义源保持不变
    const isOldLocalFeed = /^(file:\/\/)?[a-zA-Z]:[\/\\]chess[\/\\]installers/i.test(saved)
      || /chess\/installers$/i.test(saved);
    config = {
      feed: saved && !isOldLocalFeed ? saved : DEFAULT_CONFIG.feed,
      autoCheck: raw.autoCheck !== false,
      autoDownload: raw.autoDownload !== false,
    };
  } catch {
    config = { ...DEFAULT_CONFIG };
  }
}
function saveConfig(): void {
  try {
    fs.mkdirSync(path.dirname(configPath()), { recursive: true });
    fs.writeFileSync(configPath(), JSON.stringify(config, null, 2), 'utf8');
  } catch { /* 配置写不进去不影响本次运行 */ }
}

function blankState(): UpdateState {
  const mode = appMode();
  return {
    phase: mode === 'dev' ? 'disabled' : 'idle',
    current: app.getVersion(),
    mode,
    feed: effectiveFeed(),
    feedEditable: !envFeed(),
    config: { ...config },
    latest: null,
    progress: null,
    message: mode === 'dev' ? '开发模式不检查更新（安装版 / 便携版才支持自动更新）' : '尚未检查更新',
    checkedAt: null,
    supported: mode !== 'dev',
  };
}

function emit(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch, current: app.getVersion(), mode: appMode(), config: { ...config }, feed: effectiveFeed(), feedEditable: !envFeed() };
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) {
      try { w.webContents.send('app:update-state', state); } catch { /* 窗口正在关闭 */ }
    }
  }
}

function errText(e: unknown): string {
  const any = e as any;
  const msg = String(any?.message ?? e ?? '未知错误');
  if (any?.code === 'ENOENT') return `找不到文件（${msg.replace(/^.*?['"]?([A-Za-z]:[\\/][^'"]+)['"]?$/, '$1')}）`;
  if (any?.code === 'ECONNREFUSED') return '连接更新源被拒绝';
  if (any?.code === 'ENOTFOUND') return '更新源地址无法解析';
  if (any?.code === 'ETIMEDOUT') return '连接更新源超时';
  if (any?.code === 'EACCES' || any?.code === 'EPERM') return '没有权限读写更新文件';
  return msg;
}

/* ---------------- 读取清单 ---------------- */

function httpGetText(url: string, timeoutMs: number, redirects = 5): Promise<string> {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https:') ? https : http;
    const req = mod.get(url, { headers: { 'user-agent': `YIJIE/${app.getVersion()}` } }, res => {
      const code = res.statusCode ?? 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.resume();
        if (redirects <= 0) { reject(new Error('更新源重定向次数过多')); return; }
        let next: string;
        try { next = new URL(res.headers.location, url).toString(); } catch { reject(new Error('更新源重定向地址无效')); return; }
        httpGetText(next, timeoutMs, redirects - 1).then(resolve, reject);
        return;
      }
      if (code !== 200) { res.resume(); reject(new Error(`更新源返回 HTTP ${code}`)); return; }
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        text += chunk;
        if (text.length > 2 * 1024 * 1024) req.destroy(new Error('更新清单过大'));
      });
      res.on('end', () => resolve(text));
      res.on('error', err => reject(new Error(errText(err))));
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('连接更新源超时')));
    req.on('error', err => reject(new Error(errText(err))));
  });
}

async function readManifest(loc: FeedLocation): Promise<string> {
  if (loc.kind === 'local') {
    try {
      return await fsp.readFile(loc.manifestUrl, 'utf8');
    } catch (e) {
      if ((e as any)?.code === 'ENOENT') throw new Error(`更新源里没有 latest.json（${loc.manifestUrl}）`);
      throw new Error(errText(e));
    }
  }
  return httpGetText(loc.manifestUrl, CHECK_TIMEOUT_MS);
}

/* ---------------- 检查更新 ---------------- */

function checkUpdate(): Promise<UpdateState> {
  if (appMode() === 'dev') {
    emit({ phase: 'disabled', message: '开发模式不检查更新（安装版 / 便携版才支持自动更新）' });
    return Promise.resolve(state);
  }
  if (downloading || state.phase === 'installing') return Promise.resolve(state);
  if (checkPromise) return checkPromise;
  const prevPhase = state.phase;
  const loc = resolveFeed(effectiveFeed());
  emit({ phase: 'checking', message: '正在检查更新…', progress: null });
  checkPromise = (async () => {
    try {
      if (!loc) throw new Error('还没有设置更新源');
      const text = await readManifest(loc);
      const manifest = parseManifest(text);
      checkedManifest = manifest;
      const current = app.getVersion();
      if (compareVersions(manifest.version, current) <= 0) {
        pending = null;
        emit({ phase: 'latest', latest: null, progress: null, message: `已是最新版本 v${current}`, checkedAt: Date.now() });
        return state;
      }
      // 之前下好的版本还在、校验也一致，就不用重新下载
      if (prevPhase === 'downloaded' && pending && pending.version === manifest.version && fs.existsSync(pending.target)) {
        const size = fs.statSync(pending.target).size;
        emit({
          phase: 'downloaded',
          progress: { received: size, total: size, percent: 100 },
          message: `新版本 v${manifest.version} 已下载，重启即可完成更新`,
          checkedAt: Date.now(),
        });
        return state;
      }
      const file = pickUpdateFile(manifest, appMode());
      const latest: UpdateLatest = {
        version: manifest.version,
        notes: manifest.notes || '',
        pubDate: manifest.pubDate || '',
        size: file?.size || 0,
      };
      pending = null;
      emit({ phase: 'available', latest, progress: null, message: `发现新版本 v${manifest.version}`, checkedAt: Date.now() });
      if (config.autoDownload) void startDownload();
      return state;
    } catch (e) {
      emit({ phase: 'error', latest: null, progress: null, message: `检查更新失败：${errText(e)}`, checkedAt: Date.now() });
      return state;
    } finally {
      checkPromise = null;
    }
  })();
  return checkPromise;
}

/* ---------------- 下载 ---------------- */

function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const rs = fs.createReadStream(file);
    rs.on('data', d => hash.update(d));
    rs.on('error', reject);
    rs.on('end', () => resolve(hash.digest('hex')));
  });
}

function downloadHttp(url: string, dest: string, expected: number | undefined, onProgress: (received: number, total: number) => void, redirects = 5): Promise<void> {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https:') ? https : http;
    const req = mod.get(url, { headers: { 'user-agent': `YIJIE/${app.getVersion()}` } }, res => {
      const code = res.statusCode ?? 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.resume();
        if (redirects <= 0) { reject(new Error('下载地址重定向次数过多')); return; }
        let next: string;
        try { next = new URL(res.headers.location, url).toString(); } catch { reject(new Error('下载地址重定向地址无效')); return; }
        downloadHttp(next, dest, expected, onProgress, redirects - 1).then(resolve, reject);
        return;
      }
      if (code !== 200) { res.resume(); reject(new Error(`下载地址返回 HTTP ${code}`)); return; }
      const headerLen = Number(res.headers['content-length']);
      const total = expected || (Number.isFinite(headerLen) && headerLen > 0 ? headerLen : 0);
      let received = 0;
      let settled = false;
      const out = fs.createWriteStream(dest);
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        res.destroy();
        out.destroy();
        fs.rm(dest, { force: true }, () => reject(err));
      };
      res.on('data', (chunk: Buffer) => { received += chunk.length; onProgress(received, total); });
      res.on('error', err => fail(new Error(errText(err))));
      out.on('error', err => fail(new Error(errText(err))));
      out.on('finish', () => { if (!settled) { settled = true; resolve(); } });
      res.pipe(out);
    });
    req.setTimeout(30000, () => req.destroy(new Error('下载连接超时')));
    req.on('error', err => reject(new Error(errText(err))));
  });
}

async function copyLocal(src: string, dest: string, expected: number | undefined, onProgress: (received: number, total: number) => void): Promise<void> {
  let st: fs.Stats;
  try { st = await fsp.stat(src); } catch (e) { throw new Error(`找不到更新文件（${src}）`); }
  if (!st.isFile()) throw new Error(`更新文件不是普通文件（${src}）`);
  const total = expected || st.size;
  await new Promise<void>((resolve, reject) => {
    const rs = fs.createReadStream(src);
    const ws = fs.createWriteStream(dest);
    let received = 0;
    let settled = false;
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      rs.destroy();
      ws.destroy();
      fs.rm(dest, { force: true }, () => reject(err));
    };
    rs.on('data', (chunk: Buffer | string) => {
      received += typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length;
      onProgress(received, total);
    });
    rs.on('error', err => fail(new Error(errText(err))));
    ws.on('error', err => fail(new Error(errText(err))));
    ws.on('finish', () => { if (!settled) { settled = true; resolve(); } });
    rs.pipe(ws);
  });
}

async function startDownload(): Promise<UpdateState> {
  if (downloading || state.phase === 'downloaded' || state.phase === 'installing') return state;
  const manifest = checkedManifest;
  const mode = appMode();
  if (!manifest || state.phase !== 'available') return state;
  const loc = resolveFeed(effectiveFeed());
  if (!loc) { emit({ phase: 'error', message: '还没有设置更新源' }); return state; }
  const file = pickUpdateFile(manifest, mode);
  if (!file) {
    emit({ phase: 'error', message: `更新清单里没有提供${mode === 'portable' ? '便携版' : '安装版'}安装包` });
    return state;
  }
  const asset = resolveAsset(loc.base, loc.kind, file.url);
  const dir = updatesDir();
  downloading = true;
  let target = '';
  try {
    await fsp.mkdir(dir, { recursive: true });
    const name = safeFileName(asset.url, `YIJIE-${manifest.version}.exe`);
    target = path.join(dir, `${manifest.version}-${mode}-${name}`);
    pending = { version: manifest.version, file: { ...file, url: asset.url }, target };
    const totalHint = file.size || 0;
    emit({
      phase: 'downloading',
      progress: { received: 0, total: totalHint, percent: 0 },
      message: `正在下载 v${manifest.version}…`,
    });
    // 之前已经下好并且校验通过的话不再重复下载
    if (file.size && file.sha256 && fs.existsSync(target) && fs.statSync(target).size === file.size) {
      if (await sha256File(target) === file.sha256) {
        downloading = false;
        emit({
          phase: 'downloaded',
          progress: { received: file.size, total: file.size, percent: 100 },
          message: `新版本 v${manifest.version} 已下载，重启即可完成更新`,
        });
        return state;
      }
    }
    const part = target + '.part';
    await fsp.rm(part, { force: true });
    lastProgressAt = 0;
    const onProgress = (received: number, total: number) => {
      const now = Date.now();
      if (now - lastProgressAt < PROGRESS_EMIT_MS && !(total > 0 && received >= total)) return;
      lastProgressAt = now;
      emit({
        progress: {
          received,
          total: total || totalHint,
          percent: total > 0 ? Math.min(100, Math.round((received / total) * 1000) / 10) : 0,
        },
      });
    };
    if (asset.kind === 'local') await copyLocal(asset.url, part, file.size, onProgress);
    else await downloadHttp(asset.url, part, file.size, onProgress);

    const size = (await fsp.stat(part)).size;
    if (file.size && size !== file.size) throw new Error(`下载文件大小不符（应为 ${file.size} 字节，实际 ${size} 字节）`);
    if (file.sha256) {
      const actual = await sha256File(part);
      if (actual !== file.sha256) throw new Error('下载文件校验失败（SHA-256 不一致）');
    }
    await fsp.rm(target, { force: true });
    await fsp.rename(part, target);
    downloading = false;
    emit({
      phase: 'downloaded',
      progress: { received: size, total: size, percent: 100 },
      message: `新版本 v${manifest.version} 已下载，重启即可完成更新`,
    });
    return state;
  } catch (e) {
    downloading = false;
    pending = null;
    if (target) await fsp.rm(target + '.part', { force: true }).catch(() => {});
    emit({ phase: 'error', progress: null, message: `下载更新失败：${errText(e)}` });
    return state;
  }
}

/* ---------------- 安装 ---------------- */

function spawnDetached(exe: string, args: string[], verbatim = false): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: verbatim });
    child.once('spawn', () => { child.unref(); resolve(); });
    child.once('error', err => reject(new Error(errText(err))));
  });
}

/** 便携版：退出后由临时批处理等文件解锁，把新 exe 覆盖到原位置再启动。 */
async function launchPortableSwap(newFile: string, target: string): Promise<void> {
  const script = path.join(os.tmpdir(), `chess-update-${Date.now()}.cmd`);
  const body = [
    '@echo off',
    'setlocal',
    'set "NEW=%~1"',
    'set "DST=%~2"',
    'for /L %%i in (1,1,180) do (',
    '  copy /Y "%NEW%" "%DST%" >nul 2>nul',
    '  if not errorlevel 1 goto done',
    '  ping -n 2 127.0.0.1 >nul',
    ')',
    'exit /b 1',
    ':done',
    'start "" "%DST%"',
    'del /Q "%NEW%" >nul 2>nul',
    '(goto) 2>nul & del "%~f0"',
  ].join('\r\n') + '\r\n';
  await fsp.writeFile(script, body, 'ascii');
  const line = `"${script}" "${newFile}" "${target}"`;
  // cmd 的 /s /c 规则特殊：把整条命令再包一层引号，并让 Node 原样传递参数
  await spawnDetached('cmd.exe', ['/d', '/s', '/c', `"${line}"`], true);
}

async function installUpdate(): Promise<UpdateState> {
  if (state.phase !== 'downloaded' || !pending) return state;
  if (!fs.existsSync(pending.target)) {
    pending = null;
    emit({ phase: 'error', message: '更新文件已经不在了，请重新检查更新' });
    return state;
  }
  const mode = appMode();
  const file = pending.target;
  emit({ phase: 'installing', message: mode === 'portable' ? '正在替换便携版，程序会自动重启…' : '正在安装更新，程序会自动重启…' });
  try {
    if (mode === 'portable') {
      const target = (process.env.PORTABLE_EXECUTABLE_FILE || '').trim();
      if (!target) throw new Error('找不到便携版 exe 位置');
      await launchPortableSwap(file, target);
    } else {
      // /S 静默安装；--updated 让安装器等应用退出并沿用更新流程；--force-run 安装完自动启动新版
      await spawnDetached(file, ['/S', '--updated', '--force-run']);
    }
  } catch (e) {
    emit({ phase: 'error', message: `启动更新失败：${errText(e)}` });
    return state;
  }
  setTimeout(() => app.quit(), 250);
  return state;
}

/* ---------------- 配置与初始化 ---------------- */

function applyConfig(patch: Partial<UpdateConfig>): UpdateState {
  if (downloading || state.phase === 'installing') return state;
  let changedFeed = false;
  if (patch && typeof patch.feed === 'string' && !envFeed()) {
    const feed = patch.feed.trim();
    if (feed && feed !== config.feed) {
      config.feed = feed;
      changedFeed = true;
    }
  }
  if (patch && typeof patch.autoCheck === 'boolean') config.autoCheck = patch.autoCheck;
  if (patch && typeof patch.autoDownload === 'boolean') config.autoDownload = patch.autoDownload;
  saveConfig();
  if (changedFeed) {
    checkedManifest = null;
    pending = null;
    emit({ phase: 'idle', latest: null, progress: null, message: '更新源已保存，点「检查更新」试试', checkedAt: null });
  } else {
    emit({});
  }
  return state;
}

export function initUpdater(): void {
  if (started) return;
  started = true;
  loadConfig();
  state = blankState();

  ipcMain.handle('app:update-state', () => state);
  ipcMain.handle('app:update-check', () => checkUpdate());
  ipcMain.handle('app:update-download', () => startDownload());
  ipcMain.handle('app:update-install', () => installUpdate());
  ipcMain.handle('app:update-config', (_e, patch: Partial<UpdateConfig>) => applyConfig(patch ?? {}));

  if (appMode() !== 'dev' && config.autoCheck) {
    setTimeout(() => { void checkUpdate(); }, 3000);
    const timer = setInterval(() => {
      if (state.phase === 'idle' || state.phase === 'latest' || state.phase === 'error') void checkUpdate();
    }, AUTO_RECHECK_MS);
    timer.unref?.();
  }
}
