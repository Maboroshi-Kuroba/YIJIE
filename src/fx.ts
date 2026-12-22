import type { GameView, ViewNode } from './types';

export interface SpriteSnap {
  id: string;
  sprite: string;
  x: number;
  y: number;
  r: number;
}

export type FxStep =
  | { kind: 'slide'; id: string; sprite: string; x: number; y: number; r: number; dx: number; dy: number }
  | { kind: 'pop'; id: string; sprite: string; x: number; y: number; r: number }
  | { kind: 'fade'; sprite: string; x: number; y: number; r: number };

function snaps(view: GameView): SpriteSnap[] {
  return view.nodes.filter(n => n.sprite).map((n: ViewNode) => ({
    id: n.id, sprite: n.sprite!, x: n.x, y: n.y, r: n.r ?? 15,
  }));
}

const sameSpot = (a: SpriteSnap, b: SpriteSnap) => a.x === b.x && a.y === b.y;

/**
 * 通过对比前后两帧的棋子精灵，推导出移动/出现/消失的动画。
 * 不依赖 DOM，便于单元测试。
 */
export function planFx(prev: GameView | undefined, next: GameView): FxStep[] {
  if (!prev) return [];
  const before = snaps(prev);
  const after = snaps(next);
  if (!before.length && !after.length) return [];

  const used = new Set<number>();     // 已作为「原地不动」或「移动来源」的前帧棋子
  const stationary = new Set<number>(); // 后帧中未发生变化的棋子索引

  // 1. 同一格、同一图案 = 没动
  after.forEach((a, ai) => {
    const bi = before.findIndex((b, i) => !used.has(i) && b.sprite === a.sprite && sameSpot(b, a));
    if (bi >= 0) { used.add(bi); stationary.add(ai); }
  });

  // 2. 同一格但图案变了（升级/被吃）= 旧棋子不能当作别处的移动来源
  const locked = new Set(used);
  before.forEach((b, bi) => {
    if (locked.has(bi)) return;
    if (after.some(a => sameSpot(a, b) && a.sprite !== b.sprite)) locked.add(bi);
  });

  const steps: FxStep[] = [];

  // 3. 剩余的棋子：同图案、来源格已空、距离最近者视为移动
  after.forEach((a, ai) => {
    if (stationary.has(ai)) return;
    let best = -1, bestDist = Infinity;
    before.forEach((b, bi) => {
      if (locked.has(bi) || b.sprite !== a.sprite) return;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (dist < bestDist) { bestDist = dist; best = bi; }
    });
    if (best >= 0 && bestDist > 0.5) {
      const b = before[best];
      used.add(best);
      locked.add(best);
      steps.push({ kind: 'slide', id: a.id, sprite: a.sprite, x: a.x, y: a.y, r: a.r, dx: b.x - a.x, dy: b.y - a.y });
    } else {
      steps.push({ kind: 'pop', id: a.id, sprite: a.sprite, x: a.x, y: a.y, r: a.r });
    }
  });

  // 4. 前帧中没有对应去向的棋子淡出（被吃、升级前形态）
  before.forEach((b, bi) => {
    if (!used.has(bi)) steps.push({ kind: 'fade', sprite: b.sprite, x: b.x, y: b.y, r: b.r });
  });

  return steps;
}
