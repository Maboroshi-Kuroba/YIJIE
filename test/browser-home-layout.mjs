/**
 * 真机验证：移除游戏页侧边栏后，主页 → 游戏 → 返回主页 → 深链直达 的链路完整，
 * .stage 铺满整宽、无 .sidebar 残留、棋盘类与牌类布局都不溢出。仅开发验证用，不参与 npm test。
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
const PORT = 9354;
const profile = path.join(ROOT, 'test', '_edge-homelayout-' + Date.now());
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
async function key(name, code, vk) {
  const base = { key: name, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  await cmd('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
  await cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(250);
}
const stamp = () => Date.now();
async function shot(name) {
  const r = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const file = path.join(ROOT, 'test', name.replace(/\.png$/, `-${stamp()}.png`));
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  console.log('  screenshot ->', file);
}
const probe = `(() => {
  const stage = document.querySelector('.stage');
  const homeBtn = document.getElementById('btn-home');
  const r = stage?.getBoundingClientRect();
  return {
    homeVisible: !document.getElementById('home-page').hidden,
    layoutVisible: !document.getElementById('layout').hidden,
    sidebar: !!document.querySelector('.sidebar'),
    gameList: !!document.getElementById('game-list'),
    gameButtons: document.querySelectorAll('.game-btn').length,
    homeCards: document.querySelectorAll('.home-card').length,
    stageWidth: r ? Math.round(r.width) : null,
    stageX: r ? Math.round(r.x) : null,
    viewport: window.innerWidth,
    homeBtnText: homeBtn?.textContent?.trim(),
    homeBtnPrimary: homeBtn?.classList.contains('primary'),
    title: document.getElementById('game-title')?.textContent?.trim(),
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    board: !!document.querySelector('#board svg'),
    cardTable: !document.getElementById('card-table').hidden,
    handCards: document.querySelectorAll('.gd-hand .dd-card-slot').length,
  };
})()`;

await cmd('Runtime.enable');
await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
for (let i = 0; i < 40; i++) {
  const n = await evalJs(`document.querySelectorAll('.home-card').length`).catch(() => 0);
  if (n >= 18) break;
  await sleep(250);
}
// 现在启动默认全屏；先退出，验证经典模式下棋盘收窄居中、顶栏可见的布局
await key('Escape', 'Escape', 27);
await sleep(400);
const home = await evalJs(probe);
console.log('home:', JSON.stringify(home));

// 真机点主页卡片进游戏
const cardBox = await evalJs(`(() => {
  const r = document.querySelector('.home-card[data-game="xiangqi"]').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);
await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: cardBox.x, y: cardBox.y, button: 'left', clickCount: 1 });
await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cardBox.x, y: cardBox.y, button: 'left', clickCount: 1 });
await sleep(700);
const inGame = await evalJs(probe);
console.log('in game:', JSON.stringify(inGame));
await shot('home-layout-chess.png');

// 真机点顶栏「← 主页」返回
const btnBox = await evalJs(`(() => {
  const r = document.getElementById('btn-home').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);
await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: btnBox.x, y: btnBox.y, button: 'left', clickCount: 1 });
await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: btnBox.x, y: btnBox.y, button: 'left', clickCount: 1 });
await sleep(350);
const backHome = await evalJs(probe);
console.log('back home:', JSON.stringify(backHome));

// 深链直达牌类游戏，确认宽屏下牌桌不溢出
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html#guandan` });
for (let i = 0; i < 40; i++) {
  const n = await evalJs(`document.querySelectorAll('.gd-hand .dd-card-slot').length`).catch(() => 0);
  if (n >= 27) break;
  await sleep(250);
}
await sleep(500);
const deep = await evalJs(probe);
console.log('deep link:', JSON.stringify(deep));
await shot('home-layout-guandan.png');

const ok =
  home.homeVisible && !home.layoutVisible && !home.sidebar && !home.gameList &&
  home.gameButtons === 0 && home.homeCards === 19 &&
  home.homeBtnText === '主页' && home.homeBtnPrimary === false &&
  inGame.layoutVisible && !inGame.homeVisible && !inGame.sidebar &&
  inGame.gameButtons === 0 && inGame.title === '中国象棋' && inGame.board &&
  inGame.stageWidth === 900 && inGame.overflowX <= 2 &&
  Math.abs(inGame.stageX - (inGame.viewport - inGame.stageWidth) / 2) <= 2 &&
  inGame.homeBtnText === '← 主页' && inGame.homeBtnPrimary === true &&
  backHome.homeVisible && !backHome.layoutVisible &&
  backHome.homeBtnText === '主页' && backHome.homeBtnPrimary === false &&
  deep.layoutVisible && !deep.sidebar && deep.cardTable && deep.handCards === 27 &&
  Math.abs(deep.stageWidth - deep.viewport) <= 2 && deep.overflowX <= 2 &&
  errors.length === 0;
console.log('RUNTIME ERRORS:', JSON.stringify(errors));
console.log(ok ? '\nHOME LAYOUT: PASS' : '\nHOME LAYOUT: FAIL');

ws.close();
edge.kill();
server.close();
if (!ok) process.exitCode = 1;
