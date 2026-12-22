import type { Game, GameState } from '../types';
import { cellId, clone, gridLines, parseCell } from './common';

const N = 9, CELL = 44, OX = 24, OY = 24;
const KOMI = 3.5; // 9 路盘贴目
const empty = () => Array.from({ length: N }, () => Array<number>(N).fill(0));
const key = (b: number[][]) => b.map(r => r.join('')).join('/');

function group(b: number[][], r: number, c: number) {
  const color = b[r][c];
  const seen = new Set<string>([`${r},${c}`]);
  const stack: [number, number][] = [[r, c]];
  const libs = new Set<string>();
  while (stack.length) {
    const [y, x] = stack.pop()!;
    for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ny = y + dy, nx = x + dx;
      if (ny < 0 || ny >= N || nx < 0 || nx >= N) continue;
      const k = `${ny},${nx}`;
      if (b[ny][nx] === 0) libs.add(k);
      else if (b[ny][nx] === color && !seen.has(k)) { seen.add(k); stack.push([ny, nx]); }
    }
  }
  return { stones: seen, libs };
}

// 中国数子法：活着的棋子数 + 该色单独围住的空点数
function areaScore(b: number[][]) {
  let black = 0, white = KOMI;
  const visited = new Set<string>();
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const p = b[r][c];
    if (p === 1) { black++; continue; }
    if (p === 2) { white++; continue; }
    const k0 = `${r},${c}`;
    if (visited.has(k0)) continue;
    const stack: [number, number][] = [[r, c]];
    const region: string[] = [];
    const edges = new Set<number>();
    visited.add(k0);
    while (stack.length) {
      const [y, x] = stack.pop()!;
      region.push(`${y},${x}`);
      for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ny = y + dy, nx = x + dx;
        if (ny < 0 || ny >= N || nx < 0 || nx >= N) continue;
        const v = b[ny][nx];
        if (v) { edges.add(v); continue; }
        const k = `${ny},${nx}`;
        if (!visited.has(k)) { visited.add(k); stack.push([ny, nx]); }
      }
    }
    if (edges.size === 1) { if (edges.has(1)) black += region.length; else white += region.length; }
  }
  return { black, white };
}

function finishScore(s: GameState, data: any, lead: string): GameState {
  const sc = areaScore(data.board);
  const diff = Math.round((sc.black - sc.white) * 10) / 10;
  const winner = diff > 0 ? '黑胜' : '白胜';
  return {
    ...s, data,
    status: diff > 0 ? 'win0' : 'win1',
    message: `${lead}中国数子法：黑 ${sc.black} 目，白 ${sc.white} 目（含贴目 ${KOMI}）→ ${winner} ${Math.abs(diff)} 目`,
  };
}

export const weiqi: Game = {
  id: 'weiqi', name: '围棋', icon: '围',
  desc: '9 路盘，中国数子法，黑棋贴 3.5 目。',
  rules: [
    '黑先白后，轮流在 9 路交叉点落子，棋子落下后不能移动。',
    '棋子周围没有空点（气）时被提走；己方落子造成无气为自杀，禁止。',
    '不能立即提回形成上一局面（简单劫规则）。',
    '结算采用中国数子法：棋子数 + 该色单独围住的空点数；黑棋贴 3.5 目。',
    '单方「停一手」不结束对局；双方连续停一手，或点「终局数子」才结算。',
  ],
  init: () => ({ turn: 0, status: 'playing', message: '黑棋先手', data: { board: empty(), last: null, prev: null, passes: 0 }, moves: 0 }),
  view(s) {
    const { board, last } = s.data;
    const nodes = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const p = board[r][c];
      const star = (r === 2 || r === 6) && (c === 2 || c === 6);
      nodes.push({
        id: cellId(r, c), x: OX + c * CELL, y: OY + r * CELL,
        ...(p
          ? { r: 18, sprite: `./assets/weiqi/${p === 1 ? 'black' : 'white'}.svg` }
          : { shape: 'circle' as const, r: 3, fill: star ? '#8b93a1' : '#d7dce4', stroke: 'transparent' }),
        clickable: !p && s.status === 'playing',
        active: last?.[0] === r && last?.[1] === c ? ('last' as const) : undefined,
      });
    }
    return { width: OX * 2 + (N - 1) * CELL, height: OY * 2 + (N - 1) * CELL, lines: gridLines(N, N, CELL, OX, OY, '#b9c0cc'), nodes };
  },
  click(s, id) {
    const [r, c] = parseCell(id);
    const data = clone(s.data);
    if (data.board[r][c]) return s;
    const me = s.turn === 0 ? 1 : 2, foe = me === 1 ? 2 : 1;
    data.board[r][c] = me;
    let captured = 0;
    for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ny = r + dy, nx = c + dx;
      if (ny < 0 || ny >= N || nx < 0 || nx >= N || data.board[ny][nx] !== foe) continue;
      const g = group(data.board, ny, nx);
      if (g.libs.size === 0) { g.stones.forEach(k => { const [y, x] = k.split(',').map(Number); data.board[y][x] = 0; captured++; }); }
    }
    const mine = group(data.board, r, c);
    const h = key(data.board);
    if (mine.libs.size === 0 || h === data.prev) return s;
    data.last = [r, c];
    data.prev = key(s.data.board);
    data.passes = 0;
    return { ...s, data, turn: s.turn === 0 ? 1 : 0, moves: s.moves + 1, message: captured ? `提掉 ${captured} 子` : '继续落子' };
  },
  actions: () => [
    { id: 'pass', label: '停一手' },
    { id: 'end', label: '终局数子' },
  ],
  action(s, id) {
    const data = clone(s.data);
    if (id === 'pass') {
      const side = s.turn === 0 ? '黑' : '白';
      data.prev = null;
      data.passes++;
      if (data.passes >= 2) return finishScore(s, data, '双方连续停一手，终局。');
      return {
        ...s, data, turn: s.turn === 0 ? 1 : 0, moves: s.moves + 1,
        message: `${side}棋停一手，轮到对方；对方也停一手即终局`,
      };
    }
    return finishScore(s, data, '手动终局。');
  },
};
