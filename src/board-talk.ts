/**
 * 棋类 AI 发言事件检测：只在吃子、将军、被捉双、被牵制、将杀/被将杀时开口。
 *
 * 纯函数，不依赖渲染层。吃子用棋盘前后差，将军/将杀读引擎状态消息，
 * 捉双/牵制用三种将棋类的伪合法攻击线做几何判定（只看刚落子的那一手是否新形成）。
 */
import type { GameState, Player } from './types';
import { other } from './types';

export type BoardTalkEvent =
  | 'capture' | 'captured'
  | 'check' | 'checked'
  | 'fork' | 'forked'
  | 'pin' | 'pinned'
  | 'mate' | 'checkmated';

export interface BoardTalkDetail {
  event: BoardTalkEvent;
  /** 被吃 / 被捉双 / 被牵制的具体棋子中文名（如「车」「马」「炮」）。 */
  target?: string;
}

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

const PIECE_LABEL: Record<string, Record<string, string>> = {
  chess: { K: '王', Q: '后', R: '车', B: '象', N: '马', P: '兵' },
  xiangqi: { R: '车', C: '炮', N: '马' },
  shogi: { R: '飞车', B: '角行', G: '金将', S: '银将', N: '桂马', L: '香车', P: '步兵' },
};

export function pieceLabel(gameId: string, kind: string, owner: Player = 1): string {
  if (gameId === 'xiangqi') {
    if (kind === 'K') return owner === 0 ? '帅' : '将';
    if (kind === 'P') return owner === 0 ? '兵' : '卒';
    if (kind === 'B') return owner === 0 ? '相' : '象';
    if (kind === 'A') return owner === 0 ? '仕' : '士';
  }
  return PIECE_LABEL[gameId]?.[kind] ?? '棋子';
}

/** 找出 victim 方在 a→b 之间被吃掉的那类棋子（按子种计数差，移动不落子不会误判）。 */
function lostPiece(gameId: string, a: Board, b: Board, victim: Player): Piece | null {
  const keyOf = (p: Piece) => `${p.kind}:${p.promo ? 1 : 0}`;
  const count = (bd: Board) => {
    const m = new Map<string, { n: number; p: Piece }>();
    for (const row of bd) for (const p of row) if (p && p.owner === victim) {
      const k = keyOf(p);
      const cur = m.get(k);
      if (cur) cur.n++; else m.set(k, { n: 1, p });
    }
    return m;
  };
  const ma = count(a), mb = count(b);
  let lost: Piece | null = null, bestVal = -1;
  for (const [k, v] of ma) {
    const drop = v.n - (mb.get(k)?.n ?? 0);
    if (drop > 0) {
      const score = drop * 10000 + val(gameId, v.p.kind);
      if (score > bestVal) { bestVal = score; lost = v.p; }
    }
  }
  return lost;
}

/** 刚落子的一方（mover）是否新形成「捉双」：返回被同时攻击的 victim 方有价值子。 */
function forkVictims(gameId: string, before: Board, after: Board, mover: Player, victim: Player): Piece[] {
  const rc = lastMovedOf(before, after, mover);
  if (!rc) return [];
  const seen = new Set<Piece>();
  for (const ray of rays(gameId, after, rc[0], rc[1])) {
    const p = after[ray.to[0]]?.[ray.to[1]];
    if (p && p.owner === victim && val(gameId, p.kind) >= 200) seen.add(p);
  }
  const targets = [...seen].sort((a, b) => val(gameId, b.kind) - val(gameId, a.kind));
  if (targets.length < 2) return [];
  return targets.reduce((sum, p) => sum + val(gameId, p.kind), 0) >= 500 ? targets : [];
}

function forkNameList(gameId: string, targets: Piece[]): string {
  const names = [...new Set(targets.slice(0, 2).map(p => pieceLabel(gameId, p.kind, p.owner)))];
  return names.join('、');
}

/** 刚落子的一方（mover）是否新形成「牵制」：返回被牵制住的 victim 方棋子。 */
function pinVictim(gameId: string, before: Board, after: Board, mover: Player, victim: Player): Piece | null {
  const rc = lastMovedOf(before, after, mover);
  if (!rc) return null;
  const seen = new Set<string>();
  for (const ray of rays(gameId, after, rc[0], rc[1])) {
    if (!ray.dir) continue;
    const key = ray.dir.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    let y = ray.to[0], x = ray.to[1];
    const first = after[y]?.[x];
    if (!first || first.owner !== victim) continue;
    const [dy, dx] = ray.dir;
    y += dy; x += dx;
    while (inBounds(after, y, x) && !after[y][x]) { y += dy; x += dx; }
    const second = after[y]?.[x];
    if (second && second.owner === victim && val(gameId, second.kind) >= val(gameId, first.kind) + 100) return first;
  }
  return null;
}

