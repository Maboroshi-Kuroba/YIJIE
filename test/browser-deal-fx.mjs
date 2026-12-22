/** 临时真机验证：控牌收牌 + 发牌牌堆递减 + 剩余牌堆落位 + 翻首张。 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png' };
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
const PORT = 9391;
const profile = path.join(ROOT, 'test', '_edge-dealfx-' + Date.now());
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function wsUrl() {
  for (let i = 0; i < 60; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); const p = l.find(t => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch {}
    await sleep(300);
  }
  throw new Error('CDP not ready');
}
const ws = new WebSocket(await wsUrl());
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const pending = new Map(); const errors = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params?.exceptionDetails?.text || '?');
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
};
const cmd = (method, params = {}) => new Promise(resolve => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params })); });
async function js(expr) {
  const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('JS error: ' + JSON.stringify(r.exceptionDetails));
  return r.result?.value;
}
await cmd('Page.enable');
await cmd('Runtime.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?test=1` });
await sleep(1500);

const snap = () => js(`(() => ({
  deal: !!document.querySelector('.deal-scene'),
  count: document.querySelector('[data-role="pile-count"]')?.textContent,
  remain: !!document.querySelector('.fx-remain-deck'),
  remainLayers: document.querySelectorAll('.fx-remain-card').length,
  fly: document.querySelectorAll('.fx-fly-card').length,
  flip: !!document.querySelector('.fx-flip-card'),
  flipFront: document.querySelector('.fx-flip-front')?.innerHTML.slice(0, 60),
  collect: document.querySelectorAll('.fx-collect-card').length,
  collecting: !!document.querySelector('.fx-collecting'),
  overlay: !!document.querySelector('.magic-overlay'),
}))()`);

const EXPECT = {
  doudizhu: { total: '54', left: 3, flip: false },
  guandan: { total: '108', left: 0, flip: false },
  uno: { total: '108', left: 86, flip: true },
  tavern: { total: '46', left: 25, flip: true },
};

for (const [g, exp] of Object.entries(EXPECT)) {
  await js(`window.__chessTest.openGame('${g}'); 'ok'`);
  await sleep(250);
  const a = await snap();
  await sleep(2100);
  const b = await snap();
  if (g === 'uno') {
    const shot = async name => {
      const { data } = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(`test/_deal-fx-${name}.png`, Buffer.from(data, 'base64'));
    };
    await shot('uno-mid');
    await sleep(1300);
    await shot('uno-flip');
    await sleep(600);
    await shot('uno-settle');
  }
  console.log(g, 'start:', JSON.stringify(a), 'mid:', JSON.stringify(b));
  if (!a.deal) throw new Error(`${g}: 未触发发牌场景`);
  if (a.count !== exp.total) throw new Error(`${g}: 初始牌堆应为 ${exp.total}，实际 ${a.count}`);
  if (b.count === exp.total) throw new Error(`${g}: 发牌中牌堆数字没有减少`);
  if (Number(b.count) > Number(a.count)) throw new Error(`${g}: 牌堆数字反而增加`);
  if (!!b.flip !== exp.flip) throw new Error(`${g}: 翻首张状态不符`);
  if (b.remainLayers !== Math.min(8, exp.left)) throw new Error(`${g}: 剩余牌堆层数应为 ${Math.min(8, exp.left)}，实际 ${b.remainLayers}`);
  await sleep(2600);
  const c = await snap();
  if (c.deal) throw new Error(`${g}: 发牌场景未结束`);
}

// 控牌：收牌动画 + 面板打开期间隐藏 + 取消后恢复
await js(`(() => { const c = document.getElementById('ai-enabled'); if (c && c.checked) c.click(); return 'ok'; })()`);
await js(`window.__chessTest.openGame('guandan'); 'ok'`);
// 等发牌演出一结束就点控牌（牌类 AI 会在发牌后自动出牌，晚了牌局状态就不满足控牌条件）
let magicClicked = false;
for (let i = 0; i < 120; i++) {
  magicClicked = await js(`(() => {
    if (document.querySelector('.deal-scene')) return false;
    const b = document.querySelector('.dd-magic');
    if (!b || b.disabled) return false;
    b.click();
    return true;
  })()`);
  if (magicClicked) break;
  await sleep(50);
}
if (!magicClicked) throw new Error('控牌按钮不可用');
await sleep(350);
const col = await snap();
console.log('magic collect:', JSON.stringify(col));
if (col.collect < 4 || !col.collecting) {
  console.log('DEBUG before click:', await js(`({ disabled: document.querySelector('.dd-magic')?.disabled, deal: !!document.querySelector('.deal-scene'), plays: window.__chessTest.getState().data.plays?.length })`));
  throw new Error('控牌开场没有把大家的牌收回中央');
}
await sleep(3900);
const panel = await snap();
console.log('magic panel:', JSON.stringify(panel));
if (!panel.overlay || !panel.collecting) throw new Error('控牌面板打开后应继续隐藏真实牌');
await js(`document.querySelector('.magic-overlay [data-m="cancel"]').click(); 'ok'`);
await sleep(200);
const after = await snap();
console.log('magic cancel:', JSON.stringify(after));
if (after.collecting) throw new Error('关闭控牌面板后未恢复真实牌');

console.log('ERRORS:', errors.length, errors.slice(0, 3));
ws.close(); edge.kill('SIGKILL'); server.close();
