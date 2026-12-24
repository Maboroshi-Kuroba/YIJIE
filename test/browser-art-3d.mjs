/**
 * 真机核验：立体棋子与立体牌面在游戏内加载完整、无 404、无运行时报错。
 * 仅开发验证用，不参与 npm test。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.png': 'image/png', '.webp': 'image/webp' };
const missing = [];
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { if (p !== '/favicon.ico') missing.push(p); res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP = 9362;
const profile = path.join(ROOT, 'test', '_edge-art3d-' + Date.now());
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, `--remote-debugging-port=${CDP}`,
  '--window-size=1280,980', 'about:blank',
], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json();
      const page = list.find(t => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(300);
  }
  throw new Error('CDP not ready');
}
const ws = new WebSocket(await getWsUrl());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pending = new Map();
const errors = [];
ws.onmessage = e => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); }
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params?.exceptionDetails?.text || 'exception');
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
async function shot(name) {
  const r = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  const file = path.join(ROOT, 'test', name + '-' + Date.now() + '.png');
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  console.log('  screenshot ->', file);
}

await cmd('Runtime.enable');
await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html#chess` });
for (let i = 0; i < 30; i++) {
  const ready = await evalJs(`document.querySelectorAll('#board image').length >= 32`).catch(() => false);
  if (ready) break;
  await sleep(250);
}
await cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
await cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
await sleep(400);
for (let i = 0; i < 50; i++) {
  const n = await evalJs(`document.querySelectorAll('#board svg image, #board img').length`).catch(() => 0);
  if (n >= 32) break;
  await sleep(250);
}
await sleep(500);
const chessInfo = await evalJs(`(() => {
  const imgs = [...document.querySelectorAll('#board image, #board img')].map(e => e.getAttribute('href') || e.getAttribute('src') || '');
  return { title: document.getElementById('game-title')?.textContent?.trim(), count: imgs.length, v3: imgs.filter(s => s.includes('chess-v3')).length, sample: imgs.slice(0, 3) };
})()`);
console.log('chess:', JSON.stringify(chessInfo));
await shot('art3d-chess');

await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html#xiangqi` });
for (let i = 0; i < 40; i++) {
  const n = await evalJs(`document.querySelectorAll('#board image, #board img').length`).catch(() => 0);
  if (n >= 32) break;
  await sleep(250);
}
await sleep(400);
const xqInfo = await evalJs(`(() => {
  const imgs = [...document.querySelectorAll('#board image, #board img')].map(e => e.getAttribute('href') || e.getAttribute('src') || '');
  return { title: document.getElementById('game-title')?.textContent?.trim(), count: imgs.length, v2: imgs.filter(s => s.includes('xiangqi-v2')).length };
})()`);
console.log('xiangqi:', JSON.stringify(xqInfo));
await shot('art3d-xiangqi');

await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html#doudizhu` });
for (let i = 0; i < 50; i++) {
  const n = await evalJs(`document.querySelectorAll('.gd-hand .dd-card-slot').length`).catch(() => 0);
  if (n >= 17) break;
  await sleep(250);
}
await sleep(500);
const faceInfo = await evalJs(`(() => ({
  title: document.getElementById('game-title')?.textContent?.trim(),
  frames: document.querySelectorAll('.pf-card svg linearGradient').length,
  cards: document.querySelectorAll('.pf-card').length,
  backs: [...document.querySelectorAll('img')].filter(i => (i.src || '').includes('/assets/cards/')).length,
}))()`);
console.log('card face:', JSON.stringify(faceInfo));
await shot('art3d-cards');

const ok = chessInfo.title === '国际象棋' && chessInfo.count >= 32 && chessInfo.v3 === chessInfo.count
  && xqInfo.title === '中国象棋' && xqInfo.v2 === xqInfo.count
  && faceInfo.title === '斗地主' && faceInfo.cards >= 17 && faceInfo.frames >= 17 * 2
  && missing.length === 0 && errors.length === 0;
console.log('MISSING:', JSON.stringify(missing));
console.log('RUNTIME ERRORS:', JSON.stringify(errors));
console.log(ok ? '\nART 3D: PASS' : '\nART 3D: FAIL');
ws.close();
edge.kill();
server.close();
if (!ok) process.exitCode = 1;
