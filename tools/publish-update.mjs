/**
 * 生成自动更新清单 latest.json。
 *
 * 用法：
 *   node tools/publish-update.mjs [--dir <安装包目录>] [--out <输出目录>] [--notes <说明>] [--release-url <GitHub Release 下载前缀>]
 *
 * 默认在 installers/ 下找 YIJIE-<version>-Setup.exe / -Portable.exe，输出到 installers/latest.json。
 * 开源发布时传 --release-url https://github.com/Maboroshi-Kuroba/YIJIE/releases/download/v<version> --out . ，
 * 生成的根 latest.json 会锁定 GitHub Releases 资产地址，随源码推到 main 供自动更新读取。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argOf = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = String(pkg.version);
const dir = path.resolve(root, argOf('--dir', 'installers'));
const outDir = path.resolve(root, argOf('--out', 'installers'));
const notes = argOf('--notes', '');
const releaseUrl = argOf('--release-url', '').replace(/\/+$/, '');
const pubDate = new Date().toISOString().slice(0, 10);

function sha256(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const rs = fs.createReadStream(file);
    rs.on('data', d => h.update(d));
    rs.on('error', reject);
    rs.on('end', () => resolve(h.digest('hex')));
  });
}

const files = {};
for (const [key, suffix] of [['setup', 'Setup'], ['portable', 'Portable']]) {
  const name = `YIJIE-${version}-${suffix}.exe`;
  const full = path.join(dir, name);
  if (!fs.existsSync(full)) {
    console.error(`[错误] 找不到 ${full}`);
    console.error(`       请先用新版本号重新打包，并把 ${name} 放到 ${dir}`);
    process.exit(1);
  }
  const st = fs.statSync(full);
  files[key] = {
    url: releaseUrl ? `${releaseUrl}/${name}` : name,
    size: st.size,
    sha256: await sha256(full),
  };
  console.log(`[ok] ${name}  ${(st.size / 1024 / 1024).toFixed(1)} MB  sha256 ${files[key].sha256.slice(0, 12)}…`);
}

const manifest = { version, pubDate, notes, files };
fs.mkdirSync(outDir, { recursive: true });
const target = path.join(outDir, 'latest.json');
fs.writeFileSync(target, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(`[ok] 已写入 ${target}（v${version}）`);
