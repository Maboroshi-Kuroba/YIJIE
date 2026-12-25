/**
 * 应用自动更新（主进程部分）
 *
 * 流程：读取更新源里的 latest.json → 比较版本 → 下载对应安装包（安装版下 Setup，便携版下 Portable）
 * → 校验大小与 SHA-256 → 用户确认后静默安装 / 替换并自动重启。
 *
 * 更新源优先使用国内直连清单（Gitee 发行版或腾讯云 COS，配置或内置），不可用时自动回退 GitHub 仓库主干的 latest.json。
 * 清单与下载地址只允许 GitHub 官方域或受信任的 Gitee / *.myqcloud.com，并强制校验大小与 SHA-256。
 * 国内源受 Gitee 单附件 100MB 限制时，可用 parts 分卷下载并在本地自动拼接合并。
 */
import { app, BrowserWindow, ipcMain, net } from 'electron';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import {
  DEFAULT_FEED, assertTrustedUrl, compareVersions, normalizeCnFeed, parseManifest,
  pickUpdateFile, resolveAsset, safeFileName, updateSources, type FeedLocation,
} from './src/update-core';
import type { UpdateConfig, UpdateFile, UpdateLatest, UpdateManifest, UpdateMode, UpdateState } from './src/update-types';

/** 内置国内免费直连更新源（Gitee 发行版附件），不可用时自动回退 GitHub。 */
const BUILTIN_CN_FEED = 'https://gitee.com/Maboroshi-Kuroba/yijie';
const DEFAULT_CONFIG: UpdateConfig = { autoCheck: true, autoDownload: true };
const CHECK_TIMEOUT_MS = 12000;
const AUTO_RECHECK_MS = 6 * 60 * 60 * 1000;
const PROGRESS_EMIT_MS = 120;

let config: UpdateConfig = { ...DEFAULT_CONFIG };
let configuredCosFeed = '';
let activeSource: FeedLocation | null = null;
let state: UpdateState = blankState();
let checkedManifest: UpdateManifest | null = null;
let pending: { version: string; file: UpdateFile; target: string } | null = null;
let checkPromise: Promise<UpdateState> | null = null;
let downloading = false;
let started = false;
let lastProgressAt = 0;

/* ---------------- 基础信息 ---------------- */

function effectiveFeed(): string {
  return updateSources(configuredCosFeed, BUILTIN_CN_FEED)[0]?.feed ?? DEFAULT_FEED;
}
/** 允许把清单与安装包限定在 GitHub 官方域，或当前国内源自身所在的受信任主机（Gitee 模式下含其附件 CDN）。 */
function allowedHosts(loc: FeedLocation | null): Set<string> | undefined {
  if (!loc) return undefined;
  try { return new Set([new URL(loc.manifestUrl).hostname]); }
  catch { return undefined; }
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
    configuredCosFeed = normalizeCnFeed(raw.cosFeed || raw.feed || '') || '';
    config = {
      autoCheck: raw.autoCheck !== false,
      autoDownload: raw.autoDownload !== false,
      cosFeed: configuredCosFeed || undefined,
    };
  } catch {
    configuredCosFeed = '';
    config = { ...DEFAULT_CONFIG };
  }
}
function saveConfig(): void {
  try {
    fs.mkdirSync(path.dirname(configPath()), { recursive: true });
    fs.writeFileSync(configPath(), JSON.stringify({ ...config, cosFeed: configuredCosFeed || undefined }, null, 2), 'utf8');
  } catch { /* 配置写不进去不影响本次运行 */ }
}

function blankState(): UpdateState {
  const mode = appMode();
  return {
    phase: mode === 'dev' ? 'disabled' : 'idle',
    current: app.getVersion(),
    mode,
    feed: effectiveFeed(),
    config: { ...config },
    latest: null,
    progress: null,
    message: mode === 'dev' ? '开发模式不检查更新（安装版 / 便携版才支持自动更新）' : '尚未检查更新',
    checkedAt: null,
    supported: mode !== 'dev',
  };
}

