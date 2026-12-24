import assert from 'node:assert/strict';
import { games } from '../src/games/index';
import { boardActionEvent, boardTacticEvent, detectBoardTalk } from '../src/board-talk';
import type { GameState, Player } from '../src/types';

type P = { owner: Player; kind: string; promo?: boolean };
type B = (P | null)[][];

const blank = (rows = 8, cols = 8): B => Array.from({ length: rows }, () => Array<P | null>(cols).fill(null));
const put = (b: B, r: number, c: number, owner: Player, kind: string, promo = false) => { b[r][c] = { owner, kind, promo }; };
const clone = (b: B): B => b.map(row => row.map(p => p ? { ...p } : null));
const st = (board: B, turn: Player, message = '轮到对方走棋', status: GameState['status'] = 'playing'): GameState => ({
  turn, status, message, moves: 10, data: { board, selected: null, last: null },
});

// 1. 吃子：AI(白) 后吃掉黑兵
{
  const before = blank();
  put(before, 3, 3, 0, 'Q'); put(before, 2, 3, 1, 'P');
  put(before, 7, 4, 0, 'K'); put(before, 0, 4, 1, 'K');
  const after = clone(before);
  after[2][3] = { owner: 0, kind: 'Q' }; after[3][3] = null;
  assert.equal(boardActionEvent('chess', st(before, 0), st(after, 1), 0), 'capture');
}

// 2. 将军：AI(白) 后将军
{
  const before = blank();
  put(before, 7, 4, 0, 'K'); put(before, 0, 3, 1, 'K'); put(before, 7, 3, 0, 'Q');
  const after = clone(before);
  after[7][3] = null; after[4][3] = { owner: 0, kind: 'Q' };
  assert.equal(boardActionEvent('chess', st(before, 0), st(after, 1, '将军！'), 0), 'check');
}

// 3. 被捉双：玩家(黑)马跳到 e5，同时捉 AI 的 d7 车与 f7 后
{
  const before = blank();
  put(before, 7, 4, 0, 'K'); put(before, 0, 4, 1, 'K');
  put(before, 1, 3, 0, 'R'); put(before, 1, 5, 0, 'Q');
  put(before, 4, 2, 1, 'N');
  const after = clone(before);
  after[4][2] = null;
  after[3][4] = { owner: 1, kind: 'N' };
  assert.equal(boardTacticEvent('chess', st(before, 1), st(after, 0), 0), 'forked');
}

// 4. 被牵制：玩家(黑)车压住 AI 的 e4 车，其后紧贴 e1 白王
{
  const before = blank();
  put(before, 7, 4, 0, 'K'); put(before, 4, 4, 0, 'R');
  put(before, 0, 4, 1, 'K'); put(before, 0, 6, 1, 'R');
  const after = clone(before);
  after[0][6] = null; after[3][4] = { owner: 1, kind: 'R' };
  assert.equal(boardTacticEvent('chess', st(before, 1), st(after, 0), 0), 'pinned');
}

// 5. 将杀 / 被将杀：只有将棋类终局才报
{
  const b = blank();
  put(b, 7, 4, 0, 'K'); put(b, 0, 4, 1, 'K');
  const s = st(b, 1, '将死！获胜');
  assert.equal(boardActionEvent('chess', s, { ...s, status: 'win0' }, 0), 'mate');
  assert.equal(boardActionEvent('chess', s, { ...s, status: 'win1' }, 0), 'checkmated');
  assert.equal(boardActionEvent('xiangqi', s, { ...s, status: 'win1', message: '对方无棋可走，获胜！' }, 0), 'checkmated');
  assert.equal(boardActionEvent('shogi', s, { ...s, status: 'win1', message: '夺得敌方玉，获胜！' }, 0), 'checkmated');
  // 非将棋类终局静默
  assert.equal(boardActionEvent('gomoku', s, { ...s, status: 'win0', message: '五子连珠，获胜' }, 0), null);
}

