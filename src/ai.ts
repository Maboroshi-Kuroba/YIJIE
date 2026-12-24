import type { Game, GameState, Player } from './types';
import { RANK as JUNQI_RANK, isCampCell, isHQCell, type PieceKind } from './games/junqi';
import type { OpponentIntent } from './intent';

/* ---------------- 难度配置 ---------------- */

export type AiLevel = 'novice' | 'rookie' | 'beginner' | 'master' | 'expert' | 'king';

export interface AiLevelInfo {
  id: AiLevel;
  name: string;
  desc: string;
}

export const AI_LEVELS: AiLevelInfo[] = [
  { id: 'novice',   name: '新手', desc: '几乎随手下，适合熟悉规则' },
  { id: 'rookie',   name: '菜鸟', desc: '只看一步，偶尔会失误' },
  { id: 'beginner', name: '入门', desc: '稳稳走好眼前一步' },
  { id: 'master',   name: '大师', desc: '往前推演两步' },
  { id: 'expert',   name: '专家', desc: '三步推演，少犯错' },
  { id: 'king',     name: '王者', desc: '四步推演，全力一击' },
];

/** 各档最短思考时长（毫秒）：让「思考中」可见，档位越高想得越久。 */
export const AI_THINK_MS: Record<AiLevel, number> = {
  novice: 240,
  rookie: 360,
  beginner: 520,
  master: 820,
  expert: 1250,
  king: 1800,
};

interface LevelConfig {
  depth: number;
  beam: number;
  random: number;    // 随机走子概率
  span: number;      // 随机时从前 N 个候选里挑
  nodes: number;
  ms: number;
}

const CONFIG: Record<AiLevel, LevelConfig> = {
  novice:   { depth: 1, beam: 999, random: 0.85, span: 999, nodes: 1500,   ms: 80 },
  rookie:   { depth: 1, beam: 12,  random: 0.45, span: 12,  nodes: 4000,   ms: 200 },
  beginner: { depth: 1, beam: 40,  random: 0,    span: 0,   nodes: 8000,   ms: 400 },
  master:   { depth: 2, beam: 30,  random: 0,    span: 0,   nodes: 25000,  ms: 900 },
  expert:   { depth: 3, beam: 18,  random: 0,    span: 0,   nodes: 70000,  ms: 1800 },
  king:     { depth: 4, beam: 12,  random: 0,    span: 0,   nodes: 140000, ms: 2500 },
};

// 着法生成较贵的棋种（将棋打入 / 围棋数子）适当收敛，避免界面卡住
const TUNE: Record<string, { depth?: number; beam?: number }> = {
  shogi: { depth: 2, beam: 12 },
  weiqi: { depth: 2, beam: 16 },
  gomoku: { beam: 24 },
  reversi: { beam: 20 },
  connect4: { beam: 20 },
  connect6: { depth: 1, beam: 16 },  // 一手两子分支达 225×224，固定一步评估避免深搜爆炸
};

const other = (p: Player): Player => (p === 0 ? 1 : 0);
const WIN = 1e7;
/** 需要计算子力交换的棋种：吃子后必须再看对方能不能吃回来。 */
const MATERIAL_GAMES = new Set(['xiangqi', 'chess', 'shogi']);

/* ---------------- 通用合法着法枚举 ---------------- */

const samePosition = (a: GameState, b: GameState) =>
  a.data === b.data && a.moves === b.moves && a.status === b.status && a.turn === b.turn;

const keyOf = (s: GameState) => JSON.stringify([s.turn, s.status, s.data]);

/** 枚举当前局面下所有完整着法（已走完、轮到对方的状态）。 */
export function legalMoves(game: Game, state: GameState): GameState[] {
  if (state.status !== 'playing' || game.solo) return [];
  const out: GameState[] = [];
  const seen = new Set<string>();
  const add = (s: GameState | null | undefined) => {
    if (!s) return;
    const k = keyOf(s);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(s);
  };

  const view = game.view(state);
  const candidates = view.nodes.filter(n => n.clickable && n.active !== 'target');
  for (const n of candidates) {
    const s1 = game.click(state, n.id);
    if (samePosition(s1, state)) continue;
    // 一步落子型（五子棋、围棋）
    if (s1.moves !== state.moves || s1.status !== 'playing') { add(s1); continue; }
    // 选中棋子型（象棋类、跳棋、斗兽棋、将棋）
    const targets = game.view(s1).nodes.filter(x => x.clickable && x.active === 'target');
    for (const t of targets) {
      const s2 = game.click(s1, t.id);
      if (samePosition(s2, s1)) continue;
      if (s2.data?.pending || s2.data?.promo) {
        // 将棋升级 / 国象升变：把每一种决策都算成独立着法，
        // AI 会连「升马捉双」这种欠升变一起评估，而不是卡在等待选择的状态上。
        for (const a of game.actions?.(s2) ?? []) add(game.action!(s2, a.id));
      } else add(s2);
    }
  }

  // 将棋持将打入
  for (const item of game.hand?.(state) ?? []) {
    if (item.owner !== state.turn) continue;
    const s1 = game.clickHand!(state, item.kind);
    if (samePosition(s1, state)) continue;
    for (const t of game.view(s1).nodes.filter(x => x.clickable && x.active === 'target')) {
      const s2 = game.click(s1, t.id);
      if (!samePosition(s2, s1)) add(s2);
    }
  }

  // 动作型（围棋停一手；终局数子不是「着法」，排除）
  for (const a of game.actions?.(state) ?? []) {
    if (a.id === 'end' || a.id === 'redeploy') continue;   // 重摆布阵不是一手棋，不能让 AI 无限重洗
    add(game.action!(state, a.id));
  }
  return out;
}

