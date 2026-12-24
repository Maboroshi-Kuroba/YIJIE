/**
 * 军棋（陆战棋）· 正版二人对战规则（四暗军棋单机版）。
 *
 * 棋盘：5 列 × 12 行落子点（60 点），上家（owner 1）在上方 r=0..5，下家（owner 0）在下方 r=6..11。
 * 每方 30 点 = 23 兵站 + 5 行营（X 形，开局空置）+ 2 大本营（底线 c=1,3）；25 枚棋子摆满全部非行营点。
 * 第 5 行与第 6 行之间为「山界 / 河界」间隔带，仅 c=0、2、4 三座桥可跨越。
 * 铁路（粗双轨线）：横 r=1,5,6,10；竖 c=0,4 全线贯通；中央仅 (5,2)-(6,2) 短轨跨河。
 * 公路（细线）：同半场横竖相邻 + 三桥竖连 + 每个行营与周围八向斜线相连。画出的线与规则邻接表同源。
 */
import { cellId, parseCell } from './common';
import type { Game, GameState, Player, ViewLine, ViewNode } from '../types';

export const ROWS = 12, COLS = 5;

export type PieceKind =
  | 'commander' | 'general' | 'division' | 'brigade' | 'regiment' | 'battalion'
  | 'company' | 'platoon' | 'engineer' | 'bomb' | 'mine' | 'flag';

/** 棋子战力：数字越大越强；炸弹/地雷/军旗为特殊子（0）单独裁判。 */
export const RANK: Record<PieceKind, number> = {
  commander: 9, general: 8, division: 7, brigade: 6, regiment: 5, battalion: 4,
  company: 3, platoon: 2, engineer: 1, bomb: 0, mine: 0, flag: 0,
};

export const KIND_NAME: Record<PieceKind, string> = {
  commander: '司令', general: '军长', division: '师长', brigade: '旅长', regiment: '团长',
  battalion: '营长', company: '连长', platoon: '排长', engineer: '工兵',
  bomb: '炸弹', mine: '地雷', flag: '军旗',
};

/** 正版每方 25 枚编制：总计 25 枚，加 5 个空行营正好摆满 30 格。 */
export const COMPOSITION: [PieceKind, number][] = [
  ['flag', 1], ['commander', 1], ['general', 1], ['division', 2], ['brigade', 2], ['regiment', 2],
  ['battalion', 2], ['company', 3], ['platoon', 3], ['engineer', 3], ['bomb', 2], ['mine', 3],
];

export interface Piece {
  id: string;
  owner: Player;
  kind: PieceKind;
  /** 暗棋：己方始终可见自己正面；碰撞后双方亮明 revealed=true，对所有方公开。 */
  revealed: boolean;
}

export interface JunqiData {
  board: (Piece | null)[];    // 长度 60，index = r*COLS+c
  selected: string | null;    // 选中棋子所在格 cellId（"r,c"）
  last: string | null;        // 上一手移动棋子的 id
  lastFrom: number | null;
  lastTo: number | null;
  rnd: number;
  winner: Player | null;
  log: string;
}

/* ---------------- 坐标与地形 ---------------- */

const OX = 50, CELL_X = 64, OY = 34, CELL_Y = 50, FRONT_GAP = 36;
const X = (c: number) => OX + c * CELL_X;
const Y = (r: number) => OY + r * CELL_Y + (r >= 6 ? FRONT_GAP : 0);
const MID_Y = (Y(5) + Y(6)) / 2;
export const VIEW_W = OX * 2 + (COLS - 1) * CELL_X;
export const VIEW_H = OY * 2 + (ROWS - 1) * CELL_Y + FRONT_GAP;

export const idx = (r: number, c: number) => r * COLS + c;
export const rc = (i: number): [number, number] => [Math.floor(i / COLS), i % COLS];
const inBoard = (r: number, c: number) => r >= 0 && r < ROWS && c >= 0 && c < COLS;
const other = (p: Player): Player => (p === 0 ? 1 : 0);
const sideLabel = (p: Player) => (p === 0 ? '红方' : '蓝方');

