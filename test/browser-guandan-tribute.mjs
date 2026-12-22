/**
 * 真机验证：Edge headless + CDP 打开构建后的应用（?test=1 开调试钩子），
 * 驱动一局结算进入进贡阶段，确认：
 *  1) AI 进贡的牌真的出现在玩家手牌里（27 → 28 张，全桌仍 108 张）；
 *  2) 进贡/还贡流水常驻可见，还贡提示写明「已加入你的手牌」；
 *  3) 真机点一张手牌还贡后，牌数守恒、还牌回到贡方、流水继续记录。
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
const PORT = 9354;
const profile = path.join(ROOT, 'test', '_edge-tribute-' + Date.now());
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
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?test=1#guandan` });
for (let i = 0; i < 60; i++) {
  const ready = await evalJs(`!!window.__chessTest && !!document.querySelector('.gd-hand')`).catch(() => false);
  if (ready) break;
  await sleep(250);
}
await sleep(500);
console.log('hook:', await evalJs(`typeof window.__chessTest`));

// 走真实结算 + 进贡逻辑
await evalJs(`window.__chessTest.forceTribute(); 'ok'`);
await sleep(500);

const snap = `(() => {
  const d = window.__chessTest.getState().data;
  const t = d.tributes[0];
  return {
    level: d.level,
    handCount: d.hands[0].length,
    total: d.hands.flat().length,
    unique: new Set(d.hands.flat().map(c => c.id)).size,
    tributeCardId: t.card && t.card.id,
    cardInHand: !!t.card && d.hands[0].some(c => c.id === t.card.id),
    from: t.from, to: t.to,
    pending: !!d.pendingBack,
    log: d.tributeLog,
    domHand: document.querySelectorAll('.gd-hand .dd-card-slot').length,
    countText: document.querySelector('.dd-me .dd-count')?.textContent?.trim(),
    backHint: document.querySelector('.gd-back-hint')?.textContent?.trim(),
    bar: document.querySelector('.gd-tribute-bar')?.textContent?.trim(),
    barItems: document.querySelectorAll('.gd-tribute-item').length,
    giftSlot: (() => {
      const e = document.querySelector('.gd-no-return');
      return e ? { disabled: e.disabled, hasTag: !!e.querySelector('.gd-gift-tag'), idx: e.dataset.idx } : null;
    })(),
    interactiveCount: document.querySelectorAll('.gd-hand .dd-card-slot.interactive').length,
    barOverflow: (() => { const e = document.querySelector('.gd-tribute-bar'); return e ? e.scrollWidth - e.clientWidth : null; })(),
    status: document.querySelector('.dd-status-line')?.textContent?.trim(),
  };
})()`;
const before = await evalJs(snap);
console.log('before return:', JSON.stringify(before, null, 2));

const clipExpr = `(() => {
  const a = document.querySelector('.dd-level-bar').getBoundingClientRect();
  const b = document.querySelector('.gd-tribute-bar')?.getBoundingClientRect();
  const c = document.querySelector('.dd-me')?.getBoundingClientRect();
  const top = Math.min(a.top, b ? b.top : a.top);
  const bottom = Math.max(c ? c.bottom : a.bottom, b ? b.bottom : a.bottom);
  return { x: Math.max(0, a.left - 8), y: Math.max(0, top - 8), width: a.width + 16, height: bottom - top + 16, scale: 2 };
})()`;
await shot('gd-tribute-full.png');
const zoom1 = await shot('gd-tribute-before.png', await evalJs(clipExpr));

const tap = async (box) => {
  if (!box) throw new Error('no clickable hand card');
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
};

// 验证贡牌按钮本身被禁用：直接对它派发 click 不应触发还贡。
// 不用真实鼠标点它的中心——掼蛋 27 张叠在一起，中心常被右邻牌盖住，
// 真实点击会落到邻牌（既有叠牌命中特性，与「贡牌不可还」无关）。
const giftClick = await evalJs(`(() => {
  const el = document.querySelector('.gd-no-return');
  if (!el) return null;
  el.click();
  return { disabled: el.disabled, hasTag: !!el.querySelector('.gd-gift-tag') };
})()`);
await sleep(200);
const refused = await evalJs(`(() => {
  const d = window.__chessTest.getState().data;
  return { hand: d.hands[0].length, pending: !!d.pendingBack };
})()`);
console.log('gift card disabled:', JSON.stringify(giftClick), '| after click:', JSON.stringify(refused));

// 再点一张普通手牌完成还贡。27 张扇形叠放，按钮中心未必命中自己，
// 用 elementFromPoint 挑一张真正能点中的（最右侧那张必定露出）。
const clickable = await evalJs(`(() => {
  for (const b of document.querySelectorAll('.gd-hand .dd-card-slot.interactive')) {
    const r = b.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    if (top && (top === b || b.contains(top))) return { x, y, idx: b.dataset.idx };
  }
  return null;
})()`);
console.log('clickable hand card:', JSON.stringify(clickable));
await tap(clickable);
await sleep(600);

const after = await evalJs(`(() => {
  const d = window.__chessTest.getState().data;
  const t = d.tributes[0];
  // 还贡一结束 AI 就会接着出牌，手牌会减少；守恒要按「手上 + 已打出 = 108」算。
  const played = d.plays.reduce((n, p) => n + p.cards.length, 0);
  const backSettled = !!t.back && (
    d.hands.some(h => h.some(c => c.id === t.back.id)) ||
    d.plays.some(p => p.cards.some(c => c.id === t.back.id))
  );
  return {
    handCount: d.hands[0].length,
    total: d.hands.flat().length,
    unique: new Set(d.hands.flat().map(c => c.id)).size,
    played,
    pending: !!d.pendingBack,
    backId: t.back && t.back.id,
    backSettled,
    countText: document.querySelector('.dd-me .dd-count')?.textContent?.trim(),
    backHint: document.querySelector('.gd-back-hint')?.textContent?.trim() ?? null,
    bar: document.querySelector('.gd-tribute-bar')?.textContent?.trim(),
    status: document.querySelector('.dd-status-line')?.textContent?.trim(),
  };
})()`);
console.log('after return:', JSON.stringify(after, null, 2));
const zoom2 = await shot('gd-tribute-after.png', await evalJs(clipExpr));

const ok =
  before.handCount === 28 && before.domHand === 28 && /28/.test(before.countText || '') &&
  before.cardInHand === true && before.total === 108 && before.unique === 108 &&
  before.pending === true && before.to === 0 &&
  before.giftSlot?.disabled === true && before.giftSlot?.hasTag === true &&
  before.interactiveCount === 27 && giftClick?.disabled === true &&
  refused.hand === 28 && refused.pending === true &&
  /已加入你的手牌/.test(before.backHint || '') &&
  /已加入/.test(before.bar || '') && before.barItems >= 2 &&
  (before.barOverflow === null || before.barOverflow <= 2) &&
  after.handCount === 27 && /27/.test(after.countText || '') &&
  after.total + after.played === 108 && after.unique + after.played === 108 &&
  after.pending === false &&
  after.backSettled === true && after.backHint === null &&
  /你向/.test(after.bar || '') &&
  errors.length === 0;

console.log('RUNTIME ERRORS:', JSON.stringify(errors));
console.log(ok ? '\nGUANDAN TRIBUTE: PASS' : '\nGUANDAN TRIBUTE: FAIL');
console.log('zoom shots:', zoom1, zoom2);

ws.close();
edge.kill();
server.close();
if (!ok) process.exitCode = 1;
