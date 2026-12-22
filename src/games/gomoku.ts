import type { Game, GameState } from '../types';
import { cellId, clone, gridLines, parseCell } from './common';

const N = 15, CELL = 34, OX = 18, OY = 18;

const empty = () => Array.from({ length: N }, () => Array<number>(N).fill(0));

function fiveInRow(b: number[][], r: number, c: number, p: number) {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  return dirs.some(([dr, dc]) => {
    let n = 1;
    for (let s = 1; s < N; s++) { const rr = r + dr * s, cc = c + dc * s; if (b[rr]?.[cc] !== p) break; n++; }
    for (let s = 1; s < N; s++) { const rr = r - dr * s, cc = c - dc * s; if (b[rr]?.[cc] !== p) break; n++; }
    return n >= 5;
  });
}

export const gomoku: Game = {
  id: 'gomoku', name: '五子棋', icon: '五',
  desc: '横、竖、斜任意方向先连成五子者获胜。',
  rules: [
    '黑棋先手，双方轮流在交叉点落子。',
    '落子后不可移动、不可撤销。',
    '横、竖、两个斜向任一方向连续五子即胜。',
    '本版本使用简化规则，未启用禁手。',
  ],
  init: () => ({ turn: 0, status: 'playing', message: '黑棋先手，请落子', data: { board: empty(), last: null }, moves: 0 }),
  view(s) {
    const { board, last } = s.data;
    const nodes = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const p = board[r][c];
      nodes.push({
        id: cellId(r, c), x: OX + c * CELL, y: OY + r * CELL,
        ...(p
          ? { r: 14, sprite: `./assets/gomoku/${p === 1 ? 'black' : 'white'}.svg` }
          : { shape: 'circle' as const, r: 4, fill: '#c9ced8', stroke: 'transparent' }),
        clickable: !p && s.status === 'playing',
        active: last?.[0] === r && last?.[1] === c ? ('last' as const) : undefined,
      });
    }
    return {
      width: OX * 2 + (N - 1) * CELL, height: OY * 2 + (N - 1) * CELL,
      lines: gridLines(N, N, CELL, OX, OY, '#cfd5df'), nodes,
    };
  },
  click(s, id) {
    const [r, c] = parseCell(id);
    const data = clone(s.data);
    if (data.board[r][c]) return s;
    const p = s.turn === 0 ? 1 : 2;
    data.board[r][c] = p;
    data.last = [r, c];
    const next: GameState = { ...s, data, turn: s.turn === 0 ? 1 : 0, moves: s.moves + 1, message: '' };
    if (fiveInRow(data.board, r, c, p)) return { ...next, status: p === 1 ? 'win0' : 'win1', message: p === 1 ? '黑棋五子连珠，黑棋胜！' : '白棋五子连珠，白棋胜！' };
    next.message = next.turn === 0 ? '黑棋落子' : '白棋落子';
    return next;
  },
};
