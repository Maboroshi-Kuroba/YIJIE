/**
 * 真机验证：Edge headless + CDP 打开构建后的应用，国象走出「傻瓜将死」，
 * 检查输方的王炸成 18 块碎片、动画结束后碎片仍残留、重绘不重播、重开能清干净。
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
const PORT = 9351;
const profile = path.join(ROOT, 'test', '_edge-shatter-' + Date.now());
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
ws.onmessage = e => {
  const msg = JSON.parse(e.data);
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
const shotFile = (name) => path.join(ROOT, 'test', name.replace(/\.png$/, `-${Date.now()}.png`));
async function shot(name) {
  const r = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const file = shotFile(name);
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  console.log('  screenshot ->', file);
}
/** 放大截取王周围的区域，便于肉眼确认碎片上真的有棋子图案。 */
async function shotZoom(name) {
  const box = await evalJs(`(() => {
    const r = document.querySelector('.node[data-id="7,4"]').getBoundingClientRect();
    return { x: r.x - 90, y: r.y - 90, w: 190, h: 180 };
  })()`);
  const r = await cmd('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: false,
    clip: { x: box.x, y: box.y, width: box.w, height: box.h, scale: 3 },
  });
  const file = shotFile(name);
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  console.log('  zoom screenshot ->', file, JSON.stringify(box));
}

await cmd('Runtime.enable');
await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
for (let i = 0; i < 40; i++) {
  const n = await evalJs(`document.querySelectorAll('[data-game]').length`).catch(() => 0);
  if (n >= 18) break;
  await sleep(250);
}
await sleep(400);

// 进国象
await evalJs(`document.querySelector('[data-game="chess"]').click(); 'ok'`);
await sleep(350);

// 傻瓜将死：1.f3 e5 2.g4 Qh4#
const clickCell = async (cell) => {
  await evalJs(`(() => {
    const el = document.querySelector('.node[data-id="${cell}"]');
    if (!el) throw new Error('no cell ' + '${cell}');
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return true;
  })()`);
  await sleep(140);
};
for (const [from, to] of [['6,5', '5,5'], ['1,4', '3,4'], ['6,6', '4,6'], ['0,3', '4,7']]) {
  await clickCell(from);
  await clickCell(to);
}
await sleep(120);

const status = await evalJs(`document.getElementById('status').textContent`);
console.log('status:', status);
if (!/将死/.test(status)) throw new Error('没有走出将死，验证前置条件失败');

// 动画进行中：碎片应已从原位向外飞
await sleep(170);
const mid = await evalJs(`(() => {
  const sh = [...document.querySelectorAll('.shatter-shard')];
  return {
    count: sh.length,
    moving: sh.filter(g => (g.getAttribute('transform') || '').includes('scale')).length,
    transforms: sh.slice(0, 3).map(g => g.getAttribute('transform')),
    hiddenKing: [...document.querySelectorAll('.node.piece')].filter(g => g.style.visibility === 'hidden').length,
  };
})()`);
console.log('mid-animation:', JSON.stringify(mid, null, 2));
await shot('shatter-mid.png');

// 动画结束：碎片永久残留、王仍隐藏、冲击波/火星已淡出
await sleep(1000);
const final = await evalJs(`(() => {
  const sh = [...document.querySelectorAll('.shatter-shard')];
  const sparks = [...document.querySelectorAll('.fx-layer circle')];
  return {
    shards: sh.length,
    allVisible: sh.every(g => Number(g.getAttribute('opacity') || 0) >= 0.7),
    allMoved: sh.every(g => /translate\\([^0]/.test(g.getAttribute('transform') || '')),
    hiddenKing: [...document.querySelectorAll('.node.piece')].filter(g => g.style.visibility === 'hidden').length,
    fadedFx: sparks.filter(c => Number(c.getAttribute('opacity') || 0) < 0.05).length,
    transforms: sh.slice(0, 2).map(g => g.getAttribute('transform')),
  };
})()`);
console.log('final:', JSON.stringify(final, null, 2));
const diag = await evalJs(`(() => {
  const g = document.querySelector('.shatter-shard');
  const img = g?.querySelector('image');
  const clip = g?.querySelector('[clip-path]');
  const poly = document.querySelector('.fx-layer clipPath polygon');
  return {
    shardBBox: g ? (() => { const b = g.getBBox(); return [b.x, b.y, b.width, b.height]; })() : null,
    imgHref: img?.getAttribute('href'),
    imgLoaded: img ? !!img.getBBox : false,
    clipPath: clip?.getAttribute('clip-path'),
    computedClip: clip ? getComputedStyle(clip).clipPath : null,
    polyPoints: poly?.getAttribute('points')?.slice(0, 80),
    fxLayerChildren: document.querySelector('.fx-layer')?.childElementCount,
  };
})()`);
console.log('diag:', JSON.stringify(diag, null, 2));
await evalJs(`document.getElementById('toast').classList.remove('show'); 'ok'`);
await shot('shatter-final.png');
await shotZoom('shatter-zoom.png');

// 触发一次重绘（切桌布主题），碎片应保持终态、不重新炸一遍
await evalJs(`(() => {
  const sel = document.getElementById('theme-felt');
  sel.value = 'wood';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})()`);
await sleep(250);
const repaint = await evalJs(`(() => {
  const sh = [...document.querySelectorAll('.shatter-shard')];
  return { shards: sh.length, transforms: sh.slice(0, 2).map(g => g.getAttribute('transform')) };
})()`);
console.log('after repaint:', JSON.stringify(repaint, null, 2));

// 重新开始：碎片清干净、白王恢复可见
await evalJs(`document.getElementById('btn-restart').click(); 'ok'`);
await sleep(300);
const restart = await evalJs(`({
  shards: document.querySelectorAll('.shatter-shard').length,
  whiteKing: [...document.querySelectorAll('.node.piece')].filter(g => (g.querySelector('image')?.getAttribute('href') || '').includes('white-K')).length,
  hidden: [...document.querySelectorAll('.node.piece')].filter(g => g.style.visibility === 'hidden').length,
})`);
console.log('after restart:', JSON.stringify(restart, null, 2));

const ok = mid.count === 18 && final.shards === 18 && final.allVisible && final.allMoved
  && final.hiddenKing === 1 && repaint.shards === 18
  && JSON.stringify(final.transforms) === JSON.stringify(repaint.transforms)
  && restart.shards === 0 && restart.whiteKing === 1 && restart.hidden === 0;
console.log(ok ? '\nSHATTER VERIFY: PASS' : '\nSHATTER VERIFY: FAIL');

ws.close();
edge.kill();
server.close();
if (!ok) process.exitCode = 1;
