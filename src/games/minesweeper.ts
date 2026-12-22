import type { Game, GameState } from '../types';
import { cellId, clone, gridLines, parseCell } from './common';

const N = 9, MINES = 10, CELL = 44, OX = 24, OY = 24;
const NUM_COLOR = ['transparent', '#2f6df6', '#1a9c4a', '#e0453a', '#7a3fd0', '#c9761a', '#0f9aa6', '#33383f', '#8a8f98'];

type Cell = { mine: boolean; adj: number; open: boolean; flag: boolean };

const blankBoard = (): Cell[][] =>
  Array.from({ length: N }, () => Array.from({ length: N }, () => ({ mine: false, adj: 0, open: false, flag: false })));

/** 首次点击时布雷：避开点击格及其周围八格，保证第一步必安全且能展开一片。 */
function layMines(board: Cell[][], sr: number, sc: number) {
  const safe = new Set<string>();
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const r = sr + dr, c = sc + dc;
    if (r >= 0 && r < N && c >= 0 && c < N) safe.add(`${r},${c}`);
  }
  const pool: [number, number][] = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (!safe.has(`${r},${c}`)) pool.push([r, c]);
  }
  // Fisher-Yates 洗牌，取前 MINES 个
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  for (const [r, c] of pool.slice(0, MINES)) board[r][c].mine = true;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (board[r][c].mine) continue;
    let n = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < N && cc >= 0 && cc < N && board[rr][cc].mine) n++;
    }
    board[r][c].adj = n;
  }
}

function flood(board: Cell[][], r: number, c: number) {
  const stack: [number, number][] = [[r, c]];
  while (stack.length) {
    const [y, x] = stack.pop()!;
    const cell = board[y][x];
    if (cell.open || cell.flag || cell.mine) continue;
    cell.open = true;
    if (cell.adj === 0) {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = y + dr, cc = x + dc;
        if (rr >= 0 && rr < N && cc >= 0 && cc < N && !board[rr][cc].open) stack.push([rr, cc]);
      }
    }
  }
}

function leftMines(board: Cell[][]) {
  return MINES - board.flat().filter(x => x.flag).length;
}

export const minesweeper: Game = {
  id: 'minesweeper', name: '扫雷', icon: '雷', solo: true,
  desc: '首击安全，翻开所有安全格获胜，插旗标记地雷。',
  rules: [
    '点击方格翻开；数字表示周围八格的地雷数。',
    '第一次点击绝不踩雷，地雷在首击后才随机布置。',
    '点「插旗」切换标记模式，再点方格标记/取消旗帜。',
    '翻开所有安全格即获胜；踩到地雷则失败。',
  ],
  init: () => ({
    turn: 0, status: 'playing', message: '点击任意格开始（首击安全）',
    data: { board: blankBoard(), generated: false, flagMode: false }, moves: 0,
  }),
  view(s) {
    const { board, flagMode } = s.data;
    const nodes = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const cell = board[r][c];
      const x = OX + c * CELL, y = OY + r * CELL;
      const id = cellId(r, c);
      if (cell.open) {
        nodes.push({
          id, x, y, shape: 'rect' as const, w: CELL - 3, h: CELL - 3,
          fill: cell.mine ? '#e0503f' : '#f0f1f3', stroke: '#c7ccd4',
          label: cell.mine ? '✱' : (cell.adj ? String(cell.adj) : ''),
          labelColor: cell.mine ? '#fff' : NUM_COLOR[cell.adj],
          clickable: false,
        });
      } else {
        nodes.push({
          id, x, y, shape: 'rect' as const, w: CELL - 3, h: CELL - 3,
          fill: flagMode ? '#e8eef7' : '#d7e0ec', stroke: '#aab7c9',
          label: cell.flag ? '⚑' : '', labelColor: '#d23b32',
          clickable: s.status === 'playing',
        });
      }
    }
    return {
      width: OX * 2 + (N - 1) * CELL, height: OY * 2 + (N - 1) * CELL,
      lines: gridLines(N, N, CELL, OX, OY, '#b9c3d1'), nodes,
    };
  },
  click(s, id) {
    if (s.status !== 'playing') return s;
    const [r, c] = parseCell(id);
    if (r < 0 || r >= N || c < 0 || c >= N) return s;
    const data = clone(s.data);
    const board = data.board as Cell[][];
    const cell = board[r][c];
    if (cell.open) return s;

    // 插旗模式
    if (data.flagMode) {
      cell.flag = !cell.flag;
      return { ...s, data, moves: s.moves + 1, message: `已${cell.flag ? '插旗' : '取消旗帜'}，剩余 ${leftMines(board)} 枚` };
    }

    // 首击布雷
    if (!data.generated) {
      layMines(board, r, c);
      data.generated = true;
    }
    if (cell.mine) {
      for (const row of board) for (const x of row) if (x.mine) x.open = true;
      return { ...s, data, status: 'win1', moves: s.moves + 1, message: '踩到地雷了！点「重新开始」再试一次' };
    }
    flood(board, r, c);
    const remain = board.flat().filter(x => !x.mine && !x.open).length;
    if (remain === 0) {
      for (const row of board) for (const x of row) if (x.mine) x.flag = true;
      return { ...s, data, status: 'win0', moves: s.moves + 1, message: '扫雷成功，全部安全格已翻开！' };
    }
    return { ...s, data, moves: s.moves + 1, message: `已翻开，还剩 ${remain} 格，地雷约 ${leftMines(board)} 枚` };
  },
  actions(s) {
    return [{ id: 'flag', label: s.data.flagMode ? '✅ 插旗模式（点此切回翻开）' : '⚑ 插旗模式' }];
  },
  action(s, id) {
    if (id !== 'flag') return s;
    const data = clone(s.data);
    data.flagMode = !data.flagMode;
    return { ...s, data, message: data.flagMode ? '插旗模式：点击方格标记地雷' : '翻开模式：点击方格翻开' };
  },
};
