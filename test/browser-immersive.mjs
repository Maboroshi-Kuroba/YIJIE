/**
 * 真机验证：启动默认全屏（主页也算全屏），四角图标控件、棋盘与卡牌统一放大、
 * 左下小方块菜单、右下洗牌、右上回大厅保持全屏、Esc/F11/Alt+Enter 切换。
 * 仅开发验证用，不参与 npm test。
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
const PORT = 9355;
const profile = path.join(ROOT, 'test', '_edge-immersive-' + Date.now());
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
const stamp = () => Date.now();
async function shot(name) {
  const r = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const file = path.join(ROOT, 'test', name.replace(/\.png$/, `-${stamp()}.png`));
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  console.log('  screenshot ->', file);
}
async function key(keyName, code, vk, modifiers = 0) {
  const base = { key: keyName, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  await cmd('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
  await cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(350);
}
const tap = async (sel) => {
  const box = await evalJs(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!box) throw new Error('no element ' + sel);
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await sleep(300);
};
const probe = `(() => {
  const im = (id) => document.getElementById(id);
  const svg = document.querySelector('#board svg');
  const slot = document.querySelector('.dd-card-slot') || document.querySelector('.uno-card-slot');
  const cs = getComputedStyle(document.body);
  return {
    immersive: document.body.classList.contains('immersive'),
    homeFscreen: document.body.classList.contains('home-fscreen'),
    cardMode: document.body.classList.contains('card-mode'),
    visibleImBtns: [...document.querySelectorAll('#immersive-ui .im-btn')].filter(b => b.getClientRects().length > 0).length,
    uiHidden: im('immersive-ui').hidden,
    topbar: getComputedStyle(document.querySelector('.topbar')).display,
    cornerBtns: document.querySelectorAll('#immersive-ui .im-btn').length,
    iconBtns: [...document.querySelectorAll('#immersive-ui .im-btn')].filter(b => b.querySelector('svg')).length,
    menuItems: document.querySelectorAll('#im-menu-left .im-item').length,
    svgW: svg ? Number(svg.getAttribute('width')) : null,
    cardW: slot ? Math.round(parseFloat(getComputedStyle(slot).width)) : null,
    cardH: slot ? Math.round(parseFloat(getComputedStyle(slot).height)) : null,
    cardZoom: parseFloat(cs.getPropertyValue('--card-zoom')),
    title: im('game-title').textContent.trim(),
    homeVisible: !im('home-page').hidden,
    menuOpen: !im('im-menu-left').hidden,
    rulesDisplay: getComputedStyle(im('rules-panel')).display,
    rulesFixed: getComputedStyle(im('rules-panel')).position,
    magicOverlay: !!document.querySelector('.magic-overlay'),
    imMagicDisabled: im('im-magic').disabled,
    imRedealDisabled: im('im-redeal').disabled,
    suitOn: im('im-suit').classList.contains('on'),
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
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
await sleep(350);
const homeStart = await evalJs(probe);
console.log('start home:', JSON.stringify(homeStart));
await shot('immersive-home.png');

// 默认全屏：点卡片进来仍是全屏，不需要再按 F11
await tap('.home-card[data-game="xiangqi"]');
const before = await evalJs(probe);
console.log('chess default:', JSON.stringify(before));
await shot('immersive-chess.png');

// 左下小方块 → 菜单 → 规则速查浮层
await tap('#im-toggle-left');
const menuOpen = await evalJs(probe);
await tap('#im-menu-left .im-item[data-im="rules"]');
const rules = await evalJs(probe);
console.log('menu:', JSON.stringify({ open: menuOpen.menuOpen, rules: rules.rulesDisplay, fixed: rules.rulesFixed }));

// Esc 先关浮层，再 Esc 退出全屏
await key('Escape', 'Escape', 27);
const esc1 = await evalJs(probe);
await key('Escape', 'Escape', 27);
const esc2 = await evalJs(probe);
console.log('esc:', JSON.stringify({ first: esc1.immersive, second: esc2.immersive, topbar: esc2.topbar, svgFull: before.svgW, svgNormal: esc2.svgW }));

// Alt+Enter 再进
await key('Enter', 'Enter', 13, 1);
const altEnter = await evalJs(probe);
console.log('Alt+Enter:', JSON.stringify({ immersive: altEnter.immersive, svgW: altEnter.svgW }));

// 右上「回大厅」：全屏保持不变，只收起游戏专属角标
await tap('#im-home');
const backHome = await evalJs(probe);
console.log('back home:', JSON.stringify({ home: backHome.homeVisible, immersive: backHome.immersive, homeFscreen: backHome.homeFscreen }));

// 掼蛋：主页全屏下点卡片直接开局，验证卡牌统一放大 + 右下洗牌/换牌/花色
await tap('.home-card[data-game="guandan"]');
const gd = await evalJs(probe);
console.log('guandan immersive:', JSON.stringify(gd));
await shot('immersive-guandan.png');
await tap('#im-magic');
const magic = await evalJs(probe);
console.log('magic overlay:', magic.magicOverlay);
if (magic.magicOverlay) {
  // 「我要洗牌」现在直接播全屏 3D 场景，点任意处跳过；再关掉底层编排面板
  await evalJs(`document.querySelector('.shuffle-scene')?.click(); document.querySelector('.magic-overlay [data-m="cancel"]')?.click(); 'ok'`);
  await sleep(400);
}
const suitHit = await evalJs(`(() => {
  const b = document.getElementById('im-suit');
  const r = b.getBoundingClientRect();
  const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
           hit: el ? (el.id || el.className || el.tagName) : null };
})()`);
console.log('suit hit:', JSON.stringify(suitHit));
await tap('#im-suit');
await sleep(400);
const suitDiag = await evalJs(`(() => ({
  checkbox: document.querySelector('#dd-suit-mode')?.checked,
  imClass: document.getElementById('im-suit').className,
  disabled: document.querySelector('#dd-suit-mode')?.disabled,
  toast: document.getElementById('toast')?.textContent,
}))()`);
const suit = await evalJs(probe);
console.log('suit diag:', JSON.stringify(suitDiag), 'suit toggled:', suit.suitOn);
await shot('immersive-guandan-suit.png');

// UNO：验证另一套牌也是同一个尺寸
await tap('#im-home');
const homeAgain = await evalJs(probe);
await tap('.home-card[data-game="uno"]');
const uno = await evalJs(probe);
console.log('uno immersive:', JSON.stringify({ immersive: uno.immersive, cardW: uno.cardW, cardH: uno.cardH, zoom: uno.cardZoom }));
await shot('immersive-uno.png');

// 主页退出全屏后，顶栏「全屏」仍能重新进入
await tap('#im-home');
await key('Escape', 'Escape', 27);
const homeNormal = await evalJs(probe);
await tap('#btn-fullscreen');
const homeReentered = await evalJs(probe);
console.log('home re-enter:', JSON.stringify({
  normal: homeNormal.immersive, topbar: homeNormal.topbar,
  reentered: homeReentered.immersive, home: homeReentered.homeVisible,
}));

const ok =
  homeStart.immersive === true && homeStart.homeVisible === true &&
  homeStart.homeFscreen === true && homeStart.uiHidden === false &&
  homeStart.topbar === 'none' && homeStart.visibleImBtns === 1 &&
  before.immersive === true && before.svgW > 0 &&
  before.cornerBtns === 8 && before.iconBtns === before.cornerBtns && before.menuItems === 6 &&
  before.overflowX <= 2 &&
  menuOpen.menuOpen === true && rules.rulesDisplay !== 'none' && rules.rulesFixed === 'fixed' &&
  esc1.immersive === true && esc2.immersive === false && esc2.topbar !== 'none' &&
  before.svgW > esc2.svgW * 1.3 &&
  altEnter.immersive === true && altEnter.svgW === before.svgW &&
  backHome.homeVisible === true && backHome.immersive === true &&
  backHome.homeFscreen === true && backHome.uiHidden === false &&
  gd.immersive === true && gd.cardMode === true && gd.cardW === 84 && gd.cardH === 120 &&
  gd.cardZoom >= 1.1 && gd.imMagicDisabled === false && gd.imRedealDisabled === false &&
  gd.overflowX <= 2 && magic.magicOverlay === true && suit.suitOn === true &&
  homeAgain.immersive === true && homeAgain.homeFscreen === true &&
  uno.immersive === true && uno.cardW === 84 && uno.cardH === 120 &&
  homeNormal.immersive === false && homeNormal.homeVisible === true && homeNormal.topbar !== 'none' &&
  homeReentered.immersive === true && homeReentered.homeVisible === true &&
  errors.length === 0;
console.log('RUNTIME ERRORS:', JSON.stringify(errors));
console.log(ok ? '\nIMMERSIVE MODE: PASS' : '\nIMMERSIVE MODE: FAIL');

ws.close();
edge.kill();
server.close();
if (!ok) process.exitCode = 1;
