import type { Game, GameState, Player, ViewNode } from '../types';
import { cellId, clone, parseCell } from './common';

const ROWS = 7, COLS = 9, CELL = 52, OX = 12, OY = 12;
const RANK: Record<string, number> = { 象: 8, 狮: 7, 虎: 6, 豹: 5, 狼: 4, 狗: 3, 猫: 2, 鼠: 1 };
const TOP = ['鼠', '猫', '狗', '狼', null, '豹', '虎', '狮', '象'];
const BOTTOM = ['象', '狮', '虎', '豹', null, '狼', '狗', '猫', '鼠'];
// 红方（先手）在下方，蓝方在上方：兽穴与陷阱归属必须跟阵型一致
const DEN: Record<Player, string> = { 0: cellId(6, 4), 1: cellId(0, 4) };
const TRAPS: Record<Player, string[]> = {
  0: [cellId(6, 3), cellId(6, 5), cellId(5, 4)],
  1: [cellId(0, 3), cellId(0, 5), cellId(1, 4)],
};

const isRiver = (r: number, c: number) => r >= 2 && r <= 4 && (c === 1 || c === 2 || c === 6 || c === 7);
const isDen = (r: number, c: number) => (r === 0 || r === 6) && c === 4;
const isTrap = (r: number, c: number) =>
  [[0, 3], [0, 5], [1, 4], [6, 3], [6, 5], [5, 4]].some(([y, x]) => y === r && x === c);

type Animal = { owner: Player; kind: string; rank: number };
const ART: Record<string, string> = {
  象: 'elephant', 狮: 'lion', 虎: 'tiger', 豹: 'leopard',
  狼: 'wolf', 狗: 'dog', 猫: 'cat', 鼠: 'mouse',
};
const spriteOf = (p: Animal) => `./assets/animal-v2/${p.owner === 0 ? 'red' : 'blue'}-${ART[p.kind]}.svg`;

function initBoard() {
  const b: (Animal | null)[][] = Array.from({ length: ROWS }, () => Array<Animal | null>(COLS).fill(null));
  BOTTOM.forEach((k, c) => { if (k) b[6][c] = { owner: 0, kind: k, rank: RANK[k] }; });
  TOP.forEach((k, c) => { if (k) b[0][c] = { owner: 1, kind: k, rank: RANK[k] }; });
  return b;
}

function canCapture(b: (Animal | null)[][], from: [number, number], to: [number, number], mover: Player) {
  const me = b[from[0]][from[1]]!, foe = b[to[0]][to[1]]!;
  if (foe.owner === mover) return false;
  const [tr, tc] = to;
  if (isRiver(tr, tc) !== isRiver(from[0], from[1])) return false;
  // 站在对方陷阱里的棋子战力归零，既不能吃子
  if (TRAPS[(1 - mover) as Player].includes(cellId(from[0], from[1]))) return false;
  // 敌方棋子站在我方陷阱里，战力归零，任何棋子都能吃
  if (TRAPS[mover].includes(cellId(tr, tc))) return true;
  if (me.rank === 1 && foe.rank === 8) return true;
  return me.rank >= foe.rank;
}

function targets(b: (Animal | null)[][], r: number, c: number, mover: Player): string[] {
  const out: string[] = [];
  const tryCell = (nr: number, nc: number) => {
    if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) return;
    if (isDen(nr, nc) && DEN[mover] === cellId(nr, nc)) return;
    if (isRiver(nr, nc) && b[r][c]!.rank !== 1) return;
    const t = b[nr][nc];
    if (!t || canCapture(b, [r, c], [nr, nc], mover)) out.push(cellId(nr, nc));
  };
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => tryCell(r + dr, c + dc));

  const piece = b[r][c]!;
  if (piece.rank === 7 || piece.rank === 6) {
    const jumps: [number, number, number[][]][] = [
      [0, 3, [[r, c + 1], [r, c + 2]]], [0, -3, [[r, c - 1], [r, c - 2]]],
    ];
    if ([1, 2, 6, 7].includes(c)) {
      jumps.push([4, 0, [[r + 1, c], [r + 2, c], [r + 3, c]]]);
      jumps.push([-4, 0, [[r - 1, c], [r - 2, c], [r - 3, c]]]);
    }
    for (const [dr, dc, path] of jumps) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
      if (path.some(([y, x]) => b[y]?.[x])) continue;
      if (isRiver(nr, nc)) continue;
      if (isDen(nr, nc) && DEN[mover] === cellId(nr, nc)) continue;
      const t = b[nr][nc];
      if (!t || canCapture(b, [r, c], [nr, nc], mover)) out.push(cellId(nr, nc));
    }
  }
  return [...new Set(out)];
}

