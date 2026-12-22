import type { Game, GameState, Player } from '../types';
import { clone } from './common';

const SIZE = 14, PAD = 26;
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

const rot = (q: number, r: number): [number, number] => [-r, q + r];

function makeHoles() {
  const hex: string[] = [];
  for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) if (Math.abs(q + r) <= 4) hex.push(`${q},${r}`);
  const tris: string[][] = [];
  for (let t = 0; t < 6; t++) {
    let base: [number, number][] = [];
    for (let k = 1; k <= 4; k++) for (let r = -4; r <= -k; r++) base.push([4 + k, r]);
    for (let i = 0; i < t; i++) base = base.map(([q, r]) => rot(q, r));
    tris.push(base.map(p => p.join(',')));
  }
  return { holes: [...hex, ...tris.flat()], tris };
}

const { holes, tris } = makeHoles();
const HOME: Record<Player, Set<string>> = { 0: new Set(tris[0]), 1: new Set(tris[3]) };
const GOAL: Record<Player, string[]> = { 0: tris[3], 1: tris[0] };

const pts = new Map<string, [number, number]>();
holes.forEach(h => {
  const [q, r] = h.split(',').map(Number);
  pts.set(h, [SIZE * Math.sqrt(3) * (q + r / 2), SIZE * 1.5 * r]);
});
const xs = [...pts.values()].map(p => p[0]), ys = [...pts.values()].map(p => p[1]);
const MINX = Math.min(...xs), MINY = Math.min(...ys);
const W = Math.max(...xs) - MINX + PAD * 2, H = Math.max(...ys) - MINY + PAD * 2;
const pos = (id: string): [number, number] => {
  const [x, y] = pts.get(id)!;
  return [x - MINX + PAD, y - MINY + PAD];
};

function jumpTargets(board: Map<string, Player>, from: string) {
  const out = new Set<string>();
  const queue = [from];
  const visited = new Set([from]);
  while (queue.length) {
    const cur = queue.shift()!;
    const [q, r] = cur.split(',').map(Number);
    for (const [dq, dr] of DIRS) {
      const mq = q + dq, mr = r + dr, lq = q + 2 * dq, lr = r + 2 * dr;
      const mid = `${mq},${mr}`, land = `${lq},${lr}`;
      if (!pts.has(mid) || !pts.has(land) || !board.has(mid) || board.has(land)) continue;
      if (visited.has(land)) continue;
      visited.add(land); out.add(land); queue.push(land);
    }
  }
  return out;
}

function targets(board: Map<string, Player>, from: string) {
  const out = new Set<string>();
  const [q, r] = from.split(',').map(Number);
  for (const [dq, dr] of DIRS) {
    const next = `${q + dq},${r + dr}`;
    if (pts.has(next) && !board.has(next)) out.add(next);
  }
  jumpTargets(board, from).forEach(t => out.add(t));
  return out;
}

export const checkers: Game = {
  id: 'checkers', name: '跳棋', icon: '跳',
  desc: '六角星棋盘，十枚棋子先全部到达对面三角区者胜。',
  rules: [
    '双方各 10 枚棋子，开局占住相对的两个尖角。',
    '每回合走一枚棋子：可以走到相邻的空位，或跳过紧挨的棋子落到它正后方的空位。',
    '跳跃可以连续进行；点击最终落点即可完成整串跳跃。',
    '不能停留在原地；被跳过的棋子不分敌我，也不被吃掉。',
    '率先把自己的 10 枚棋子全部移入对面尖角的一方获胜。',
  ],
  init: () => {
    const board = new Map<string, Player>();
    HOME[0].forEach(h => board.set(h, 0));
    HOME[1].forEach(h => board.set(h, 1));
    return { turn: 0, status: 'playing', message: '红方先手', data: { board: [...board.entries()], selected: null, last: null }, moves: 0 };
  },
  view(s) {
    const board = new Map<string, Player>(s.data.board);
    const sel: string | null = s.data.selected;
    const legal = sel ? targets(board, sel) : new Set<string>();
    const nodes = holes.map(h => {
      const [x, y] = pos(h);
      const owner = board.get(h);
      const goal = GOAL[0].includes(h) || GOAL[1].includes(h);
      return {
        id: h, x, y,
        ...(owner !== undefined
          ? { r: 11, sprite: `./assets/checkers/${owner === 0 ? 'red' : 'blue'}.svg` }
          : { shape: 'circle' as const, r: 8, fill: goal ? '#f4ead2' : '#e6eaf0', stroke: goal ? '#c5ab72' : '#c4cbd6' }),
        clickable: s.status === 'playing',
        active: legal.has(h) ? ('target' as const) : sel === h || s.data.last === h ? ('selected' as const) : undefined,
      };
    });
    return { width: W, height: H, nodes };
  },
  click(s, id) {
    const data = clone(s.data);
    const board = new Map<string, Player>(data.board);
    if (!pts.has(id)) return s;
    if (!data.selected) {
      if (board.get(id) !== s.turn) return { ...s, message: '请先点选自己的棋子' };
      data.selected = id;
      return { ...s, data, message: '已选中，点高亮位置移动' };
    }
    if (board.get(id) === s.turn) {
      data.selected = id === data.selected ? null : id;
      return { ...s, data, message: data.selected ? '已选中，点高亮位置移动' : '已取消选择' };
    }
    if (!targets(board, data.selected).has(id)) return { ...s, message: '这个位置不能到达' };
    const jumped = data.selected.split(',').map(Number);
    const dest = id.split(',').map(Number);
    const isJump = Math.max(Math.abs(dest[0] - jumped[0]), Math.abs(dest[1] - jumped[1])) > 1;
    board.delete(data.selected);
    board.set(id, s.turn);
    data.board = [...board.entries()];
    data.selected = null; data.last = id;
    const next: Player = s.turn === 0 ? 1 : 0;
    if ([...GOAL[s.turn]].every(h => board.get(h) === s.turn)) {
      return { ...s, data, status: s.turn === 0 ? 'win0' : 'win1', message: '全部棋子到达对面，获胜！', moves: s.moves + 1 };
    }
    return { ...s, data, turn: next, moves: s.moves + 1, message: isJump ? '完成跳跃，轮到对方' : '轮到对方走棋' };
  },
};
