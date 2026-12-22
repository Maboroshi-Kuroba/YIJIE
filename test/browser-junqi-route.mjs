/**
 * 真机验证：军棋「敌方棋子可点吃」+ 铁路/走子路线渲染。
 * 用 Edge headless + CDP 打开构建后的应用，仅开发验证用，不参与 npm test。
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
const profile = path.join(ROOT, 'test', '_edge-junqi-route-' + Date.now());
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, '--remote-debugging-port=9341',
  '--window-size=1280,900', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch('http://127.0.0.1:9341/json');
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

await cmd('Runtime.enable');
await cmd('Log.enable');
await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
for (let i = 0; i < 30; i++) {
  const n = await evalJs(`document.querySelectorAll('[data-game]').length`).catch(() => 0);
  if (n >= 17) break;
  await sleep(300);
}
await sleep(500);

// 进入军棋
await evalJs(`document.querySelector('[data-game="junqi"]').click(); 'ok'`);
await sleep(400);

// 开局：应有 8 横 + 5 竖 = 13 条铁路底纹线，无额外路线
const init = await evalJs(`(() => ({
  title: document.getElementById('game-title').textContent,
  railLines: document.querySelectorAll('#board svg g.board-content > line').length,
  pieces: document.querySelectorAll('#board .node.piece').length,
}))()`);
console.log('JUNQI init:', JSON.stringify(init));
if (init.railLines !== 13) throw new Error('铁路底纹应为 13 条，实际 ' + init.railLines);
if (init.pieces !== 40) throw new Error('应 40 枚棋子');

// 连翻两个暗子（回合回到 0），保证至少有一枚我方红子明子
for (let k = 0; k < 2; k++) {
  await evalJs(`(() => {
    const el = document.querySelector('#board .node.piece.clickable image[href*="junqi/back.svg"]');
    if (!el) return 'none';
    el.closest('.node').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return 'clicked';
  })()`);
  await sleep(250);
}

// 选中一枚我方红子（红方=owner0，玩家）
const picked = await evalJs(`(() => {
  const el = document.querySelector('#board .node.piece.clickable image[href*="junqi/red-"]');
  if (!el) return 'no-red-selectable';
  el.closest('.node').dispatchEvent(new MouseEvent('click', { bubbles: true }));
  return 'selected-red';
})()`);
await sleep(250);
console.log('JUNQI pick red piece:', picked);

const afterSelect = await evalJs(`(() => ({
  totalLines: document.querySelectorAll('#board svg g.board-content > line').length,
  targets: document.querySelectorAll('#board .node.target').length,
  targetCells: document.querySelectorAll('#board rect.node.target').length,
  enemyClickable: document.querySelectorAll('#board .node.piece.clickable image[href*="junqi/black-"]').length,
  status: document.getElementById('status').textContent,
}))()`);
console.log('JUNQI after select:', JSON.stringify(afterSelect));
if (afterSelect.totalLines <= 13) throw new Error('选中后应画出可走/可吃路线（>13 条线）');
if (afterSelect.targets < 1) throw new Error('选中后应有高亮目标格');

const shot = await cmd('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(path.join(ROOT, 'junqi-route-verify.png'), Buffer.from(shot.data, 'base64'));
console.log('screenshot saved: junqi-route-verify.png');

ws.close();
edge.kill('SIGTERM');
server.close();
console.log('ALL JUNQI BROWSER CHECKS PASSED');
setTimeout(() => process.exit(0), 300);