/** 距己方底线的大本营距离步数（0=底线大本营所在行，5=锋线），双方统一用 u 描述布阵限制。 */
export const uOfRow = (r: number) => (r <= 5 ? r : 11 - r);

/** 行营：每半场 (u=2,c=1/3)、(u=3,c=2)、(u=4,c=1/3)，X 形共 5 座。 */
export function isCampCell(r: number, c: number): boolean {
  const u = uOfRow(r);
  return (u === 2 && (c === 1 || c === 3)) || (u === 3 && c === 2) || (u === 4 && (c === 1 || c === 3));
}

/** 大本营：双方底线 c=1 与 c=3（r=0 或 r=11）。进入后不可再移动。 */
export function isHQCell(r: number, c: number): boolean {
  return (r === 0 || r === 11) && (c === 1 || c === 3);
}

/** 该半场归属：r=0..5 属于上方 owner 1，r=6..11 属于下方 owner 0。 */
const halfOf = (r: number): number => (r <= 5 ? 1 : 0);

function buildRoadAdj(): number[][] {
  const adj: number[][] = Array.from({ length: ROWS * COLS }, () => []);
  const link = (a: number, b: number) => {
    if (!adj[a].includes(b)) adj[a].push(b);
    if (!adj[b].includes(a)) adj[b].push(a);
  };
  // 1) 同半场横竖相邻公路
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0]] as const) {
      const nr = r + dr, nc = c + dc;
      if (!inBoard(nr, nc)) continue;
      if (halfOf(r) !== halfOf(nr)) continue;   // 跨山界河界交给下面的桥规则
      link(idx(r, c), idx(nr, nc));
    }
  }
  // 2) 跨山界河界：仅 c=0、2、4 三座桥连通 (5,c)-(6,c)
  for (const c of [0, 2, 4]) link(idx(5, c), idx(6, c));
  // 3) 行营八向斜线公路（与周围 8 格全部相连）
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!isCampCell(r, c)) continue;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = r + dr, nc = c + dc;
      if (inBoard(nr, nc) && halfOf(nr) === halfOf(r)) link(idx(r, c), idx(nr, nc));
    }
  }
  return adj;
}

function buildRailAdj(): number[][] {
  const adj: number[][] = Array.from({ length: ROWS * COLS }, () => []);
  const link = (a: number, b: number) => {
    if (!adj[a].includes(b)) adj[a].push(b);
    if (!adj[b].includes(a)) adj[b].push(a);
  };
  // 横向铁路：r = 1, 5, 6, 10 四整行
  for (const r of [1, 5, 6, 10]) {
    for (let c = 0; c < COLS - 1; c++) link(idx(r, c), idx(r, c + 1));
  }
  // 纵向边线铁路：c = 0 与 c = 4 从 r=0 直通 r=11（跨河桥也在铁路上）
  for (const c of [0, 4]) {
    for (let r = 0; r < ROWS - 1; r++) link(idx(r, c), idx(r + 1, c));
  }
  // 中央短轨：(5,2)-(6,2) 跨河铁路，c=2 其余段无纵向铁路
  link(idx(5, 2), idx(6, 2));
  return adj;
}

export const ROAD_ADJ = buildRoadAdj();
export const RAIL_ADJ = buildRailAdj();

const onRail = (i: number) => RAIL_ADJ[i].length > 0;

/** 静态棋盘底纹：公路细线 + 铁路粗轨双线（外深内浅形成双轨视觉），全部由邻接表生成。 */
const STATIC_LINES: ViewLine[] = (() => {
  const lines: ViewLine[] = [];
  const roads: [number, number][] = [];
  const rails: [number, number][] = [];
  for (let a = 0; a < ROWS * COLS; a++) {
    for (const b of ROAD_ADJ[a]) if (b > a) roads.push([a, b]);
    for (const b of RAIL_ADJ[a]) if (b > a) rails.push([a, b]);
  }
  for (const [a, b] of roads) {
    const [ra, ca] = rc(a), [rb, cb] = rc(b);
    lines.push({ x1: X(ca), y1: Y(ra), x2: X(cb), y2: Y(rb), color: '#a98b5c', width: 1.25 });
  }
  for (const [a, b] of rails) {
    const [ra, ca] = rc(a), [rb, cb] = rc(b);
    lines.push({ x1: X(ca), y1: Y(ra), x2: X(cb), y2: Y(rb), color: '#5b4430', width: 4.4 });
  }
  for (const [a, b] of rails) {
    const [ra, ca] = rc(a), [rb, cb] = rc(b);
    lines.push({ x1: X(ca), y1: Y(ra), x2: X(cb), y2: Y(rb), color: '#f5e6c8', width: 1.4 });
  }
  return lines;
})();