/* ---------------- 局面评估 ---------------- */

export type Evaluator = (s: GameState, side: Player) => number;

const VALUE: Record<string, Record<string, number>> = {
  xiangqi: { K: 10000, R: 900, C: 500, N: 430, A: 210, B: 210, P: 110 },
  chess: { K: 10000, Q: 900, R: 500, B: 330, N: 310, P: 105 },
  shogi: { K: 10000, R: 900, B: 820, G: 520, S: 410, N: 260, L: 210, P: 105 },
};

const RANK: Record<string, number> = { 象: 800, 狮: 700, 虎: 600, 豹: 500, 狼: 400, 狗: 300, 猫: 200, 鼠: 100 };
const DEN: Record<Player, [number, number]> = { 0: [6, 4], 1: [0, 4] };

function material(s: GameState, side: Player, table: Record<string, number>, promoBonus = 0): number {
  const board = s.data.board as { owner: Player; kind: string; promo?: boolean }[][];
  let score = 0;
  for (const row of board) for (const p of row) {
    if (!p) continue;
    const v = table[p.kind] ?? 0;
    score += (p.owner === side ? 1 : -1) * (v + (p.promo ? promoBonus : 0));
  }
  return score;
}

/**
 * 一手棋走完后，对方最狠的一口能吃回多少子力。
 * 只用于根节点「确实吃了子」的候选，避免低难度把有保护的子当成白赚。
 */
function bestReplyLoss(game: Game, m: GameState, side: Player): number {
  const before = materialTotal(m, side, game.id);
  let loss = 0;
  for (const r of legalMoves(game, m)) {
    const after = materialTotal(r, side, game.id);
    if (before - after > loss) loss = before - after;
  }
  return loss;
}

/** 某方当前子力总分（含将棋持驹），用于识别「这一手是不是吃子」。 */
function materialTotal(s: GameState, side: Player, gameId: string): number {
  if (gameId === 'shogi') {
    let score = material(s, side, VALUE.shogi, 260);
    const hand = s.data.hand as Record<Player, string[]>;
    for (const p of [0, 1] as Player[]) for (const k of hand[p]) {
      score += (p === side ? 1 : -1) * Math.round((VALUE.shogi[k] ?? 100) * 0.7);
    }
    return score;
  }
  return material(s, side, VALUE[gameId] ?? {});
}

function gomokuEval(s: GameState, side: Player): number {
  const b = s.data.board as number[][];
  const me = side === 0 ? 1 : 2, foe = side === 0 ? 2 : 1;
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  const lineScore = (p: number) => {
    let total = 0;
    for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) {
      if (b[r][c] !== p) continue;
      for (const [dr, dc] of dirs) {
        const pr = r - dr, pc = c - dc;
        if (pr >= 0 && pr < 15 && pc >= 0 && pc < 15 && b[pr][pc] === p) continue;
        let n = 0, r2 = r, c2 = c;
        while (r2 >= 0 && r2 < 15 && c2 >= 0 && c2 < 15 && b[r2][c2] === p) { n++; r2 += dr; c2 += dc; }
        const open = (pr >= 0 && pr < 15 && pc >= 0 && pc < 15 && b[pr][pc] === 0 ? 1 : 0)
          + (r2 >= 0 && r2 < 15 && c2 >= 0 && c2 < 15 && b[r2][c2] === 0 ? 1 : 0);
        total += n >= 5 ? 1e6 : n === 4 ? (open === 2 ? 100000 : open === 1 ? 12000 : 0)
          : n === 3 ? (open === 2 ? 9000 : open === 1 ? 1000 : 0)
          : n === 2 ? (open === 2 ? 600 : open === 1 ? 90 : 0) : 12;
      }
    }
    return total;
  };
  return lineScore(me) - lineScore(foe) * 1.08;
}

