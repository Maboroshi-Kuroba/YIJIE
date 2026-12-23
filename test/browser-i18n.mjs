/**
 * 真机验证中英日三语切换：静态界面、主页游戏卡片、游戏标题/规则、设置卡与持久化。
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
const profile = path.join(os.tmpdir(), 'edge-i18n-' + Date.now());
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, '--remote-debugging-port=9349',
  '--window-size=1280,900', 'about:blank',
], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:9349/json')).json();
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
const errors = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params?.exceptionDetails?.text || '?');
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
};
const cmd = (method, params = {}) => new Promise(resolve => {
  const n = ++id; pending.set(n, resolve);
  ws.send(JSON.stringify({ id: n, method, params }));
});
async function js(expr) {
  const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('JS error: ' + JSON.stringify(r.exceptionDetails));
  return r.result?.value;
}

await cmd('Runtime.enable');
await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?test=1` });
for (let i = 0; i < 40; i++) {
  if ((await js(`document.querySelectorAll('[data-game]').length`).catch(() => 0)) >= 19) break;
  await sleep(250);
}
const escBase = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 };
await cmd('Input.dispatchKeyEvent', { type: 'keyDown', ...escBase });
await cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...escBase });
await sleep(200);

const expected = {
  zh: { home: '主页', hero: '十九款棋牌，一局尽兴', game: '中国象棋', rules: '红棋先走' },
  en: { home: 'Home', hero: 'Nineteen games, one table', game: 'Xiangqi', rules: 'Red moves first' },
  ja: { home: 'ホーム', hero: '十九の盤遊、一卓で堪能', game: '象棋（シャンチー）', rules: '赤が先手' },
};

// 先归位到中文并写入偏好，再按 中文 → EN → 日本語 顺序逐项验证
for (let i = 0; i < 3; i++) {
  if ((await js(`document.getElementById('btn-lang-text').textContent`)) === '中文') break;
  await js(`document.getElementById('btn-lang').click(); 'ok'`);
  await sleep(150);
}
await js(`for (let i=0;i<3;i++) document.getElementById('btn-lang').click(); 'ok'`);
await sleep(200);
for (const loc of ['zh', 'en', 'ja']) {
  const home = await js(`(() => ({
    lang: document.documentElement.lang,
    label: document.getElementById('btn-lang-text').textContent,
    stored: localStorage.getItem('yijie.locale'),
    home: document.getElementById('btn-home').textContent,
    hero: document.querySelector('.home-hero h2').textContent,
    card: document.querySelector('.home-card[data-game="xiangqi"] .home-card-name').textContent,
    settings: [...document.querySelectorAll('[data-setting] .home-card-name')].map(e => e.textContent),
    updateHint: document.getElementById('update-feed-hint').textContent,
    feedInput: !!document.getElementById('update-feed-input'),
    feedSave: !!document.getElementById('update-feed-save'),
    feedReadonly: document.getElementById('update-feed-readonly')?.textContent ?? '',
    title: document.title,
  }))()`);
  console.log('HOME', loc, JSON.stringify(home));
  const e = expected[loc];
  if (home.stored !== loc || home.home !== e.home || home.hero !== e.hero || home.card !== e.game) throw new Error(`${loc}: 主页文案未切换`);
  if (!home.updateHint.includes('GitHub')) throw new Error(`${loc}: 更新源提示未指向 GitHub`);
  if (home.feedInput || home.feedSave) throw new Error(`${loc}: 更新源仍可编辑`);
  if (!home.feedReadonly.includes('raw.githubusercontent.com/Maboroshi-Kuroba/YIJIE/main/latest.json')) throw new Error(`${loc}: 只读更新源不是 GitHub 官方地址`);
  if (home.settings.length !== 5) throw new Error(`${loc}: 设置卡片数量不对`);

  // 进游戏验证标题、简介、规则速查
  await js(`document.querySelector('.home-card[data-game="xiangqi"]').click(); 'ok'`);
  await sleep(250);
  const game = await js(`(() => ({
    title: document.getElementById('game-title').textContent,
    desc: document.getElementById('game-desc').textContent,
    rules: document.getElementById('rules-list').textContent,
    restart: document.getElementById('btn-restart').textContent,
  }))()`);
  console.log('GAME', loc, JSON.stringify({ title: game.title, restart: game.restart, rulesHead: game.rules.slice(0, 40) }));
  if (game.title !== e.game || !game.rules.includes(e.rules)) throw new Error(`${loc}: 游戏标题/规则未切换`);
  await js(`document.getElementById('btn-home').click(); 'ok'`);
  await sleep(200);
  await js(`document.getElementById('btn-lang').click(); 'ok'`);
  await sleep(200);
}

if (errors.length) throw new Error('Runtime errors: ' + JSON.stringify(errors));
console.log('I18N VERIFY: PASS');
ws.close();
spawnSyncKill();
function spawnSyncKill() { try { process.kill(edge.pid); } catch {} }
server.close();
