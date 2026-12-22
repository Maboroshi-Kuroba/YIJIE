/**
 * 真机验证：掼蛋收轮人次数 = 剩余未获胜人数 − 1。
 * 构造「四人都在场、已有 2 家不出」的局面：进度条应显示还差 1 家；
 * 真机点「不出」后应出现「3 家接不上」，出牌权回到上一出牌者（而不是 2 家就收轮）。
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
const PORT = 9359;
const profile = path.join(ROOT, 'test', '_edge-gdpass-' + Date.now());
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
const runtimeErrors = [];
ws.onmessage = e => {
  const msg = JSON.parse(e.data);
  if (msg.method === 'Runtime.exceptionThrown') runtimeErrors.push(msg.params?.exceptionDetails?.text || 'unknown');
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
async function shot(name) {
  const r = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const file = path.join(ROOT, 'test', name.replace(/\.png$/, `-${Date.now()}.png`));
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  console.log('  screenshot ->', file);
}
const tap = async (box) => {
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
};

await cmd('Runtime.enable');
await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?test=1#guandan` });
for (let i = 0; i < 40; i++) {
  const n = await evalJs(`document.querySelectorAll('.gd-hand .dd-card-slot').length`).catch(() => 0);
  if (n === 27) break;
  await sleep(250);
}
await sleep(400);

// 四人都在场、东家(3)出过一手、已有 2 家不出：轮到玩家决定是否再不压
await evalJs(`(() => {
  const t = window.__chessTest;
  const s = t.getState();
  const d = structuredClone(s.data);
  d.phase = 'play';
  d.finishOrder = [];
  d.last = { type: 'single', count: 1, main: 9, cards: [{ id: 'probe', rank: 9, suit: 0 }] };
  d.lastSeat = 3;
  d.passCount = 2;
  d.plays = [
    { seq: 1, seat: 3, cards: [d.last.cards[0]], type: '单张' },
    { seq: 2, seat: 2, cards: [], type: '不出' },
    { seq: 3, seat: 1, cards: [], type: '不出' },
  ];
  d.current = 0;
  d.selected = [];
  t.setState({ ...s, status: 'playing', message: '东家 出 单张 9｜已 2/3 家不出', data: d });
  return 'ok';
})()`);
await sleep(250);

const before = await evalJs(`(() => {
  const d = window.__chessTest.getState().data;
  const bar = document.querySelector('.gd-pass-progress');
  const passBtn = document.querySelector('[data-action="pass"]');
  return {
    need: 4 - d.finishOrder.length - 1,
    passCount: d.passCount,
    lastSeat: d.lastSeat,
    current: d.current,
    progress: bar?.textContent?.trim() ?? null,
    progressOverflow: bar ? bar.scrollWidth - bar.clientWidth : null,
    passDisabled: passBtn?.disabled,
    status: document.querySelector('.dd-status-line')?.textContent?.trim(),
    cards: document.querySelectorAll('.gd-hand .dd-card-slot').length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`);
console.log('before:', JSON.stringify(before));
await shot('gd-pass-before.png');

const box = await evalJs(`(() => {
  const b = document.querySelector('[data-action="pass"]');
  const r = b.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);
await tap(box);
await sleep(160);
const after = await evalJs(`(() => {
  const s = window.__chessTest.getState();
  const d = s.data;
  return {
    message: s.message,
    status: document.querySelector('.dd-status-line')?.textContent?.trim(),
    last: d.last,
    passCount: d.passCount,
    current: d.current,
    progress: document.querySelector('.gd-pass-progress')?.textContent?.trim() ?? null,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`);
console.log('after:', JSON.stringify(after));
await shot('gd-pass-after.png');

await evalJs(`document.getElementById('btn-help').click(); 'ok'`);
await sleep(150);
const rules = await evalJs(`document.getElementById('rules-list')?.textContent || ''`);
const ruleOk = /剩余未获胜人数/.test(rules) && /四人都在场要 3 家不出/.test(rules);
console.log('rules mention dynamic pass count:', ruleOk ? 'YES' : 'NO');

const ok = before.need === 3 && before.passCount === 2 && before.current === 0
  && /已 2\/3 家不出/.test(before.progress || '')
  && /还差 1 家/.test(before.progress || '')
  && (before.progressOverflow ?? 0) <= 2
  && before.passDisabled === false
  && before.cards === 27
  && /3 家接不上/.test(after.message || '')
  && /东家 重新领出/.test(after.message || '')
  && after.last === null && after.passCount === 0 && after.current === 3
  && after.progress === null
  && (after.overflowX ?? 0) <= 2 && (before.overflowX ?? 0) <= 2
  && ruleOk && runtimeErrors.length === 0;
console.log('RUNTIME ERRORS:', JSON.stringify(runtimeErrors));
console.log(ok ? '\nGUANDAN PASS COUNT: PASS' : '\nGUANDAN PASS COUNT: FAIL');

ws.close();
edge.kill();
server.close();
if (!ok) process.exitCode = 1;
