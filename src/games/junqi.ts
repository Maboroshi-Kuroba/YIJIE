/**
 * 军棋（陆战棋）· 翻棋暗棋玩法状态机。
 * 全部棋子背面朝上随机铺在 5×8 棋盘；轮流「翻子」或「移动已翻明的己方子」。
 * 翻到哪方的子就归哪方；吃子由裁判自动判定（大吃小 / 炸弹同归于尽 /
 * 地雷只被工兵挖 / 军旗被吃即负）。工兵可沿直线（铁路）远行。
 * 通过 Game.view/click 接入合集，走通用六档 AI。
 */
import type { Game, GameState, Player } from '../types';

export const ROWS = 8, COLS = 5;
export type PieceKind =
  | 'commander' | 'general' | 'division' | 'brigade' | 'regiment' | 'battalion'
  | 'company' | 'platoon' | 'engineer' | 'bomb' | 'mine' | 'flag';

/** 棋子战力：数字越大越强；特殊子单独判定。军旗不参与比大小。 */
export const RANK: Record<PieceKind, number> = {
  commander: 9, general: 8, division: 7, brigade: 6, regiment: 5, battalion: 4,
  company: 3, platoon: 2, engineer: 1, bomb: 0, mine: 0, flag: 0,
};
export const KIND_NAME: Record<PieceKind, string> = {
  commander: '司令', general: '军长', division: '师长', brigade: '旅长', regiment: '团长',
  battalion: '营长', company: '连长', platoon: '排长', engineer: '工兵',
  bomb: '炸弹', mine: '地雷', flag: '军旗',
};

/** 每方 20 子。 */
const COMPOSITION: [PieceKind, number][] = [
  ['commander', 1], ['general', 1], ['division', 2], ['brigade', 1], ['regiment', 1],
  ['battalion', 1], ['company', 2], ['platoon', 2], ['engineer', 3],
  ['bomb', 2], ['mine', 3], ['flag', 1],
];

export interface Piece {
  id: string;                 // 唯一标识 j0..j39
  owner: Player;              // 归属（翻子后确定）
  kind: PieceKind;
  revealed: boolean;          // 是否已翻明
}

export interface JunqiData {
  board: (Piece | null)[];    // 长度 ROWS*COLS，index = r*COLS+c
  selected: string | null;    // 选中的己方棋子 id
  last: string | null;        // 上一手移动的棋子 id（棋谱高亮）
  lastFrom?: number | null;   // 上一手起点格（画移动路线）
  lastTo?: number | null;     // 上一手终点格
  rnd: number;                // 洗牌随机种子
  winner: Player | null;
  log: string;                // 裁判判定播报
}

const idx = (r: number, c: number) => r * COLS + c;
const rc = (i: number): [number, number] => [Math.floor(i / COLS), i % COLS];
const inBoard = (r: number, c: number) => r >= 0 && r < ROWS && c >= 0 && c < COLS;
const other = (p: Player): Player => p === 0 ? 1 : 0;

function nextRand(d: JunqiData): number {
  let x = d.rnd | 0;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  d.rnd = x >>> 0;
  return d.rnd / 4294967296;
}

function shufflePieces(d: JunqiData): Piece[] {
  const pieces: Piece[] = [];
  let id = 0;
  for (const player of [0, 1] as Player[]) {
    for (const [kind, count] of COMPOSITION) {
      for (let i = 0; i < count; i++) {
        pieces.push({ id: `j${id++}`, owner: player, kind, revealed: false });
      }
    }
  }
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand(d) * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  return pieces;
}

export function junqiInit(seed = (Math.random() * 0xffffffff) >>> 0): GameState {
  const d: JunqiData = {
    board: new Array(ROWS * COLS).fill(null), selected: null, last: null,
    lastFrom: null, lastTo: null,
    rnd: seed >>> 0 || 1, winner: null, log: '',
  };
  const pieces = shufflePieces(d);
  pieces.forEach((p, i) => { d.board[i] = p; });
  return {
    turn: 0, status: 'playing',
    message: '翻棋开始：点任意暗子翻开，翻到谁的子就归谁',
    data: d, moves: 0,
  };
}