function weiqiEval(s: GameState, side: Player): number {
  const b = s.data.board as number[][];
  const N = b.length;
  const seen = new Set<string>();
  const area = [0, 0, 0];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const p = b[r][c];
    if (p) { area[p]++; continue; }
    const k0 = `${r},${c}`;
    if (seen.has(k0)) continue;
    const stack: [number, number][] = [[r, c]];
    const region: string[] = [];
    const edges = new Set<number>();
    seen.add(k0);
    while (stack.length) {
      const [y, x] = stack.pop()!;
      region.push(`${y},${x}`);
      for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ny = y + dy, nx = x + dx;
        if (ny < 0 || ny >= N || nx < 0 || nx >= N) continue;
        const v = b[ny][nx];
        if (v) { edges.add(v); continue; }
        const k = `${ny},${nx}`;
        if (!seen.has(k)) { seen.add(k); stack.push([ny, nx]); }
      }
    }
    if (edges.size === 1) area[[...edges][0]] += region.length;
  }
  const score = (p: Player) => area[p === 0 ? 1 : 2] + (p === 1 ? 3.5 : 0);
  return (score(side) - score(other(side))) * 100;
}

const hexDist = (a: string, b: string) => {
  const [aq, ar] = a.split(',').map(Number);
  const [bq, br] = b.split(',').map(Number);
  return (Math.abs(aq - bq) + Math.abs(ar - br) + Math.abs(aq + ar - bq - br)) / 2;
};

function flightEval(s: GameState, side: Player): number {
  const planes = s.data.planes as { owner: Player; pos: number }[];
  let score = 0;
  for (const p of planes) {
    if (p.pos < 0) continue;
    let v = 250 + p.pos * 8;
    if (p.pos >= 52) v += 250 + (p.pos - 52) * 70;   // 进了回家道，越靠近终点越值钱
    score += (p.owner === side ? 1 : -1) * v;
  }
  return score;
}

// 黑白棋位置权重：角最高，角旁（C/X 位）为负
const REVERSI_W = [
  [120, -20, 20,  5,  5, 20, -20, 120],
  [-20, -40, -5, -5, -5, -5, -40, -20],
  [ 20,  -5, 15,  3,  3, 15,  -5,  20],
  [  5,  -5,  3,  3,  3,  3,  -5,   5],
  [  5,  -5,  3,  3,  3,  3,  -5,   5],
  [ 20,  -5, 15,  3,  3, 15,  -5,  20],
  [-20, -40, -5, -5, -5, -5, -40, -20],
  [120, -20, 20,  5,  5, 20, -20, 120],
];

function reversiEval(s: GameState, side: Player): number {
  const board = s.data.board as number[][];
  const me = side === 0 ? 1 : 2, foe = 3 - me;
  let pos = 0, count = 0;
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const v = board[r][c];
    if (v === me) { pos += REVERSI_W[r][c]; count++; }
    else if (v === foe) { pos -= REVERSI_W[r][c]; count--; }
  }
  // 终局完全按子数，中盘更看重位置
  const filled = board.flat().filter(Boolean).length;
  const weight = filled >= 56 ? 8 : 1;
  return pos + count * weight;
}

/** 通用 N 连威胁评估：统计所有长度==target-1 的可延伸线（支持矩形棋盘）。 */
function lineEval(board: number[][], side: Player, target: number, rows: number, cols: number, stoneOf: (p: Player) => number): number {
  const me = stoneOf(side), foe = stoneOf(other(side));
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  const at = (r: number, c: number) => r >= 0 && r < rows && c >= 0 && c < cols;
  const scoreOf = (p: number) => {
    let total = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (board[r][c] !== p) continue;
      for (const [dr, dc] of dirs) {
        const pr = r - dr, pc = c - dc;
        if (at(pr, pc) && board[pr][pc] === p) continue;
        let n = 0, r2 = r, c2 = c;
        while (at(r2, c2) && board[r2][c2] === p) { n++; r2 += dr; c2 += dc; }
        const open = (at(pr, pc) && board[pr][pc] === 0 ? 1 : 0)
          + (at(r2, c2) && board[r2][c2] === 0 ? 1 : 0);
        const v = n >= target ? 1e6
          : n === target - 1 ? (open === 2 ? 50000 : open === 1 ? 5000 : 0)
          : n === target - 2 ? (open === 2 ? 4000 : open === 1 ? 400 : 0)
          : n === target - 3 ? (open === 2 ? 300 : open === 1 ? 40 : 0) : 8;
        total += v;
      }
    }
    return total;
  };
  return scoreOf(me) - scoreOf(foe) * 1.08;
}

function connect4Eval(s: GameState, side: Player): number {
  // 中心列加权
  const board = s.data.board as number[][];
  const me = side === 0 ? 1 : 2;
  let center = 0;
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) {
    if (board[r][c] === me) center += (3 - Math.abs(c - 3)) * 4;
  }
  return lineEval(board, side, 4, 6, 7, p => p === 0 ? 1 : 2) + center;
}

function connect6Eval(s: GameState, side: Player): number {
  const board = s.data.board as number[][];
  return lineEval(board, side, 6, 15, 15, p => p === 0 ? 1 : 2);
}

