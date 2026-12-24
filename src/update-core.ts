/**
 * 更新逻辑里不依赖 Electron 的纯函数部分：版本比较、更新清单解析、更新源地址解析。
 * 单独放在这里，便于单元测试（test/update.ts）。
 */
import { fileURLToPath } from 'node:url';
import type { UpdateFile, UpdateManifest, UpdateMode } from './update-types';

/** 默认更新源锁定 GitHub 仓库主干上的 latest.json（发布页资产由 GitHub Releases 托管）。 */
export const DEFAULT_FEED = 'https://raw.githubusercontent.com/Maboroshi-Kuroba/YIJIE/main/latest.json';

/** 允许下载更新清单与安装包的 GitHub 官方域名（其余一律拒绝）。 */
export const TRUSTED_UPDATE_HOSTS = new Set([
  'raw.githubusercontent.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

/** 腾讯云 COS 官方域名后缀：只允许该后缀作为国内直连更新源，避免任意第三方地址注入。 */
export const COS_HOST_SUFFIX = '.myqcloud.com';

export function isCosHost(host: string): boolean {
  const h = String(host ?? '').toLowerCase();
  return h.endsWith(COS_HOST_SUFFIX) && h.length > COS_HOST_SUFFIX.length + 1;
}

/** Gitee 官方域（含附件 CDN foruda.gitee.com）：国内免费直连的更新源。 */
export function isGiteeHost(host: string): boolean {
  const h = String(host ?? '').toLowerCase();
  return h === 'gitee.com' || h.endsWith('.gitee.com');
}

/** 允许的国内直连源主机：腾讯云 COS 或 Gitee 官方域。 */
export function isTrustedCnHost(host: string): boolean {
  return isCosHost(host) || isGiteeHost(host);
}

/** 把用户填写的 COS 桶域名或完整清单地址规整成 https 的 latest.json 地址；非腾讯云 COS 域一律拒绝。 */
export function normalizeCosFeed(raw: string): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  if (u.protocol !== 'https:' || !isCosHost(u.hostname)) return null;
  u.search = '';
  u.hash = '';
  if (!/\.json$/i.test(u.pathname)) u.pathname = u.pathname.replace(/\/+$/, '') + '/latest.json';
  return u.toString();
}

/**
 * 把国内直连源（腾讯云 COS / Gitee 发行版）规整成 https 的 latest.json 地址。
 * Gitee 支持填仓库地址 `gitee.com/owner/repo`，自动指向 `/releases/download/latest/latest.json`
 *（Gitee 的 latest 固定地址匿名可读，raw 仓库文件超过 5MB 会被要求登录）。
 */
export function normalizeCnFeed(raw: string): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  if (u.protocol !== 'https:' || !isTrustedCnHost(u.hostname)) return null;
  if (isCosHost(u.hostname)) return normalizeCosFeed(s);
  u.search = '';
  u.hash = '';
  if (/\.json$/i.test(u.pathname)) return u.toString();
  const seg = u.pathname.split('/').filter(Boolean);
  if (seg.length < 2) return null;
  return `https://gitee.com/${seg[0]}/${seg[1]}/releases/download/latest/latest.json`;
}

/**
 * 校验地址是否属于 GitHub 官方域或受信任的国内源（腾讯云 COS / Gitee 官方域）。
 * extraHosts 只能是国内源主机，防止清单或配置把更新引到任意第三方。
 * Gitee 附件会 302 到 foruda.gitee.com 等自家 CDN，因此 Gitee 模式下放行所有 *.gitee.com。
 */
export function assertTrustedUrl(url: string, extraHosts?: ReadonlySet<string> | string): void {
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new Error('更新地址无效'); }
  const host = parsed.hostname.toLowerCase();
  const extra = extraHosts instanceof Set ? [...extraHosts] : extraHosts ? [extraHosts] : [];
  const extraValid = extra.length > 0 && extra.every(isTrustedCnHost);
  const giteeMode = extraValid && extra.some(isGiteeHost);
  const ok = TRUSTED_UPDATE_HOSTS.has(host)
    || (extraValid && extra.map(h => h.toLowerCase()).includes(host))
    || (giteeMode && isGiteeHost(host));
  if (parsed.protocol !== 'https:' || !ok) {
    throw new Error('更新地址不是 GitHub 或受信任的国内更新源，已拒绝');
  }
}

/**
 * 更新源顺序：用户配置的国内源 / 内置国内源（Gitee 或 COS）优先，GitHub 始终兜底。
 * 国内源不可用时自动回退 GitHub，保证开源仓库的更新链路不会断。
 */
export function updateSources(configuredCn?: string, builtInCn?: string, github = DEFAULT_FEED): FeedLocation[] {
  const out: FeedLocation[] = [];
  const seen = new Set<string>();
  for (const raw of [configuredCn, builtInCn]) {
    const cn = normalizeCnFeed(raw || '');
    if (!cn || seen.has(cn)) continue;
    seen.add(cn);
    const loc = resolveFeed(cn);
    if (loc && loc.kind === 'http') out.push(loc);
  }
  const gh = resolveFeed(github);
  if (gh && gh.kind === 'http' && !seen.has(gh.manifestUrl)) out.push(gh);
  return out;
}

