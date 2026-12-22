/**
 * 真机验证：用 Edge headless + CDP 打开构建后的应用，切到 UNO / 军棋，
 * 检查牌桌/棋盘 DOM 渲染与基本交互。仅开发验证用，不参与 npm test。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.webp': 'image/webp' };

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
const profile = path.join(ROOT, 'test', '_edge-newgames-' + Date.now());
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, '--remote-debugging-port=9339',
  '--window-size=1280,900', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch('http://127.0.0.1:9339/json');
      const list = await r.json();
      const page = list.find(t => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(300);
  }
  throw new Error('CDP page not ready');
}
const wsUrl = await getWsUrl();
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let id = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); }
};
function cmd(method, params = {}) {
  return new Promise(resolve => {
    const n = ++id;
    pending.set(n, resolve);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
}
async function evalJs(expr) {
  const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('JS error: ' + JSON.stringify(r.exceptionDetails));
  return r.result?.value;
}
async function clickGame(gameId) {
  await evalJs(`document.querySelector('[data-game="${gameId}"]').click(); 'ok'`);
  await sleep(400);
}

await cmd('Runtime.enable');
await cmd('Log.enable');
await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
// 轮询等待游戏列表渲染完成
for (let i = 0; i < 30; i++) {
  const n = await evalJs(`document.querySelectorAll('[data-game]').length`).catch(() => 0);
  if (n >= 17) break;
  await sleep(300);
}
await sleep(600);

// ---- UNO ----
await clickGame('uno');
const uno = await evalJs(`(() => {
  const t = document.getElementById('card-table');
  return {
    hidden: t.hidden,
    title: document.getElementById('game-title').textContent,
    cards: t.querySelectorAll('.uno-card-slot').length,
    playable: t.querySelectorAll('.uno-card-slot.playable').length,
    piles: t.querySelectorAll('.uno-deck').length,
    buttons: [...t.querySelectorAll('[data-action]')].map(b=>b.dataset.action),
  };
})()`);
console.log('UNO DOM:', JSON.stringify(uno));
if (uno.hidden) throw new Error('UNO 牌桌未显示');
if (uno.cards !== 7) throw new Error('UNO 手牌应 7 张');
if (uno.piles !== 2) throw new Error('UNO 应有抽牌堆+弃牌堆');

const unoPlayResult = await evalJs(`(() => {
  const btn = document.querySelector('.uno-card-slot.playable.interactive');
  if (btn) { btn.click(); return 'clicked-card'; }
  return 'no-playable';
})()`);
await sleep(300);
const unoAfter = await evalJs(`(() => ({
  selected: document.querySelectorAll('.uno-card-slot.selected').length,
  playEnabled: !document.querySelector('[data-action="play"]')?.disabled,
  status: document.getElementById('status').textContent,
}))()`);
console.log('UNO after select:', unoPlayResult, JSON.stringify(unoAfter));

// ---- JUNQI ----
await clickGame('junqi');
const junqi = await evalJs(`(() => {
  const a = document.getElementById('board-area');
  const board = document.getElementById('board');
  return {
    hidden: a.hidden,
    title: document.getElementById('game-title').textContent,
    svg: !!board.querySelector('svg'),
    pieces: board.querySelectorAll('.node.piece').length,
    darkBacks: board.querySelectorAll('image[href*="junqi/back.svg"]').length,
    clickable: board.querySelectorAll('.node.clickable').length,
  };
})()`);
console.log('JUNQI DOM:', JSON.stringify(junqi));
if (junqi.hidden) throw new Error('军棋棋盘未显示');
if (junqi.pieces !== 40) throw new Error('军棋应 40 枚棋子');
if (junqi.darkBacks !== 40) throw new Error('军棋开局应全部暗子');

const flipResult = await evalJs(`(() => {
  const el = document.querySelector('#board .node.piece.clickable');
  if (el) { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); return 'clicked'; }
  return 'none';
})()`);
await sleep(300);
const junqiAfter = await evalJs(`(() => ({
  revealed: document.querySelectorAll('#board image[href*="junqi/red-"], #board image[href*="junqi/black-"]').length,
  darkBacks: document.querySelectorAll('#board image[href*="junqi/back.svg"]').length,
  moveCount: document.getElementById('move-count').textContent,
  status: document.getElementById('status').textContent,
}))()`);
console.log('JUNQI after flip:', flipResult, JSON.stringify(junqiAfter));
if (junqiAfter.revealed < 1) throw new Error('翻子后应至少翻开一枚');
if (junqiAfter.darkBacks !== 39) throw new Error('翻子后应剩 39 枚暗子');

const shot = await cmd('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(path.join(ROOT, 'newgames-verify.png'), Buffer.from(shot.data, 'base64'));
console.log('screenshot saved: newgames-verify.png');

ws.close();
edge.kill('SIGTERM');
server.close();
console.log('ALL BROWSER CHECKS PASSED');
setTimeout(() => process.exit(0), 300);
