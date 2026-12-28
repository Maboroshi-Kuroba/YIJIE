#!/usr/bin/env node
/**
 * 生成 Gitee 发行版（国内免费直连更新源）所需的分卷附件与 latest.json。
 *
 * Gitee 免费版单附件上限 100MB，因此把 Setup / Portable 按 95MB 切成 .001/.002…
 * 客户端下载各分卷后自动合并，并对合并后的完整 exe 校验 size 与 SHA-256。
 *
 * 用法：
 *   node tools/gitee-release.mjs --dir E:/chess-out-126
 *   （然后把生成的 *.001/*.002 与 latest.gitee.json（上传时改名 latest.json）拖进 Gitee Release 附件）
 *
 * 可选自动上传（需 Gitee 私人令牌，令牌只在自己电脑上用）：
 *   GITEE_TOKEN=xxx GITEE_OWNER=xxx GITEE_REPO=yijie node tools/gitee-release.mjs --dir E:/chess-out-126 --upload
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

const root = process.cwd();
const argOf = (flag, def = '') => {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
};
const dir = path.resolve(root, argOf('--dir', 'installers'));
const outDir = path.resolve(root, argOf('--out', dir));
const partSize = Math.max(10 * 1024 * 1024, Number(argOf('--part-size', String(95 * 1024 * 1024))));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const ghManifestPath = path.join(dir, 'latest.json');
const ghManifest = fs.existsSync(ghManifestPath) ? JSON.parse(fs.readFileSync(ghManifestPath, 'utf8')) : {};

function sha256(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    const rs = fs.createReadStream(file);
    rs.on('data', d => h.update(d));
    rs.on('error', reject);
    rs.on('end', () => resolve(h.digest('hex')));
  });
}

/** 把单个 exe 按 partSize 切成 001/002/...，返回清单项与生成的文件名。 */
async function splitFile(file, prefix) {
  const size = fs.statSync(file).size;
  const sha = await sha256(file);
  const count = Math.ceil(size / partSize);
  const names = [];
  const rs = fs.createReadStream(file, { highWaterMark: 4 * 1024 * 1024 });
  let idx = 0;
  let out = null;
  let written = 0;
  const openNext = () => {
    const name = `${prefix}.${String(idx + 1).padStart(3, '0')}`;
    names.push(name);
    out = fs.createWriteStream(path.join(outDir, name));
    idx++;
    written = 0;
  };
  openNext();
  for await (const chunk of rs) {
    let off = 0;
    while (off < chunk.length) {
      if (written >= partSize) {
        await new Promise((res, rej) => { out.once('finish', res); out.once('error', rej); out.end(); });
        openNext();
      }
      const take = Math.min(partSize - written, chunk.length - off);
      const buf = chunk.subarray(off, off + take);
      if (!out.write(buf)) await new Promise(res => out.once('drain', res));
      written += buf.length;
      off += take;
    }
  }
  await new Promise((res, rej) => { out.once('finish', res); out.once('error', rej); out.end(); });
  // 逐个校验分卷大小，确保拼接后与原始 exe 完全一致
  const sum = names.reduce((n, name) => n + fs.statSync(path.join(outDir, name)).size, 0);
  if (sum !== size || names.length !== count) throw new Error(`${path.basename(file)} 分卷校验失败`);
  return { size, sha256: sha, names };
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const files = {};
  const uploads = [];
  for (const [key, kind] of [['setup', 'Setup'], ['portable', 'Portable']]) {
    const exe = path.join(dir, `YIJIE-${version}-${kind}.exe`);
    if (!fs.existsSync(exe)) { console.log(`跳过 ${key}：找不到 ${exe}`); continue; }
    const r = await splitFile(exe, `YIJIE-${version}-${kind}.exe`);
    files[key] = { url: r.names[0], parts: r.names, size: r.size, sha256: r.sha256 };
    uploads.push(...r.names);
    console.log(`${kind}: ${(r.size / 1048576).toFixed(1)}MB -> ${r.names.length} 卷 (${r.names.join(', ')})`);
  }
  if (!files.setup && !files.portable) throw new Error('目录里没有找到任何安装包');
  const manifest = {
    version,
    pubDate: ghManifest.pubDate || new Date().toISOString().slice(0, 10),
    notes: ghManifest.notes || `YIJIE 弈界 ${version}`,
    files,
  };
  const manifestFile = path.join(outDir, 'latest.gitee.json');
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2), 'utf8');
  console.log('清单已生成：', manifestFile);
  console.log('上传时将 latest.gitee.json 改名为 latest.json，与所有分卷一起添加到同一个 Gitee Release 附件。');

  if (process.argv.includes('--upload')) await uploadToGitee(manifestFile, uploads, version);
}

/** 可选：用 Gitee API v5 自动建 Release 并上传附件（需要 GITEE_TOKEN / GITEE_OWNER / GITEE_REPO）。 */
async function uploadToGitee(manifestFile, uploads, version) {
  const token = process.env.GITEE_TOKEN;
  const owner = process.env.GITEE_OWNER;
  const repo = process.env.GITEE_REPO;
  if (!token || !owner || !repo) throw new Error('自动上传需要设置 GITEE_TOKEN / GITEE_OWNER / GITEE_REPO');
  const api = `https://gitee.com/api/v5/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const tag = `v${version}`;
  let release = null;
  try {
    const res = await fetch(`${api}/releases/tags/${encodeURIComponent(tag)}?access_token=${encodeURIComponent(token)}`);
    if (res.ok) release = await res.json();
  } catch { /* 不存在则新建 */ }
  if (!release) {
    const body = new URLSearchParams({
      access_token: token, tag_name: tag, name: `YIJIE 弈界 ${version}`,
      body: `YIJIE 弈界 ${version}（国内直连更新源）`, target_commitish: 'master',
    });
    const res = await fetch(`${api}/releases`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    if (!res.ok) throw new Error(`创建 Gitee Release 失败：HTTP ${res.status} ${await res.text()}`);
    release = await res.json();
  }
  const existing = new Set((release.assets || []).map(a => a.name));
  const toUpload = [...uploads.map(n => path.join(outDir, n)), manifestFile];
  for (const file of toUpload) {
    const name = path.basename(file) === 'latest.gitee.json' ? 'latest.json' : path.basename(file);
    if (existing.has(name)) { console.log('已存在，跳过：', name); continue; }
    const form = new FormData();
    form.append('access_token', token);
    form.append('file', new Blob([fs.readFileSync(file)]), name);
    const res = await fetch(`${api}/releases/${release.id}/attach_files`, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`上传 ${name} 失败：HTTP ${res.status} ${await res.text()}`);
    console.log('已上传：', name);
  }
  console.log(`Gitee 国内更新源地址：https://gitee.com/${owner}/${repo}/releases/download/latest/latest.json`);
}

main().catch(e => { console.error(e); process.exit(1); });
