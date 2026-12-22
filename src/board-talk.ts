/**
 * 棋类 AI 发言事件检测：只在吃子、将军、被捉双、被牵制、将杀/被将杀时开口。
 *
 * 纯函数，不依赖渲染层。吃子用棋盘前后差，将军/将杀读引擎状态消息，
 * 捉双/牵制用三种将棋类的伪合法攻击线做几何判定（只看刚落子的那一手是否新形成）。
 */
import type { GameState, Player } from './types';
import { other } from './types';

export type BoardTalkEvent = 'capture' | 'check' | 'forked' | 'pinned' | 'mate' | 'checkmated';

export const CHESS_LIKE = new Set(['chess', 'xiangqi', 'shogi']);

type Piece = { owner: Player; kind: string; promo?: boolean };
type Board = (Piece | null)[][];
type Ray = { to: [number, number]; dir: [number, number] | null };

const VALUE: Record<string, Record<string, number>> = {
  chess: { K: 10000, Q: 900, R: 500, B: 330, N: 320, P: 100 },
  xiangqi: { K: 10000, R: 900, C: 450, N: 400, B: 200, A: 200, P: 100 },
  shogi: { K: 10000, R: 900, B: 800, G: 500, S: 400, N: 350, L: 300, P: 100 },
};

const ORTH: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG: [number, number][] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const KNIGHT: [number, number][] = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

const boardOf = (s: GameState): Board | null => {
  const b = s.data?.board;
  return Array.isArray(b) && Array.isArray(b[0]) ? b as Board : null;
};

function countSide(b: Board, owner: Player): number {
  let n = 0;
  for (const row of b) for (const p of row) if (p && p.owner === owner) n++;
  return n;
}

const inBounds = (b: Board, r: number, c: number) => r >= 0 && r < b.length && c >= 0 && c < (b[r]?.length ?? 0);
const val = (gameId: string, kind: string) => VALUE[gameId]?.[kind] ?? 100;

/** 一枚棋子几何上能攻击到的格子（含方向，供牵制判定；滑行棋才有非 null 的 dir）。 */
function rays(gameId: string, b: Board, r: number, c: number): Ray[] {
  const p = b[r][c];
  if (!p) return [];
  const out: Ray[] = [];
  const rows = b.length, cols = b[r].length;
  const put = (y: number, x: number, dir: [number, number] | null) => {
    if (y >= 0 && y < rows && x >= 0 && x < cols) out.push({ to: [y, x], dir });
  };
  const step = (dirs: [number, number][]) => dirs.forEach(([dy, dx]) => put(r + dy, c + dx, null));
  const slide = (dirs: [number, number][]) => {
    for (const [dy, dx] of dirs) {
      let y = r + dy, x = c + dx;
      while (y >= 0 && y < rows && x >= 0 && x < cols) {
        out.push({ to: [y, x], dir: [dy, dx] });
        if (b[y][x]) break;
        y += dy; x += dx;
      }
    }
  };

  if (gameId === 'chess') {
    const f = p.owner === 0 ? -1 : 1;
    switch (p.kind) {
      case 'P': put(r + f, c - 1, null); put(r + f, c + 1, null); break;
      case 'N': step(KNIGHT); break;
      case 'K': step([...ORTH, ...DIAG]); break;
      case 'B': slide(DIAG); break;
      case 'R': slide(ORTH); break;
      case 'Q': slide([...ORTH, ...DIAG]); break;
    }
    return out;
  }

  if (gameId === 'xiangqi') {
    const ownSide = p.owner === 0 ? r >= 5 : r <= 4;
    const palace = (y: number, x: number) => x >= 3 && x <= 5 && (p.owner === 0 ? y >= 7 : y <= 2);
    switch (p.kind) {
      case 'P': {
        const f = p.owner === 0 ? -1 : 1;
        put(r + f, c, null);
        if (!ownSide) { put(r, c - 1, null); put(r, c + 1, null); }
        break;
      }
      case 'N':
        for (const [dy, dx] of KNIGHT) {
          const leg = Math.abs(dy) === 2 ? [r + dy / 2, c] : [r, c + dx / 2];
          if (inBounds(b, leg[0], leg[1]) && !b[leg[0]][leg[1]]) put(r + dy, c + dx, null);
        }
        break;
      case 'B':
        if (ownSide) for (const [dy, dx] of DIAG) {
          const eye = [r + dy, c + dx];
          if (inBounds(b, eye[0], eye[1]) && !b[eye[0]][eye[1]]) {
            const y = r + 2 * dy, x = c + 2 * dx;
            if ((p.owner === 0 ? y >= 5 : y <= 4) && inBounds(b, y, x)) put(y, x, null);
          }
        }
        break;
      case 'A':
        for (const [dy, dx] of DIAG) if (palace(r + dy, c + dx)) put(r + dy, c + dx, null);
        break;
      case 'K':
        for (const [dy, dx] of ORTH) if (palace(r + dy, c + dx)) put(r + dy, c + dx, null);
        break;
      case 'R': slide(ORTH); break;
      case 'C':
        // 炮：隔一子吃，不做直线牵制
        for (const [dy, dx] of ORTH) {
          let y = r + dy, x = c + dx, screen = false;
          while (y >= 0 && y < rows && x >= 0 && x < cols) {
            if (!screen) { if (b[y][x]) screen = true; else out.push({ to: [y, x], dir: null }); }
            else if (b[y][x]) { out.push({ to: [y, x], dir: null }); break; }
            y += dy; x += dx;
          }
        }
        break;
    }
    return out;
  }

  if (gameId === 'shogi') {
    const f = p.owner === 0 ? -1 : 1;
    const gold = () => step([[f, 0], [f, 1], [f, -1], [0, 1], [0, -1], [-f, 0]]);
    switch (p.kind) {
      case 'K': step([...ORTH, ...DIAG]); break;
      case 'G': gold(); break;
      case 'S': p.promo ? gold() : step([[f, 0], [f, 1], [f, -1], [-f, 1], [-f, -1]]); break;
      case 'N': if (p.promo) gold(); else { put(r + 2 * f, c + 1, null); put(r + 2 * f, c - 1, null); } break;
      case 'L': p.promo ? gold() : slide([[f, 0]]); break;
      case 'P': p.promo ? gold() : put(r + f, c, null); break;
      case 'R':
        slide(ORTH);
        if (p.promo) step(DIAG);
        break;
      case 'B':
        slide(DIAG);
        if (p.promo) step(ORTH);
        break;
    }
    return out;
  }
  return out;
}

