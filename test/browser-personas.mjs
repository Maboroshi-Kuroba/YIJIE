/**
 * 真机验证：18 款游戏的 AI 形象卡、头像加载与生成式台词。
 * Edge headless + CDP，仅开发验证用，不参与 npm test。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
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
const profile = path.join(os.tmpdir(), 'edge-personas-' + Date.now());
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, '--remote-debugging-port=9345',
  '--window-size=1280,900', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:9345/json')).json();
      const page = list.find(t => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(300);
  }
  throw new Error('CDP not ready');
}
const ws = new WebSocket(await getWsUrl());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const msg = JSON.parse(e.data);
  if (msg.method === 'Runtime.exceptionThrown') console.error('JS EXCEPTION', msg.params?.exceptionDetails?.text, msg.params?.exceptionDetails?.exception?.description);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); }
};
const cmd = (method, params = {}) => new Promise(resolve => {
  const n = ++id; pending.set(n, resolve);
  ws.send(JSON.stringify({ id: n, method, params }));
});
async function evalJs(expr) {
  const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('JS error: ' + JSON.stringify(r.exceptionDetails));
  return r.result?.value;
}

await cmd('Runtime.enable');
await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
for (let i = 0; i < 40; i++) {
  const n = await evalJs(`document.querySelectorAll('[data-game]').length`).catch(() => 0);
  if (n >= 18) break;
  await sleep(300);
}
// 默认启动即沉浸态，角色资料卡在沉浸态隐藏；按 Esc 回普通模式再验 3D 头像
const escBase = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 };
await cmd('Input.dispatchKeyEvent', { type: 'keyDown', ...escBase });
await cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...escBase });
await sleep(300);

const games = ['xiangqi','chess','shogi','gomoku','weiqi','checkers','animal','flight','reversi','connect4','connect6','minesweeper','sudoku','klotski','doudizhu','uno','junqi','guandan'];
const seen = new Map();

for (const g of games) {
  await evalJs(`document.querySelector('[data-game="${g}"]').click(); 'ok'`);
  await sleep(220);
  const info = await evalJs(`(() => {
    const card = document.getElementById('persona-card');
    const host = document.getElementById('persona-avatar');
    const cvs = document.querySelector('.persona-3d-canvas');
    const hr = host.getBoundingClientRect();
    const cr = cvs?.getBoundingClientRect();
    return {
      hidden: card.hidden,
      name: document.getElementById('persona-name').textContent,
      title: document.getElementById('persona-title').textContent,
      motto: document.getElementById('persona-motto').textContent,
      quote: document.getElementById('persona-quote').textContent,
      canvas: !!cvs,
      canvasSize: cvs ? [cvs.width, cvs.height] : [0, 0],
      aligned: !!cr && Math.abs(cr.left - hr.left) < 3 && Math.abs(cr.top - hr.top) < 3,
      imgCount: document.querySelectorAll('img[src*="ai-3d"]').length,
    };
  })()`);
  if (info.hidden) throw new Error(`${g}: 形象卡未显示`);
  if (!info.canvas || info.canvasSize[0] < 20 || info.canvasSize[1] < 20) throw new Error(`${g}: 头像 3D 画布未渲染`);
  if (!info.aligned) throw new Error(`${g}: 3D 头像未对齐占位`);
  if (info.imgCount !== 0) throw new Error(`${g}: 仍在使用 3D 图片`);
  if (!info.name || !info.quote) throw new Error(`${g}: 角色名或台词为空`);
  if (seen.has(info.name)) throw new Error(`${g}: 角色名重复 ${info.name}`);
  seen.set(info.name, g);
  console.log(`${g.padEnd(12)} ${info.name.padEnd(8)} | ${info.title} | ${info.quote.slice(0, 34)}`);
}
if (seen.size !== 18) throw new Error(`应有 18 个不同角色，实际 ${seen.size}`);

// 棋类 AI 平时静默，仅在战术事件（吃子/将军/捉双/牵制/将杀）发言
await evalJs(`document.querySelector('[data-game="gomoku"]').click(); 'ok'`);
await sleep(200);
await evalJs(`(() => { const c = document.getElementById('ai-enabled'); if (!c.checked) c.click(); return 'ok'; })()`);
await sleep(200);
const aiLines = [];
for (let i = 0; i < 4; i++) {
  await evalJs(`(() => { const b = document.querySelector('#board .node.clickable'); if (b) b.dispatchEvent(new MouseEvent('click',{bubbles:true})); return 'ok'; })()`);
  await sleep(900);
  aiLines.push(await evalJs(`document.getElementById('persona-quote').textContent`));
}
console.log('gomoku AI lines (tactical-only):', JSON.stringify(aiLines));

const shot = await cmd('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(path.join(ROOT, 'personas-verify.png'), Buffer.from(shot.data, 'base64'));
console.log('screenshot saved: personas-verify.png');

ws.close();
edge.kill('SIGTERM');
server.close();
console.log('ALL PERSONA BROWSER CHECKS PASSED');
setTimeout(() => process.exit(0), 300);
