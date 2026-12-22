import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { games } from '../src/games/index';
import {
  junqi, junqiInit, junqiClick, junqiTargets, ROWS, COLS,
  type JunqiData, type Piece,
} from '../src/games/junqi';
import { chooseAiMove, legalMoves, AI_LEVELS } from '../src/ai';
import type { GameState } from '../src/types';

const piece = (id: string, owner: 0 | 1, kind: Piece['kind'], revealed = true): Piece =>
  ({ id, owner, kind, revealed });

/** 造一个空盘测试局面，只在指定格放子。 */
function boardWith(entries: [number, Piece][]): JunqiData {
  const board: (Piece | null)[] = new Array(ROWS * COLS).fill(null);
  for (const [i, p] of entries) board[i] = p;
  return {
    board, selected: null, last: null, rnd: 1, winner: null, log: '',
  };
}
const stateWith = (d: JunqiData, turn: 0 | 1 = 0): GameState => ({
  turn, status: 'playing', message: '', data: d, moves: 0,
});
const at = (r: number, c: number) => r * COLS + c;

/* 1. 开局 40 子铺满棋盘，全暗 */
{
  const s = junqiInit(12345);
  const d = s.data as JunqiData;
  assert.equal(d.board.filter(Boolean).length, 40, '棋盘应铺满 40 子');
  assert.ok(d.board.every(p => p && !p.revealed), '开局全部暗子');
  const reds = d.board.filter(p => p?.owner === 0).length;
  const blacks = d.board.filter(p => p?.owner === 1).length;
  assert.equal(reds, 20); assert.equal(blacks, 20);
  console.log('junqi: init 40 dark pieces (20+20) ok');
}

/* 2. 翻子：点暗子翻开、手数+1、换手 */
{
  const s = junqiInit(999);
  const first = (s.data as JunqiData).board[0]!;
  const next = junqiClick(s, first.id);
  const nd = next.data as JunqiData;
  assert.equal(nd.board[0]!.revealed, true, '暗子应被翻开');
  assert.equal(next.moves, 1);
  assert.equal(next.turn, 1, '应换手');
  console.log('junqi: flip dark piece ok');
}

/* 3. 裁判：大吃小 */
{
  const d = boardWith([
    [at(2, 1), piece('a', 0, 'commander')],   // 司令
    [at(2, 2), piece('b', 1, 'division')],    // 师长
  ]);
  d.selected = 'a';
  let s = stateWith(d);
  s = junqiClick(s, 'b');
  const nd = s.data as JunqiData;
  assert.equal(nd.board[at(2, 2)]!.id, 'a', '司令应吃掉师长并占据其位');
  assert.equal(nd.board[at(2, 1)], null);
  assert.ok(s.message.includes('吃掉'));
  console.log('junqi: judge higher-eats-lower ok');
}

/* 4. 裁判：小吃大反被吃 */
{
  const d = boardWith([
    [at(2, 1), piece('a', 0, 'platoon')],     // 排长
    [at(2, 2), piece('b', 1, 'general')],     // 军长
  ]);
  d.selected = 'a';
  const s = junqiClick(stateWith(d), 'b');
  const nd = s.data as JunqiData;
  assert.equal(nd.board[at(2, 1)], null, '攻击方应阵亡');
  assert.equal(nd.board[at(2, 2)]!.id, 'b', '防守方保留');
  console.log('junqi: judge lower dies on higher ok');
}

/* 5. 裁判：炸弹同归于尽 */
{
  const d = boardWith([
    [at(2, 1), piece('a', 0, 'bomb')],
    [at(2, 2), piece('b', 1, 'commander')],
  ]);
  d.selected = 'a';
  const s = junqiClick(stateWith(d), 'b');
  const nd = s.data as JunqiData;
  assert.equal(nd.board[at(2, 1)], null);
  assert.equal(nd.board[at(2, 2)], null);
  assert.ok(s.message.includes('同归于尽'));
  console.log('junqi: judge bomb mutual destruction ok');
}

/* 6. 裁判：地雷只能被工兵挖 */
{
  // 非工兵碰雷阵亡
  const d1 = boardWith([
    [at(2, 1), piece('a', 0, 'division')],
    [at(2, 2), piece('m', 1, 'mine')],
  ]);
  d1.selected = 'a';
  const s1 = junqiClick(stateWith(d1), 'm');
  assert.equal((s1.data as JunqiData).board[at(2, 1)], null, '碰雷阵亡');
  assert.equal((s1.data as JunqiData).board[at(2, 2)]!.kind, 'mine', '地雷保留');

  // 工兵挖雷成功
  const d2 = boardWith([
    [at(2, 1), piece('e', 0, 'engineer')],
    [at(2, 2), piece('m', 1, 'mine')],
  ]);
  d2.selected = 'e';
  const s2 = junqiClick(stateWith(d2), 'm');
  assert.equal((s2.data as JunqiData).board[at(2, 2)]!.id, 'e', '工兵占据雷位');
  console.log('junqi: judge mine only engineer ok');
}

