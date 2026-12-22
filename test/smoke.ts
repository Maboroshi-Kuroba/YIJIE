import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { games } from '../src/games/index';
import { BACK_OPTIONS } from '../src/theme';
import { comboFxKind } from '../src/big-fx';

const ROOT = process.cwd();
const ASSETS = join(ROOT, 'assets');

for (const g of games) {
  if (g.cardGame) { console.log(`${g.id.padEnd(9)} card game (专用渲染层) ok`); continue; }
  let s = g.init();
  const view = g.view(s);
  assert.ok(view.nodes.length > 0, `${g.id}: 棋盘为空`);
  const clickable = view.nodes.filter(n => n.clickable).map(n => n.id);
  assert.ok(clickable.length > 0, `${g.id}: 无可点击位置`);
  s = g.click(s, clickable[0]);
  const after = g.view(s);
  const sprites = [...view.nodes, ...after.nodes].map(n => n.sprite).filter(Boolean) as string[];
  if (g.hand) sprites.push(...g.hand(s).map(i => i.sprite).filter(Boolean) as string[]);
  for (const sp of sprites) {
    assert.ok(existsSync(join(ROOT, sp.replace(/^\.\//, ''))), `${g.id}: 素材不存在 ${sp}`);
  }
  console.log(`${g.id.padEnd(9)} nodes=${String(view.nodes.length).padStart(4)} sprites=${sprites.length} ok`);
}

const dirs = ['xiangqi', 'chess', 'shogi', 'gomoku', 'weiqi', 'checkers', 'animal', 'flight', 'reversi', 'connect4', 'connect6'];
let total = 0;
for (const dir of dirs) {
  for (const file of readdirSync(join(ASSETS, dir)).filter(f => f.endsWith('.svg'))) {
    const content = readFileSync(join(ASSETS, dir, file), 'utf8');
    assert.ok(content.includes('<svg') && content.length > 200, `${dir}/${file}: 素材无效`);
    total++;
  }
}
assert.equal(total, 84, '棋子 SVG 数量不符');
console.log(`assets: ${total} 个棋子 SVG 全部有效`);

// 牌背素材：默认 + 七款主题牌背
for (const back of BACK_OPTIONS) {
  const path = join(ASSETS, 'cards', back.file);
  assert.ok(existsSync(path), `${back.name} 牌背素材不存在`);
  const svg = readFileSync(path, 'utf8');
  assert.ok(svg.includes('<svg') && svg.includes('linearGradient') && svg.length > 500, `${back.name} 牌背素材无效`);
}
console.log(`assets: ${BACK_OPTIONS.length} 款牌背 ok`);

// 渲染层切换：hidden 属性必须能真正隐藏（类选择器的 display 会覆盖默认 [hidden]）
const css = readFileSync(join(ROOT, 'src', 'style.css'), 'utf8');
assert.ok(/\.board-area\[hidden\]\s*\{\s*display:\s*none/.test(css), '缺少 .board-area[hidden] 隐藏规则（棋盘会残留）');
assert.ok(/\.card-table\[hidden\]\s*\{\s*display:\s*none/.test(css), '缺少 .card-table[hidden] 隐藏规则（牌桌会残留）');
console.log('css: board/card hidden rules ok');

// AI 专属形象素材：18 款游戏各有头像
const aiDir = join(ASSETS, 'ai');
const artFiles = readdirSync(aiDir).filter(f => f.endsWith('.svg'));
for (const g of games) {
  const file = g.id === 'shogi' ? 'haneda-shugo.svg' : `${g.id}.svg`;
  const art = join(aiDir, file);
  assert.ok(existsSync(art), `${g.name} 形象素材 ${file} 不存在`);
  assert.ok(readFileSync(art, 'utf8').includes('<svg'), `${g.name} 形象素材无效`);
}
assert.ok(artFiles.length >= 18, `应有至少 18 个头像素材，实际 ${artFiles.length}`);
console.log(`assets: ${games.length} AI persona avatars ok`);

const gomoku = games.find(g => g.id === 'gomoku')!;
let s = gomoku.init();
for (const [r, c] of [[7, 7], [0, 0], [7, 8], [0, 1], [7, 9], [0, 2], [7, 10], [0, 3], [7, 11]]) {
  s = gomoku.click(s, `${r},${c}`);
}
assert.equal(s.status, 'win0');
console.log('gomoku five-in-a-row: win0');

const checkers = games.find(g => g.id === 'checkers')!;
assert.equal(checkers.view(checkers.init()).nodes.length, 121);
console.log('checkers star board: 121 holes');

// 理牌：把整手牌拆成若干牌型区（首区是当前局面最佳牌型），不自动选牌
{
  const dd = games.find(g => g.id === 'doudizhu')!;
  let st = dd.init();
  const d = structuredClone(st.data as any);
  d.phase = 'play'; d.current = 0; d.lastCombo = null; d.lastSeat = -1;
  d.hands[0] = [17, 16, 3, 4, 5, 6];           // 王炸（大小王各一张）+ 散牌
  d.handSuits[0] = [-1, -1, 0, 1, 2, 3];
  d.selected = [];
  d.groups = [];
  st = { ...st, data: d };
  const tidied = dd.action(st, 'tidy');
  const td = tidied.data as any;
  assert.equal(td.selected.length, 0, '理牌不应自动选牌（那是提示的事）');
  assert.ok(td.groups.length >= 2, '整手牌应分成多个区');
  assert.match(td.groups[0].label, /王炸/, '首区应是当前局面最佳牌型');
  assert.equal(td.groups[0].canBeat, false, '领出时没有「压过桌面」标记');
  const all = td.groups.flatMap((g: any) => g.indices).sort((a: number, b: number) => a - b);
  assert.deepEqual(all, [0, 1, 2, 3, 4, 5], '各区不重叠且覆盖整手牌');
  // 点区名才手动选中整区
  const picked = dd.action(tidied, 'group:0');
  assert.equal((picked.data as any).selected.length, 2, '点区名选中首区两张王炸');
  console.log('doudizhu: tidy partitions hand without auto-select ok');
}

// 特殊牌型全屏特效：只给大牌型触发，且超级炸弹按张数升级
assert.equal(comboFxKind('王炸'), 'rocket');
assert.equal(comboFxKind('天王炸'), 'rocket');
assert.equal(comboFxKind('炸弹', 4), 'bomb');
assert.equal(comboFxKind('炸弹', 8), 'superbomb');
assert.equal(comboFxKind('同花顺'), 'flush');
assert.equal(comboFxKind('顺子'), 'straight');
assert.equal(comboFxKind('钢板'), 'steel');
assert.equal(comboFxKind('对子'), null);
console.log('combo fx: kind mapping ok');

console.log('all smoke tests passed');
