import type { Game, GameState } from '../types';
import { cellId, clone, gridLines, parseCell } from './common';

const N = 15, CELL = 32, OX = 18, OY = 18;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

const empty = () => Array.from({ length: N }, () => Array<number>(N).fill(0));
const stone = (p: number) => `./assets/connect6/${p === 1 ? 'black' : 'white'}.svg`;

/** 连成的最大长度（检查六个方向，以 (r,c) 为中心）。 */
function runLength(board: number[][], r: number, c: number, p: number) {
  let best = 0;
  for (const [dr, dc] of DIRS) {
    let n = 1;
    for (let s = 1; s < N; s++) { const rr = r + dr * s, cc = c + dc * s; if (rr < 0 || rr >= N || cc < 0 || cc >= N || board[rr][cc] !== p) break; n++; }
    for (let s = 1; s < N; s++) { const rr = r - dr * s, cc = c - dc * s; if (rr < 0 || rr >= N || cc < 0 || cc >= N || board[rr][cc] !== p) break; n++; }
    if (n > best) best = n;
  }
  return best;
}

export const connect6: Game = {
  id: 'connect6', name: '六子棋', icon: '六',
  desc: '黑先一子，此后每手落两子，先连成六子者获胜。',
  rules: [
    '黑棋先落一子，之后双方每手连续落两子。',
    '横、竖、斜任意方向先连成恰好六子者获胜。',
    '长连（超过六子）不算胜，黑棋禁长连。',
    '棋盘落满仍未连六则为平局。',
  ],
  init: () => ({
    turn: 0, status: 'playing', message: '黑棋先手，落第一子',
    data: { board: empty(), pending: null, firstMove: true, last: null }, moves: 0,
  }),
  view(s) {
    const { board, pending, last } = s.data;
    const nodes = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const p = board[r][c];
      const isPending = pending?.[0] === r && pending?.[1] === c;
      nodes.push({
        id: cellId(r, c), x: OX + c * CELL, y: OY + r * CELL,
        ...(p
          ? { r: 14, sprite: stone(p) }
          : { shape: 'circle' as const, r: 4, fill: '#c9ced8', stroke: 'transparent' }),
        clickable: !p && s.status === 'playing',
        // 等待第二子时，把第一子标为选中，其余空点为「目标」，方便 AI 枚举与玩家识别
        active: isPending ? ('selected' as const)
          : pending && !p ? ('target' as const)
          : last?.[0] === r && last?.[1] === c ? ('last' as const) : undefined,
      });
    }
    return {
      width: OX * 2 + (N - 1) * CELL, height: OY * 2 + (N - 1) * CELL,
      lines: gridLines(N, N, CELL, OX, OY, '#cfd5df'), nodes,
    };
  },
  click(s, id) {
    if (s.status !== 'playing') return s;
    const [r, c] = parseCell(id);
    if (r < 0 || r >= N || c < 0 || c >= N) return s;
    const data = clone(s.data);
    const board = data.board as number[][];
    const p = s.turn === 0 ? 1 : 2;
    if (board[r][c]) return s;
    board[r][c] = p;
    data.last = [r, c];

    const checkWin = (rr: number, cc: number) => {
      const run = runLength(board, rr, cc, p);
      if (run >= 6) {
        if (p === 2 || run === 6) {
          return { status: (p === 1 ? 'win0' : 'win1') as GameState['status'], message: `${p === 1 ? '黑' : '白'}棋连成六子，${p === 1 ? '黑' : '白'}棋胜！` };
        }
      }
      if (run > 6 && p === 1) return { status: 'win1' as GameState['status'], message: '黑棋长连，判负！' };
      return null;
    };

    // 落子后立即判定胜负（无论本手第几子）
    const win = checkWin(r, c);
    if (win) {
      data.pending = null;
      data.firstMove = false;
      return { ...s, data, ...win, turn: s.turn === 0 ? 1 : 0, moves: s.moves + 1 };
    }
    const full = board.every(row => row.every(Boolean));

    // 黑棋首手只落一子
    if (data.firstMove) {
      data.firstMove = false;
      return {
        ...s, data,
        status: full ? 'draw' : 'playing',
        message: full ? '棋盘已满，平局' : '白棋落子（本手两子）',
        turn: s.turn === 0 ? 1 : 0, moves: s.moves + 1,
      };
    }

    // 一手两子：第一子进入 pending，第二子落定后换手
    if (!data.pending) {
      data.pending = [r, c];
      return { ...s, data, message: `${p === 1 ? '黑' : '白'}棋第一子已落，请落第二子`, moves: s.moves };
    }
    data.pending = null;
    return {
      ...s, data,
      status: full ? 'draw' : 'playing',
      message: full ? '棋盘已满，平局' : (s.turn === 0 ? '白' : '黑') + '棋落子（本手两子）',
      turn: s.turn === 0 ? 1 : 0, moves: s.moves + 1,
    };
  },
};