function clone(d: JunqiData): JunqiData {
  return {
    ...d,
    board: d.board.map(p => p ? { ...p } : null),
  };
}

/**
 * 可落点：选中已翻明的己方子时，返回相邻（或工兵直线）可走到的格子下标。
 * 不能穿越任何棋子；终点为空 = 移动，终点为敌方明子 = 可吃。
 */
export function junqiTargets(d: JunqiData, pieceId: string): number[] {
  const at = d.board.findIndex(p => p?.id === pieceId);
  if (at < 0) return [];
  const piece = d.board[at]!;
  if (!piece.revealed) return [];
  const [r, c] = rc(at);
  const out: number[] = [];
  const consider = (rr: number, cc: number): boolean => {
    if (!inBoard(rr, cc)) return false;
    const ti = idx(rr, cc);
    const t = d.board[ti];
    if (!t) { out.push(ti); return true; }          // 空格可走，继续延伸
    if (!t.revealed) return false;                   // 暗子不能走/吃，且挡路
    if (t.owner !== piece.owner) out.push(ti);       // 敌方明子可吃，但停下
    return false;
  };
  // 四方向相邻一步
  for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) consider(r + dr, c + dc);
  // 工兵沿直线（铁路）任意步
  if (piece.kind === 'engineer') {
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let rr = r + dr, cc = c + dc;
      while (inBoard(rr, cc)) {
        if (!consider(rr, cc)) break;
        rr += dr; cc += dc;
      }
    }
  }
  return [...new Set(out)];
}

/** 裁判：攻击方 attacker 打防守方 defender，返回裁决文案与新局面处理。 */
function judge(d: JunqiData, attacker: Piece, defender: Piece, atkIdx: number, defIdx: number): {
  remove: number[]; moveTo: number | null; text: string; capture: boolean;
} {
  const A = KIND_NAME[attacker.kind], D = KIND_NAME[defender.kind];
  // 炸弹：同归于尽
  if (attacker.kind === 'bomb' || defender.kind === 'bomb') {
    return {
      remove: [atkIdx, defIdx], moveTo: null,
      text: `炸弹引爆！${A}与${D}同归于尽`, capture: true,
    };
  }
  // 军旗被吃 → 防守方负
  if (defender.kind === 'flag') {
    return {
      remove: [defIdx], moveTo: defIdx,
      text: `${A}夺取了${D}！`, capture: true,
    };
  }
  // 地雷：只有工兵能挖；其余碰雷自杀，地雷保留
  if (defender.kind === 'mine') {
    if (attacker.kind === 'engineer') {
      return { remove: [defIdx], moveTo: defIdx, text: `工兵挖掉地雷！`, capture: true };
    }
    return { remove: [atkIdx], moveTo: null, text: `${A}触雷阵亡，地雷仍在`, capture: true };
  }
  // 普通比大小
  const ra = RANK[attacker.kind], rd = RANK[defender.kind];
  if (ra > rd) {
    return { remove: [defIdx], moveTo: defIdx, text: `${A}吃掉${D}`, capture: true };
  }
  if (ra < rd) {
    return { remove: [atkIdx], moveTo: null, text: `${A}不敌${D}，阵亡`, capture: true };
  }
  // 同级同归于尽（工兵遇工兵也同归于尽）
  return { remove: [atkIdx, defIdx], moveTo: null, text: `${A}与${D}同级，同归于尽`, capture: true };
}