export const animal: Game = {
  id: 'animal', name: '斗兽棋', icon: '兽',
  desc: '八兽相克，攻入对方兽穴即胜。',
  rules: [
    '兽力：象 > 狮 > 虎 > 豹 > 狼 > 狗 > 猫 > 鼠；同级可互吃。',
    '唯一例外：鼠能吃象，象永远吃不了鼠。',
    '每次横或竖走一格，不能斜走，不能进入自己的兽穴。',
    '只有鼠能下河；水陆之间互不相吃，水中的鼠只能被鼠吃。',
    '狮、虎可直线跳过河（路径有水鼠则被挡住），落地即可吃子。',
    '敌方棋子踩到我方陷阱时战力归零，我方任何棋子都能吃它；踩入对方陷阱的棋子也不能吃子。',
    '攻入对方兽穴，或吃光对方全部棋子即获胜。',
  ],
  init: () => ({ turn: 0, status: 'playing', message: '红方（下方）先手', data: { board: initBoard(), selected: null, last: null }, moves: 0 }),
  view(s) {
    const b = s.data.board as (Animal | null)[][];
    const sel: string | null = s.data.selected;
    const legal = sel ? targets(b, ...(parseCell(sel) as [number, number]), s.turn) : [];
    const nodes: ViewNode[] = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const p = b[r][c];
      const cell = cellId(r, c);
      let fill = (r + c) % 2 ? '#fbf4e2' : '#f6ecd3';
      if (isRiver(r, c)) fill = '#cfe3f5';
      if (isDen(r, c)) fill = '#f3c98a';
      else if (isTrap(r, c)) fill = '#fae0bd';
      const mark = isDen(r, c) ? '穴' : isTrap(r, c) ? '陷' : '';
      nodes.push({
        id: cell, x: OX + c * CELL + CELL / 2, y: OY + r * CELL + CELL / 2,
        shape: 'rect' as const, w: CELL - 2, h: CELL - 2,
        fill, stroke: '#ded4bd', clickable: s.status === 'playing',
        active: legal.includes(cell) ? 'target' : sel === cell ? 'selected' : s.data.last === cell ? 'last' : undefined,
      });
      if (p) nodes.push({
        id: cell, x: OX + c * CELL + CELL / 2, y: OY + r * CELL + CELL / 2 - 2,
        r: 19, sprite: spriteOf(p),
        clickable: s.status === 'playing',
        active: legal.includes(cell) ? 'target' : sel === cell ? 'selected' : undefined,
      });
      else if (mark) nodes.push({
        id: cell, x: OX + c * CELL + CELL / 2, y: OY + r * CELL + CELL / 2,
        label: mark, labelColor: isDen(r, c) ? '#8a5a19' : '#a9824d', clickable: s.status === 'playing',
      });
    }
    return { width: OX * 2 + COLS * CELL, height: OY * 2 + ROWS * CELL, nodes };
  },
  click(s, id) {
    const data = clone(s.data);
    const b = data.board as (Animal | null)[][];
    const [r, c] = parseCell(id);
    const clicked = b[r][c];
    if (!data.selected && (!clicked || clicked.owner !== s.turn)) return { ...s, message: '请先点选自己的棋子' };
    if (clicked?.owner === s.turn) {
      data.selected = data.selected === id ? null : id;
      return { ...s, data, message: data.selected ? '已选中，点高亮格移动' : '已取消选择' };
    }
    const [fr, fc] = parseCell(data.selected);
    if (!targets(b, fr, fc, s.turn).includes(id)) return { ...s, message: '这步棋不合法' };
    const piece = b[fr][fc]!;
    const captured = b[r][c];
    b[r][c] = piece; b[fr][fc] = null;
    data.selected = null; data.last = id;
    const turn: Player = s.turn === 0 ? 1 : 0;
    if (DEN[turn] === cellId(r, c)) return { ...s, data, status: s.turn === 0 ? 'win0' : 'win1', message: '攻入对方兽穴，获胜！', moves: s.moves + 1 };
    const remain = b.flat().filter(p => p && p.owner === turn).length;
    if (remain === 0) return { ...s, data, status: s.turn === 0 ? 'win0' : 'win1', message: '对方棋子已全部被吃，获胜！', moves: s.moves + 1 };
    return { ...s, data, turn, moves: s.moves + 1, message: captured ? `吃掉对方的${captured.kind}！` : '轮到对方走棋' };
  },
};
