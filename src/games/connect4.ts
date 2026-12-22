import type { Game, GameState } from '../types';
import { clone } from './common';

const COLS = 7, ROWS = 6, CELL = 56, OX = 34, OY = 26;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

const empty = () => Array.from({ length: ROWS }, () => Array<number>(COLS).fill(0));
const cellId = (col: number) => `c${col}`;
const piece = (p: number) => `./assets/connect4/${p === 1 ? 'red' : 'yellow'}.svg`;

/** 从最近落子处检查是否连成四子。 */
function connectFour(board: number[][], r: number, c: number, p: number) {
  return DIRS.some(([dr, dc]) => {
    let n = 1;
    for (let s = 1; s < 4; s++) {
      const rr = r + dr * s, cc = c + dc * s;
      if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS || board[rr][cc] !== p) break;
      n++;
    }
    for (let s = 1; s < 4; s++) {
      const rr = r - dr * s, cc = c - dc * s;
      if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS || board[rr][cc] !== p) break;
      n++;
    }
    return n >= 4;
  });
}

function landingRow(board: number[][], c: number): number {
  for (let r = ROWS - 1; r >= 0; r--) if (!board[r][c]) return r;
  return -1;
}

export const connect4: Game = {
  id: 'connect4', name: '四子棋', icon: '四',
  desc: '把棋子投进列中，横、竖、斜连成四子者获胜。',
  rules: [
    '红棋先手，双方轮流选一列投子。',
    '棋子受重力影响，落在该列最下方的空位。',
    '横、竖、斜任意方向先连成四子者获胜。',
    '棋盘投满仍未连四则为平局。',
  ],
  init: () => ({
    turn: 0, status: 'playing', message: '红棋先手，点击列投子',
    data: { board: empty(), last: null }, moves: 0,
  }),
  view(s) {
    const board = s.data.board as number[][];
    const { last } = s.data;
    const nodes = [];
    // 棋盘上的棋子（不可点击，仅供显示）
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const p = board[r][c];
      if (!p) continue;
      nodes.push({
        id: `p${r},${c}`, x: OX + c * CELL, y: OY + r * CELL, r: 22,
        sprite: piece(p),
        active: last?.[0] === r && last?.[1] === c ? ('last' as const) : undefined,
      });
    }
    // 每列顶部的投递按钮（可点击）
    for (let c = 0; c < COLS; c++) {
      const full = landingRow(board, c) < 0;
      nodes.push({
        id: cellId(c), x: OX + c * CELL, y: 8, r: 12, shape: 'rect' as const,
        w: 42, h: 18, fill: full ? '#cfd5df' : (s.turn === 0 ? '#e8503f' : '#e8bf34'),
        label: full ? '满' : '▼', labelColor: '#ffffff',
        clickable: !full && s.status === 'playing',
      });
    }
    return {
      width: OX * 2 + (COLS - 1) * CELL, height: OY + ROWS * CELL + 6,
      nodes,
    };
  },
  click(s, id) {
    if (s.status !== 'playing' || !id.startsWith('c')) return s;
    const c = Number(id.slice(1));
    if (!Number.isInteger(c) || c < 0 || c >= COLS) return s;
    const data = clone(s.data);
    const board = data.board as number[][];
    const r = landingRow(board, c);
    if (r < 0) return s;
    const p = s.turn === 0 ? 1 : 2;
    board[r][c] = p;
    data.last = [r, c];
    const next: GameState = { ...s, data, turn: s.turn === 0 ? 1 : 0, moves: s.moves + 1, message: '' };
    if (connectFour(board, r, c, p)) {
      return { ...next, status: p === 1 ? 'win0' : 'win1', message: p === 1 ? '红棋连成四子，红棋胜！' : '黄棋连成四子，黄棋胜！' };
    }
    if (board.every(row => row.every(Boolean))) return { ...next, status: 'draw', message: '棋盘已满，平局' };
    next.message = next.turn === 0 ? '红棋投子' : '黄棋投子';
    return next;
  },
};
