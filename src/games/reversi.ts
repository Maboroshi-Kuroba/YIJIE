import type { Game, GameState } from '../types';
import { cellId, clone, gridLines, parseCell } from './common';

const N = 8, CELL = 52, OX = 26, OY = 26;
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

const empty = () => Array.from({ length: N }, () => Array<number>(N).fill(0));

function inB(r: number, c: number) { return r >= 0 && r < N && c >= 0 && c < N; }

/** 返回在 (r,c) 落 p 子会翻转的所有位置；不合法返回 null。 */
function flips(board: number[][], r: number, c: number, p: number): [number, number][] | null {
  if (board[r][c]) return null;
  const out: [number, number][] = [];
  for (const [dr, dc] of DIRS) {
    const line: [number, number][] = [];
    let rr = r + dr, cc = c + dc;
    while (inB(rr, cc) && board[rr][cc] === 3 - p) {
      line.push([rr, cc]); rr += dr; cc += dc;
    }
    if (line.length && inB(rr, cc) && board[rr][cc] === p) out.push(...line);
  }
  return out.length ? out : null;
}

function hasMove(board: number[][], p: number): boolean {
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (flips(board, r, c, p)) return true;
  }
  return false;
}

const stone = (p: number) => `./assets/reversi/${p === 1 ? 'black' : 'white'}.svg`;

function initBoard() {
  const b = empty();
  b[3][3] = 2; b[4][4] = 2; b[3][4] = 1; b[4][3] = 1;
  return b;
}

export const reversi: Game = {
  id: 'reversi', name: '黑白棋', icon: '黑',
  desc: '夹住对方棋子即可翻转为己方，终局棋子多者获胜。',
  rules: [
    '黑棋先手，双方轮流落子。',
    '落子必须夹住至少一枚对方棋子（横、竖、斜方向），否则不能落。',
    '被夹住的棋子全部翻转为己方颜色；己方棋子永远不会被翻走。',
    '一方无子可下时自动跳过；双方都无子可下时终局。',
    '终局时棋子多的一方获胜。',
  ],
  init: () => ({
    turn: 0, status: 'playing', message: '黑棋先手，请落子',
    data: { board: initBoard() }, moves: 0,
  }),
  view(s) {
    const board = s.data.board as number[][];
    const me = s.turn === 0 ? 1 : 2;
    const lastFlips = new Set((s.data.lastFlips as [number, number][] | undefined)?.map(([r, c]) => cellId(r, c)) ?? []);
    const lastPlaced = (s.data.lastPlaced as [number, number] | undefined)?.join(',');
    const nodes = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const p = board[r][c];
      const legal = !p && !!flips(board, r, c, me) && s.status === 'playing';
      const id = cellId(r, c);
      nodes.push({
        id, x: OX + c * CELL, y: OY + r * CELL,
        ...(p
          ? { r: 21, sprite: stone(p), ...(id === lastPlaced ? { active: 'last' as const } : { ...(lastFlips.has(id) ? { active: 'flipped' as const } : {}) }) }
          : { shape: 'circle' as const, r: 5, fill: legal ? '#8fd6a6' : '#5a8f6a', stroke: 'transparent', opacity: legal ? 0.9 : 0.35 }),
        clickable: legal,
      });
    }
    return {
      width: OX * 2 + (N - 1) * CELL, height: OY * 2 + (N - 1) * CELL,
      lines: gridLines(N, N, CELL, OX, OY, '#9fb59f'), nodes,
    };
  },
  click(s, id) {
    if (s.status !== 'playing') return s;
    const [r, c] = parseCell(id);
    const data = clone(s.data);
    const board = data.board as number[][];
    const p = s.turn === 0 ? 1 : 2;
    const fl = flips(board, r, c, p);
    if (!fl) return s;
    board[r][c] = p;
    for (const [fr, fc] of fl) board[fr][fc] = p;
    // 记录本次落子与被翻的棋子，用于界面高亮；只翻对方棋子，不翻己方
    data.lastPlaced = [r, c];
    data.lastFlips = fl;
    let turn: 0 | 1 = s.turn === 0 ? 1 : 0;
    let message = `${p === 1 ? '黑' : '白'}棋落子，翻转 ${fl.length} 枚`;
    // 对方无子可下则跳过；若双方都不能下则终局数子
    if (!hasMove(board, turn === 0 ? 1 : 2)) {
      if (!hasMove(board, p)) {
        let black = 0, white = 0;
        for (const row of board) for (const v of row) { if (v === 1) black++; else if (v === 2) white++; }
        const status = black === white ? 'draw' : black > white ? 'win0' : 'win1';
        return { ...s, data, status, turn, moves: s.moves + 1, message: `终局：黑 ${black} : 白 ${white}，${status === 'draw' ? '平局' : status === 'win0' ? '黑棋胜' : '白棋胜'}` };
      }
      turn = s.turn;
      message += '，对方无子可下，跳过';
    }
    return { ...s, data, turn, message, moves: s.moves + 1 };
  },
};
