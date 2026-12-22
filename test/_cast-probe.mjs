/** 临时真机验证：AI 3D 立绘是否按角色加载、是否立在牌桌外侧。 */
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
const PORT = 9388;
const profile = path.join(ROOT, 'test', '_edge-cast-' + Date.now());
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

async function check(game) {
  await js(`window.__chessTest.openGame('${game}'); 'ok'`);
  await sleep(1700);
  const info = await js(`(() => {
    const t = document.querySelector('.dd-table,.gd-table,.uno-table,.tv-table');
    const tr = t?.getBoundingClientRect();
    const figs = [...document.querySelectorAll('.ai-figure')].map(el => {
      const r = el.getBoundingClientRect();
      const img = el.querySelector('img');
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const outside = !tr || cx < tr.left || cx > tr.right || cy < tr.top || cy > tr.bottom;
      return {
        src: img?.getAttribute('src'), loaded: !!img && img.complete && img.naturalWidth > 0,
        w: Math.round(r.width), h: Math.round(r.height),
        x: Math.round(cx - (tr?.left ?? 0)), y: Math.round(cy - (tr?.top ?? 0)),
        outside,
      };
    });
    return { table: tr ? { w: Math.round(tr.width), h: Math.round(tr.height) } : null, figs };
  })()`);
  const canvases = await js(`(() => [...document.querySelectorAll('.ai-3d-canvas')].map(c => ({ slot: c.dataset.slot, style: c.getAttribute('style'), w: c.width, h: c.height, rect: (()=>{const r=c.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]})() })))()`);
  console.log(game.toUpperCase(), 'CANVASES', JSON.stringify(canvases));
  console.log(game.toUpperCase(), JSON.stringify(info));
  const shotName = `test/_cast-${game}.png`;
  const { data } = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(shotName, Buffer.from(data, 'base64'));
}
for (const g of ['guandan', 'doudizhu', 'uno', 'tavern']) await check(g);
console.log('ERRORS:', errors.length, errors.slice(0, 3));
ws.close(); edge.kill('SIGKILL'); server.close();
