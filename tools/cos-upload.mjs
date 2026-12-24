/**
 * 把安装包与国内更新清单上传到腾讯云 COS（公有读桶），无需额外依赖。
 *
 * 使用前设置环境变量：
 *   COS_SECRET_ID  腾讯云 SecretId
 *   COS_SECRET_KEY 腾讯云 SecretKey
 *   COS_BUCKET     存储桶名称，形如 yijie-1250000000
 *   COS_REGION     地域，形如 ap-guangzhou
 *   COS_PREFIX     可选，桶内目录前缀，默认 updates
 *
 * 用法：
 *   node tools/cos-upload.mjs [--dir E:/chess-out-126] [--dry-run]
 *
 * 桶需设为「公有读私有写」，客户端即可通过 https://<bucket>.cos.<region>.myqcloud.com/<prefix>/latest.json 直连更新。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argOf = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const dryRun = args.includes('--dry-run');

const id = process.env.COS_SECRET_ID || '';
const key = process.env.COS_SECRET_KEY || '';
const bucket = process.env.COS_BUCKET || '';
const region = process.env.COS_REGION || '';
const prefix = (process.env.COS_PREFIX || argOf('--prefix', 'updates')).replace(/^\/+|\/+$/g, '');
if (!dryRun && (!id || !key || !bucket || !region)) {
  console.error('[错误] 需要 COS_SECRET_ID / COS_SECRET_KEY / COS_BUCKET / COS_REGION 环境变量');
  console.error('       桶请设为「公有读私有写」，客户端才能匿名直连下载');
  process.exit(1);
}

const host = bucket && region ? `${bucket}.cos.${region}.myqcloud.com` : '';
const dir = path.resolve(root, argOf('--dir', 'installers'));
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const manifestFile = [path.join(dir, 'latest.json'), path.join(root, 'latest.json')]
  .find(p => fs.existsSync(p));
if (!manifestFile) { console.error('[错误] 找不到 latest.json，请先运行 tools/publish-update.mjs'); process.exit(1); }
const githubManifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
if (githubManifest.version !== version) {
  console.error(`[错误] ${dir}/latest.json 版本 ${githubManifest.version} 与 package.json ${version} 不一致`);
  process.exit(1);
}

const cosManifest = {
  ...githubManifest,
  files: Object.fromEntries(Object.entries(githubManifest.files || {}).map(([k, v]) => [
    k, v && typeof v === 'object' ? { ...v, url: path.posix.basename(String(v.url).split('?')[0]) } : v,
  ])),
};
const manifestText = JSON.stringify(cosManifest, null, 2) + '\n';
const cosFeed = host ? `https://${host}${prefix ? '/' + prefix : ''}/latest.json` : '(未配置 COS_BUCKET/COS_REGION)';

function sha1Hex(data) { return crypto.createHash('sha1').update(data).digest('hex'); }
function hmacSha1Hex(k, data) { return crypto.createHmac('sha1', k).update(data).digest('hex'); }
function encodePath(p) {
  return '/' + p.split('/').map(segment => encodeURIComponent(segment)
    .replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())).join('/');
}
function authHeader(method, objectPath) {
  const now = Math.floor(Date.now() / 1000);
  const keyTime = `${now - 60};${now + 600}`;
  const uri = encodePath(objectPath);
  const headers = `host=${encodeURIComponent(host)}`;
  const httpString = `${method.toLowerCase()}\n${uri}\n\n${headers}\n`;
  const stringToSign = `sha1\n${keyTime}\n${sha1Hex(httpString)}\n`;
  const signature = hmacSha1Hex(hmacSha1Hex(key, keyTime), stringToSign);
  return `q-sign-algorithm=sha1&q-ak=${id}&q-sign-time=${keyTime}&q-key-time=${keyTime}&q-header-list=host&q-url-param-list=&q-signature=${signature}`;
}
function putObject(objectPath, body) {
  return new Promise((resolve, reject) => {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
    const req = https.request({
      hostname: host,
      path: encodePath(objectPath),
      method: 'PUT',
      headers: {
        Host: host,
        Authorization: authHeader('PUT', objectPath),
        'Content-Type': 'application/octet-stream',
        'Content-Length': buf.length,
      },
    }, res => {
      let out = '';
      res.setEncoding('utf8');
      res.on('data', d => { out += d; });
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode} ${out.slice(0, 300)}`));
        resolve();
      });
    });
    req.on('error', reject);
    req.end(buf);
  });
}
function getText(url) {
  return new Promise((resolve, reject) => {
    https.get(url, res => {
      let out = '';
      res.setEncoding('utf8');
      res.on('data', d => { out += d; });
      res.on('end', () => res.statusCode === 200 ? resolve(out) : reject(new Error(`HTTP ${res.statusCode}`)));
    }).on('error', reject);
  });
}

const uploads = [];
for (const suffix of ['Setup', 'Portable']) {
  const name = `YIJIE-${version}-${suffix}.exe`;
  const full = path.join(dir, name);
  if (!fs.existsSync(full)) { console.error(`[错误] 找不到 ${full}`); process.exit(1); }
  const st = fs.statSync(full);
  console.log(`[待传] ${name}  ${(st.size / 1024 / 1024).toFixed(1)} MB`);
  uploads.push({ objectPath: `${prefix ? prefix + '/' : ''}${name}`, body: fs.readFileSync(full), label: name });
}
const manifestPath = `${prefix ? prefix + '/' : ''}latest.json`;
uploads.push({ objectPath: manifestPath, body: manifestText, label: 'latest.json（COS 版，包地址用相对文件名）' });

if (dryRun) {
  fs.writeFileSync(path.join(dir, 'latest.cos.json'), manifestText, 'utf8');
  console.log(`[dry-run] 已写出 ${path.join(dir, 'latest.cos.json')}`);
  console.log(`[dry-run] 国内更新源地址：${cosFeed}`);
  process.exit(0);
}

for (const u of uploads) {
  await putObject(u.objectPath, u.body);
  console.log(`[ok] 已上传 ${u.label}`);
}
const back = await getText(cosFeed);
if (JSON.parse(back).version !== version) throw new Error('COS 清单回读版本不一致');
console.log(`[ok] 国内更新源已就绪：${cosFeed}`);
console.log('下一步：把上面的地址填进 BUILTIN_COS_FEED 或 userData/update-config.json 的 cosFeed 字段');
