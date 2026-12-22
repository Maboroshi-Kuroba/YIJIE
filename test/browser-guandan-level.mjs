/**
 * 真机验证：打开掼蛋，确认牌桌提示栏把「当前打几 / 级牌比 A 大 / 打2 时 2 例外」
 * 讲清楚，规则速查同步更新，且加长后的提示栏不溢出。仅开发验证用，不参与 npm test。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 9353;
const profile = path.join(ROOT, 'test', '_edge-gdlevel-' + Date.now());
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`,
  '--window-size=1280,980', 'about:blank',
], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find(t => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(300);
  }
  throw new Error('CDP page not ready');
}
const ws = new WebSocket(await getWsUrl());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pending = new Map();
ws.onmessage = e => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); }
};
const cmd = (method, params = {}) => new Promise(resolve => {
  const n = ++id;
  pending.set(n, resolve);
  ws.send(JSON.stringify({ id: n, method, params }));
});
async function evalJs(expr) {
  const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('JS error: ' + JSON.stringify(r.exceptionDetails));
  return r.result?.value;
}
const stamp = () => Date.now();
async function shot(name, clip) {
  const r = await cmd('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: false,
    ...(clip ? { clip } : {}),
  });
  const file = path.join(ROOT, 'test', name.replace(/\.png$/, `-${stamp()}.png`));
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  console.log('  screenshot ->', file);
}

await cmd('Runtime.enable');
await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
for (let i = 0; i < 40; i++) {
  const n = await evalJs(`document.querySelectorAll('[data-game]').length`).catch(() => 0);
  if (n >= 18) break;
  await sleep(250);
}
await sleep(400);
await evalJs(`document.querySelector('[data-game="guandan"]').click(); 'ok'`);
await sleep(700);

const info = await evalJs(`(() => {
  const hint = document.querySelector('.dd-level-hint');
  return {
    hint: hint?.textContent?.trim(),
    hintHtml: hint?.innerHTML?.slice(0, 420),
    overflowX: hint ? hint.scrollWidth - hint.clientWidth : null,
    cards: document.querySelectorAll('.gd-hand .dd-card-slot').length,
    status: document.querySelector('.dd-status-line')?.textContent,
  };
})()`);
console.log('hint:', info.hint);
console.log('html:', info.hintHtml);
console.log('hand cards:', info.cards, '| status:', info.status);

await evalJs(`document.getElementById('btn-help').click(); 'ok'`);
await sleep(200);
const rules = await evalJs(`document.getElementById('rules-list')?.textContent || ''`);
console.log('rules mention:', /2 平时是全场最小的牌/.test(rules) ? 'YES' : 'NO');

const box = await evalJs(`(() => {
  const r = document.querySelector('.dd-level-bar').getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height, scale: 2 };
})()`);
await shot('gd-level-hint.png', box);
await shot('gd-level-full.png');

const ok = /当前打 2/.test(info.hint || '')
  && /2是级牌，比 A 大/.test(info.hint || '')
  && /本局 2 从最小牌升为级牌/.test(info.hint || '')
  && /红桃2为百搭/.test(info.hint || '')
  && info.cards === 27
  && /2 平时是全场最小的牌/.test(rules)
  && info.overflowX <= 2;
console.log(ok ? '\nGUANDAN LEVEL HINT: PASS' : '\nGUANDAN LEVEL HINT: FAIL');

ws.close();
edge.kill();
server.close();
if (!ok) process.exitCode = 1;