// 6. 普通走子静默（无吃子、无将军、无战术）
{
  const before = blank();
  put(before, 7, 4, 0, 'K'); put(before, 0, 4, 1, 'K');
  put(before, 6, 0, 0, 'P');
  const after = clone(before);
  after[6][0] = null; after[4][0] = { owner: 0, kind: 'P' };
  assert.equal(boardActionEvent('chess', st(before, 0), st(after, 1), 0), null);
  assert.equal(boardTacticEvent('chess', st(after, 1), st(before, 0), 0), null);
}

// 7. 中国象棋吃子、将棋吃子都能识别；五子棋落子不触发
{
  const xb: B = Array.from({ length: 10 }, () => Array<P | null>(9).fill(null));
  put(xb, 9, 4, 0, 'K'); put(xb, 0, 4, 1, 'K');
  put(xb, 5, 2, 0, 'R'); put(xb, 3, 2, 1, 'P');
  const xa = clone(xb); xa[3][2] = { owner: 0, kind: 'R' }; xa[5][2] = null;
  assert.equal(boardActionEvent('xiangqi', st(xb, 0), st(xa, 1), 0), 'capture');

  const sb: B = Array.from({ length: 9 }, () => Array<P | null>(9).fill(null));
  put(sb, 8, 4, 0, 'K'); put(sb, 0, 4, 1, 'K');
  put(sb, 6, 3, 0, 'P'); put(sb, 5, 3, 1, 'P');
  const sa = clone(sb); sa[5][3] = { owner: 0, kind: 'P' }; sa[6][3] = null;
  assert.equal(boardActionEvent('shogi', st(sb, 0), st(sa, 1), 0), 'capture');

  const gb: B = Array.from({ length: 15 }, () => Array<P | null>(15).fill(null));
  put(gb, 7, 7, 0, 'S');
  const ga = clone(gb); put(ga, 7, 8, 0, 'S');
  assert.equal(boardActionEvent('gomoku', st(gb, 0), st(ga, 1), 0), null);
}

// 8. 与真实游戏引擎对齐：19 款游戏都能安全调用，不抛异常
{
  for (const g of games) {
    if (g.solo || g.cardGame) continue;
    const s = g.init();
    assert.equal(boardActionEvent(g.id, s, s, 1), null, `${g.id} 初始局面应静默`);
    assert.equal(boardTacticEvent(g.id, s, s, 1), null, `${g.id} 初始局面应无战术`);
  }
}