/** 军旗暗棋：己方棋子全知，敌方已碰撞亮明的按真实子力估值，暗敌子给保守均值。 */
function junqiEval(s: GameState, side: Player): number {
  const board = s.data.board as ({ owner: Player; kind: PieceKind; revealed: boolean } | null)[];
  let score = 0;
  for (let i = 0; i < board.length; i++) {
    const p = board[i];
    if (!p) continue;
    const mineSide = p.owner === side;
    const known = mineSide || p.revealed;
    const r = Math.floor(i / 5), c = i % 5;
    let v: number;
    if (known) {
      if (p.kind === 'flag') v = 4500;
      else if (p.kind === 'bomb') v = 280;
      else if (p.kind === 'mine') v = 170;
      else if (p.kind === 'engineer') v = 230;   // 工兵挖雷价值高于普通 1 级
      else v = (JUNQI_RANK[p.kind] ?? 1) * 100; // 司令 900 .. 排长 200
    } else {
      // 暗敌子给保守均值；大本营里的暗子更可能是军旗，提高攻击诱惑
      v = isHQCell(r, c) ? 820 : 330;
    }
    if (mineSide && isCampCell(r, c)) v += 25;   // 行营里己方棋子受保护
    score += (mineSide ? 1 : -1) * v;
  }
  return score;
}

export function makeEvaluator(game: Game): Evaluator {
  const checkersGoal: Record<Player, string[]> | null = game.id === 'checkers'
    ? (() => {
        const init = game.init().data.board as [string, Player][];
        return {
          0: init.filter(([, p]) => p === 1).map(([id]) => id),
          1: init.filter(([, p]) => p === 0).map(([id]) => id),
        };
      })()
    : null;

  /* ---- 国象专项 ---- */

  /** 己方王是否正被对方攻击（将军）。 */
  const chessKingAttacked = (b: { owner: Player; kind: string }[][], side: Player): boolean => {
    const knight = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
    let kr = -1, kc = -1;
    for (let r = 0; r < 8 && kr < 0; r++) for (let c = 0; c < 8; c++) {
      if (b[r][c]?.kind === 'K' && b[r][c]!.owner === side) { kr = r; kc = c; break; }
    }
    if (kr < 0) return false;
    const by = other(side);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const p = b[y][x];
      if (!p || p.owner !== by) continue;
      if (p.kind === 'P') { if (y + (by === 0 ? -1 : 1) === kr && Math.abs(x - kc) === 1) return true; continue; }
      if (p.kind === 'N') { if (knight.some(([dy, dx]) => y + dy === kr && x + dx === kc)) return true; continue; }
      if (p.kind === 'K') { if (Math.max(Math.abs(y - kr), Math.abs(x - kc)) === 1) return true; continue; }
      const diag = [[1, 1], [1, -1], [-1, 1], [-1, -1]], orth = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const dirs = p.kind === 'B' ? diag : p.kind === 'R' ? orth : [...diag, ...orth];
      for (const [dy, dx] of dirs) {
        let ny = y + dy, nx = x + dx;
        while (ny >= 0 && ny < 8 && nx >= 0 && nx < 8) {
          if (ny === kr && nx === kc) return true;
          if (b[ny][nx]) break;
          ny += dy; nx += dx;
        }
      }
    }
    return false;
  };

  /** 国象位置分：出子（马象窝家扣分）、中心兵、王车易位、被将军重罚。 */
  const chessPos = (s: GameState, side: Player): number => {
    const b = s.data.board as { owner: Player; kind: string }[][];
    const home = side === 0 ? 7 : 0;
    let pos = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = b[r][c];
      if (!p || p.owner !== side) continue;
      if ((p.kind === 'N' || p.kind === 'B') && r === home) pos -= 14;        // 马象还在家里，没出子
      if (p.kind === 'P' && r === (side === 0 ? 4 : 3) && (c === 3 || c === 4)) pos += 12; // d4/e4（黑 d5/e5）占中心
      if (p.kind === 'K' && r === home && (c === 6 || c === 2)) {
        // 王在 g1/c1 且车跟着到了 f1/d1 → 完成易位
        const rookC = c === 6 ? 5 : 3;
        const rook = b[home][rookC];
        if (rook?.kind === 'R' && rook.owner === side) pos += 45;
      }
    }
    if (chessKingAttacked(b, side)) pos -= 90;   // 被将军本身就是亏的，评估层就能感应到威胁
    return pos;
  };

  return (s, side) => {
    const term = terminal(s);
    if (term !== null) return term;
    switch (game.id) {
      case 'xiangqi':
      case 'chess':
        if (game.id === 'chess') return material(s, side, VALUE.chess) + chessPos(s, side) - chessPos(s, other(side));
        return material(s, side, VALUE[game.id]);
      case 'shogi': {
        const board = s.data.board as { owner: Player; kind: string; promo?: boolean }[][];
        let score = material(s, side, VALUE.shogi, 260);
        const hand = s.data.hand as Record<Player, string[]>;
        for (const p of [0, 1] as Player[]) for (const k of hand[p]) {
          score += (p === side ? 1 : -1) * Math.round((VALUE.shogi[k] ?? 100) * 0.7);
        }
        return score;
      }
      case 'animal': {
        const board = s.data.board as { owner: Player; kind: string }[][];
        let score = 0;
        for (let r = 0; r < board.length; r++) for (let c = 0; c < board[r].length; c++) {
          const p = board[r][c];
          if (!p) continue;
          const [dr, dc] = DEN[other(p.owner)];
          const near = Math.max(0, 12 - (Math.abs(r - dr) + Math.abs(c - dc))) * 6;
          score += (p.owner === side ? 1 : -1) * ((RANK[p.kind] ?? 100) + near);
        }
        return score;
      }
      case 'gomoku': return gomokuEval(s, side);
      case 'weiqi': return weiqiEval(s, side);
      case 'flight': return flightEval(s, side);
      case 'reversi': return reversiEval(s, side);
      case 'connect4': return connect4Eval(s, side);
      case 'connect6': return connect6Eval(s, side);
      case 'junqi': return junqiEval(s, side);
      case 'checkers': {
        const board = s.data.board as [string, Player][];
        const goals = checkersGoal!;
        let score = 0;
        for (const [id, owner] of board) {
          const dist = Math.min(...goals[owner].map(g => hexDist(id, g)));
          score += (owner === side ? 1 : -1) * (200 - dist * 30);
        }
        return score;
      }
      default: return 0;
    }
  };
}

