import type { Game, GameState } from '../types';
import { cellId, clone, gridLines, parseCell } from './common';

const N = 4, CELL = 74, OX = 28, OY = 28;
const SOLVED = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0];

const posOf = (idx: number) => [Math.floor(idx / N), idx % N] as [number, number];
const idxOf = (r: number, c: number) => r * N + c;

/** 从复原态随机走合法步打乱，保证可解；返回棋盘与打乱步骤（被移动块的最终位置序列）。 */
function shuffle() {
  const tiles = [...SOLVED];
  let blank = 15;
  let prev = -1;
  const moves: number[] = [];
  for (let step = 0; step < 120; step++) {
    const [br, bc] = posOf(blank);
    const neighbors = [[br - 1, bc], [br + 1, bc], [br, bc - 1], [br, bc + 1]]
      .filter(([r, c]) => r >= 0 && r < N && c >= 0 && c < N)
      .map(([r, c]) => idxOf(r, c))
      .filter(i => i !== prev);
    const pick = neighbors[Math.floor(Math.random() * neighbors.length)];
    [tiles[blank], tiles[pick]] = [tiles[pick], tiles[blank]];
    moves.push(pick);            // 空位移到 pick，被移动的块来到旧 blank 位
    prev = blank;
    blank = pick;
  }
  return { tiles, moves };
}

const isSolved = (tiles: number[]) => tiles.every((v, i) => v === SOLVED[i]);

export const klotski: Game = {
  id: 'klotski', name: '华容道', icon: '华', solo: true,
  desc: '滑动方块，把 1-15 按序排好，空位留在右下。',
  rules: [
    '4×4 棋盘共 15 个数字方块和一个空位。',
    '点击与空位相邻的方块，即可把它滑入空位。',
    '将 1 到 15 按从左到右、从上到下的顺序排好即获胜。',
    '每局都由复原状态随机打乱，保证一定有解。',
  ],
  init: () => {
    const { tiles, moves } = shuffle();
    return {
      turn: 0, status: 'playing', message: '点击空位旁的数字块滑动',
      data: { tiles, last: null, scramble: moves }, moves: 0,
    };
  },
  view(s) {
    const tiles = s.data.tiles as number[];
    const nodes = [];
    for (let i = 0; i < tiles.length; i++) {
      const [r, c] = posOf(i);
      const v = tiles[i];
      if (!v) continue;                 // 空位不画节点
      const [br, bc] = posOf(tiles.indexOf(0));
      const adjacent = Math.abs(br - r) + Math.abs(bc - c) === 1;
      nodes.push({
        id: cellId(r, c), x: OX + c * CELL, y: OY + r * CELL,
        shape: 'rect' as const, w: CELL - 4, h: CELL - 4,
        fill: s.data.last === i ? '#d7e6ff' : '#eef1f5', stroke: '#aab4c2',
        label: String(v), labelColor: '#2b3038',
        clickable: adjacent && s.status === 'playing',
      });
    }
    return {
      width: OX * 2 + (N - 1) * CELL, height: OY * 2 + (N - 1) * CELL,
      lines: gridLines(N, N, CELL, OX, OY, '#c2cad6'), nodes,
    };
  },
  click(s, id) {
    if (s.status !== 'playing') return s;
    const [r, c] = parseCell(id);
    if (r < 0 || r >= N || c < 0 || c >= N) return s;
    const data = clone(s.data);
    const tiles = data.tiles as number[];
    const from = idxOf(r, c);
    const blank = tiles.indexOf(0);
    const [fr, fc] = posOf(from), [br, bc] = posOf(blank);
    if (Math.abs(fr - br) + Math.abs(fc - bc) !== 1) return s;
    [tiles[from], tiles[blank]] = [tiles[blank], tiles[from]];
    data.last = blank;
    if (isSolved(tiles)) return { ...s, data, status: 'win0', moves: s.moves + 1, message: '华容道复原成功！' };
    return { ...s, data, moves: s.moves + 1, message: `${tiles[blank]} 已移动` };
  },
};