/* 7. 裁判：夺军旗获胜 */
{
  const d = boardWith([
    [at(2, 1), piece('a', 0, 'commander')],
    [at(2, 2), piece('f', 1, 'flag')],
  ]);
  d.selected = 'a';
  const s = junqiClick(stateWith(d), 'f');
  assert.equal(s.status, 'win0', '夺旗应获胜');
  assert.ok(s.message.includes('赢'));
  console.log('junqi: capture flag wins ok');
}

/* 8. 工兵直线远行，普通子只能相邻 */
{
  const d = boardWith([[at(0, 0), piece('e', 0, 'engineer')]]);
  const engTargets = junqiTargets(d, 'e');
  assert.ok(engTargets.includes(at(0, 4)), '工兵应能沿行走到最远格');
  assert.ok(engTargets.includes(at(7, 0)), '工兵应能沿列走到最远格');

  const d2 = boardWith([[at(0, 0), piece('c', 0, 'company')]]);
  const normTargets = junqiTargets(d2, 'c');
  assert.ok(!normTargets.includes(at(0, 2)), '普通子不能走两格');
  assert.ok(normTargets.includes(at(0, 1)), '普通子可走相邻');
  console.log('junqi: engineer rail movement ok');
}

/* 9. AI 六档都能走子 */
{
  const g = games.find(x => x.id === 'junqi')!;
  assert.ok(g, '军棋未注册');
  for (const lv of AI_LEVELS) {
    const s = junqiInit(4242);
    const next = chooseAiMove(g, s, lv.id);
    assert.ok(next, `${lv.id} 应能走子`);
    assert.equal(next!.moves, 1);
  }
  console.log('junqi: all 6 AI levels produce a move ok');
}

/* 10. 自我对弈若干手不崩、始终合法 */
{
  const g = games.find(x => x.id === 'junqi')!;
  let s = junqiInit(777);
  for (let i = 0; i < 12 && s.status === 'playing'; i++) {
    const moves = legalMoves(g, s);
    assert.ok(moves.length > 0, `第 ${i + 1} 手应有着法`);
    s = moves[Math.floor(Math.random() * moves.length)];
  }
  assert.ok(s.moves > 0);
  console.log('junqi: self-play stays legal ok');
}

/* 12. 玩家可直接点「敌方棋子」吃子（此前敌方明子不可点，AI 却能点底格吃） */
{
  const d = boardWith([
    [at(2, 1), piece('a', 0, 'commander')],
    [at(2, 2), piece('b', 1, 'division')],
  ]);
  let s = stateWith(d);
  s = junqiClick(s, 'a');                       // 选中己方司令
  const v = junqi.view(s);
  const enemyNode = v.nodes.find(n => n.id === 'b');
  assert.ok(enemyNode, '视图应包含敌方棋子');
  assert.equal(enemyNode!.clickable, true, '可吃的敌方棋子必须可点击');
  s = junqiClick(s, 'b');                       // 直接点敌方棋子（不是底格数字）吃子
  assert.equal((s.data as JunqiData).board[at(2, 2)]!.id, 'a', '应吃掉敌方子并占据其位');
  console.log('junqi: player captures by clicking enemy piece ok');
}

/* 13. 移动记录上一手起止格，翻子清空；视图画出铁路底纹与移动路线 */
{
  const d = boardWith([[at(2, 1), piece('a', 0, 'platoon')]]);
  let s = stateWith(d);
  s = junqiClick(s, 'a');                       // 选中
  s = junqiClick(s, String(at(2, 2)));          // 移动到空格
  const nd = s.data as JunqiData;
  assert.equal(nd.lastFrom, at(2, 1), '应记录起点');
  assert.equal(nd.lastTo, at(2, 2), '应记录终点');
  const v = junqi.view(s);
  assert.equal(v.lines.length, 13, '应画 8 横 + 5 竖铁路底纹');
  assert.equal(v.overLines.length, 1, '应画上一手移动路线');
  assert.equal(v.overLines[0].color, '#d9a441');

  // 翻子后路线清空
  const d2 = boardWith([[at(0, 0), piece('z', 0, 'company', false)]]);
  const s2 = junqiClick(stateWith(d2), 'z');
  assert.equal((s2.data as JunqiData).lastFrom, null, '翻子不产生移动路线');
  console.log('junqi: last move route + rail lines ok');
}

/* 14. 素材存在 */
{
  for (const name of ['back', 'red-commander', 'black-flag', 'red-engineer']) {
    const p = `assets/junqi/${name}.svg`;
    assert.ok(existsSync(p), `${p} 不存在`);
  }
  console.log('junqi: sprite assets ok');
}

console.log('all junqi tests passed');