/** 终局分数（站在当前行棋方视角），未终局返回 null。 */
function terminal(s: GameState): number | null {
  if (s.status === 'draw') return 0;
  if (s.status === 'playing') return null;
  const winner: Player = s.status === 'win0' ? 0 : 1;
  return s.turn === winner ? WIN : -WIN;
}

/* ---------------- 搜索 ---------------- */

interface Ctx {
  evaluate: Evaluator;
  deadline: number;
  maxNodes: number;
  beam: number;
  nodes: number;
}

/**
 * 吃子延伸（quiescence）：叶子节点再追看几手吃子，
 * 避免「一步搜索时白吃一个有保护的子，却没看到对方吃回来」。
 */
function quiesce(game: Game, s: GameState, alpha: number, beta: number, ctx: Ctx, depth: number): number {
  const stand = ctx.evaluate(s, s.turn);
  if (depth <= 0 || ctx.nodes > ctx.maxNodes || Date.now() > ctx.deadline) return stand;
  const moves = legalMoves(game, s);
  if (!moves.length) return stand - 100;

  const caps: { m: GameState; gain: number }[] = [];
  const before = materialTotal(s, s.turn, game.id);
  for (const m of moves) {
    const gain = materialTotal(m, s.turn, game.id) - before;
    if (gain > 30) caps.push({ m, gain });
  }
  if (!caps.length) return stand;
  caps.sort((a, b) => b.gain - a.gain);

  let best = stand;
  let a = alpha;
  for (const { m } of caps.slice(0, 6)) {
    ctx.nodes++;
    const v = -quiesce(game, m, -beta, -a, ctx, depth - 1);
    if (v > best) best = v;
    if (best > a) a = best;
    if (a >= beta) break;
  }
  return best;
}

function search(game: Game, s: GameState, depth: number, alpha: number, beta: number, ctx: Ctx): number {
  ctx.nodes++;
  const term = terminal(s);
  if (term !== null) return term;
  if (ctx.nodes > ctx.maxNodes || Date.now() > ctx.deadline) return ctx.evaluate(s, s.turn);
  if (depth <= 0) {
    return MATERIAL_GAMES.has(game.id)
      ? quiesce(game, s, alpha, beta, ctx, 2)
      : ctx.evaluate(s, s.turn);
  }

  const moves = legalMoves(game, s);
  if (!moves.length) return ctx.evaluate(s, s.turn) - 100;

  // 按「对当前行棋方有利程度」排序，配合 alpha-beta 提高剪枝效率
  const ranked = moves.map(m => ({ m, sc: ctx.evaluate(m, s.turn) }));
  ranked.sort((a, b) => b.sc - a.sc);
  const pool = ranked.slice(0, ctx.beam);

  let best = -Infinity;
  for (const { m } of pool) {
    const v = -search(game, m, depth - 1, -beta, -alpha, ctx);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
    if (ctx.nodes > ctx.maxNodes || Date.now() > ctx.deadline) break;
  }
  return best === -Infinity ? ctx.evaluate(s, s.turn) : best;
}

/* ---------------- 国象开局小册子 ----------------
 * 纯子力评估不懂开局理论：AI 不会意大利、不王车易位。
 * 内置正规开局谱，按「局面 JSON」精确匹配；玩家脱谱后自然失效，不硬套。 */
const CHESS_BOOK: [string, string][][] = [
  // 格子 id 为「行,列」：白方第 7 行在下。
  // 意大利开局：e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 c3 O-O（双方完成易位的标准主线）
  [['6,4', '4,4'], ['1,4', '3,4'], ['7,6', '5,5'], ['0,1', '2,2'], ['7,5', '4,2'], ['0,5', '3,2'], ['7,4', '7,6'], ['0,6', '2,5'], ['6,2', '5,2'], ['0,4', '0,6']],
  // 后兵类：d4 d5 Nc3 Nf6 c4 e6（后翼弃兵框架，白方同样会出子）
  [['6,3', '4,3'], ['1,3', '3,3'], ['7,1', '5,2'], ['0,6', '2,5'], ['6,2', '4,2'], ['1,4', '2,4']],
];
let chessBookTable: Map<string, [string, string]> | null = null;

