import type { Game, GameState, Player, ViewNode } from '../types';
import { other } from '../types';

/* 双人经典飞行棋：15×15 十字跑道，52 格外圈 + 6 格回家道。 */

const N = 15, CELL = 30, OX = 22, OY = 22;
const LAST = 57;                       // 最后一格回家道，抵达即胜

// 52 格外圈，(row, col)，顺时针
const TRACK: [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

const START: Record<Player, number> = { 0: 38, 1: 12 };   // 各自起飞点在外圈的序号
const HOME: Record<Player, [number, number][]> = {
  0: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]],
  1: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
};
const BASE: Record<Player, [number, number][]> = {
  0: [[11, 1], [11, 3], [13, 1], [13, 3]],
  1: [[1, 11], [1, 13], [3, 11], [3, 13]],
};
const NAME: Record<Player, string> = { 0: '红方', 1: '蓝方' };

// 外圈四色循环；按绝对序号取色，双方起飞点恰好都是自己的颜色
const RING = ['blue', 'green', 'red', 'yellow'] as const;
const RING_STYLE: Record<string, { fill: string; stroke: string }> = {
  blue:   { fill: '#e7f0ff', stroke: '#6b8fce' },
  green:  { fill: '#e8f6ea', stroke: '#63a873' },
  red:    { fill: '#ffece8', stroke: '#d47569' },
  yellow: { fill: '#fff5da', stroke: '#c4a048' },
};

interface Plane { owner: Player; n: number; pos: number }   // pos: -1 基地 / 0..51 外圈 / 52..57 回家道
interface FlightData {
  planes: Plane[];
  dice: number | null;
  seed: number;
  rolls: number;
  selected: string | null;
  last: string | null;
  extra: boolean;
}

const planeId = (p: Plane) => `${p.owner}-${p.n}`;
const xy = ([r, c]: [number, number]) => ({ x: OX + c * CELL, y: OY + r * CELL });