/* ---------------- 随机与布阵 ---------------- */

function nextRand(d: JunqiData): number {
  let x = d.rnd | 0;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  d.rnd = x >>> 0 || 1;
  return d.rnd / 4294967296;
}

function pickRandom<T>(arr: T[], d: JunqiData): T {
  return arr[Math.floor(nextRand(d) * arr.length) % arr.length];
}

/** 给一方按正版限制随机布阵到 25 个非行营点：军旗在大本营、地雷在后两线(u<=1)、炸弹不在锋线(u=5)。 */
export function deploySide(board: (Piece | null)[], owner: Player, d: JunqiData, startId: number): number {
  const rows = owner === 1 ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11];
  const allSlots: number[] = [];
  for (const r of rows) for (let c = 0; c < COLS; c++) {
    if (!isCampCell(r, c)) allSlots.push(idx(r, c));
  }
  let seq = startId;
  const put = (cell: number, kind: PieceKind) => {
    board[cell] = { id: `j${seq++}`, owner, kind, revealed: false };
    return cell;
  };
  const pool = new Set(allSlots);
  const takeFrom = (cands: number[]): number => {
    const chosen = pickRandom(cands.filter(i => pool.has(i)), d);
    pool.delete(chosen);
    return chosen;
  };

  // 1. 军旗随机放进两个大本营之一
  const hqCells = [1, 3].map(c => idx(owner === 1 ? 0 : 11, c));
  const flagCell = takeFrom(hqCells);
  put(flagCell, 'flag');

  // 2. 3 颗地雷放在最后两线（u<=1）其余空位
  const mineCells: number[] = [];
  for (let m = 0; m < 3; m++) {
    const cands: number[] = [];
    for (const r of rows) if (uOfRow(r) <= 1) for (let c = 0; c < COLS; c++) {
      if (!isCampCell(r, c)) cands.push(idx(r, c));
    }
    mineCells.push(takeFrom(cands));
  }
  for (const cell of mineCells) put(cell, 'mine');

  // 3. 2 颗炸弹不能放锋线（u<5）
  for (let b = 0; b < 2; b++) {
    const cands: number[] = [];
    for (const r of rows) if (uOfRow(r) < 5) for (let c = 0; c < COLS; c++) {
      if (!isCampCell(r, c)) cands.push(idx(r, c));
    }
    put(takeFrom(cands), 'bomb');
  }

  // 4. 其余 19 枚打乱放入剩余 19 个槽位
  const rest: PieceKind[] = [];
  for (const [kind, count] of COMPOSITION) {
    if (kind === 'flag' || kind === 'mine' || kind === 'bomb') continue;
    for (let k = 0; k < count; k++) rest.push(kind);
  }
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand(d) * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const restSlots = Array.from(pool);
  restSlots.forEach((cell, k) => put(cell, rest[k]));
  return seq;
}

export function junqiInit(seed = (Math.random() * 0xffffffff) >>> 0): GameState {
  const d: JunqiData = {
    board: new Array(ROWS * COLS).fill(null), selected: null, last: null,
    lastFrom: null, lastTo: null, rnd: (seed >>> 0) || 1, winner: null, log: '',
  };
  let seq = deploySide(d.board, 0, d, 0);
  deploySide(d.board, 1, d, seq);
  return {
    turn: 0, status: 'playing', moves: 0,
    message: '军棋布阵完成：红方先行。军旗藏在大本营，工兵可沿铁路拐弯挖雷，行营内棋子免疫攻击。',
    data: d,
  };
}