function buildChessBook(game: Game): Map<string, [string, string]> {
  if (chessBookTable) return chessBookTable;
  const t = new Map<string, [string, string]>();
  for (const line of CHESS_BOOK) {
    let s = game.init();
    for (const [from, to] of line) {
      const key = JSON.stringify(s.data);
      if (!t.has(key)) t.set(key, [from, to]);
      const [fr, fc] = from.split(',').map(Number);
      const b = (s.data as { board?: { owner: Player }[][] }).board;
      if (!b || !b[fr] || !b[fr][fc]) break;   // 谱手起点无子（坐标写错等），断行保护
      const s1 = game.click(s, from);
      const s2 = s1 ? game.click(s1, to) : null;
      if (!s2 || s2 === s1 || s2.moves === s.moves) break;   // 谱手走不出（规则变动等）就断
      s = s2;
    }
  }
  chessBookTable = t;
  return t;
}

/** 当前局面若命中开局谱且该手合法，返回照谱走后的状态。 */
function chessBookMove(game: Game, state: GameState, moves: GameState[]): GameState | null {
  if (game.id !== 'chess') return null;
  const d = { ...(state.data as Record<string, unknown>), selected: null };
  const next = buildChessBook(game).get(JSON.stringify(d));
  if (!next) return null;
  const s1 = game.click(state, next[0]);
  if (!s1 || samePosition(s1, state)) return null;
  const s2 = game.click(s1, next[1]);
  if (!s2 || samePosition(s2, s1)) return null;
  return moves.some(m => keyOf(m) === keyOf(s2)) ? s2 : null;
}

/** 需要在根节点额外防「一步被杀」的棋种（shogi 着法生成太贵，交给搜索本身）。 */
const MATE_WATCH = new Set(['chess', 'xiangqi']);

/* ---------------- 对手意图建模 ----------------
 * 之前所有评估都只回答「我走完这手自己多爽」，从没问过「对手想干什么」。
 * 这里构造一个「假想轮到对手」的局面，枚举他最想走的一手，把意图翻译成
 * 中文（要吃我的马 / 要连五 / 要将死我），再让根节点主动化解这个威胁。
 * 低难度原本 depth=1 完全没有对手视角，这一层补上后才会「像人一样防」。 */

export interface BoardIntent extends OpponentIntent {
  gain: number;         // 对手最佳一手带来的收益（对手视角分）
  reply: GameState;     // 对手想走的那一手
}

const PIECE_CN: Record<string, string> = {
  K: '将', Q: '后', R: '车', B: '象', N: '马', P: '兵',
  C: '炮', A: '士', S: '银', G: '金', L: '香',
};

/** 找出 state → after 之间我方消失的棋子种类（用于「你想吃我的 X」）。 */
function capturedPiece(state: GameState, after: GameState, side: Player, gameId: string): string | null {
  const a = state.data?.board, b = after.data?.board;
  if (!Array.isArray(a) || !Array.isArray(b)) return null;
  const count = (bd: unknown): Record<string, number> => {
    const m: Record<string, number> = {};
    const walk = (x: unknown) => {
      if (!x) return;
      if (Array.isArray(x)) { for (const y of x) walk(y); return; }
      if (typeof x === 'object' && x && 'kind' in x && 'owner' in x) {
        const p = x as { kind: string; owner: Player };
        if (p.owner === side) m[p.kind] = (m[p.kind] ?? 0) + 1;
      }
    };
    walk(bd);
    return m;
  };
  const ca = count(a), cb = count(b);
  const table = VALUE[gameId] ?? {};
  let worst: string | null = null, worstValue = -1;
  for (const k of Object.keys(ca)) {
    if ((cb[k] ?? 0) < ca[k]) {
      const v = table[k] ?? 100;
      if (v > worstValue) { worstValue = v; worst = k; }
    }
  }
  return worst;
}

/**
 * 站在对手角度找出他最想走的一手，并翻译成可读意图。
 * 用「翻转 turn 的假想局面」枚举；任何异常/空集都降级为 null，绝不影响走子。
 */