// 9. 主动/被动严格对应：谁吃谁、谁将谁，事件与棋子名都不能反
{
  // AI 是 owner 0。玩家（owner 1）吃掉 AI 的车：AI 必须报 captured + 「车」
  const before = blank();
  put(before, 7, 4, 1, 'K'); put(before, 0, 4, 0, 'K');
  put(before, 4, 4, 0, 'R'); put(before, 4, 1, 1, 'B');
  const after = clone(before);
  after[4][1] = null; after[4][4] = { owner: 1, kind: 'B' }; after[4][4] = { owner: 1, kind: 'B' };
  // 象从 (4,1) 斜吃不了 (4,4)，改用车横吃
  after[4][1] = { owner: 1, kind: 'R' }; after[4][1] = null; after[4][4] = { owner: 1, kind: 'R' };
  const d1 = detectBoardTalk('chess', st(before, 1), st(after, 0), 1, 0);
  assert.deepEqual(d1, { event: 'captured', target: '车' });
  // 反向：AI 吃玩家的兵，报主动 capture，target 为兵
  const b2 = clone(before); b2[4][4] = null;
  const a2 = clone(b2); a2[4][4] = { owner: 0, kind: 'Q' }; a2[4][1] = null;
  put(b2, 4, 1, 1, 'P'); put(a2, 4, 1, 0, 'Q'); a2[4][4] = null;
  const d2 = detectBoardTalk('chess', st(b2, 0), st(a2, 1), 0, 0);
  assert.deepEqual(d2, { event: 'capture', target: '兵' });

  // 玩家将军 AI → checked；AI 将军玩家 → check；同一手不会反向
  const cb = blank();
  put(cb, 7, 4, 1, 'K'); put(cb, 0, 4, 0, 'K'); put(cb, 5, 0, 1, 'Q');
  const ca = clone(cb); ca[5][0] = null; ca[0][3] = { owner: 1, kind: 'Q' };
  assert.equal(detectBoardTalk('chess', st(cb, 1), st(ca, 0, '将军！'), 1, 0)?.event, 'checked');
  assert.equal(detectBoardTalk('chess', st(cb, 0), st(ca, 1, '将军！'), 0, 0)?.event, 'check');

  // AI 主动捉双玩家（玩家是 victim）：fork，target 含「车」「后」；玩家捉双 AI：forked
  const fb = blank();
  put(fb, 7, 4, 1, 'K'); put(fb, 0, 4, 0, 'K');
  put(fb, 1, 3, 1, 'R'); put(fb, 1, 5, 1, 'Q'); // 玩家的大子（供 AI 捉）
  put(fb, 3, 2, 0, 'N');
  const fa = clone(fb); fa[3][2] = null; fa[3][4] = { owner: 0, kind: 'N' }; // 马到 e5 捉 d7 车与 f7 后
  // 马在 e5 (row3,col4) 攻击 (row1,col3)=d7 与 (row1,col5)=f7 ✓
  const dFork = detectBoardTalk('chess', st(fb, 0), st(fa, 1), 0, 0);
  assert.equal(dFork?.event, 'fork');
  assert.ok(dFork?.target?.includes('车') && dFork.target.includes('后'), `捉双目标应为车马后类：${dFork?.target}`);
  assert.equal(detectBoardTalk('chess', st(fb, 0), st(fa, 1), 1, 0), null, '非落子方视角不应把对方主动算成对方被动'); // actor=1 但 next.turn=1 不触发
  // 玩家马跳 e5 捉 AI 的车后 → AI forked
  const pb = blank();
  put(pb, 0, 4, 0, 'K'); put(pb, 7, 4, 1, 'K');
  put(pb, 1, 3, 0, 'R'); put(pb, 1, 5, 0, 'Q'); put(pb, 4, 2, 1, 'N');
  const pa = clone(pb); pa[4][2] = null; pa[3][4] = { owner: 1, kind: 'N' };
  const dForked = detectBoardTalk('chess', st(pb, 1), st(pa, 0), 1, 0);
  assert.equal(dForked?.event, 'forked');
  assert.ok(dForked?.target?.includes('车'));

  // 被将死 vs 主动将死，且逼和（draw）不报将死
  const kb = blank(); put(kb, 7, 4, 0, 'K'); put(kb, 0, 4, 1, 'K');
  const end = st(kb, 1, '将死！获胜', 'win1');
  assert.equal(detectBoardTalk('chess', st(kb, 0), end, 1, 0)?.event, 'checkmated'); // win1：AI(0) 被玩家(1)将死
  assert.equal(detectBoardTalk('chess', st(kb, 1), { ...st(kb, 1), status: 'win0', message: '将死！获胜' }, 0, 0)?.event, 'mate'); // win0：AI(0) 将死玩家(1)
  assert.equal(detectBoardTalk('chess', st(kb, 0), { ...st(kb, 0), status: 'draw', message: '逼和' }, 0, 0), null);
}

// 10. 后手翻转：只转坐标，王将 sprite 与 label 朝向不变；自动翻转仅针对后手
import { flipView, shouldAutoFlip } from '../src/board-flip';
{
  const raw = { width: 200, height: 100, nodes: [{ id: 'a', x: 20, y: 30, label: '王将', sprite: './s.svg' }], lines: [{ x1: 10, y1: 10, x2: 90, y2: 80 }] };
  const f = flipView(raw);
  assert.deepEqual(f.nodes[0], { id: 'a', x: 180, y: 70, label: '王将', sprite: './s.svg' });
  assert.deepEqual(f.lines?.[0], { x1: 190, y1: 90, x2: 110, y2: 20 });
  assert.equal(shouldAutoFlip('shogi', true, 0), true);
  assert.equal(shouldAutoFlip('shogi', true, 1), false);
  assert.equal(shouldAutoFlip('shogi', false, 0), false);
  assert.equal(shouldAutoFlip('gomoku', true, 0), false);
}

console.log('all board-talk tests passed');