function emit(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch, current: app.getVersion(), mode: appMode(), config: { ...config }, feed: activeSource?.feed ?? effectiveFeed() };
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
  if (any?.code === 'ECONNREFUSED' || /ERR_CONNECTION_REFUSED|ERR_PROXY_CONNECTION_FAILED/i.test(msg)) return '连接更新源被拒绝';
  if (any?.code === 'ENOTFOUND' || /ERR_NAME_NOT_RESOLVED/i.test(msg)) return '更新源地址无法解析';
  if (any?.code === 'ETIMEDOUT' || /ERR_TIMED_OUT/i.test(msg)) return '连接更新源超时';
  if (any?.code === 'EACCES' || any?.code === 'EPERM') return '没有权限读写更新文件';
  if (/unable to verify the first certificate|UNABLE_TO_VERIFY_LEAF_SIGNATURE|SELF_SIGNED_CERT_IN_CHAIN|DEPTH_ZERO_SELF_SIGNED_CERT|ERR_CERT_AUTHORITY_INVALID/i.test(msg)) {
    return '更新源证书不受信任（开启网络加速时请确认其根证书已加入系统受信任列表）';
  }
  return msg;
}

/**
 * 用 Electron 的 Chromium 网络栈发请求：它读取 Windows 系统根证书与系统代理，
 * 因此 Watt Toolkit 等本地加速代理的证书不会像 Node 内置 CA 那样校验失败。
 * 请求目标仍由 assertTrustedUrl 限定为 GitHub 官方域。
 */
function requestStream(url: string, timeoutMs: number, extraHosts?: ReadonlySet<string>): Promise<Electron.IncomingMessage> {
  return new Promise((resolve, reject) => {
    assertTrustedUrl(url, extraHosts);
    let settled = false;
    const fail = (e: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(errText(e)));
    };
    const req = net.request({ url, headers: { 'user-agent': `YIJIE/${app.getVersion()}` } });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      req.abort();
      reject(new Error('连接更新源超时'));
    }, timeoutMs);
    req.on('response', res => {
      if (settled) { drain(res); return; }
      settled = true;
      clearTimeout(timer);
      resolve(res);
    });
    req.on('error', fail);
    req.end();
  });
}

function drain(res: Electron.IncomingMessage): void {
  const r = res as unknown as { resume?: () => void; destroy?: () => void };
  if (r.resume) r.resume(); else r.destroy?.();
}

/* ---------------- 读取清单 ---------------- */

async function httpGetText(url: string, timeoutMs: number, extraHosts?: ReadonlySet<string>, redirects = 5): Promise<string> {
  const res = await requestStream(url, timeoutMs, extraHosts);
  const code = res.statusCode ?? 0;
  if (code >= 300 && code < 400 && res.headers.location) {
    drain(res);
    if (redirects <= 0) throw new Error('更新源重定向次数过多');
    let next: string;
    try { next = new URL(String(res.headers.location), url).toString(); } catch { throw new Error('更新源重定向地址无效'); }
    return httpGetText(next, timeoutMs, extraHosts, redirects - 1);
  }
  if (code !== 200) { drain(res); throw new Error(`更新源返回 HTTP ${code}`); }
  return new Promise((resolve, reject) => {
    const decoder = new StringDecoder('utf8');
    let text = '';
    let settled = false;
    res.on('data', (chunk: Buffer) => {
      if (settled) return;
      text += decoder.write(chunk);
      if (text.length > 2 * 1024 * 1024) {
        settled = true;
        drain(res);
        reject(new Error('更新清单过大'));
      }
    });
    res.on('end', () => { if (!settled) { settled = true; resolve(text + decoder.end()); } });
    res.on('aborted', () => { if (!settled) { settled = true; reject(new Error('更新清单读取中断')); } });
    res.on('error', err => { if (!settled) { settled = true; reject(new Error(errText(err))); } });
  });
}