/** 找出 after 棋盘上「对手刚落子的那一枚」坐标（支持移动、升变、打入）。 */
function lastMovedOf(before: Board, after: Board, owner: Player): [number, number] | null {
  const candidates: [number, number][] = [];
  for (let r = 0; r < after.length; r++) for (let c = 0; c < after[r].length; c++) {
    const a = after[r][c], b = before[r]?.[c];
    if (!a || a.owner !== owner) continue;
    if (!b || b.owner !== owner || b.kind !== a.kind || b.promo !== a.promo) candidates.push([r, c]);
  }
  return candidates.length === 1 ? candidates[0] : null;
}

/** 对手刚落的一手是否新形成「捉双」：同一枚棋子同时攻击我方两枚有价值子。 */
function newlyForked(gameId: string, before: Board, after: Board, aiSide: Player): boolean {
  const rc = lastMovedOf(before, after, other(aiSide));
  if (!rc) return false;
  const targets = rays(gameId, after, rc[0], rc[1])
    .map(ray => after[ray.to[0]]?.[ray.to[1]])
    .filter((p): p is Piece => !!p && p.owner === aiSide && val(gameId, p.kind) >= 200);
  // 两个 ≥200 的子，且总价值够高，避免两枚低价值子被顺带威胁就报捉双
  return targets.length >= 2 && targets.reduce((sum, p) => sum + val(gameId, p.kind), 0) >= 500;
}

/** 对手刚落的一手是否新形成「牵制」：沿滑行线攻击我方一子，其后紧贴更高价值的我方子。 */
function newlyPinned(gameId: string, before: Board, after: Board, aiSide: Player): boolean {
  const rc = lastMovedOf(before, after, other(aiSide));
  if (!rc) return false;
  const seen = new Set<string>();
  for (const ray of rays(gameId, after, rc[0], rc[1])) {
    if (!ray.dir) continue;
    const key = ray.dir.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    // 每个方向只认最近的那个我方子（被牵制候选）
    let y = ray.to[0], x = ray.to[1];
    const first = after[y]?.[x];
    if (!first || first.owner !== aiSide) continue;
    const [dy, dx] = ray.dir;
    y += dy; x += dx;
    while (inBounds(after, y, x) && !after[y][x]) { y += dy; x += dx; }
    const second = after[y]?.[x];
    if (second && second.owner === aiSide && val(gameId, second.kind) >= val(gameId, first.kind) + 100) return true;
  }
  return false;
}

/**
 * 检测玩家上一手是否对 AI 新形成捉双 / 牵制。
 * prev 为玩家落子前，next 为玩家落子后（轮到 AI）。
 */
export function boardTacticEvent(gameId: string, prev: GameState, next: GameState, aiSide: Player): BoardTalkEvent | null {
  if (!CHESS_LIKE.has(gameId)) return null;
  const a = boardOf(prev), b = boardOf(next);
  if (!a || !b) return null;
  if (newlyForked(gameId, a, b, aiSide)) return 'forked';
  if (newlyPinned(gameId, a, b, aiSide)) return 'pinned';
  return null;
}

/**
 * 检测 AI 刚走的一手是否触发发言事件。
 * prev 为 AI 落子前，next 为 AI 落子后。
 */
export function boardActionEvent(gameId: string, prev: GameState, next: GameState, aiSide: Player): BoardTalkEvent | null {
  const a = boardOf(prev), b = boardOf(next);

  // 终局：三种将棋类只报「将杀 / 被将杀」，其余棋种静默
  if (next.status !== 'playing') {
    if (!CHESS_LIKE.has(gameId)) return null;
    if (!/将死|夺得敌方玉|无棋可走|将军|王手/.test(next.message)) return null;
    const winner: Player = next.status === 'win0' ? 0 : 1;
    return winner === aiSide ? 'mate' : 'checkmated';
  }

  // 玩家把 AI 将死会直接终局，上面已覆盖；这里只处理 AI 走子后的局面
  if (next.turn === aiSide) return null;

  // 将军优先于吃子（将军抽子更关键）
  if (CHESS_LIKE.has(gameId) && /将军|王手/.test(next.message)) return 'check';

  // 吃子：对方棋子数减少（含黑白棋翻子、飞行棋撞机、围棋提子）
  if (a && b && countSide(a, other(aiSide)) > countSide(b, other(aiSide))) return 'capture';
  return null;
}