function cloneData(d: JunqiData): JunqiData {
  return {
    ...d,
    board: d.board.map(p => (p ? { ...p } : null)),
  };
}

/* ---------------- 走法与裁判 ---------------- */

/** 某格棋子的全部合法落点（内部用棋盘下标表示）。 */
export function targetsFrom(board: (Piece | null)[], from: number): number[] {
  const p = board[from];
  if (!p || p.kind === 'flag' || p.kind === 'mine') return [];
  const [r, c] = rc(from);
  if (isHQCell(r, c)) return [];   // 进入大本营的棋子不可移动
  const out = new Set<number>();

  // 公路/行营连线：走一步；敌人若站在行营内则受保护不可攻击
  for (const to of ROAD_ADJ[from]) {
    const [tr, tc] = rc(to);
    const q = board[to];
    if (!q) out.add(to);
    else if (q.owner !== p.owner && !isCampCell(tr, tc)) out.add(to);
  }

  // 铁路网（棋子本身须在铁路上）
  if (onRail(from)) {
    if (p.kind === 'engineer') {
      // 工兵：铁路网 BFS 连续拐弯；任意棋子挡路即停，敌子可撞（不能越过），己子只挡不能吃
      const seen = new Set<number>([from]);
      const queue: number[] = [];
      for (const nb of RAIL_ADJ[from]) {
        if (!seen.has(nb)) { seen.add(nb); queue.push(nb); }
      }
      for (let head = 0; head < queue.length; head++) {
        const cur = queue[head];
        const q = board[cur];
        if (!q) {
          out.add(cur);
          for (const nb of RAIL_ADJ[cur]) {
            if (!seen.has(nb)) { seen.add(nb); queue.push(nb); }
          }
        } else if (q.owner !== p.owner) {
          out.add(cur);   // 可攻击但不能越过，因此不扩展后续
        }
      }
    } else {
      // 其他棋子：铁路同一直线任意步，不拐弯不穿子
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        let pr = r, pc = c;
        while (true) {
          const nr = pr + dr, nc = pc + dc;
          if (!inBoard(nr, nc)) break;
          const prevIdx = idx(pr, pc), curIdx = idx(nr, nc);
          if (!RAIL_ADJ[prevIdx].includes(curIdx)) break;   // 前方无铁路延伸（含不能拐到横向铁路）
          const q = board[curIdx];
          if (!q) {
            out.add(curIdx);
            pr = nr; pc = nc;
            continue;
          }
          if (q.owner !== p.owner) out.add(curIdx);
          break;   // 遇子即停（敌子可撞但不可越过）
        }
      }
    }
  }
  return Array.from(out);
}

export type CombatOutcome = 'attacker' | 'defender' | 'mutual' | 'flag';

/** 裁判：军旗被夺即败；地雷只败给工兵（炸弹与雷同归于尽）；炸弹与任何子同归于尽（撞旗除外）；其余比大小。 */
export function judgeCombat(attacker: PieceKind, defender: PieceKind): CombatOutcome {
  if (defender === 'flag') return 'flag';
  if (defender === 'mine') {
    if (attacker === 'engineer') return 'attacker';
    if (attacker === 'bomb') return 'mutual';
    return 'defender';
  }
  if (attacker === 'bomb' || defender === 'bomb') return 'mutual';
  const ra = RANK[attacker], rd = RANK[defender];
  return ra > rd ? 'attacker' : ra < rd ? 'defender' : 'mutual';
}

export function hasAnyLegalMove(board: (Piece | null)[], side: Player): boolean {
  for (let i = 0; i < board.length; i++) {
    if (board[i]?.owner === side && targetsFrom(board, i).length > 0) return true;
  }
  return false;
}

function resolveRef(d: JunqiData, ref: string | number): number {
  if (typeof ref === 'number') return Number.isInteger(ref) && ref >= 0 && ref < ROWS * COLS ? ref : -1;
  if (ref.includes(',')) {
    const [r, c] = parseCell(ref);
    return inBoard(r, c) ? idx(r, c) : -1;
  }
  return d.board.findIndex(p => p?.id === ref);
}

