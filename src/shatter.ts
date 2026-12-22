import type { GameState, GameView } from './types';

/** 终局时由棋类写入 state.data：哪一格、哪一枚王被将死。 */
export interface FallenRoyal { id: string; sprite: string }

/** 被判定要炸开的王，含棋盘坐标与用于固定碎片布局的种子键。 */
export interface RoyalTarget {
  id: string;
  x: number;
  y: number;
  r: number;
  sprite: string;
  key: string;
}

/** 王类棋子的识别规则：国象「王」、象棋「帅/将」、将棋「玉将/王将」都是 -K.svg。 */
const ROYAL_RULES: Record<string, { re: RegExp; owner: (sprite: string) => number }> = {
  chess: { re: /(white|black)-K\.svg$/, owner: s => s.includes('/white-') ? 0 : 1 },
  xiangqi: { re: /(red|black)-K\.svg$/, owner: s => s.includes('/red-') ? 0 : 1 },
  shogi: { re: /\/([01])-K\.svg$/, owner: s => /\/0-K\.svg$/.test(s) ? 0 : 1 },
};

/** 只对「有王、且有将死概念」的棋类生效；其他棋类（五子棋/围棋/军棋等）不炸。 */
export function hasRoyal(gameId: string) { return !!ROYAL_RULES[gameId]; }

/**
 * 找出应该炸开的那一枚王。
 * 优先读棋类显式标记的 data.fallen（将棋「夺得敌方玉」时玉已离盘，只能靠它），
 * 否则回退到当前画面里输方的王。逼和、未终局、无王棋类一律返回 null。
 */
export function royalTargetOf(gameId: string, state: GameState, view: GameView): RoyalTarget | null {
  const rule = ROYAL_RULES[gameId];
  if (!rule) return null;
  if (state.status !== 'win0' && state.status !== 'win1') return null;
  const loser = state.status === 'win0' ? 1 : 0;

  const fallen = state.data?.fallen as FallenRoyal | undefined;
  let sprite: string | undefined;
  let id: string | undefined;
  if (fallen && typeof fallen.id === 'string' && typeof fallen.sprite === 'string'
      && rule.re.test(fallen.sprite) && rule.owner(fallen.sprite) === loser) {
    sprite = fallen.sprite;
    id = fallen.id;
  } else {
    const node = view.nodes.find(n => n.sprite && rule.re.test(n.sprite) && rule.owner(n.sprite) === loser);
    if (!node) return null;
    sprite = node.sprite;
    id = node.id;
  }
  // 格子节点与棋子节点同 id 同坐标；王离盘时用格子坐标作为爆心。
  const spot = view.nodes.find(n => n.id === id);
  if (!spot) return null;
  const piece = view.nodes.find(n => n.id === id && n.sprite);
  return {
    id: id!, x: spot.x, y: spot.y, r: piece?.r ?? 17, sprite: sprite!,
    key: `${gameId}|${state.moves}|${id}|${state.status}`,
  };
}

/* ---------------- 碎片几何 ---------------- */

export type Vec = [number, number];

export interface Shard {
  /** 裁剪多边形顶点，相对爆心（px）。 */
  poly: Vec[];
  /** 碎片重心，相对爆心。旋转/缩放围绕它进行，碎片才不会绕着棋盘中心打转。 */
  cx: number;
  cy: number;
  /** 终态位移、旋转角、缩放、不透明度、起飞延迟、飞行上抛高度。 */
  dx: number;
  dy: number;
  rot: number;
  scale: number;
  alpha: number;
  delay: number;
  lift: number;
}

export interface Spark {
  dx: number; dy: number; size: number; color: string; delay: number; lift: number;
}

export interface ShatterPlan {
  sprite: string;
  x: number;
  y: number;
  /** 棋子半径；碎片图与原始棋子同尺寸 (2r+2)。 */
  r: number;
  shards: Shard[];
  sparks: Spark[];
}

