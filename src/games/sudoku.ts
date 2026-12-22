import type { Game, GameState } from '../types';
import { cellId, clone, gridLines, parseCell } from './common';

const N = 9, CELL = 44, OX = 24, OY = 24;

// 经典数独题目（0 为空格），唯一解
const PUZZLE = [
  [5, 3, 0, 0, 7, 0, 0, 0, 0],
  [6, 0, 0, 1, 9, 5, 0, 0, 0],
  [0, 9, 8, 0, 0, 0, 0, 6, 0],
  [8, 0, 0, 0, 6, 0, 0, 0, 3],
  [4, 0, 0, 8, 0, 3, 0, 0, 1],
  [7, 0, 0, 0, 2, 0, 0, 0, 6],
  [0, 6, 0, 0, 0, 0, 2, 8, 0],
  [0, 0, 0, 4, 1, 9, 0, 0, 5],
  [0, 0, 0, 0, 8, 0, 0, 7, 9],
];

const given = PUZZLE.map(row => row.map(v => v !== 0));

/** 找出所有冲突格（行/列/宫有重复数字）。 */
function conflicts(board: number[][]) {
  const bad = new Set<string>();
  const check = (cells: [number, number][]) => {
    const seen = new Map<number, string>();
    for (const [r, c] of cells) {
      const v = board[r][c];
      if (!v) continue;
      const key = cellId(r, c);
      if (seen.has(v)) { bad.add(key); bad.add(seen.get(v)!); }
      else seen.set(v, key);
    }
  };
  for (let r = 0; r < N; r++) check(Array.from({ length: N }, (_, c) => [r, c] as [number, number]));
  for (let c = 0; c < N; c++) check(Array.from({ length: N }, (_, r) => [r, c] as [number, number]));
  for (let br = 0; br < N; br += 3) for (let bc = 0; bc < N; bc += 3) {
    const cells: [number, number][] = [];
    for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) cells.push([br + dr, bc + dc]);
    check(cells);
  }
  return [...bad];
}

export const sudoku: Game = {
  id: 'sudoku', name: '数独', icon: '数', solo: true,
  desc: '每行、每列、每宫填入 1-9 且不重复。',
  rules: [
    '点击空白格选中，再点底部数字键填入。',
    '每行、每列、每个 3×3 宫内 1-9 不能重复。',
    '冲突的格子会标红，可点「清除」重填。',
    '全部填对且无冲突即完成。',
  ],
  init: () => {
    const board = clone(PUZZLE);
    return {
      turn: 0, status: 'playing', message: '点一个空格开始填数',
      data: { board, selected: null, wrong: conflicts(board) }, moves: 0,
    };
  },
  view(s) {
    const { board, wrong } = s.data;
    const bad = new Set<string>(wrong);
    const selected = s.data.selected as string | null;
    const lines = gridLines(N, N, CELL, OX, OY, '#d7dce4');
    for (let i = 0; i < N; i++) {
      if (i % 3 === 0) {
        lines.push({ x1: OX + i * CELL, y1: OY, x2: OX + i * CELL, y2: OY + (N - 1) * CELL, color: '#7b8494', width: 2 });
        lines.push({ x1: OX, y1: OY + i * CELL, x2: OX + (N - 1) * CELL, y2: OY + i * CELL, color: '#7b8494', width: 2 });
      }
    }
    const nodes = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const id = cellId(r, c);
      const v = board[r][c];
      const fixed = given[r][c];
      const isBad = bad.has(id);
      const isSel = selected === id;
      nodes.push({
        id, x: OX + c * CELL, y: OY + r * CELL, shape: 'rect' as const,
        w: CELL - 2, h: CELL - 2,
        fill: isBad ? '#fde4e1' : isSel ? '#dbe9ff' : fixed ? '#eceff3' : '#ffffff',
        stroke: isSel ? '#2f6df6' : '#c9d0db',
        label: v ? String(v) : '', labelColor: isBad ? '#d23b32' : fixed ? '#232830' : '#2f6df6',
        active: isSel ? ('selected' as const) : undefined,
        clickable: !fixed && s.status === 'playing',
      });
    }
    return {
      width: OX * 2 + (N - 1) * CELL, height: OY * 2 + (N - 1) * CELL,
      lines, nodes,
    };
  },
  click(s, id) {
    if (s.status !== 'playing') return s;
    const [r, c] = parseCell(id);
    if (r < 0 || r >= N || c < 0 || c >= N || given[r][c]) return s;
    const data = clone(s.data);
    data.selected = id;
    return { ...s, data, message: `已选中第 ${r + 1} 行 ${c + 1} 列，点数字填入` };
  },
  actions(s) {
    if (!s.data.selected || s.status !== 'playing') return [];
    return [
      ...Array.from({ length: 9 }, (_, i) => ({ id: `n${i + 1}`, label: String(i + 1) })),
      { id: 'clear', label: '清除' },
    ];
  },
  action(s, id) {
    if (s.status !== 'playing' || !s.data.selected) return s;
    const [r, c] = parseCell(s.data.selected);
    if (given[r][c]) return s;
    const data = clone(s.data);
    const value = id === 'clear' ? 0 : Number(id.slice(1));
    if (!Number.isInteger(value) || value < 0 || value > 9) return s;
    data.board[r][c] = value;
    data.wrong = conflicts(data.board);
    const full = data.board.flat().every(v => v !== 0);
    if (full && data.wrong.length === 0) {
      return { ...s, data, status: 'win0', moves: s.moves + 1, message: '数独完成，全部正确！' };
    }
    return {
      ...s, data, moves: s.moves + 1,
      message: data.wrong.length ? `有 ${data.wrong.length / 2} 处冲突，标红显示` : `已填入 ${value || '空'}`,
    };
  },
};