/** 骰子序列由种子+次数决定，AI 搜索同一局面时结果可复现。 */
function diceAt(seed: number, n: number) {
  let x = (seed ^ Math.imul(n, 0x9e3779b9)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return ((x >>> 0) % 6) + 1;
}

/** 落点进度；-1 表示这架飞机本回合不能动。 */
function resolve(pos: number, dice: number) {
  if (pos < 0) return dice === 6 ? 0 : -1;             // 掷 6 起飞
  let p = pos + dice;
  if (p <= 47 && p % 4 === 0) p += 4;                   // 落在自己颜色的格子上跳四格（仅外圈）
  if (p > LAST) p = LAST * 2 - p;                       // 回家多出来的点数反弹
  return p;
}

function destinations(data: FlightData, owner: Player, dice: number | null) {
  const out = new Map<string, number>();
  if (dice === null) return out;
  for (const p of data.planes) {
    if (p.owner !== owner) continue;
    const dest = resolve(p.pos, dice);
    if (dest >= 0) out.set(planeId(p), dest);
  }
  return out;
}

function roll(s: GameState): GameState {
  const d = s.data as FlightData;
  if (s.status !== 'playing' || d.dice !== null) return s;
  const rolls = d.rolls + 1;
  const dice = diceAt(d.seed, rolls);
  const data: FlightData = { ...d, dice, rolls, selected: null };
  if (!destinations(data, s.turn, dice).size) {
    return {
      ...s, turn: other(s.turn), moves: s.moves + 1,
      data: { ...data, dice: null, extra: false },
      message: `${NAME[s.turn]}掷出 ${dice}，无法行动，轮到对方`,
    };
  }
  return { ...s, data, moves: s.moves + 1, message: `${NAME[s.turn]}掷出 ${dice}，请选择飞机` };
}

function move(s: GameState, pid: string, dest: number): GameState {
  const d = s.data as FlightData;
  const source = d.planes.find(p => planeId(p) === pid);
  if (!source || source.owner !== s.turn || d.dice === null) return s;
  const dice = d.dice;
  const data = structuredClone(d) as FlightData;
  const plane = data.planes.find(p => planeId(p) === pid)!;
  plane.pos = dest;

  let hit = 0;
  if (dest < 52) {                                     // 外圈撞机：对方飞机送回基地
    const abs = (START[plane.owner] + dest) % 52;
    for (const q of data.planes) {
      if (q.owner === plane.owner || q.pos < 0 || q.pos >= 52) continue;
      if ((START[q.owner] + q.pos) % 52 === abs) { q.pos = -1; hit++; }
    }
  }
  data.selected = null;
  data.last = pid;
  data.dice = null;
  const win = dest === LAST;
  const extra = dice === 6 && !win;                    // 掷 6 再掷一次
  data.extra = extra;
  const tail = hit ? `，撞回对方 ${hit} 架飞机` : '';
  const next: GameState = {
    ...s, data,
    turn: extra ? s.turn : other(s.turn),
    moves: s.moves + 1,
    message: win
      ? `${NAME[plane.owner]}飞机抵达终点，获胜！`
      : `${NAME[plane.owner]}飞机前进${tail}${extra ? '，掷出 6 再掷一次' : ''}`,
  };
  if (win) return { ...next, status: plane.owner === 0 ? 'win0' : 'win1' };
  return next;
}

export const flight: Game = {
  id: 'flight', name: '飞行棋', icon: '飞',
  desc: '掷骰子起飞，绕场一圈再回家，先把飞机送进终点的获胜。',
  rules: [
    '双方各 4 架飞机，轮流掷骰子；掷出 6 才能从基地起飞，并可再掷一次。',
    '起飞后按点数沿外圈前进；停在自己颜色的格子上，可再跳四格。',
    '落到对方飞机所在的格子，把它撞回基地；自己飞机可以重叠。',
    '绕完 52 格外圈后进入本方回家道，点数必须正好到达终点，多出的点数反弹。',
    '掷出无法行动的点数则自动跳过；率先把一架飞机送进终点即获胜。',
  ],
  init: () => ({
    turn: 0, status: 'playing', message: '红方先手，掷骰子（掷出 6 才能起飞）',
    data: {
      planes: ([0, 1] as Player[]).flatMap(owner =>
        [0, 1, 2, 3].map(n => ({ owner, n, pos: -1 }))
      ),
      dice: null,
      seed: Math.floor(Math.random() * 0xffffffff),
      rolls: 0, selected: null, last: null, extra: false,
    } satisfies FlightData,
    moves: 0,
  }),
  view(s) {
    const d = s.data as FlightData;
    const nodes: ViewNode[] = [];

    TRACK.forEach((cell, i) => {
      const style = RING_STYLE[RING[i % 4]];
      nodes.push({
        id: `track-${i}`, ...xy(cell), shape: 'rect', w: 22, h: 22,
        fill: style.fill, stroke: style.stroke,
      });
    });
    for (const owner of [0, 1] as Player[]) {
      HOME[owner].forEach((cell, i) => nodes.push({
        id: `home-${owner}-${i}`, ...xy(cell), shape: 'rect', w: 20, h: 20,
        fill: owner === 0 ? '#fff0ec' : '#eaf1ff',
        stroke: owner === 0 ? '#d47569' : '#6b8fce',
      }));
      BASE[owner].forEach((cell, i) => nodes.push({
        id: `base-${owner}-${i}`, ...xy(cell), shape: 'rect', w: 24, h: 24,
        fill: owner === 0 ? '#fff8f5' : '#f5f9ff',
        stroke: owner === 0 ? '#d47569' : '#6b8fce',
        opacity: 0.8,
      }));
    }

    // 中央骰子：未掷时可点（也是棋盘上的入口）
    nodes.push({
      id: 'dice', ...xy([7, 7]), shape: 'rect', w: 32, h: 32,
      fill: '#fffdf6', stroke: '#c2a458', r: 16,
      label: d.dice === null ? '掷' : String(d.dice),
      labelColor: d.dice === null ? '#a8863c' : '#6b4e12',
      clickable: s.status === 'playing' && d.dice === null,
    });

    const movable = destinations(d, s.turn, d.dice);
    for (const p of d.planes) {
      let at: [number, number];
      if (p.pos < 0) at = BASE[p.owner][p.n];
      else if (p.pos < 52) at = TRACK[(START[p.owner] + p.pos) % 52];
      else at = HOME[p.owner][p.pos - 52];
      const pos = xy(at);
      // 多架飞机同格时略微错开，避免被完全盖住
      const offset = p.pos < 0 ? 0 : (p.n % 2 ? 5 : -5);
      const offsetY = p.pos < 0 ? 0 : (p.n < 2 ? -4 : 4);
      const pid = planeId(p);
      nodes.push({
        id: `plane-${pid}`, x: pos.x + offset, y: pos.y + offsetY,
        r: 14, sprite: `./assets/flight/${p.owner === 0 ? 'red' : 'blue'}.svg`,
        clickable: s.status === 'playing' && p.owner === s.turn && movable.has(pid),
        active: d.last === pid ? 'last' : undefined,
      });
    }

    // 落点提示：未选中时显示全部可行动飞机的落点，选中后只留该飞机
    for (const [pid, dest] of movable) {
      if (d.selected && d.selected !== pid) continue;
      const owner = Number(pid.split('-')[0]) as Player;
      const at = dest < 52 ? TRACK[(START[owner] + dest) % 52] : HOME[owner][dest - 52];
      nodes.push({
        id: `to-${pid}`, ...xy(at), shape: 'circle', r: 13,
        fill: 'rgba(24,160,88,0.12)', stroke: '#18a058',
        clickable: s.status === 'playing', active: 'target',
      });
    }

    return { width: OX * 2 + (N - 1) * CELL, height: OY * 2 + (N - 1) * CELL, nodes };
  },
  click(s, id) {
    if (s.status !== 'playing') return s;
    if (id === 'dice') return roll(s);
    const d = s.data as FlightData;
    if (id.startsWith('to-')) {
      const pid = id.slice(3);
      const p = d.planes.find(x => planeId(x) === pid);
      if (!p || p.owner !== s.turn || d.dice === null) return s;
      const dest = resolve(p.pos, d.dice);
      return dest >= 0 ? move(s, pid, dest) : s;
    }
    if (id.startsWith('plane-')) {
      const pid = id.slice(6);
      const p = d.planes.find(x => planeId(x) === pid);
      if (!p || p.owner !== s.turn || d.dice === null || d.selected === pid) return s;
      if (resolve(p.pos, d.dice) < 0) return s;
      return { ...s, data: { ...d, selected: pid } };
    }
    return s;
  },
  actions(s) {
    if (s.status !== 'playing' || (s.data as FlightData).dice !== null) return [];
    return [{ id: 'roll', label: '🎲 掷骰子' }];
  },
  action(s, id) { return id === 'roll' ? roll(s) : s; },
};