/** 对外接口：返回可落点格的 cellId（"r,c"）列表。ref 支持格子 id、棋子 id 或格子下标。 */
export function junqiTargets(d: JunqiData, ref: string | number): string[] {
  const from = resolveRef(d, ref);
  if (from < 0) return [];
  return targetsFrom(d.board, from).map(i => {
    const [r, c] = rc(i);
    return cellId(r, c);
  });
}

function applyMove(s: GameState, from: number, to: number): GameState {
  const d = cloneData(s.data as JunqiData);
  const att = d.board[from]!, def = d.board[to];
  const side = s.turn, foe = other(side);
  let message = '';

  if (!def) {
    d.board[to] = att;
    d.board[from] = null;
    const [tr] = rc(to);
    message = `${sideLabel(side)}${KIND_NAME[att.kind]} 移至第 ${tr + 1} 行`;
    if (isCampCell(...rc(to))) message = `${sideLabel(side)}${KIND_NAME[att.kind]} 进入行营`;
    else if (isHQCell(...rc(to))) message = `${sideLabel(side)}${KIND_NAME[att.kind]} 进入大本营`;
  } else {
    att.revealed = true;
    def.revealed = true;
    const outcome = judgeCombat(att.kind, def.kind);
    if (outcome === 'flag') {
      d.board[to] = att;
      d.board[from] = null;
      d.winner = side;
      d.selected = null;
      d.last = att.id; d.lastFrom = from; d.lastTo = to;
      message = `${sideLabel(side)}${KIND_NAME[att.kind]} 夺取敌方军旗，${sideLabel(side)}获胜！`;
      d.log = message;
      return { ...s, status: side === 0 ? 'win0' : 'win1', message, data: d, moves: s.moves + 1 };
    }
    if (outcome === 'attacker') {
      d.board[to] = att;
      d.board[from] = null;
      message = `${sideLabel(side)}${KIND_NAME[att.kind]} 吃掉 ${sideLabel(foe)}${KIND_NAME[def.kind]}！`;
    } else if (outcome === 'defender') {
      d.board[from] = null;
      message = def.kind === 'mine'
        ? `${sideLabel(side)}${KIND_NAME[att.kind]} 触雷阵亡，地雷仍在`
        : `${sideLabel(side)}${KIND_NAME[att.kind]} 撞上 ${sideLabel(foe)}${KIND_NAME[def.kind]} 阵亡`;
    } else {
      d.board[from] = null;
      d.board[to] = null;
      message = att.kind === 'bomb' || def.kind === 'bomb'
        ? `炸弹引爆：${sideLabel(side)}${KIND_NAME[att.kind]} 与 ${sideLabel(foe)}${KIND_NAME[def.kind]} 同归于尽`
        : `${sideLabel(side)}${KIND_NAME[att.kind]} 与 ${sideLabel(foe)}${KIND_NAME[def.kind]} 同级相碰，同归于尽`;
    }
  }

  d.selected = null;
  d.last = att.id;
  d.lastFrom = from;
  d.lastTo = to;
  d.log = message;

  if (!hasAnyLegalMove(d.board, foe)) {
    d.winner = side;
    message += `；${sideLabel(foe)}已无棋可走（困毙），${sideLabel(side)}获胜！`;
    d.log = message;
    return { ...s, status: side === 0 ? 'win0' : 'win1', message, data: d, moves: s.moves + 1 };
  }
  return { ...s, turn: foe, message, data: d, moves: s.moves + 1 };
}

