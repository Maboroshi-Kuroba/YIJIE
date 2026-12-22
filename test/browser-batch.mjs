/**
 * 真机批量验收：牌桌清晰度 / 理牌 / 卡通棋子 / 双面酒馆。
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
const PORT = 9361;
const profile = path.join(ROOT, 'test', '_edge-batch-' + Date.now());
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, '--window-size=1280,980', 'about:blank'], { stdio: 'ignore' });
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
async function shot(name) {
  const r = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const f = path.join(ROOT, 'test', name.replace(/\.png$/, `-${Date.now()}.png`));
  fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
  console.log('  screenshot ->', f);
}
const tap = async sel => {
  const box = await js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!box) throw new Error('no element ' + sel);
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
};
const key = async (name, code, vk) => {
  const base = { key: name, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  await cmd('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
  await cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(250);
};
await cmd('Runtime.enable'); await cmd('Page.enable');
await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?test=1` });
for (let i = 0; i < 40; i++) { const n = await js(`document.querySelectorAll('[data-game]').length`).catch(() => 0); if (n >= 19) break; await sleep(250); }
// 默认启动即全屏；本脚本要点游戏内被沉浸态收起的工具栏，先按 Esc 回普通模式
await key('Escape', 'Escape', 27);
const cards = await js(`document.querySelectorAll('[data-game]').length`);
console.log('home cards:', cards);

// 1. 掼蛋：选 3 张 → 托盘与序号；桌面牌展开
await js(`window.__chessTest.openGame('guandan'); 'ok'`); await sleep(500);
// 完整场景：米色光圈箭头 + 座位 AI 立体形象 + 开局发牌演出
const scene = await js(`(() => ({
  ring: document.querySelectorAll('.scene-turn-ring').length,
  arrow: document.querySelectorAll('.scene-turn-arrow').length,
  arot: document.querySelector('.scene-turn-arrow')?.style.getPropertyValue('--arot'),
  figures: document.querySelectorAll('.ai-figure').length,
  figureSvg: document.querySelectorAll('.ai-figure-svg').length,
  figure3d: document.querySelectorAll('.ai-3d-canvas').length,
  deal: !!document.querySelector('.deal-scene'),
  fly: document.querySelectorAll('.fx-fly-card').length,
  pileCount: document.querySelector('[data-role="pile-count"]')?.textContent,
  caption: document.querySelector('.fx-caption')?.textContent,
}))()`);
console.log('game scene:', JSON.stringify(scene));
await shot('batch-deal-scene.png');
// 箭头随当前行动者移动：把 current 改到 2 后角度应变化
const arrowMoved = await js(`(() => { const t = window.__chessTest; const s = t.getState(); const d = structuredClone(s.data); d.current = 2; t.setState({ ...s, data: d }); const a = document.querySelector('.scene-turn-arrow')?.style.getPropertyValue('--arot'); d.current = s.data.current; t.setState({ ...s, data: d }); return a; })()`);
console.log('arrow moved:', arrowMoved);
// 控牌：等发牌演出结束、AI 还没出牌时点按钮，随后收四家的牌 + 鸽尾洗牌
let magicClicked = false;
for (let i = 0; i < 120; i++) {
  magicClicked = await js(`(() => {
    if (document.querySelector('.deal-scene')) return false;
    const b = document.querySelector('.dd-magic');
    if (!b || b.disabled) return false;
    b.click(); return true;
  })()`);
  if (magicClicked) break;
  await sleep(50);
}
if (!magicClicked) throw new Error('控牌按钮不可用');
for (let i = 0; i < 20; i++) {
  if (await js(`!!document.querySelector('.shuffle-scene .fx-weave-card')`)) break;
  await sleep(100);
}
const shuffleScene = await js(`(() => ({
  exists: !!document.querySelector('.shuffle-scene'),
  collected: document.querySelectorAll('.fx-collect-card').length,
  cards: document.querySelectorAll('.shuffle-scene .fx-weave-card').length,
  collecting: !!document.querySelector('.fx-collecting'),
  duration: getComputedStyle(document.querySelector('.fx-weave-card')).animationDuration,
  interlace: getComputedStyle(document.querySelector('.fx-weave-card')).animationName,
}))()`);
console.log('shuffle 3D scene:', JSON.stringify(shuffleScene));
await shot('batch-shuffle-3d.png');
await sleep(700);
await shot('batch-shuffle-weave.png');   // 逐张交错的中段帧
await sleep(2600);
let sceneGone = false;
for (let i = 0; i < 40; i++) {
  sceneGone = await js(`!document.querySelector('.shuffle-scene') && !!document.querySelector('.magic-overlay')`);
  if (sceneGone) break;
  await sleep(150);
}
const magicUi = await js(`(() => ({
  title: document.querySelector('.magic-head b')?.textContent,
  fakeLabel: document.querySelector('[data-m="fake"]')?.textContent,
  panelW: document.querySelector('.magic-panel')?.getBoundingClientRect().width,
  panelBorder: getComputedStyle(document.querySelector('.magic-panel')).borderTopWidth,
  gridBorder: getComputedStyle(document.querySelector('.magic-grid')).borderTopWidth,
  vw: innerWidth,
}))()`);
console.log('magic flat:', JSON.stringify(magicUi));
await tap('[data-m="fake"]');
const phases = new Set();
for (let i = 0; i < 17; i++) {
  const c = await js(`document.querySelector('.magic-grid')?.className || ''`);
  ['collecting', 'weaving', 'spreading'].forEach(p => { if (c.includes(p)) phases.add(p); });
  if (i === 1) await shot('batch-magic-stage.png');
  await sleep(165);
}
console.log('panel shuffle phases:', [...phases]);
const panelOk = phases.size === 3;
await tap('[data-m="cancel"]'); await sleep(120);
await js(`(() => { const t = window.__chessTest; const s = t.getState(); const d = structuredClone(s.data); d.selected = [0, 1, 2]; t.setState({...s, data:d, message:'测试选牌'}); return 'ok'; })()`);
await sleep(200);
const gd = await js(`(() => ({
  tray: document.querySelectorAll('.dd-tray-card').length,
  nums: [...document.querySelectorAll('.dd-tray-card b')].map(b => b.textContent),
  marks: document.querySelectorAll('.dd-sel-order').length,
  z: [...document.querySelectorAll('.dd-card-slot.selected')].map(b => getComputedStyle(b).zIndex),
  cardW: getComputedStyle(document.querySelector('.dd-card-slot .dd-card')).width,
}))()`);
console.log('guandan tray:', JSON.stringify(gd));
await shot('batch-guandan-tray.png');

// 桌面牌：确认并排展开（margin-left 非负）
await js(`(() => { const t = window.__chessTest; const s = t.getState(); const d = structuredClone(s.data); d.selected=[]; d.plays=[{seq:1,seat:0,cards:d.hands[0].slice(0,6),type:'同花顺'},{seq:2,seat:3,cards:d.hands[3].slice(0,4),type:'炸弹'}]; t.setState({...s,data:d,message:'测试桌面摊牌'}); return 'ok'; })()`);
await sleep(200);
const desk = await js(`(() => ({
  cards: document.querySelectorAll('.dd-scatter-card').length,
  margins: [...document.querySelectorAll('.dd-scatter-card')].slice(0,6).map(e => getComputedStyle(e).marginLeft),
  labels: document.querySelectorAll('.dd-desk-type').length,
  fx: [...document.querySelectorAll('.dd-desk-play.fresh')].map(e => [e.style.getPropertyValue('--fx'), getComputedStyle(e).animationName]),
}))()`);
console.log('guandan desk:', JSON.stringify(desk));
await shot('batch-guandan-desk.png');

// 1b. 掼蛋理牌同样是整手牌分区，不自动选牌
await js(`document.querySelector('[data-action="tidy"]')?.click(); 'ok'`); await sleep(400);
const gdGroups = await js(`(() => { const d = window.__chessTest.getState().data; return { groups: d.groups.length,
  tags: document.querySelectorAll('.dd-group-tag').length,
  selected: d.selected.length,
  inGroup: document.querySelectorAll('.gd-hand .dd-card-slot.in-group').length,
  hand: d.hands[0].length, current: d.current, phase: d.phase, hasLast: !!d.last,
  detail: d.groups.map(g => ({ l: g.label, n: g.indices.length, first: g.indices.slice(0, 3) })) }; })()`);
console.log('guandan tidy groups:', JSON.stringify(gdGroups));
await shot('batch-gd-tidy-groups.png');

// 2. 斗地主：理牌 = 整手牌分区，不自动选牌；点区名才选中整区
await js(`window.__chessTest.openGame('doudizhu'); 'ok'`); await sleep(450);
await js(`(() => { const t = window.__chessTest; const s = t.getState(); const d = structuredClone(s.data); d.phase='play'; d.current=0; d.landlord=0; d.lastCombo=null; d.lastSeat=-1; t.setState({...s,data:d,message:'测试理牌'}); return 'ok'; })()`);
await sleep(200);
const tidyBtn = await js(`!!document.querySelector('[data-action="tidy"]')`);
if (tidyBtn) await tap('[data-action="tidy"]');
await sleep(200);
const tidy = await js(`(() => ({ selected: window.__chessTest.getState().data.selected.length,
  groups: window.__chessTest.getState().data.groups.length,
  tags: document.querySelectorAll('.dd-group-tag').length,
  inGroup: document.querySelectorAll('.dd-card-slot.in-group').length,
  msg: document.querySelector('.dd-status-line')?.textContent }))()`);
console.log('doudizhu tidy:', tidyBtn, JSON.stringify(tidy));
if (tidy.tags) await tap('.dd-group-tag');
await sleep(150);
const tidyPicked = await js(`window.__chessTest.getState().data.selected.length`);
console.log('tidy group pick:', tidyPicked);
await shot('batch-tidy-groups.png');

// 3. 国象：新一套无表情卡通棋子（旧 assets/chess 原样保留当鬼畜素材）
await js(`window.__chessTest.openGame('chess'); 'ok'`); await sleep(500);
const chessInfo = await js(`(() => { const img = document.querySelector('#board-area image[href*="white-K"]'); return { src: img?.getAttribute('href'), nodes: document.querySelectorAll('#board-area image').length }; })()`);
const oldSprites = fs.readdirSync(path.join(ROOT, 'assets', 'chess')).filter(f => f.endsWith('.svg')).length;
console.log('chess pieces:', JSON.stringify(chessInfo), 'old kept:', oldSprites);
await shot('batch-chess-cartoon.png');

// 4. 双面酒馆：主题、5 张手牌、出牌、开牌结算
await js(`window.__chessTest.openGame('tavern'); 'ok'`); await sleep(500);
await js(`document.querySelector('.deal-scene')?.click(); 'ok'`); await sleep(150);  // 跳过发牌演出，看真实牌桌
const tv0 = await js(`(() => ({
  theme: document.querySelector('.tv-theme')?.textContent?.trim(),
  hand: document.querySelectorAll('.tv-card-slot').length,
  seats: document.querySelectorAll('.tv-seat').length,
  ammo: document.querySelectorAll('.tv-ammo i.unknown').length,
  hasMagic: !!document.querySelector('.dd-magic'),
  hasDeal: !!document.querySelector('.dd-redeal'),
  feltClass: document.querySelector('.tv-table')?.className,
  ring: document.querySelectorAll('.tv-table .scene-turn-ring').length,
  arrow: document.querySelector('.tv-table .scene-turn-arrow')?.style.getPropertyValue('--arot'),
  figures: document.querySelectorAll('.tv-table .ai-figure').length,
}))()`);
console.log('tavern start:', JSON.stringify(tv0));
await shot('batch-tavern-start.png');
await tap('.tv-card-slot');
await sleep(120);
await tap('[data-action="play"]');
await sleep(250);
const tv1 = await js(`(() => ({ hand: document.querySelectorAll('.tv-card-slot').length, msg: document.querySelector('.dd-status-line')?.textContent,
  pileFx: document.querySelector('.tv-pile-card')?.style.getPropertyValue('--fx'), pileAnim: getComputedStyle(document.querySelector('.tv-pile-card') || document.body).animationName }))()`);
console.log('tavern after play:', JSON.stringify(tv1));
// 构造上家出非主题牌，玩家开牌
await js(`(() => { const t = window.__chessTest; const s = t.getState(); const d = structuredClone(s.data); d.current=0; d.phase='play'; d.lastPlay={seat:3,cards:[{id:'probe',suit:(d.theme+1)%3,rank:9}]}; d.ammo[3]=[1]; t.setState({...s,data:d,message:'测试开牌'}); return 'ok'; })()`);
await sleep(180);
console.log('TABLECSS:', JSON.stringify(await js(`(() => { const e=document.querySelector('.tv-table'); return {max:getComputedStyle(e).maxHeight, flex:getComputedStyle(e).flex, cls:e.className}; })()`)));
console.log('LAYOUT:', JSON.stringify(await js(`(() => { const r=s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return [Math.round(b.top),Math.round(b.bottom),Math.round(b.height)]}; const st=document.querySelector('.stage'); return {stage:r('.stage'), scroll:[st.scrollTop,st.scrollHeight,st.clientHeight], card:r('#card-table'), table:r('.tv-table'), actions:r('#actions'), vh:innerHeight}; })()`)));
console.log('challenge hit:', await js(`(() => { const b=document.querySelector('[data-action=\"challenge\"]'); const r=b.getBoundingClientRect(); const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return {disabled:b.disabled, rect:[r.left,r.top,r.width,r.height], hit:e?.className, same:e===b}; })()`));
await tap('[data-action="challenge"]');
await sleep(250);
const tv2 = await js(`(() => ({
  reveal: !!document.querySelector('.tv-reveal'),
  title: document.querySelector('.tv-reveal-title')?.textContent,
  shot: document.querySelector('.tv-shot')?.textContent,
  next: !!document.querySelector('[data-action="next"]'),
}))()`);
console.log('tavern challenge:', JSON.stringify(tv2), await js(`(() => { const s = window.__chessTest.getState(); const d = s.data; return { phase: d.phase, current: d.current, last: d.lastPlay?.seat, status: s.status, msg: s.message }; })()`));
await shot('batch-tavern-reveal.png');

const ok = cards === 19 && gd.tray === 3 && gd.nums.join('') === '123' && gd.marks === 3
  && Number(gd.cardW.replace('px','')) >= 70
  && desk.cards >= 10 && desk.margins.slice(1).every(m => parseFloat(m) <= 0) && desk.labels === 0
  && gdGroups.groups >= 2 && gdGroups.tags === gdGroups.groups && gdGroups.selected === 0 && gdGroups.inGroup >= 20
  && scene.ring >= 1 && scene.arrow === 1 && scene.figures >= 3 && scene.figure3d >= 3
  && scene.deal === true && scene.fly >= 20 && scene.pileCount === '108'
  && !!arrowMoved
  && /控牌/.test(magicUi.title || '') && /演示洗牌/.test(magicUi.fakeLabel || '')
  && magicUi.panelW === magicUi.vw && magicUi.panelBorder === '0px' && magicUi.gridBorder === '0px'
  && shuffleScene.exists === true && shuffleScene.cards === 10 && shuffleScene.collected >= 4
  && shuffleScene.duration === '1.08s' && shuffleScene.interlace === 'fx-weave' && shuffleScene.collecting
  && panelOk === true
  && tidyBtn && tidy.groups >= 2 && tidy.tags === tidy.groups && tidy.selected === 0
  && tidy.inGroup > 0 && /理牌/.test(tidy.msg || '') && tidyPicked > 0
  && chessInfo.nodes > 0 && /assets\/chess-v2\/white-K\.svg/.test(chessInfo.src || '')
  && oldSprites === 12
  && desk.fx.every(f => /px/.test(f[0]) && f[1] === 'dd-throw-in')
  && tv0.hand === 5 && tv0.seats === 3 && tv0.ammo === 12 && !tv0.hasMagic && !tv0.hasDeal
  && !/tv-felt-/.test(tv0.feltClass || '') && tv0.ring === 1 && !!tv0.arrow && tv0.figures === 3
  && tv1.hand <= 5 && /px/.test(tv1.pileFx || '') && tv1.pileAnim === 'tv-throw-in'
  && tv2.reveal && tv2.next && /空弹|实弹/.test(tv2.shot || '')
  && errors.length === 0;
console.log('ASSERT DEBUG:', JSON.stringify({
  cards: cards===19, gdTray: gd.tray===3 && gd.nums.join('')==='123' && gd.marks===3, cardW: Number(gd.cardW.replace('px',''))>=70,
  desk: desk.cards>=10 && desk.margins.slice(1).every(m=>parseFloat(m)<=0) && desk.labels===0,
  gdGroups: gdGroups.groups>=2 && gdGroups.tags===gdGroups.groups && gdGroups.selected===0 && gdGroups.inGroup>=20,
  scene: scene.ring>=1 && scene.arrow===1 && scene.figures>=3 && scene.figure3d>=3 && scene.deal===true && scene.fly>=20 && scene.pileCount==='108',
  arrow: !!arrowMoved && arrowMoved!==scene.arot,
  magic: /控牌/.test(magicUi.title||'') && /演示洗牌/.test(magicUi.fakeLabel||'') && magicUi.panelW===magicUi.vw && magicUi.panelBorder==='0px' && magicUi.gridBorder==='0px',
  shuffle: shuffleScene.exists===true && shuffleScene.cards===10 && shuffleScene.collected>=4 && shuffleScene.duration==='1.08s' && shuffleScene.interlace==='fx-weave' && shuffleScene.collecting,
  panel: sceneGone===true && panelOk===true,
  tidy: !!tidyBtn && tidy.groups>=2 && tidy.tags===tidy.groups && tidy.selected===0 && tidy.inGroup>0 && /理牌/.test(tidy.msg||'') && tidyPicked>0,
  chess: chessInfo.nodes>0 && /assets\/chess-v2\/white-K\.svg/.test(chessInfo.src||'') && oldSprites===12,
  deskfx: desk.fx.length>0 && desk.fx.every(f=>/px/.test(f[0]) && f[1]==='dd-throw-in'),
  tv0: tv0.hand===5 && tv0.seats===3 && tv0.ammo===12 && !tv0.hasMagic && !tv0.hasDeal && !/tv-felt-/.test(tv0.feltClass||'') && tv0.ring===1 && !!tv0.arrow && tv0.figures===3,
  tv1: tv1.hand<=5 && /px/.test(tv1.pileFx||'') && tv1.pileAnim==='tv-throw-in',
  tv2: tv2.reveal && tv2.next && /空弹|实弹/.test(tv2.shot||''),
  errors: errors.length===0,
}));
console.log('RUNTIME ERRORS:', JSON.stringify(errors));
console.log(ok ? '\nBATCH VERIFY: PASS' : '\nBATCH VERIFY: FAIL');
ws.close(); edge.kill(); server.close();
if (!ok) process.exitCode = 1;
