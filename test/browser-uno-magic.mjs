/**
 * 真机验证：Edge headless + CDP 打开构建后的应用（?test=1 开调试钩子），
 * 在 UNO 里点「🪄 我要洗牌」→ 面板选一张远处的牌 →「发给我」→「确认发牌」，
 * 确认那张牌真的进了玩家手牌、整副 108 张守恒、CD 生效、发牌动画触发。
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
const PORT = 9356;
const profile = path.join(ROOT, 'test', '_edge-uno-magic-' + Date.now());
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
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.text ?? 'exception');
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
    format: 'png', captureBeyondViewport: false, ...(clip ? { clip } : {}),
  });
  const file = path.join(ROOT, 'test', name.replace(/\.png$/, `-${stamp()}.png`));
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  console.log('  screenshot ->', file);
  return file;
}

await cmd('Runtime.enable');
await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?test=1#uno` });
for (let i = 0; i < 60; i++) {
  const ready = await evalJs(`!!window.__chessTest && !!document.querySelector('.uno-table .dd-magic')`).catch(() => false);
  if (ready) break;
  await sleep(250);
}
await sleep(500);

const before = await evalJs(`(() => {
  const d = window.__chessTest.getState().data;
  const base = [...d.hands[0], ...d.hands[1], ...d.hands[2], ...d.drawPile, ...d.discard];
  const bar = document.querySelector('.dd-level-bar');
  return {
    btnDisabled: document.querySelector('.dd-magic').disabled,
    btnTitle: document.querySelector('.dd-magic').title,
    barOverflow: bar.scrollWidth - bar.clientWidth,
    hand: d.hands.map(h => h.length),
    baseLen: base.length,
    targetKey: base[40].c + ':' + base[40].v,
    dealSeq: d.dealSeq, magicUsed: d.magicUsed,
    status: document.querySelector('.dd-status-line')?.textContent?.trim(),
  };
})()`);
console.log('before:', JSON.stringify(before));

// 真机点顶栏「我要洗牌」
const btnBox = await evalJs(`(() => {
  const b = document.querySelector('.dd-magic');
  const r = b.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);
await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: btnBox.x, y: btnBox.y, button: 'left', clickCount: 1 });
await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: btnBox.x, y: btnBox.y, button: 'left', clickCount: 1 });
await sleep(350);

const panel = await evalJs(`(() => ({
  open: !!document.querySelector('.magic-overlay'),
  cards: document.querySelectorAll('.magic-card').length,
  mine: document.querySelectorAll('.magic-card.mine').length,
  unoMinis: document.querySelectorAll('.uno-magic-card').length,
  note: document.querySelector('.magic-head span')?.textContent?.trim(),
  cardBox: (() => { const e = document.querySelector('.magic-card'); if (!e) return null; const r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; })(),
}))()`);
console.log('panel:', JSON.stringify(panel));
await shot('uno-magic-panel.png');

// 选第 40 张（在抽牌堆区，远离绿框）→ 发给我 → 确认发牌
await evalJs(`(() => {
  document.querySelector('.magic-card[data-p="40"]').click();
  document.querySelector('[data-m="give"]').click();
  return 'ok';
})()`);
await sleep(150);
const given = await evalJs(`(() => ({
  mineSelected: [...document.querySelectorAll('.magic-card.mine')].filter(e => e.classList.contains('sel')).length,
  overlayStillOpen: !!document.querySelector('.magic-overlay'),
}))()`);
console.log('after give:', JSON.stringify(given));

await evalJs(`document.querySelector('[data-m="ok"]').click(); 'ok'`);
await sleep(600);

const after = await evalJs(`(() => {
  const d = window.__chessTest.getState().data;
  const all = [...d.hands.flat(), ...d.drawPile, ...d.discard];
  const top = d.discard[d.discard.length - 1];
  return {
    hand: d.hands.map(h => h.length),
    handKeys: d.hands[0].map(c => c.c + ':' + c.v),
    total: all.length,
    topIsNumber: !['skip', 'rev', 'draw2', 'wild', 'wild4'].includes(top.v) && /^[0-9]$/.test(top.v),
    currentColor: d.currentColor,
    current: d.current,
    dealSeq: d.dealSeq,
    magicUsed: d.magicUsed,
    btnDisabled: document.querySelector('.dd-magic').disabled,
    btnTitle: document.querySelector('.dd-magic').title,
    overlay: !!document.querySelector('.magic-overlay'),
    dealingSlots: document.querySelectorAll('.uno-card-slot.dealing').length,
    status: document.querySelector('.dd-status-line')?.textContent?.trim(),
  };
})()`);
console.log('after:', JSON.stringify(after, null, 2));
await shot('uno-magic-after.png');

const ok =
  before.btnDisabled === false && before.barOverflow <= 2 &&
  before.hand.join(',') === '7,7,7' && before.baseLen === 108 &&
  before.dealSeq === 0 && before.magicUsed === false &&
  panel.open === true && panel.cards === 108 && panel.mine === 7 &&
  panel.unoMinis === 108 && panel.cardBox?.w > 20 && panel.cardBox?.h > 30 &&
  /前 7 张/.test(panel.note || '') &&
  given.overlayStillOpen === true &&
  after.hand.join(',') === '7,7,7' && after.total === 108 &&
  after.handKeys.includes(before.targetKey) &&
  after.topIsNumber === true && after.currentColor !== undefined &&
  after.current === 0 && after.dealSeq === 1 && after.magicUsed === true &&
  after.btnDisabled === true && /已用过/.test(after.btnTitle || '') &&
  after.overlay === false && after.dealingSlots === 7 &&
  /顶牌/.test(after.status || '') &&
  errors.length === 0;

console.log('RUNTIME ERRORS:', JSON.stringify(errors));
console.log(ok ? '\nUNO MAGIC SHUFFLE: PASS' : '\nUNO MAGIC SHUFFLE: FAIL');

ws.close();
edge.kill();
server.close();
if (!ok) process.exitCode = 1;
