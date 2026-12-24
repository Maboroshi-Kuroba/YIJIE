import type { Game, GameState, Player, ViewNode } from '../types';
import { cellId, clone, parseCell } from './common';

type Kind = 'K' | 'A' | 'B' | 'N' | 'R' | 'C' | 'P';
type Piece = { owner: Player; kind: Kind };
const CELL = 48, OX = 18, OY = 18;
const BACK: Kind[] = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];
const LABEL: Record<Player, Record<Kind, string>> = {
  0: { K: '帅', A: '仕', B: '相', N: '马', R: '车', C: '炮', P: '兵' },
  1: { K: '将', A: '士', B: '象', N: '马', R: '车', C: '炮', P: '卒' },
};
const spriteOf = (p: Piece) => `./assets/xiangqi-v2/${p.owner === 0 ? 'red' : 'black'}-${p.kind}.svg`;
const inBoard = (r: number, c: number) => r >= 0 && r < 10 && c >= 0 && c < 9;
const inPalace = (r: number, c: number, p: Player) => c >= 3 && c <= 5 && (p === 0 ? r >= 7 : r <= 2);
const ownSide = (r: number, p: Player) => p === 0 ? r >= 5 : r <= 4;

function initBoard() {
  const b: (Piece | null)[][] = Array.from({ length: 10 }, () => Array<Piece | null>(9).fill(null));
  for (let c = 0; c < 9; c++) {
    b[0][c] = { owner: 1, kind: BACK[c] };
    b[9][c] = { owner: 0, kind: BACK[c] };
  }
  [1, 7].forEach(c => {
    b[2][c] = { owner: 1, kind: 'C' };
    b[7][c] = { owner: 0, kind: 'C' };
  });
  [0, 2, 4, 6, 8].forEach(c => {
    b[3][c] = { owner: 1, kind: 'P' };
    b[6][c] = { owner: 0, kind: 'P' };
  });
  return b;
}

function pseudo(b: (Piece | null)[][], r: number, c: number): string[] {
  const p = b[r][c]!;
  const out: string[] = [];
  const add = (y: number, x: number) => {
    if (!inBoard(y, x)) return;
    const t = b[y][x];
    if (!t || t.owner !== p.owner) out.push(cellId(y, x));
  };
  const slide = (dr: number, dc: number, cannon = false) => {
    let y = r + dr, x = c + dc, screen = false;
    while (inBoard(y, x)) {
      const t = b[y][x];
      if (cannon) {
        if (!screen) { if (t) screen = true; else out.push(cellId(y, x)); }
        else if (t) { if (t.owner !== p.owner) out.push(cellId(y, x)); break; }
      } else {
        if (!t) out.push(cellId(y, x));
        else { if (t.owner !== p.owner) out.push(cellId(y, x)); break; }
      }
      y += dr; x += dc;
    }
  };
  switch (p.kind) {
    case 'K': {
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dy, dx]) => {
        const y = r + dy, x = c + dx;
        if (inPalace(y, x, p.owner)) add(y, x);
      });
      for (let y = 0; y < 10; y++) {
        if (y === r) continue;
        if (b[y][c]?.kind === 'K' && b[y][c]!.owner !== p.owner) {
          let clear = true;
          for (let k = Math.min(y, r) + 1; k < Math.max(y, r); k++) if (b[k][c]) { clear = false; break; }
          if (clear) out.push(cellId(y, c));
        }
      }
      break;
    }
    case 'A':
      [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([dy, dx]) => {
        const y = r + dy, x = c + dx;
        if (inPalace(y, x, p.owner)) add(y, x);
      });
      break;
    case 'B':
      [[2, 2], [2, -2], [-2, 2], [-2, -2]].forEach(([dy, dx]) => {
        const y = r + dy, x = c + dx;
        const my = r + dy / 2, mx = c + dx / 2;
        if (inBoard(my, mx) && ownSide(y, p.owner) && !b[my][mx]) add(y, x);
      });
      break;
    case 'N':
      [[2, 1, 1, 0], [2, -1, 1, 0], [-2, 1, -1, 0], [-2, -1, -1, 0],
       [1, 2, 0, 1], [-1, 2, 0, 1], [1, -2, 0, -1], [-1, -2, 0, -1]].forEach(([dy, dx, ly, lx]) => {
        if (!b[r + ly]?.[c + lx]) add(r + dy, c + dx);
      });
      break;
    case 'R':
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dy, dx]) => slide(dy, dx));
      break;
    case 'C':
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dy, dx]) => slide(dy, dx, true));
      break;
    case 'P': {
      const dir = p.owner === 0 ? -1 : 1;
      add(r + dir, c);
      if (!ownSide(r, p.owner)) { add(r, c + 1); add(r, c - 1); }
      break;
    }
  }
  return [...new Set(out)];
}

function attacks(b: (Piece | null)[][], r: number, c: number, by: Player) {
  const target = cellId(r, c);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) {
    if (b[y][x]?.owner === by && pseudo(b, y, x).includes(target)) return true;
  }
  return false;
}

function kingPos(b: (Piece | null)[][], p: Player): [number, number] {
  for (let r = 0; r < 10; r++) for (let c = 0; c < 9; c++) if (b[r][c]?.kind === 'K' && b[r][c]!.owner === p) return [r, c];
  return [-1, -1];
}