export function junqiClick(s: GameState, id: string): GameState {
  if (s.status !== 'playing') return s;
  const d = clone(s.data as JunqiData);

  // 点棋子（明子或暗子）：非纯数字 id 都是棋子
  if (!/^\d+$/.test(id)) {
    const at = d.board.findIndex(p => p?.id === id);
    if (at < 0) return s;
    const piece = d.board[at]!;

    // 暗子：翻子（占领），手数 +1，换手
    if (!piece.revealed) {
      piece.revealed = true;
      d.selected = null; d.last = id;
      d.lastFrom = null; d.lastTo = null;
      d.log = `翻出${KIND_NAME[piece.kind]}（归${piece.owner === 0 ? '你' : '对方'}）`;
      return {
        ...s, data: d, moves: s.moves + 1, turn: other(s.turn),
        message: `${d.log}｜轮到${other(s.turn) === 0 ? '你' : '对方'}`,
      };
    }

    // 明子：选中己方棋子 / 取消 / 改选
    if (piece.owner !== s.turn) {
      if (d.selected) {
        // 已选中己方子时点敌方明子 = 尝试吃子
        return moveTo(s, d, d.selected, at);
      }
      return { ...s, message: '这是对方的棋子，点自己的明子来移动或吃子' };
    }
    d.selected = d.selected === id ? null : id;
    return { ...s, data: d, message: d.selected ? '已选中，点高亮格移动或吃子' : '已取消选择' };
  }

  // 点空格/目标格
  const target = Number(id);
  if (!Number.isInteger(target) || target < 0 || target >= d.board.length) return s;
  if (d.selected) return moveTo(s, d, d.selected, target);
  return s;
}

/** 把选中的棋子移动到 target，必要时触发裁判。 */
function moveTo(s: GameState, d: JunqiData, pieceId: string, target: number): GameState {
  const from = d.board.findIndex(p => p?.id === pieceId);
  if (from < 0 || from === target) return s;
  const piece = d.board[from]!;
  if (!piece.revealed || piece.owner !== s.turn) return s;
  if (!junqiTargets(d, pieceId).includes(target)) {
    return { ...s, message: '这里不能到达（只能走相邻格，工兵可沿直线远行）' };
  }
  const occupant = d.board[target];
  let verdict = '';
  let winner = d.winner;
  let status = s.status;

  if (occupant) {
    const res = judge(d, piece, occupant, from, target);
    verdict = res.text;
    // 移除被吃的子
    for (const i of res.remove) d.board[i] = null;
    if (res.moveTo !== null) {
      d.board[res.moveTo] = piece;
      d.board[from] = null;
    } else {
      // 攻击方阵亡（同时被 remove）
    }
    if (occupant.kind === 'flag') {
      winner = piece.owner;
      status = winner === 0 ? 'win0' : 'win1';
    }
  } else {
    d.board[target] = piece;
    d.board[from] = null;
  }

  d.selected = null;
  d.last = piece.id;
  d.lastFrom = from; d.lastTo = target;
  d.log = verdict || '移动';
  const nextTurn = other(s.turn);
  // 判断是否还有可行动的子（暗子或未翻明都能翻；若全部翻明且无可动子则简化为仍能换手）
  let message = verdict
    ? `${verdict}｜轮到${nextTurn === 0 ? '你' : '对方'}`
    : `轮到${nextTurn === 0 ? '你' : '对方'}`;
  if (status !== 'playing') {
    message = `${verdict}！${winner === 0 ? '你赢了！' : '对方获胜'}`;
  }
  return {
    ...s, data: d, status, moves: s.moves + 1, turn: nextTurn, message,
  };
}

/** 是否已无暗子可翻（用于提示收尾）。 */
const darkLeft = (d: JunqiData) => d.board.some(p => p && !p.revealed);