/** FNV-1a：把终局 key 变成稳定的随机种子。 */
function hashKey(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** LCG：同一 seed 永远给出同一串随机数，重绘时碎片位置不会跳。 */
function rng(seed: number) {
  let s = seed || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

const SECTORS = 9;
const outer = (r: number) => r * 1.62;   // 超过方形对角线，保证碎片拼起来盖住整枚棋子

/**
 * 把棋子图案切成 2*SECTORS 块扇形碎片：每扇区一块靠核心的三角、一块外圈梯形。
 * 相邻扇区共享边界顶点，所以动画第 0 帧能严丝合缝拼成完整的王。
 */
export function makeShatterPlan(sprite: string, x: number, y: number, r: number, seedKey: string): ShatterPlan {
  const rand = rng(hashKey(seedKey));
  const a: number[] = [];
  const ri: number[] = [];
  const ro: number[] = [];
  for (let i = 0; i <= SECTORS; i++) {
    a.push(i * 2 * Math.PI / SECTORS + (i > 0 && i < SECTORS ? (rand() - 0.5) * 0.28 : 0));
    ri.push(r * (0.30 + rand() * 0.18));
    ro.push(outer(r) * (0.94 + rand() * 0.12));
  }
  a[SECTORS] = a[0] + 2 * Math.PI;
  ri[SECTORS] = ri[0];
  ro[SECTORS] = ro[0];

  const P = (rad: number, ang: number): Vec => [Math.cos(ang) * rad, Math.sin(ang) * rad];
  const centroid = (poly: Vec[]): Vec => [
    poly.reduce((s, p) => s + p[0], 0) / poly.length,
    poly.reduce((s, p) => s + p[1], 0) / poly.length,
  ];

  const shards: Shard[] = [];
  for (let i = 0; i < SECTORS; i++) {
    const mid = (a[i] + a[i + 1]) / 2;
    const inner = [P(ri[i], a[i]), P(ri[i + 1], a[i + 1])];
    const outerPts = [P(ro[i], a[i]), P(ro[i + 1], a[i + 1])];
    const polys: Vec[][] = [
      [[0, 0], inner[0], inner[1]],
      [inner[0], outerPts[0], outerPts[1], inner[1]],
    ];
    polys.forEach((poly, layer) => {
      const [cx, cy] = centroid(poly);
      const dist = layer === 0 ? r * (0.45 + rand() * 0.45) : r * (1.10 + rand() * 1.05);
      const spread = 0.22;
      shards.push({
        poly, cx, cy,
        dx: Math.cos(mid) * dist + (rand() - 0.5) * r * spread,
        dy: Math.sin(mid) * dist + (rand() - 0.5) * r * spread,
        rot: (rand() < 0.5 ? -1 : 1) * (18 + rand() * 62),
        scale: 0.80 + rand() * 0.17,
        alpha: 0.72 + rand() * 0.24,
        delay: 0.02 + rand() * 0.10 + layer * 0.07,
        lift: (layer === 0 ? 0.25 : 0.50) * r,
      });
    });
  }

  const colors = ['#fff6d5', '#ffd166', '#ff9f43', '#ffffff'];
  const sparks: Spark[] = Array.from({ length: 16 }, () => {
    const ang = rand() * Math.PI * 2;
    const dist = r * (1.6 + rand() * 2.0);
    return {
      dx: Math.cos(ang) * dist,
      dy: Math.sin(ang) * dist,
      size: 1.2 + rand() * 2.0,
      color: colors[Math.floor(rand() * colors.length)],
      delay: rand() * 0.10,
      lift: r * (0.4 + rand() * 0.7),
    };
  });

  return { sprite, x, y, r, shards, sparks };
}

/** 终态下碎片最远飞到哪里，用于测试/调试时约束范围。 */
export function shatterReach(plan: ShatterPlan) {
  return Math.max(...plan.shards.map(s => Math.hypot(s.dx, s.dy) + plan.r * 1.62));
}