export function analyzeOpponentIntent(
  game: Game, state: GameState, side: Player, evaluate: Evaluator,
): BoardIntent | null {
  if (game.cardGame || game.solo || state.status !== 'playing') return null;
  // 着法生成极贵的棋种（一手两子分支爆炸 / 打入枚举）不做意图枚举，避免界面卡顿
  if (game.id === 'connect6' || game.id === 'shogi') return null;
  const foe = other(side);
  const foeState: GameState = { ...state, turn: foe };
  let moves: GameState[];
  try { moves = legalMoves(game, foeState); } catch { return null; }
  if (!moves.length) return null;

  const base = evaluate(state, foe);
  const deadline = Date.now() + 160;

  // 先全量扫一遍终局着法（很便宜）：获胜手可能排在几百手之后，
  // 用 slice(0, N) 会漏掉，导致「对手下一手就赢」反而识别不出来。
  for (const m of moves) {
    if (m.status === 'playing') continue;
    const winner: Player = m.status === 'win0' ? 0 : 1;
    if (winner !== foe) continue;
    const isChessLike = game.id === 'chess' || game.id === 'xiangqi' || game.id === 'shogi';
    return {
      kind: isChessLike ? 'mate' : 'win', target: '这一手', urgency: 1, gain: WIN, reply: m,
      line: isChessLike ? '你下一步就要将死我了' : '你下一手就要赢了',
    };
  }

  // 再评估前若干手，找出对手最赚的一手（吃子 / 做杀 / 抢点）
  let best: GameState | null = null;
  let bestGain = 0;
  for (const m of moves.slice(0, 64)) {
    if (m.status !== 'playing') continue;
    let sc: number;
    try { sc = evaluate(m, foe); } catch { continue; }
    const gain = sc - base;
    if (gain > bestGain) { bestGain = gain; best = m; }
    if (Date.now() > deadline) break;
  }
  if (!best || bestGain <= 0) return null;

  // ① 对手下一手要吃我的子：把被吃子的中文名念出来
  const eaten = capturedPiece(state, best, side, game.id);
  if (eaten && bestGain >= 60) {
    const cn = PIECE_CN[eaten] ?? '子';
    const heavy = (VALUE[game.id]?.[eaten] ?? 100) >= 300;
    return {
      kind: 'capture', target: cn, urgency: heavy ? 0.9 : 0.68, gain: bestGain, reply: best,
      line: `你下一步想吃我的${cn}`,
    };
  }

  // ③ 连线类 / 大局评估暴涨：对手在做杀或抢要点
  if (bestGain >= 260) {
    const what: Record<string, string> = {
      gomoku: '五连', connect4: '四连', connect6: '六连', reversi: '角',
      checkers: '终点', weiqi: '大场', animal: '兽穴', flight: '终点', junqi: '军旗',
    };
    const t = what[game.id] ?? '要点';
    return {
      kind: /gomoku|connect|reversi|checkers/.test(game.id) ? 'win' : 'build',
      target: t, urgency: 0.75, gain: bestGain, reply: best,
      line: `你盯着${t}呢，我看见了`,
    };
  }
  return null;
}

/**
 * 意图压制：对每个候选走法，看「我走完之后对手还能拿到的最好收益」。
 * 相比「我不动时对手原计划的收益」，压得越低说明这手化解了威胁 → 加分；
 * 对手在我走完后能直接赢 → 重罚。只对明确威胁、低难度启用，带时间守卫。
 */
function applyIntentPressure(
  game: Game, state: GameState,
  ranked: { m: GameState; sc: number }[],
  evaluate: Evaluator, intent: BoardIntent, budgetMs: number,
  bonus: Map<string, number>,
): void {
  const foe = other(state.turn);
  const base = evaluate(state, foe);
  const deadline = Date.now() + budgetMs;
  for (const r of ranked.slice(0, 10)) {
    let opponentWins = false;
    let replies: GameState[];
    try { replies = legalMoves(game, r.m); } catch { continue; }
    // 先全扫终局：对方能一手赢的着法不能因为计数上限被漏掉
    for (const reply of replies) {
      if (reply.status !== 'playing') {
        const winner: Player = reply.status === 'win0' ? 0 : 1;
        if (winner === foe) { opponentWins = true; break; }
      }
    }
    let oppBest = -Infinity;
    let n = 0;
    if (!opponentWins) for (const reply of replies) {
      if (reply.status !== 'playing') continue;
      let sc: number;
      try { sc = evaluate(reply, foe); } catch { continue; }
      if (sc > oppBest) oppBest = sc;
      if (++n >= 36 || Date.now() > deadline) break;
    }
    // 限制加成幅度：mate 意图的 gain 是 WIN 量级，不夹断会把评估尺度彻底冲垮
    const delta = opponentWins ? -WIN / 2
      : Math.max(-2000, Math.min(2000, (intent.gain - (oppBest - base)) * 0.55));
    r.sc += delta;
    bonus.set(keyOf(r.m), delta);
    if (Date.now() > deadline) break;
  }
  ranked.sort((a, b) => b.sc - a.sc);
}

