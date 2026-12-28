import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const exe = process.argv[2];
const PKG_VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const extraArgs = process.argv.slice(3);
const PORT = 9377 + Math.floor(Math.random() * 100);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(exe, [`--remote-debugging-port=${PORT}`, ...extraArgs], {
  env, stdio: 'ignore', cwd: path.dirname(exe), windowsHide: false,
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

let wsUrl = '';
for (let i = 0; i < 120; i++) {
  if (child.exitCode !== null) break;
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    const page = list.find(t => t.type === 'page');
    if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
  } catch {}
  await sleep(500);
}
if (!wsUrl) {
  console.error('CDP not ready; exitCode=', child.exitCode);
  try { spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']); } catch {}
  process.exit(1);
}

const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pending = new Map();
const errors = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params?.exceptionDetails?.text || '?');
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
};
const cmd = (method, params = {}) => new Promise(res => {
  const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params }));
});
async function js(expr) {
  const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('JS error: ' + JSON.stringify(r.exceptionDetails));
  return r.result?.value;
}
await cmd('Runtime.enable');
await cmd('Page.enable');
await sleep(1200);

const info = await js(`(async () => ({
  href: location.href,
  title: document.title,
  desktopVersion: await window.desktop?.getVersion?.(),
  versionText: document.getElementById('version')?.textContent?.trim(),
  cards: document.querySelectorAll('[data-game]').length,
  homeVisible: !document.getElementById('home-page')?.hidden,
  cssOk: getComputedStyle(document.querySelector('.home-hero')).display !== 'block' || document.styleSheets.length > 0,
  bodyBg: getComputedStyle(document.body).backgroundColor,
  fontLoaded: document.fonts ? await document.fonts.ready.then(() => document.fonts.check('16px DottedSongti')) : null,
  tavernCard: !!document.querySelector('.home-card[data-game="tavern"]'),
  brandIcon: (() => { const i = document.querySelector('.brand-mark img'); return !!i && i.complete && i.naturalWidth > 0; })(),
}))()`);
console.log('INFO', JSON.stringify(info));

// 打开一个游戏并验证牌桌渲染；按 Esc 退出沉浸态，让角色资料卡可见
await js(`document.querySelector('.home-card[data-game="tavern"]')?.click(); 'ok'`);
await sleep(500);
// 双面酒馆先四选一角色，再跳过发牌演出进入牌桌
await js(`document.querySelector('[data-action="choose:goose"]')?.click(); 'ok'`);
await sleep(400);
await js(`document.querySelector('.deal-scene')?.click(); 'ok'`);
await sleep(400);
const escBase = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 };
await cmd('Input.dispatchKeyEvent', { type: 'keyDown', ...escBase });
await cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...escBase });
// 软件 WebGL 首次初始化可能慢于 600ms，等 3D 画布真正完成布局再断言
for (let i = 0; i < 16; i++) {
  const ready = await js(`[...document.querySelectorAll('.ai-3d-canvas')].filter(c => c.width > 20 && c.height > 20).length >= 4`);
  if (ready) break;
  await sleep(250);
}
const game = await js(`(() => ({
  tvTable: !!document.querySelector('.tv-table'),
  cards: document.querySelectorAll('.tv-card-slot').length,
  seats: document.querySelectorAll('.tv-seat').length,
  figure3d: [...document.querySelectorAll('.ai-3d-canvas:not(.persona-3d-canvas)')].filter(c => c.width > 20 && c.height > 20).length,
  persona3d: [...document.querySelectorAll('.persona-3d-canvas')].filter(c => c.width > 20 && c.height > 20 && c.closest('.persona-card')?.style.display !== 'none' && !c.closest('.persona-card')?.hidden).length,
  quoteCardOnly: !!document.querySelector('#persona-card.card-quote-only'),
  img3d: document.querySelectorAll('img[src*="ai-3d"]').length,
  bgImgOk: [...document.querySelectorAll('.tv-fan-card img')].every(i => i.complete && i.naturalWidth > 0),
}))()`);
console.log('GAME', JSON.stringify(game));

const shot = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
if (shot?.data) {
  const f = path.join('F:/chess-pack-tmp', 'pack-verify-' + Date.now() + '.png');
  fs.writeFileSync(f, Buffer.from(shot.data, 'base64'));
  console.log('SHOT', f);
}
console.log('ERRORS', JSON.stringify(errors));
ws.close();
spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
const ok = info.title.startsWith('YIJIE') && info.versionText === `v${PKG_VERSION}` && info.desktopVersion === PKG_VERSION
  && info.cards >= 19 && info.homeVisible && info.tavernCard && info.brandIcon
  && game.tvTable && game.cards === 5 && game.seats === 3 && game.figure3d >= 3 && game.persona3d === 0 && game.quoteCardOnly && game.img3d === 0 && game.bgImgOk
  && errors.length === 0;
console.log(ok ? 'PACK VERIFY: PASS' : 'PACK VERIFY: FAIL');
process.exit(ok ? 0 : 1);