function legal(b: (Piece | null)[][], r: number, c: number) {
  const me = b[r][c]!.owner;
  return pseudo(b, r, c).filter(id => {
    const [tr, tc] = parseCell(id);
    const t = clone(b);
    t[tr][tc] = t[r][c]; t[r][c] = null;
    const [kr, kc] = kingPos(t, me);
    return !attacks(t, kr, kc, 1 - me as Player);
  });
}

function anyLegal(b: (Piece | null)[][], p: Player) {
  for (let r = 0; r < 10; r++) for (let c = 0; c < 9; c++) if (b[r][c]?.owner === p && legal(b, r, c).length) return true;
  return false;
}

function grid() {
  const lines = [];
  for (let r = 0; r < 10; r++) lines.push({ x1: OX, y1: OY + r * CELL, x2: OX + 8 * CELL, y2: OY + r * CELL });
  for (let c = 0; c < 9; c++) {
    if (c === 0 || c === 8) lines.push({ x1: OX + c * CELL, y1: OY, x2: OX + c * CELL, y2: OY + 9 * CELL });
    else {
      lines.push({ x1: OX + c * CELL, y1: OY, x2: OX + c * CELL, y2: OY + 4 * CELL });
      lines.push({ x1: OX + c * CELL, y1: OY + 5 * CELL, x2: OX + c * CELL, y2: OY + 9 * CELL });
    }
  }
  return lines;
}

export const xiangqi: Game = {
  id: 'xiangqi', name: '中国象棋', icon: '象',
  desc: '九路十行，将死对方将帅即胜。',
  rules: [
    '红棋先走。帅/将只能在九宫内直走一格，且不能同列直接照面。',
    '仕/士斜走一格且不出九宫；相/象斜走两格，不能塞象眼、不能过河。',
    '马走日字，被蹩马腿时不能走；车走直线；炮吃子必须隔一个炮架。',
    '兵/卒未过河只能向前，过河后可横走，永不后退。',
    '无合法着法即负；本版本含将帅照面判定。',
  ],
  init: () => ({ turn: 0, status: 'playing', message: '红棋先手', data: { board: initBoard(), selected: null, last: null }, moves: 0 }),
  view(s) {
    const b = s.data.board as (Piece | null)[][];
    const sel: string | null = s.data.selected;
    const legalIds = sel ? legal(b, ...(parseCell(sel) as [number, number])) : [];
    const nodes: ViewNode[] = [];
    for (let r = 0; r < 10; r++) for (let c = 0; c < 9; c++) {
      const id = cellId(r, c), p = b[r][c];
      nodes.push({
        id, x: OX + c * CELL, y: OY + r * CELL,
        shape: 'circle' as const,
        r: r === 4 && c === 4 ? 0 : 3,
        fill: r === 4 && c === 4 ? 'transparent' : '#c9ced8',
        stroke: 'transparent',
        label: r === 4 && c === 4 ? '楚河　　汉界' : undefined,
        labelColor: '#a08b62', clickable: s.status === 'playing',
      });
      if (p) nodes.push({
        id, x: OX + c * CELL, y: OY + r * CELL, r: 19,
        sprite: spriteOf(p),
        clickable: s.status === 'playing', active: sel === id ? 'selected' : s.data.last === id ? 'last' : undefined,
      });
    }
    // 合法落点叠加一层大号透明标记：既有明显的高亮圈，也提供足够大的点击热区
    for (const id of legalIds) {
      const [lr, lc] = parseCell(id);
      nodes.push({
        id, x: OX + lc * CELL, y: OY + lr * CELL,
        shape: 'circle' as const, r: 21,
        fill: 'transparent', stroke: 'transparent',
        clickable: s.status === 'playing', active: 'target',
      });
    }
    return {
      width: OX * 2 + 8 * CELL, height: OY * 2 + 9 * CELL,
      lines: grid().map(l => ({ ...l, color: '#c7b99b', width: 1 })), nodes,
    };
  },
  click(s, id) {
    const data = clone(s.data);
    const b = data.board as (Piece | null)[][];
    const [r, c] = parseCell(id);
    const clicked = b[r][c];
    if (!data.selected && (!clicked || clicked.owner !== s.turn)) return { ...s, message: '请先点选自己的棋子' };
    if (clicked?.owner === s.turn) {
      data.selected = data.selected === id ? null : id;
      return { ...s, data, message: data.selected ? '已选中，点高亮格落子' : '已取消选择' };
    }
    const [fr, fc] = parseCell(data.selected);
    if (!legal(b, fr, fc).includes(id)) return { ...s, message: '这步棋不合法' };
    const captured = b[r][c];
    b[r][c] = b[fr][fc]; b[fr][fc] = null;
    data.selected = null; data.last = id;
    const next: Player = s.turn === 0 ? 1 : 0;
    const [kr, kc] = kingPos(b, next);
    const checked = attacks(b, kr, kc, s.turn);
    const nextState: GameState = { ...s, data, turn: next, moves: s.moves + 1, message: checked ? '将军！' : captured ? `吃掉${LABEL[captured.owner][captured.kind]}` : '轮到对方走棋' };
    if (!anyLegal(b, next)) {
      // 将死 / 困毙：记下输方的将（帅），用于终局炸开碎裂动画。
      data.fallen = { id: cellId(kr, kc), sprite: spriteOf({ owner: next, kind: 'K' }) };
      return { ...nextState, status: s.turn === 0 ? 'win0' : 'win1', message: '对方无棋可走，获胜！' };
    }
    return nextState;
  },
};