/** 为当前局面选一步 AI 走法；无合法着法时返回 null。 */
export function chooseAiMove(
  game: Game,
  state: GameState,
  level: AiLevel,
  rng: () => number = Math.random,
  onIntent?: (intent: BoardIntent | null) => void,
): GameState | null {
  if (state.status !== 'playing') return null;
  const cfg = CONFIG[level] ?? CONFIG.beginner;
  const tune = TUNE[game.id] ?? {};
  const moves = legalMoves(game, state);
  if (!moves.length) return null;

  const evaluate = makeEvaluator(game);
  const startScore = evaluate(state, state.turn);
  const ranked = moves.map(m => ({ m, sc: evaluate(m, state.turn) }));
  ranked.sort((a, b) => b.sc - a.sc);

  // 能一步将杀（或直接取胜）就别犹豫，任何难度都不会错过终局
  const finisher = ranked.find(r => r.m.status !== 'playing' && (r.m.status === 'win0' ? 0 : 1) === state.turn);
  if (finisher) return finisher.m;

  // 开局谱命中就照谱走（意大利、王车易位这些正规开局）
  const book = chessBookMove(game, state, moves);
  if (book) return book;

  // 只筛查「这一手确实吃了子」的候选：先看对方能不能吃回来。
  // 不吃子的候选保持同分，不影响将棋打入等原本的同分随机。
  if (MATERIAL_GAMES.has(game.id)) {
    for (const r of ranked.slice(0, 12)) {
      if (r.sc - startScore > 30) r.sc -= bestReplyLoss(game, r.m, state.turn);
    }
    ranked.sort((a, b) => b.sc - a.sc);
  }

  // 防「一步被杀」：这手走完后对方若能直接将死我们，重罚。
  // 低难度只搜 1 层（quiesce 只追吃子），杀网必须显式排查；
  // 高难度（depth≥3）搜索自己能看到两步外的杀，不必重复扫。
  if (MATE_WATCH.has(game.id) && cfg.depth < 3) {
    for (const r of ranked.slice(0, 18)) {
      if (r.sc < startScore - WIN / 3) continue;   // 已经注定很差的候选不费时
      for (const reply of legalMoves(game, r.m)) {
        if (reply.status !== 'playing' && (reply.status === 'win0' ? 0 : 1) !== state.turn) {
          r.sc -= WIN / 2;
          break;
        }
      }
    }
    ranked.sort((a, b) => b.sc - a.sc);
  }

  // 对手意图：把「他想干什么」识别出来交给渲染层说出口；
  // 低难度（depth<=2，原本没有对手视角）额外做一次压制，主动化解威胁。
  // 高难度本来就在 minimax 里推演对手，不重复算，避免拖慢。
  let intent: BoardIntent | null = null;
  try { intent = analyzeOpponentIntent(game, state, state.turn, evaluate); }
  catch { /* 意图分析失败不影响走子 */ }
  onIntent?.(intent);
  const intentBonus = new Map<string, number>();
  if (intent && intent.urgency >= 0.65 && cfg.depth <= 2 && !TUNE[game.id]?.depth) {
    applyIntentPressure(game, state, ranked, evaluate, intent, Math.min(cfg.ms, 140), intentBonus);
  }

  if (rng() < cfg.random) {
    const span = Math.max(1, Math.min(cfg.span, ranked.length));
    return ranked[Math.floor(rng() * span) % span].m;
  }

  const pool = ranked.slice(0, Math.min(cfg.beam, tune.beam ?? Infinity));
  const ctx: Ctx = {
    evaluate,
    deadline: Date.now() + cfg.ms,
    maxNodes: cfg.nodes,
    beam: Math.min(cfg.beam, tune.beam ?? Infinity),
    nodes: 0,
  };
  const depth = Math.max(1, Math.min(cfg.depth, tune.depth ?? Infinity));

  let bestScore = -Infinity;
  const scored: { m: GameState; score: number }[] = [];
  for (const { m } of pool) {
    // 低难度虽然只搜一层，但子力棋种要补一次吃子延伸：
    // 先看对方能不能立刻吃回来，再判断这口子值不值。
    const raw = depth <= 1
      ? (MATERIAL_GAMES.has(game.id)
          ? -quiesce(game, m, -Infinity, Infinity, ctx, 2)
          : evaluate(m, state.turn))
      : -search(game, m, depth - 1, -Infinity, -bestScore, ctx);
    // 「化解对手意图」的加成必须叠加到最终得分上，否则 beam 够大时初排被绕开，
    // 低难度等于白算了一遍对手视角。
    const score = raw + (intentBonus.get(keyOf(m)) ?? 0);
    scored.push({ m, score });
    if (score > bestScore) bestScore = score;
    if (ctx.nodes > ctx.maxNodes || Date.now() > ctx.deadline) break;
  }

  // 评估分并列时，枚举顺序决定了「第一个」——将棋打入同一驹到不同空格、
  // 象棋挪动不改变子力的走法等，分数完全相同，导致 AI 每次都走同一手。
  // 这里从所有「最优分（含极小误差）」着法里随机挑一个：棋力不变（等价着法按该
  // 评估函数本就无优劣），但每局走法不再千篇一律。
  const EPS = 1e-6;
  const ties = scored.filter(r => r.score >= bestScore - EPS);
  const chosen = ties[Math.floor(rng() * ties.length) % ties.length];
  return chosen ? chosen.m : (pool[0]?.m ?? null);
}
