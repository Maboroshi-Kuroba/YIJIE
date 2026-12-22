// 真机验证：牌面角标对角、mini 中心按点数画花色、出牌留桌、UNO 弃牌堆多张
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import fs from 'node:fs';
import { join, extname } from 'node:path';

const ROOT = process.cwd();
const PORT = 8769;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.png': 'image/png', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = join(ROOT, p);
    const buf = await readFile(fp);
    res.writeHead(200, { 'Content-Type': MIME[extname(fp)] || 'application/octet-stream' });
    res.end(buf);
  } catch { res.writeHead(404); res.end('404'); }
});
await new Promise(r => server.listen(PORT, '127.0.0.1', r));

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = join(ROOT, `test/_edge-poker-${Date.now()}`);
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run',
  `--user-data-dir=${profile}`, '--remote-debugging-port=9342',
  `--window-size=1280,900`, 'about:blank',
], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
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
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
};
function cdp(method, params = {}) {
  return new Promise(res => { const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
}
async function evalJs(expr) {
  const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r?.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return r?.result?.value;
}
async function click(sel) {
  await evalJs(`(() => { const e=document.querySelector(${JSON.stringify(sel)}); if(e) e.click(); return !!e; })()`);
}

await cdp('Runtime.enable');
await cdp('Page.enable');
await cdp('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
for (let i = 0; i < 40; i++) {
  const n = await evalJs(`document.querySelectorAll('[data-game]').length`).catch(() => 0);
  if (n >= 18) break;
  await sleep(300);
}
await sleep(600);
const clickGame = async (id) => { await evalJs(`document.querySelector('[data-game="${id}"]').click(); 'ok'`); await sleep(600); };

// 切到斗地主
await clickGame('doudizhu');

const dd = await evalJs(`(() => {
  const t = document.getElementById('card-table');
  if (!t) return { err: 'no table' };
  const full = t.querySelector('.dd-card-slot .pf-card svg');
  const minis = [...t.querySelectorAll('.dd-card.mini svg')];
  const rotates = full ? (full.outerHTML.match(/rotate\\(180 35 50\\)/g)||[]).length : -1;
  const pipCount = minis.length ? (minis[0].outerHTML.match(/<g transform="translate\\(/g)||[]).length : -1;
  return {
    hasFull: !!full, rotateGroups: rotates, miniCount: minis.length, miniPipsFirst: pipCount,
    suitToggle: !!t.querySelector('#dd-suit-mode'),
  };
})()`);
console.log('dd:', JSON.stringify(dd));
if (dd.err) throw new Error(dd.err);
if (dd.rotateGroups !== 1) throw new Error('斗地主手牌角标应为对角一组旋转，实际 ' + dd.rotateGroups);

// 叫地主 + 出牌，让牌留桌
// 等待叫分轮到玩家并点 3 分（AI 可能先叫）
let bidOk = false;
for (let k = 0; k < 25; k++) {
  bidOk = await evalJs(`(() => { const b=[...document.querySelectorAll('[data-action]')].find(e=>e.textContent.includes('分') && e.textContent.trim().endsWith('分')); if(b){b.click();return true;} return false; })()`);
  if (bidOk) break;
  await sleep(250);
}
await sleep(800);
let selOk = false;
for (let k = 0; k < 15; k++) {
  selOk = await evalJs(`(() => { const b=document.querySelector('.dd-card-slot.interactive'); if(b){b.click();return true;} return false; })()`);
  if (selOk) break;
  await sleep(250);
}
await sleep(300);
const playOk = await evalJs(`(() => { const b=[...document.querySelectorAll('[data-action]')].find(e=>e.dataset.action==='play' && !e.disabled); if(b){b.click();return true;} return false; })()`);
console.log('actions:', JSON.stringify({bidOk, selOk, playOk}));
await sleep(1800);
const desk = await evalJs(`(() => {
  const t = document.getElementById('card-table');
  const plays = [...t.querySelectorAll('.dd-desk-play')];
  return { playRows: plays.length, texts: plays.map(p=>p.innerText.slice(0,30)) };
})()`);
console.log('dd desk after play:', JSON.stringify(desk));
if (desk.playRows < 1) throw new Error('出牌后桌面应有出牌记录');

// 出牌后检查 mini 牌中心花色数量
const miniCheck = await evalJs(`(() => {
  const t = document.getElementById('card-table');
  const minis = [...t.querySelectorAll('.dd-desk .dd-card.mini svg, .dd-bottom-cards .dd-card.mini svg')];
  const counts = minis.slice(0,6).map(svg => { const h=svg.outerHTML; let n=0, i=0; while((i=h.indexOf('<g transform="translate(',i))>=0){n++;i+=10;} return n; });
  return { miniCount: minis.length, counts };
})()`);
console.log('dd mini:', JSON.stringify(miniCheck));
if (!miniCheck.counts.some(c => c >= 6)) throw new Error('mini 牌中心应按点数画多个花色: ' + JSON.stringify(miniCheck.counts));
await cdp('Page.captureScreenshot', { format: 'png' }).then(r => {
  fs.writeFileSync(join(ROOT, 'poker-final-verify.png'), Buffer.from(r.data, 'base64'));
});

// 掼蛋
await clickGame('guandan');
const gd = await evalJs(`(() => {
  const t = document.getElementById('card-table');
  const full = t.querySelector('.gd-hand .pf-card svg');
  return { hasFull: !!full, rotateGroups: full ? (full.outerHTML.match(/rotate\\(180 35 50\\)/g)||[]).length : -1,
    suitToggle: !!t.querySelector('#dd-suit-mode') };
})()`);
console.log('gd:', JSON.stringify(gd));
if (gd.rotateGroups !== 1) throw new Error('掼蛋手牌角标应为对角一组旋转');

// UNO
await clickGame('uno');
const uno = await evalJs(`(() => {
  const t = document.getElementById('card-table');
  const stack = t.querySelector('.uno-discard-stack');
  return { hasStack: !!stack, cards: stack ? stack.querySelectorAll('.uno-discard-card').length : 0 };
})()`);
console.log('uno:', JSON.stringify(uno));
if (uno.cards < 1) throw new Error('UNO 弃牌堆应显示牌');

console.log('ALL POKER VERIFY PASS');
ws.close(); edge.kill('SIGKILL'); server.close();