export function junqiClick(s: GameState, id: string): GameState {
  if (s.status !== 'playing') return s;
  const d = s.data as JunqiData;
  const at = resolveRef(d, id);
  if (at < 0) return s;
  const p = d.board[at];
  const selIdx = d.selected ? resolveRef(d, d.selected) : -1;

  if (selIdx < 0) {
    if (p && p.owner === s.turn) {
      const count = targetsFrom(d.board, at).length;
      const hint = p.kind === 'flag' || p.kind === 'mine'
        ? `${KIND_NAME[p.kind]}固定不动，不能移动`
        : count === 0
          ? `${KIND_NAME[p.kind]}当前位置暂时无路可走`
          : `已选中 ${KIND_NAME[p.kind]}（本方可走子），蓝虚线＝移动、红线＝进攻`;
      return { ...s, message: hint, data: { ...d, selected: cellId(...rc(at)) } };
    }
    return { ...s, message: p ? '请先点击己方棋子（暗子只有对家自己能看到正面）' : '请先点击己方棋子' };
  }

  if (selIdx === at) {
    return { ...s, message: '已取消选择', data: { ...d, selected: null } };
  }
  const legal = targetsFrom(d.board, selIdx);
  if (legal.includes(at)) return applyMove(s, selIdx, at);

  // 点击另一枚己子：改选；其余非法点击保持 data 引用不变（供 AI 枚举过滤）
  if (p && p.owner === s.turn) {
    return { ...s, message: `改选 ${KIND_NAME[p.kind]}`, data: { ...d, selected: cellId(...rc(at)) } };
  }
  const msg = p && isCampCell(...rc(at)) ? '行营中的敌方棋子受保护，不能被攻击'
    : p ? '这里不能吃（铁路/公路受阻或不能拐弯）' : '这里走不到（公路走一格、铁路直线或工兵转弯）';
  return { ...s, message: msg };
}