/** 比较两个版本号（支持 1.2 / v1.2.3 / 1.2.3-beta 形式，只看数字段）。 */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => String(v ?? '')
    .trim()
    .replace(/^v/i, '')
    .split(/[-+]/)[0]
    .split('.')
    .map(n => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

export type FeedKind = 'http' | 'local';

export interface FeedLocation {
  kind: FeedKind;
  /** 用户配置的原始字符串 */
  feed: string;
  /** 清单（latest.json）的位置 */
  manifestUrl: string;
  /** 清单里相对路径的基准（目录，http 时以 / 结尾） */
  base: string;
}

/** 把更新源解析成清单位置。支持 http(s) 目录 / .json、本地目录、本地 .json、file://。 */
export function resolveFeed(raw: string): FeedLocation | null {
  let feed = String(raw ?? '').trim();
  if (!feed) return null;
  if (/^https?:\/\//i.test(feed)) {
    feed = feed.split('#')[0];
    const isJson = /\.json($|\?)/i.test(feed);
    if (isJson) {
      return { kind: 'http', feed, manifestUrl: feed, base: feed.replace(/[^/]*$/, '') };
    }
    const base = feed.endsWith('/') ? feed : feed + '/';
    return { kind: 'http', feed, manifestUrl: base + 'latest.json', base };
  }
  let p = feed;
  if (/^file:\/\//i.test(p)) {
    try { p = fileURLToPath(p); } catch { /* 保留原样，后面按路径处理 */ }
  }
  p = p.replace(/\\/g, '/');
  if (/\.json$/i.test(p)) {
    return { kind: 'local', feed, manifestUrl: p, base: p.replace(/[^/]*$/, '') };
  }
  const dir = p.replace(/\/+$/, '');
  return { kind: 'local', feed, manifestUrl: `${dir}/latest.json`, base: `${dir}/` };
}

/** 把清单里的文件地址解析成可直接读取的位置（相对地址按更新源基准补全）。 */
export function resolveAsset(base: string, kind: FeedKind, url: string): { kind: FeedKind; url: string } {
  const u = String(url ?? '').trim();
  if (/^https?:\/\//i.test(u)) return { kind: 'http', url: u };
  if (/^file:\/\//i.test(u)) {
    try { return { kind: 'local', url: fileURLToPath(u) }; } catch { return { kind: 'local', url: u }; }
  }
  if (kind === 'local') {
    const abs = /^[a-zA-Z]:[\\/]/.test(u) || u.startsWith('\\\\') || u.startsWith('/');
    if (abs) return { kind: 'local', url: u };
    const joined = base.replace(/\/+$/, '') + '/' + u.replace(/^\.?\//, '').replace(/^\/+/, '');
    return { kind: 'local', url: joined };
  }
  try {
    return { kind: 'http', url: new URL(u, base).toString() };
  } catch {
    return { kind: 'http', url: base.replace(/\/+$/, '') + '/' + u.replace(/^\/+/, '') };
  }
}

/** 解析并校验更新清单（latest.json）。 */
export function parseManifest(text: string): UpdateManifest {
  let raw: any;
  try { raw = JSON.parse(text); } catch { throw new Error('更新清单不是合法的 JSON'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('更新清单格式错误');
  const version = String(raw.version ?? '').trim().replace(/^v/i, '');
  if (!/^\d+(\.\d+){0,3}$/.test(version)) throw new Error('更新清单缺少合法的 version（如 1.2.0）');
  const filesRaw = raw.files && typeof raw.files === 'object' ? raw.files : {};
  const norm = (v: any): UpdateFile | undefined => {
    if (!v) return undefined;
    if (typeof v === 'string') return v.trim() ? { url: v.trim() } : undefined;
    if (typeof v === 'object' && typeof v.url === 'string' && v.url.trim()) {
      const size = Number(v.size);
      const sha = typeof v.sha256 === 'string' ? v.sha256.trim().toLowerCase() : '';
      const parts = Array.isArray(v.parts)
        ? v.parts.map((p: unknown) => (typeof p === 'string' ? p.trim() : '')).filter(Boolean)
        : [];
      return {
        url: v.url.trim(),
        parts: parts.length > 1 ? parts : undefined,
        size: Number.isFinite(size) && size > 0 ? size : undefined,
        sha256: /^[0-9a-f]{64}$/.test(sha) ? sha : undefined,
      };
    }
    return undefined;
  };
  return {
    version,
    notes: raw.notes ? String(raw.notes) : '',
    pubDate: raw.pubDate ? String(raw.pubDate) : '',
    files: { setup: norm(filesRaw.setup), portable: norm(filesRaw.portable) },
  };
}

/** 当前运行形态该下载哪一个包：便携版换便携版，安装版换安装包。 */
export function pickUpdateFile(manifest: UpdateManifest, mode: UpdateMode): UpdateFile | undefined {
  if (mode === 'portable') return manifest.files.portable;
  return manifest.files.setup;
}

/** 从文件名 / URL 里取一个安全的文件名。 */
export function safeFileName(url: string, fallback: string): string {
  const raw = String(url ?? '').trim();
  let base = '';
  if (/^https?:\/\//i.test(raw)) {
    try { base = new URL(raw).pathname.split('/').filter(Boolean).pop() || ''; } catch { base = ''; }
  } else {
    const noQuery = raw.split(/[?#]/)[0].replace(/\\/g, '/');
    if (!/\/$/.test(noQuery)) base = noQuery.split('/').filter(Boolean).pop() || '';
  }
  try { base = decodeURIComponent(base); } catch { /* 保留原样 */ }
  const cleaned = base.replace(/[<>:"|?*\x00-\x1f]/g, '_').trim();
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : fallback;
}
