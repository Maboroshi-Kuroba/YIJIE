/**
 * 真机验证：双面酒馆摊牌弹窗可关闭、对手弹药与出牌牌面不再泄露。
 * 开发验证用，不参与 npm test。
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
const PORT = 9357;
const profile = path.join(ROOT, 'test', '_edge-tavern-hide-' + Date.now());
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
async function shot(name) {
  const r = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const file = path.join(ROOT, 'test', name.replace(/\.png$/, `-${Date.now()}.png`));
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  console.log('  screenshot ->', file);
}
async function click(sel) {
  const box = await evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!box) throw new Error('missing element: ' + sel);
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await sleep(260);
}

await cmd('Runtime.enable');
await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?test=1#tavern` });
for (let i = 0; i < 80; i++) {
  const ready = await evalJs(`!!window.__chessTest && !!document.querySelector('.tv-table')`).catch(() => false);
  if (ready) break;
  await sleep(250);
}
await sleep(400);

const initial = await evalJs(`(() => ({
  liveOrBlank: document.querySelectorAll('.tv-ammo i.live, .tv-ammo i.blank').length,
  unknown: document.querySelectorAll('.tv-ammo i.unknown').length,
  seats: document.querySelectorAll('.tv-seat').length,
}))()`);
console.log('initial:', JSON.stringify(initial));

// 玩家出牌后：中央只应是牌背 + 张数，不能出现真实牌面
await evalJs(`(() => {
  const t = window.__chessTest;
  const s = structuredClone(t.getState());
  s.data.current = 0;
  t.setState(s);
})()`);
await click('.tv-card-slot[data-idx="0"]');
await click('[data-action="play"]');
await sleep(500);
const played = await evalJs(`(() => {
  const d = window.__chessTest.getState().data;
  const label = document.querySelector('.tv-last-label')?.textContent?.trim() || '';
  return {
    label,
    backs: document.querySelectorAll('.tv-last-cards .dd-card.back').length,
    faces: document.querySelectorAll('.tv-last-cards .dd-card:not(.back)').length,
    count: d.lastPlay?.cards.length ?? 0,
    message: window.__chessTest.getState().message,
    faceInMessage: /[♠♥♣♦]/.test(window.__chessTest.getState().message),
  };
})()`);
console.log('after play:', JSON.stringify(played));
await shot('tavern-hidden-play.png');

// 注入一个摊牌结算态，验证弹窗能关掉
await evalJs(`(() => {
  const t = window.__chessTest;
  const s = structuredClone(t.getState());
  const d = s.data;
  d.phase = 'reveal';
  d.reveal = { cards: [...(d.lastPlay?.cards ?? [])], ok: true, challenger: 0, target: 3, live: true, shot: 0 };
  d.revealDismissed = false;
  s.message = '开牌成功：西家 空弹，存活｜摊牌结果已公开';
  t.setState(s);
  return 'ok';
})()`);
await sleep(300);
const revealed = await evalJs(`(() => ({
  overlay: !!document.querySelector('.tv-reveal'),
  closeBtn: !!document.querySelector('.tv-reveal-close'),
  dismissBtn: !!document.querySelector('.tv-reveal-actions [data-action="dismiss"]'),
  nextBtn: !!document.querySelector('.tv-reveal-actions [data-action="next"]'),
}))()`);
console.log('revealed:', JSON.stringify(revealed));
await shot('tavern-reveal-closable.png');

await click('.tv-reveal-close');
const dismissed = await evalJs(`(() => ({
  overlay: !!document.querySelector('.tv-reveal'),
  dismissed: window.__chessTest.getState().data.revealDismissed,
  revealKept: !!window.__chessTest.getState().data.reveal,
  phase: window.__chessTest.getState().data.phase,
  bottomNext: !!document.querySelector('.dd-actions [data-action="next"]'),
}))()`);
console.log('dismissed:', JSON.stringify(dismissed));
await shot('tavern-reveal-dismissed.png');

await click('.dd-actions [data-action="next"]');
const nextRound = await evalJs(`(() => ({
  phase: window.__chessTest.getState().data.phase,
  dismissed: window.__chessTest.getState().data.revealDismissed,
  overlay: !!document.querySelector('.tv-reveal'),
  liveOrBlank: document.querySelectorAll('.tv-ammo i.live, .tv-ammo i.blank').length,
  unknown: document.querySelectorAll('.tv-ammo i.unknown').length,
}))()`);
console.log('next round:', JSON.stringify(nextRound));

// 终局：结算弹窗必须能关掉，关掉后还能「再来一局」
await sleep(520);   // 等可能已排队的 AI 行动结束再注入终局
await evalJs(`document.querySelector('.deal-scene')?.remove(); 'ok'`);
await evalJs(`(() => {
  const t = window.__chessTest;
  const s = structuredClone(t.getState());
  const d = s.data;
  d.phase = 'over';
  d.alive = [false, false, true, false];
  d.outOrder = [1, 0, 3];
  d.winner = 2;
  d.reveal = { cards: [...(d.lastPlay?.cards ?? [])], ok: true, challenger: 0, target: 1, live: false, shot: 0 };
  d.revealDismissed = false;
  d.selected = [];
  s.status = 'win1';
  s.message = '开牌成功，西家 中实弹，淘汰｜对家幸存，你第 3 名';
  t.setState(s);
  return 'ok';
})()`);
await sleep(300);
const overOverlay = await evalJs(`(() => ({
  overlay: !!document.querySelector('.tv-reveal'),
  title: document.querySelector('.tv-reveal-title')?.textContent?.trim() || '',
  closeBtn: !!document.querySelector('.tv-reveal-close'),
  nextLabel: document.querySelector('.tv-reveal-actions [data-action="next"]')?.textContent?.trim() || '',
  finalLine: document.querySelector('.tv-reveal-final')?.textContent?.trim() || '',
}))()`);
console.log('over overlay:', JSON.stringify(overOverlay));
await shot('tavern-over-closable.png');

await click('.tv-reveal-close');
const overDismissed = await evalJs(`(() => ({
  overlay: !!document.querySelector('.tv-reveal'),
  status: window.__chessTest.getState().status,
  phase: window.__chessTest.getState().data.phase,
  dismissed: window.__chessTest.getState().data.revealDismissed,
  bottomRestart: document.querySelector('.dd-actions [data-action="next"]')?.textContent?.trim() || '',
}))()`);
console.log('over dismissed:', JSON.stringify(overDismissed));
await shot('tavern-over-dismissed.png');

await click('.dd-actions [data-action="next"]');
const restarted = await evalJs(`(() => {
  const s = window.__chessTest.getState();
  const d = s.data;
  return {
    status: s.status, phase: d.phase, alive: d.alive.filter(Boolean).length,
    outOrder: d.outOrder.length, overlay: !!document.querySelector('.tv-reveal'),
    dealSeq: d.dealSeq, msg: s.message,
  };
})()`);
console.log('restarted:', JSON.stringify(restarted));

const ok =
  initial.liveOrBlank === 0 && initial.unknown === 12 && initial.seats === 3 &&
  played.backs === played.count && played.faces === 0 && /刚出 \d+ 张/.test(played.label) && !/牌面朝下/.test(played.label) && !played.faceInMessage &&
  revealed.overlay && revealed.closeBtn && revealed.dismissBtn && revealed.nextBtn &&
  !dismissed.overlay && dismissed.dismissed === true && dismissed.revealKept && dismissed.phase === 'reveal' && dismissed.bottomNext &&
  nextRound.phase === 'play' && nextRound.dismissed === false && !nextRound.overlay &&
  nextRound.liveOrBlank === 0 && nextRound.unknown <= initial.unknown && nextRound.unknown >= initial.unknown - 1 &&  // AI 可能已真实开牌扣掉一发
  overOverlay.overlay && overOverlay.closeBtn && /游戏结束/.test(overOverlay.title) &&
  overOverlay.nextLabel === '再来一局' && /第 3 名/.test(overOverlay.finalLine) &&
  !overDismissed.overlay && overDismissed.status === 'win1' && overDismissed.phase === 'over' &&
  overDismissed.dismissed === true && overDismissed.bottomRestart === '再来一局' &&
  restarted.status === 'playing' && restarted.phase === 'play' && restarted.alive === 4 &&
  restarted.outOrder === 0 && !restarted.overlay && restarted.dealSeq > 0 && /再来一局/.test(restarted.msg) &&
  errors.length === 0;

console.log('RUNTIME ERRORS:', JSON.stringify(errors));
console.log(ok ? '\nTAVERN HIDE/CLOSE: PASS' : '\nTAVERN HIDE/CLOSE: FAIL');
ws.close();
edge.kill();
server.close();
if (!ok) process.exitCode = 1;
