import assert from 'node:assert/strict';
import { games } from '../src/games/index';
import { boardActionEvent, boardTacticEvent, type BoardTalkEvent } from '../src/board-talk';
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

console.log('all board-talk tests passed');