export const junqi: Game = {
  id: 'junqi',
  name: '军棋',
  icon: '军',
  desc: '正版陆战棋暗棋：5×12 标准布阵、山界河界、铁路工兵拐弯、行营护子、夺旗制胜',
  rules: [
    '棋盘与布阵：标准 5×12 棋盘（60 个落子点），每方 23 兵站 + 5 行营 + 2 大本营；开局行营全部空置，25 枚棋子随机摆满其余 25 点。每方编制：军旗1、司令1、军长1、师长2、旅长2、团长2、营长2、连长3、排长3、工兵3、炸弹2、地雷3。',
    '布阵限制：军旗只能放在两个大本营之一；地雷只能放在最后两线（底线与次底线）；炸弹不能放在最前锋线；五个行营开局不能摆子。',
    '公路与铁路：公路（细线）每次走一步；铁路上非工兵棋子可沿同一直线走任意格（不能拐弯、不能穿子）；工兵在铁路网上可连续拐弯行走任意格（同样不能穿子）。行营与周围八向均有连线，进出行营也按连线走一格。',
    '山界与河界：棋盘正中间横带为山界、河界，只有第 1、3、5 列（左右边路与中列）三座桥可以跨越，第 2、4 列之间被山水隔开。',
    '特殊地形：行营是保护区——行营内的棋子不能被任何敌子攻击，行营里的棋子每次只能走一步。大本营内的棋子（包括军旗与调入的子）进入后不能再移动；军旗与地雷永远不能移动。',
    '吃子裁判（双方碰撞即亮明身份）：司令>军长>师长>旅长>团长>营长>连长>排长>工兵，大吃小、同级同归于尽；炸弹与任何子同归于尽；地雷只有工兵能挖走（炸弹撞雷同归于尽，其他子撞雷自己阵亡）；军旗被任何子碰到即被夺取，进攻方立即获胜。',
    '胜负与视角：己方棋子正面朝自己（暗子对对手显示蓝色牌背，碰撞后亮明）；选中棋子后蓝虚线＝可移动落点、红实线＝可进攻目标、金虚线＝上一手路线。夺取敌方军旗或让对方无合法着法（困毙）即获胜。开局未走子前可点「重新随机布阵」重洗阵型。',
  ],
  init: (): GameState => junqiInit(),
  actions(s): { id: string; label: string }[] {
    const d = s.data as JunqiData;
    return s.status === 'playing' && s.moves === 0 && !d.selected
      ? [{ id: 'redeploy', label: '重新随机布阵' }]
      : [];
  },
  action(s, id): GameState {
    const d = s.data as JunqiData;
    if (id !== 'redeploy' || s.moves !== 0 || s.status !== 'playing') return s;
    const next = cloneData(d);
    next.board = new Array(ROWS * COLS).fill(null);
    next.rnd = (next.rnd ^ 0x9e3779b9) >>> 0 || 7;
    next.selected = null; next.last = null; next.lastFrom = null; next.lastTo = null;
    const seq = deploySide(next.board, 0, next, 0);
    deploySide(next.board, 1, next, seq);
    return { ...s, data: next, message: '已重新随机布阵：军旗守大本营、雷在后两线、弹不在锋线、行营空置' };
  },
  view(s) {
    const d = s.data as JunqiData;
    const selIdx = d.selected ? resolveRef(d, d.selected) : -1;
    const targets = selIdx >= 0 ? new Set(targetsFrom(d.board, selIdx)) : new Set<number>();
    const nodes: ViewNode[] = [];
    const overLines: ViewLine[] = [];

    // 上一手金色虚线
    if (d.lastFrom != null && d.lastTo != null && d.lastFrom !== d.lastTo) {
      const [fr, fc] = rc(d.lastFrom), [tr, tc] = rc(d.lastTo);
      overLines.push({ x1: X(fc), y1: Y(fr), x2: X(tc), y2: Y(tr), color: '#d9a441', width: 3, dash: '7 5' });
    }

    // 底格：兵站圆托 / 行营「营」圈 / 大本营「本营」圈
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = idx(r, c);
      const camp = isCampCell(r, c), hq = isHQCell(r, c);
      const isT = targets.has(i), p = d.board[i];
      nodes.push({
        id: cellId(r, c), x: X(c), y: Y(r), shape: 'circle', r: camp || hq ? 22 : 20,
        fill: isT ? (p ? '#ffd8d8' : '#dcecff') : camp ? '#fbf1dc' : hq ? '#f6e2bd' : 'rgba(250,238,212,0.6)',
        stroke: isT ? (p ? '#e5484d' : '#2f8bff') : hq ? '#a4503c' : camp ? '#96763f' : '#b79867',
        label: camp ? '营' : hq ? '本营' : undefined,
        labelColor: '#7b5a2b',
        clickable: s.status === 'playing' && isT && !p,
        active: isT && !p ? 'target' : undefined,
      });
    }

    // 棋子
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = idx(r, c), p = d.board[i];
      if (!p) continue;
      const faceUp = p.owner === s.turn || p.revealed;
      const sprite = faceUp
        ? `./assets/junqi/${p.owner === 0 ? 'red' : 'black'}-${p.kind}.svg`
        : './assets/junqi/back.svg';
      const isSel = i === selIdx, isT = targets.has(i);
      nodes.push({
        id: cellId(r, c), x: X(c), y: Y(r), r: 19, sprite,
        clickable: s.status === 'playing' && (p.owner === s.turn || isT),
        active: isSel ? 'selected' : isT ? 'target' : d.last === p.id ? 'last' : undefined,
      });
    }

    // 选中棋子的可走路由线（画在棋子图层之上但 pointer-events=none）：蓝虚线移动、红实线吃子
    if (selIdx >= 0) {
      const [sr, sc] = rc(selIdx);
      for (const t of targets) {
        const [tr, tc] = rc(t);
        const enemy = !!d.board[t];
        overLines.push({
          x1: X(sc), y1: Y(sr), x2: X(tc), y2: Y(tr),
          color: enemy ? '#e5484d' : '#2f8bff',
          width: enemy ? 3 : 2.4,
          dash: enemy ? undefined : '5 4',
        });
      }
    }

    // 山界 / 河界徽章（放在被山水隔断的 c=1、c=3 正中央）
    nodes.push(
      { id: 'river-1', x: X(1), y: MID_Y, r: 22, fill: '#f3dfb6', stroke: '#b79867', label: '山界', labelColor: '#7b5a2b', clickable: false },
      { id: 'river-3', x: X(3), y: MID_Y, r: 22, fill: '#f3dfb6', stroke: '#b79867', label: '河界', labelColor: '#7b5a2b', clickable: false },
    );

    return { width: VIEW_W, height: VIEW_H, lines: STATIC_LINES, overLines, nodes };
  },
  click: junqiClick,
};