async function readManifest(loc: FeedLocation): Promise<string> {
  if (loc.kind !== 'http') throw new Error('更新源不是 HTTPS 地址');
  return httpGetText(loc.manifestUrl, CHECK_TIMEOUT_MS, allowedHosts(loc));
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
  const sources = updateSources(configuredCosFeed, BUILTIN_CN_FEED);
  emit({ phase: 'checking', message: '正在检查更新…', progress: null });
  checkPromise = (async () => {
    try {
      if (!sources.length) throw new Error('还没有设置更新源');
      let text = '';
      let loc: FeedLocation | null = null;
      let lastErr: unknown = null;
      for (const src of sources) {
        try { text = await readManifest(src); loc = src; break; }
        catch (e) { lastErr = e; }
      }
      if (!loc) throw lastErr ?? new Error('所有更新源均不可用');
      const manifest = parseManifest(text);
      checkedManifest = manifest;
      activeSource = loc;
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

async function downloadHttp(url: string, dest: string, expected: number | undefined, onProgress: (received: number, total: number) => void, extraHosts?: ReadonlySet<string>, redirects = 5): Promise<void> {
  const res = await requestStream(url, 30000, extraHosts);
  const code = res.statusCode ?? 0;
  if (code >= 300 && code < 400 && res.headers.location) {
    drain(res);
    if (redirects <= 0) throw new Error('下载地址重定向次数过多');
    let next: string;
    try { next = new URL(String(res.headers.location), url).toString(); } catch { throw new Error('下载地址重定向地址无效'); }
    return downloadHttp(next, dest, expected, onProgress, extraHosts, redirects - 1);
  }
  if (code !== 200) { drain(res); throw new Error(`下载地址返回 HTTP ${code}`); }
  const len = res.headers['content-length'];
  const headerLen = Number(Array.isArray(len) ? len[0] : len);
  const total = expected || (Number.isFinite(headerLen) && headerLen > 0 ? headerLen : 0);
  return new Promise((resolve, reject) => {
    const out = fs.createWriteStream(dest);
    let received = 0;
    let settled = false;
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      drain(res);
      out.destroy();
      fs.rm(dest, { force: true }, () => reject(err));
    };
    res.on('data', (chunk: Buffer) => {
      if (settled) return;
      received += chunk.length;
      onProgress(received, total);
      if (total > 0 && received > total * 1.05 + 1024 * 1024) {
        fail(new Error('下载文件超出清单大小'));
      } else if (!out.write(chunk)) {
        // 磁盘写入慢时暂停读取，等 drain 后继续，避免内存堆积
        const r = res as unknown as { pause?: () => void; resume?: () => void };
        r.pause?.();
        out.once('drain', () => r.resume?.());
      }
    });
    res.on('end', () => { if (!settled) out.end(); });
    res.on('aborted', () => fail(new Error('下载连接中断')));
    res.on('error', err => fail(new Error(errText(err))));
    out.on('error', err => fail(new Error(errText(err))));
    out.on('finish', () => { if (!settled) { settled = true; resolve(); } });
  });
}

/** Gitee CDN 偶发长连接重置：按分卷从头重试，避免整包重下。 */
async function downloadWithRetry(url: string, dest: string, expected: number | undefined, onProgress: (received: number, total: number) => void, extraHosts?: ReadonlySet<string>): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try { return await downloadHttp(url, dest, expected, onProgress, extraHosts); }
    catch (e) {
      const msg = String((e as Error)?.message ?? e);
      const transient = /ERR_CONNECTION_RESET|ERR_CONNECTION_CLOSED|ERR_CONNECTION_ABORTED|ERR_NETWORK_CHANGED|ERR_TIMED_OUT|下载连接中断|连接更新源超时/i.test(msg);
      if (!transient || attempt >= 2) throw e;
      console.warn(`[update] 下载中断，第 ${attempt + 1} 次重试：${msg}`);
      await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
      onProgress(0, expected || 0);
    }
  }
}

async function startDownload(): Promise<UpdateState> {
  if (downloading || state.phase === 'downloaded' || state.phase === 'installing') return state;
  const manifest = checkedManifest;
  const mode = appMode();
  if (!manifest || state.phase !== 'available') return state;
  const loc = activeSource ?? updateSources(configuredCosFeed, BUILTIN_CN_FEED)[0] ?? null;
  if (!loc) { emit({ phase: 'error', message: '还没有设置更新源' }); return state; }
  const file = pickUpdateFile(manifest, mode);
  if (!file) {
    emit({ phase: 'error', message: `更新清单里没有提供${mode === 'portable' ? '便携版' : '安装版'}安装包` });
    return state;
  }
  const asset = resolveAsset(loc.base, loc.kind, file.url);
  const parts = file.parts?.length
    ? file.parts.map(u => resolveAsset(loc.base, loc.kind, u))
    : [asset];
  const dir = updatesDir();
  downloading = true;
  let target = '';
  const segFiles: string[] = [];
  try {
    await fsp.mkdir(dir, { recursive: true });
    // 分卷文件名形如 xxx.exe.001，最终合并出的完整安装包要去掉卷号后缀
    const name = safeFileName(asset.url, `YIJIE-${manifest.version}.exe`).replace(/\.\d{1,3}$/, '');
    target = path.join(dir, `${manifest.version}-${mode}-${name}`);
    pending = { version: manifest.version, file: { ...file, url: asset.url, parts: parts.map(p => p.url) }, target };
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
    const hosts = allowedHosts(loc);
    if (parts.length === 1) {
      if (parts[0].kind !== 'http') throw new Error('更新包地址不是 HTTPS 地址');
      await downloadWithRetry(parts[0].url, part, file.size, onProgress, hosts);
    } else {
      // Gitee 单附件上限 100MB：按序下载各分卷后流式拼接，最后对完整包做 size + SHA-256 校验
      let baseReceived = 0;
      for (let i = 0; i < parts.length; i++) {
        if (parts[i].kind !== 'http') throw new Error('更新包分卷地址不是 HTTPS 地址');
        const seg = `${part}.seg${i}`;
        segFiles.push(seg);
        await fsp.rm(seg, { force: true });
        await downloadWithRetry(parts[i].url, seg, undefined, (r, t) => {
          onProgress(baseReceived + r, file.size || (t ? baseReceived + t : 0));
        }, hosts);
        baseReceived += (await fsp.stat(seg)).size;
      }
      await new Promise<void>((resolve, reject) => {
        const out = fs.createWriteStream(part);
        out.on('error', reject);
        out.on('finish', resolve);
        (async () => {
          for (const seg of segFiles) {
            await new Promise<void>((res, rej) => {
              const rs = fs.createReadStream(seg);
              rs.on('error', rej);
              rs.on('end', res);
              rs.pipe(out, { end: false });
            });
          }
          out.end();
        })().catch(reject);
      });
      for (const seg of segFiles) await fsp.rm(seg, { force: true }).catch(() => {});
      segFiles.length = 0;
    }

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
    for (const seg of segFiles) await fsp.rm(seg, { force: true }).catch(() => {});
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
  if (patch && typeof patch.autoCheck === 'boolean') config.autoCheck = patch.autoCheck;
  if (patch && typeof patch.autoDownload === 'boolean') config.autoDownload = patch.autoDownload;
  if (patch && typeof patch.cosFeed === 'string') {
    configuredCosFeed = normalizeCnFeed(patch.cosFeed) || '';
    config.cosFeed = configuredCosFeed || undefined;
  }
  saveConfig();
  emit({});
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
