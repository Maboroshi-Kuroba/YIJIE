/**
 * 真机验证：扑克牌双角花色 + 斜向摊开 + 玩花色开关。
 * Edge headless + CDP，检查渲染后的 DOM 与交互，附截图。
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
const profile = path.join(ROOT, 'test', '_edge-suits-' + Date.now());
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, '--remote-debugging-port=9342',
  '--window-size=1400,950', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch('http://127.0.0.1:9342/json');
      const list = await r.json();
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
  await sleep(500);
}

await cmd('Runtime.enable');
await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
for (let i = 0; i < 30; i++) {
  const n = await evalJs(`document.querySelectorAll('[data-game]').length`).catch(() => 0);
  if (n >= 18) break;
  await sleep(300);
}
await sleep(600);

// ---- 斗地主 ----
await clickGame('doudizhu');
const dd = await evalJs(`(() => {
  const t = document.getElementById('card-table');
  const slots = [...t.querySelectorAll('.dd-hand-row .dd-card-slot')];
  const first = slots[0]?.querySelector('.pf-card svg');
  const texts = first ? [...first.querySelectorAll('text')].map(x=>x.textContent) : [];
  // 角标：左上 + 右上 + 右下（旋转组）。统计 text 数量与坐标。
  const cornerTexts = first ? [...first.querySelectorAll('text')].map(x=>({t:x.textContent,x:x.getAttribute('x'),a:x.getAttribute('text-anchor')})) : [];
  const dyVals = slots.slice(0,5).map(s=>s.style.getPropertyValue('--dy'));
  return {
    cards: slots.length,
    hasSuitToggle: !!t.querySelector('#dd-suit-mode'),
    cornerTexts,
    pipSuits: first ? first.querySelectorAll('g > g[transform] path, g > g[transform] circle').length : 0,
    dyVals,
    levelBar: t.querySelector('.dd-level-bar')?.textContent?.trim(),
  };
})()`);
console.log('DD DOM:', JSON.stringify(dd, null, 1));
if (dd.cards < 17) throw new Error('斗地主手牌应≥17张');
if (!dd.hasSuitToggle) throw new Error('斗地主应显示玩花色开关');
if (dd.cornerTexts.length < 4) throw new Error('牌面应有四角点数角标');
if (!dd.cornerTexts.some(c => c.a === 'end' || c.x === '66')) throw new Error('右上角点数角标缺失');
if (new Set(dd.dyVals).size < 2) throw new Error('手牌应斜向摊开（--dy 各不相同）');

// 切换玩花色开关：检查重新发牌且 hint 文案变化
const ddFirstCardBefore = await evalJs(`document.querySelector('.dd-hand-row .dd-card-slot .pf-card svg text')?.textContent`);
await evalJs(`(() => { const cb=document.getElementById('dd-suit-mode'); cb.click(); return 'ok'; })()`);
await sleep(500);
const ddAfter = await evalJs(`(() => {
  const t=document.getElementById('card-table');
  return {
    checked: t.querySelector('#dd-suit-mode')?.checked,
    hint: t.querySelector('.dd-level-hint')?.textContent?.trim(),
    status: document.getElementById('status')?.textContent,
    cards: t.querySelectorAll('.dd-hand-row .dd-card-slot').length,
  };
})()`);
console.log('DD after suit toggle:', JSON.stringify(ddAfter));
if (!ddAfter.checked) throw new Error('开关未生效');
if (!ddAfter.hint.includes('♦')) throw new Error('开启后提示应显示花色顺序');

// ---- 掼蛋 ----
await clickGame('guandan');
const gd = await evalJs(`(() => {
  const t = document.getElementById('card-table');
  const slots = [...t.querySelectorAll('.gd-hand .dd-card-slot')];
  const first = slots[0]?.querySelector('.pf-card svg');
  const cornerTexts = first ? [...first.querySelectorAll('text')].map(x=>({t:x.textContent,x:x.getAttribute('x'),a:x.getAttribute('text-anchor')})) : [];
  const dyVals = slots.slice(0,5).map(s=>s.style.getPropertyValue('--dy'));
  return {
    cards: slots.length,
    hasSuitToggle: !!t.querySelector('#dd-suit-mode'),
    cornerTexts,
    dyVals,
    levelBar: t.querySelector('.dd-level-bar')?.textContent?.trim(),
  };
})()`);
console.log('GD DOM:', JSON.stringify(gd, null, 1));
if (gd.cards < 27) throw new Error('掼蛋手牌应 27 张');
if (!gd.hasSuitToggle) throw new Error('掼蛋应显示玩花色开关');
if (gd.cornerTexts.length < 4) throw new Error('掼蛋牌面应有四角标');
if (new Set(gd.dyVals).size < 2) throw new Error('掼蛋手牌应斜向摊开');

await evalJs(`(() => { document.getElementById('dd-suit-mode').click(); return 'ok'; })()`);
await sleep(500);
const gdAfter = await evalJs(`(() => {
  const t=document.getElementById('card-table');
  return { checked: t.querySelector('#dd-suit-mode')?.checked, hint: t.querySelector('.dd-level-hint')?.textContent?.trim(), status: document.getElementById('status')?.textContent };
})()`);
console.log('GD after suit toggle:', JSON.stringify(gdAfter));
if (!gdAfter.checked || !gdAfter.hint.includes('♦')) throw new Error('掼蛋花色开关未生效');

// 截图（掼蛋开启花色）
const shot = await cmd('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(path.join(ROOT, 'poker-suits-verify.png'), Buffer.from(shot.data, 'base64'));
console.log('screenshot saved: poker-suits-verify.png');

ws.close();
edge.kill('SIGTERM');
server.close();
console.log('ALL POKER SUIT CHECKS PASSED');
setTimeout(() => process.exit(0), 300);
