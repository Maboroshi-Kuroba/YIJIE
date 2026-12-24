import type { GameView } from './types';

/** 初始布阵中 owner 0 在下方、owner 1 在上方的对抗棋类（玩家执 owner 1 后手时需翻转）。 */
export const AUTO_FLIP_GAMES = new Set(['chess', 'xiangqi', 'shogi', 'animal', 'junqi']);

/**
 * 把棋盘视图做中心对称翻转（x → width - x，y → height - y）。
 * 只交换坐标、不旋转 SVG 或元素本身，因此将棋「王将 / 玉」与棋子图案始终正立。
 * 点击与拖拽均按 DOM 的 data-id / elementFromPoint 工作，翻转后无需改交互代码。
 */
export function flipView(v: GameView): GameView {
  const flipLine = <T extends { x1: number; y1: number; x2: number; y2: number }>(l: T): T => ({
    ...l,
    x1: v.width - l.x1, x2: v.width - l.x2,
    y1: v.height - l.y1, y2: v.height - l.y2,
  });
  return {
    ...v,
    nodes: v.nodes.map(n => ({ ...n, x: v.width - n.x, y: v.height - n.y })),
    lines: v.lines?.map(flipLine),
    overLines: v.overLines?.map(flipLine),
  };
}

/** 人机模式下玩家执后手（AI 执先手 owner 0）时自动把玩家一方转到底部。 */
export function shouldAutoFlip(gameId: string, aiEnabled: boolean, aiSide: 0 | 1): boolean {
  return aiEnabled && aiSide === 0 && AUTO_FLIP_GAMES.has(gameId);
}