/**
 * 统一战术发言检测（主动/被动严格区分，台词与场面一一对应）。
 * - actor：刚走完这一方；aiSide：AI 执子的那一方。
 * - actor === aiSide 只返回 AI 主动事件（capture/check/fork/pin/mate），
 * - actor !== aiSide 只返回 AI 被动事件（captured/checked/forked/pinned/checkmated）。
 */
export function detectBoardTalk(gameId: string, prev: GameState, next: GameState, actor: Player, aiSide: Player): BoardTalkDetail | null {
  // 终局：只有分出胜负的将棋类终局才报将杀 / 被将杀（逼和、非将棋终局不误报）
  if (next.status !== 'playing') {
    if (!CHESS_LIKE.has(gameId) || (next.status !== 'win0' && next.status !== 'win1')) return null;
    if (!/将死|诘|夺得敌方玉|无棋可走|无路可走|将军|王手/.test(next.message)) return null;
    const winner: Player = next.status === 'win0' ? 0 : 1;
    return { event: winner === aiSide ? 'mate' : 'checkmated' };
  }

  if (!CHESS_LIKE.has(gameId)) {
    if (next.turn === actor) return null;   // 飞行棋连走等额外回合不重复刷
    const a = boardOf(prev), b = boardOf(next);
    if (!a || !b) return null;
    if (actor === aiSide) {
      return countSide(a, other(aiSide)) > countSide(b, other(aiSide)) ? { event: 'capture', target: '棋子' } : null;
    }
    return countSide(a, aiSide) > countSide(b, aiSide) ? { event: 'captured', target: '棋子' } : null;
  }

  const a = boardOf(prev), b = boardOf(next);
  if (!a || !b || next.turn === actor) return null;

  if (actor === aiSide) {
    // AI 主动：将军 > 捉双 > 牵制 > 吃子（全部是 AI 对别人做的）
    if (/将军|王手/.test(next.message)) return { event: 'check' };
    const victims = forkVictims(gameId, a, b, aiSide, other(aiSide));
    if (victims.length) return { event: 'fork', target: forkNameList(gameId, victims) };
    const pinned = pinVictim(gameId, a, b, aiSide, other(aiSide));
    if (pinned) return { event: 'pin', target: pieceLabel(gameId, pinned.kind, pinned.owner) };
    if (countSide(a, other(aiSide)) > countSide(b, other(aiSide))) {
      const lost = lostPiece(gameId, a, b, other(aiSide));
      return { event: 'capture', target: lost ? pieceLabel(gameId, lost.kind, lost.owner) : '棋子' };
    }
    return null;
  }

  // 玩家刚落子，AI 处于被动：被将军 > 被吃子 > 被捉双 > 被牵制（全部发生在 AI 自己身上）
  if (/将军|王手/.test(next.message)) return { event: 'checked' };
  if (countSide(a, aiSide) > countSide(b, aiSide)) {
    const lost = lostPiece(gameId, a, b, aiSide);
    return { event: 'captured', target: lost ? pieceLabel(gameId, lost.kind, lost.owner) : '棋子' };
  }
  const victims = forkVictims(gameId, a, b, other(aiSide), aiSide);
  if (victims.length) return { event: 'forked', target: forkNameList(gameId, victims) };
  const pinned = pinVictim(gameId, a, b, other(aiSide), aiSide);
  if (pinned) return { event: 'pinned', target: pieceLabel(gameId, pinned.kind, pinned.owner) };
  return null;
}

/** 兼容旧接口：玩家落子后 AI 被捉双 / 被牵制。 */
export function boardTacticEvent(gameId: string, prev: GameState, next: GameState, aiSide: Player): BoardTalkEvent | null {
  if (!CHESS_LIKE.has(gameId)) return null;
  const a = boardOf(prev), b = boardOf(next);
  if (!a || !b) return null;
  const mover = other(aiSide);
  const victims = forkVictims(gameId, a, b, mover, aiSide);
  if (victims.length) return 'forked';
  return pinVictim(gameId, a, b, mover, aiSide) ? 'pinned' : null;
}

/** 兼容旧接口：AI 刚走一手后的主动事件（将杀 / 将军 / 捉双 / 牵制 / 吃子）。 */
export function boardActionEvent(gameId: string, prev: GameState, next: GameState, aiSide: Player): BoardTalkEvent | null {
  return detectBoardTalk(gameId, prev, next, aiSide, aiSide)?.event ?? null;
}