export const junqi: Game = {
  id: 'junqi',
  name: '军棋',
  icon: '军',
  desc: '翻棋暗棋 · 大吃小、炸弹同归于尽、工兵挖雷、夺旗获胜',
  rules: [
    '翻棋玩法：40 枚棋子背面朝上随机铺开。轮到你时可「翻一个暗子」（翻到谁的子就归谁），或移动一个已翻明的己方棋子。',
    '走法：一般棋子走相邻一格；工兵可沿直线（铁路）行走任意格，不能穿越棋子。棋盘上的淡蓝细线就是工兵可走的铁路路线。',
    '吃子裁判：大吃小、同级同归于尽；炸弹与任何子同归于尽；地雷只有工兵能挖，其他子碰雷阵亡；军旗被夺直接判负。',
    '暗子不能被吃也不能穿越，必须先翻开。翻开后敌我以牌面颜色区分（红方/黑方）。',
    '选子操作：点己方明子选中后，蓝色连线＝可移动空格，红色连线＝可吃敌方明子，直接点连线的终点（空格底格或敌方棋子）即可走/吃。金色连线显示对手上一手的移动路线。',
    '夺走对方军旗即胜。若场上棋子耗尽仍无军旗归属变化，以剩余子力判定（本实现以夺旗为准）。',
  ],
  init: (): GameState => junqiInit(),
  view(s): { width: number; height: number; nodes: any[]; lines: any[]; overLines: any[] } {
    const d = s.data as JunqiData;
    const CELL = 46, PAD = 18;
    const cx = (c: number) => PAD + c * CELL + CELL / 2;
    const cy = (r: number) => PAD + r * CELL + CELL / 2;
    const selId = d.selected;
    const targets = selId ? new Set(junqiTargets(d, selId)) : new Set<number>();
    const nodes: any[] = [];
    const lines: any[] = [];
    const overLines: any[] = [];

    // 铁路底纹：8 条横线 + 5 条竖线，表示工兵可沿直线行走的路线
    for (let r = 0; r < ROWS; r++) {
      lines.push({ x1: cx(0), y1: cy(r), x2: cx(COLS - 1), y2: cy(r), color: '#cfdcec', width: 1 });
    }
    for (let c = 0; c < COLS; c++) {
      lines.push({ x1: cx(c), y1: cy(0), x2: cx(c), y2: cy(ROWS - 1), color: '#cfdcec', width: 1 });
    }

    // 上一手移动路线（金色虚线）——让玩家看清对手从哪走到哪
    if (d.lastFrom != null && d.lastTo != null && d.lastFrom !== d.lastTo) {
      const [fr, fc] = rc(d.lastFrom);
      const [tr, tc] = rc(d.lastTo);
      overLines.push({
        x1: cx(fc), y1: cy(fr), x2: cx(tc), y2: cy(tr),
        color: '#d9a441', width: 3, dash: '7 5',
      });
    }

    // 选中棋子的可走 / 可吃路线
    if (selId) {
      const from = d.board.findIndex(p => p?.id === selId);
      if (from >= 0) {
        const [fr, fc] = rc(from);
        for (const t of targets) {
          const [tr, tc] = rc(t);
          const eatable = !!d.board[t];
          overLines.push({
            x1: cx(fc), y1: cy(fr), x2: cx(tc), y2: cy(tr),
            color: eatable ? '#e5484d' : '#2f8bff',
            width: eatable ? 3 : 2,
            dash: eatable ? undefined : '4 4',
          });
        }
      }
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i = idx(r, c);
        const x = cx(c), y = cy(r);
        const p = d.board[i];
        const isTarget = targets.has(i);
        const eatable = isTarget && !!p;
        // 底格：蓝色＝可走空格，红色＝可吃目标
        nodes.push({
          id: String(i), x, y, shape: 'rect', w: CELL - 3, h: CELL - 3,
          fill: eatable ? '#ffe2e2' : isTarget ? '#e3f0ff' : '#f4f7fb',
          stroke: eatable ? '#e5484d' : isTarget ? '#2f8bff' : '#c9d3e0',
          clickable: s.status === 'playing' && isTarget,
          active: isTarget ? 'target' : undefined,
        });
        if (p) {
          const sprite = !p.revealed
            ? './assets/junqi/back.svg'
            : `./assets/junqi/${p.owner === 0 ? 'red' : 'black'}-${p.kind}.svg`;
          nodes.push({
            id: p.id, x, y, r: 19, sprite,
            // 关键修复：敌方明子若落在可吃范围内，也必须可点击。
            // AI 通过点底格数字 id 吃子，玩家点的是棋子本身，两者需一致。
            clickable: s.status === 'playing' && (!p.revealed || p.owner === s.turn || isTarget),
            active: p.id === d.last ? 'last' : (p.id === selId ? 'selected' : (eatable ? 'target' : undefined)),
          });
        }
      }
    }
    return { width: COLS * CELL + PAD * 2, height: ROWS * CELL + PAD * 2, lines, overLines, nodes };
  },
  click: junqiClick,
};
