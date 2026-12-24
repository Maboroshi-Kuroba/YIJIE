import type { Game, GameState, ViewNode } from './types';

/** 一条棋谱记录：某一手走完后的完整局面快照。 */
export interface MoveRecord {
  no: number;              // 手数（走子后的 state.moves）
  turn: 0 | 1;             // 走子方
  notation: string;        // 可读着法
  state: GameState;        // 局面快照
}

/** 各棋种先/后手称谓。 */
const SIDE: Record<string, [string, string]> = {
  xiangqi: ['红', '黑'],
  chess: ['白', '黑'],
  gomoku: ['黑', '白'],
  weiqi: ['黑', '白'],
  connect6: ['黑', '白'],
  reversi: ['黑', '白'],
  connect4: ['红', '黄'],
  shogi: ['先手', '后手'],
  checkers: ['红', '白'],
  animal: ['红方', '蓝方'],
  flight: ['红方', '蓝方'],
  junqi: ['红方', '蓝方'],
};

const sideName = (game: GameState, id: string, turn: 0 | 1) =>
  (SIDE[id] ?? ['先手', '后手'])[turn];

/** 从 sprite 路径取出棋子名，常见颜色/英文转中文。 */
const NAME: Record<string, string> = {
  mine: '地雷', flag: '军旗',
  commander: '司令', general: '军长', division: '师长', brigade: '旅长', regiment: '团长',
  battalion: '营长', company: '连长', platoon: '排长', engineer: '工兵', bomb: '炸弹',
};
function pieceName(sprite: string): string {
  const file = sprite.split('/').pop()!.replace(/\.svg$/, '');
  const kind = file.replace(/^[01]-/, '');          // 去掉先/后手前缀
  const plain = kind.replace(/^(black|white|red|yellow|blue)-/, ''); // 去掉颜色前缀
  return NAME[plain] ?? plain;
}

const keyOf = (n: ViewNode) => `${n.sprite}|${n.id}`;
const pieceNodes = (nodes: ViewNode[]) => nodes.filter(n => n.sprite);

/* ---------------- 将棋标准记谱 ---------------- */

type ShPiece = { owner: 0 | 1; kind: string; promo: boolean };
type ShData = {
  board: (ShPiece | null)[][];
  hand: Record<0 | 1, string[]>;
  selected: string | null;
  dropKind: string | null;
  pending: { fr: number; fc: number; tr: number; tc: number } | null;
  last: string | null;
};

const SH_RANKS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const SH_NAME: Record<string, string> = { R: '飛', B: '角', G: '金', S: '銀', N: '桂', L: '香', P: '歩' };
const SH_PROMO: Record<string, string> = { R: '龍', B: '馬', S: '成銀', N: '成桂', L: '成香', P: 'と' };
const SH_PROMOTABLE = new Set(['R', 'B', 'S', 'N', 'L', 'P']);
const shEq = (a: ShPiece | null, b: ShPiece | null) =>
  a === b || (!!a && !!b && a.owner === b.owner && a.kind === b.kind && a.promo === b.promo);
// 筋（列）从右往左 1-9、段（行）从上往下 1-9：先手在下方，file = 9 - c，rank = r + 1
const shSq = (r: number, c: number) => `${9 - c}${SH_RANKS[r]}`;
const shZone = (r: number, owner: 0 | 1) => owner === 0 ? r <= 2 : r >= 6;
const shPieceName = (p: ShPiece) =>
  p.promo ? SH_PROMO[p.kind] : p.kind === 'K' ? (p.owner === 0 ? '玉' : '王') : SH_NAME[p.kind];

/** 将棋专用：▲/△ + 筋段 + 棋子（成/不成/打/同）。 */
function shogiNotation(prev: GameState, next: GameState): string | null {
  const d0 = prev.data as ShData, d1 = next.data as ShData;
  if (!Array.isArray(d0.board) || !Array.isArray(d1.board)) return null;
  const mark = prev.turn === 0 ? '▲' : '△';

  // 升级决策落定（点棋盘上的「升级/不升级」）：上一帧带着 pending
  if (d0.pending) {
    const { fr, fc, tr, tc } = d0.pending;
    const piece = d0.board[fr]?.[fc];
    const now = d1.board[tr]?.[tc];
    if (!piece || !now) return null;
    const same = !!d0.last && d0.last === `${tr},${tc}`;
    if (now.promo && !piece.promo) return `${mark}${same ? '同' : shSq(tr, tc)}${SH_NAME[piece.kind]}成`;
    return `${mark}${same ? '同' : shSq(tr, tc)}${shPieceName(now)}不成`;
  }

  // 棋盘差分：未动的格子跳过，余下的 removed/added 按(owner+棋种)配对成「移动」，
  // 同格换子（被吃）不配对，配不上的 added 即「打入」。
  type Loc = { r: number; c: number; p: ShPiece };
  const before: Loc[] = [], after: Loc[] = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const b0 = d0.board[r][c], b1 = d1.board[r][c];
    if (shEq(b0, b1)) continue;
    if (b0) before.push({ r, c, p: b0 });
    if (b1) after.push({ r, c, p: b1 });
  }

  const pairs: { from: Loc; to: Loc; promoted: boolean }[] = [];
  const usedTo = new Set<number>();
  for (const f of before) {
    let exact = -1, loose = -1;
    for (let i = 0; i < after.length; i++) {
      if (usedTo.has(i)) continue;
      const a = after[i];
      if (a.p.owner !== f.p.owner || a.p.kind !== f.p.kind) continue;
      if (a.r === f.r && a.c === f.c) continue;   // 同格换子 = 被吃的子，不是移动
      if (a.p.promo === f.p.promo) { exact = i; break; }
      if (loose < 0) loose = i;
    }
    const i = exact >= 0 ? exact : loose;
    if (i >= 0) {
      usedTo.add(i);
      pairs.push({ from: f, to: after[i], promoted: after[i].p.promo && !f.p.promo });
    }
  }
  const drops = after.filter((_, i) => !usedTo.has(i));

  if (pairs.length) {
    // 成：原始棋子名 + 成（▲2二角成）；已升过级的驹用升级名（龍/馬/…）
    return pairs.map(mm => {
      const sm = !!d0.last && d0.last === `${mm.to.r},${mm.to.c}`;
      const ch = mm.promoted ? SH_NAME[mm.to.p.kind] : shPieceName(mm.to.p);
      // 走进/走出/经过敌阵却没升级：标准记谱标「不成」
      const couldPromote = SH_PROMOTABLE.has(mm.to.p.kind) && !mm.to.p.promo
        && (shZone(mm.from.r, mm.to.p.owner) || shZone(mm.to.r, mm.to.p.owner));
      const tail = mm.promoted ? '成' : (couldPromote ? '不成' : '');
      return `${mark}${sm ? '同' : shSq(mm.to.r, mm.to.c)}${ch}${tail}`;
    }).join('');
  }
  if (drops.length === 1) {
    const d = drops[0];
    return `${mark}${shSq(d.r, d.c)}${shPieceName(d.p)}打`;
  }
  return null;
}

/**
 * 对比前后两帧的棋子，生成可读着法。
 * 思路：新增棋子=落子/打入，消失棋子=起点或被吃，同名棋子换位=移动。
 */
export function moveNotation(game: Game, prev: GameState, next: GameState): string {
  // 牌类/单人游戏没有棋盘棋子差异，直接用走子消息
  if (game.cardGame || game.solo) {
    return next.message || '操作';
  }
  // 将棋用标准记谱（▲7六歩 / △同歩 / ▲2二角成 / ▲4五飛打）
  if (game.id === 'shogi') {
    const s = shogiNotation(prev, next);
    if (s) return s;
  }
  const side = sideName(next, game.id, prev.turn);
  // 国象升变：棋谱要能看出选的是后/车/象/马，而不是笼统的「落子」
  if (game.id === 'chess' && next.data?.promoChoice && next.data.promoChoice !== prev.data?.promoChoice) {
    const [sq, kind] = String(next.data.promoChoice).split('=');
    const [r, c] = sq.split(',').map(Number);
    const alg = `${String.fromCharCode(97 + c)}${8 - r}`;
    const cn: Record<string, string> = { Q: '后', R: '车', B: '象', N: '马' };
    return `${side}兵 ${alg}=${kind}（升${cn[kind] ?? kind}）`;
  }
  try {
    const before = pieceNodes(game.view(prev).nodes);
    const after = pieceNodes(game.view(next).nodes);
    const bMap = new Map(before.map(n => [keyOf(n), n]));
    const aMap = new Map(after.map(n => [keyOf(n), n]));

    const added = after.filter(n => !bMap.has(keyOf(n)));
    const removed = before.filter(n => !aMap.has(keyOf(n)));

    // 变化太复杂（如黑白棋一次翻多子）时用走子消息兜底
    if (added.length + removed.length > 6) {
      return next.message && !next.message.includes('轮到') ? next.message : `${side}行棋`;
    }

    const movePairs: { from: string; to: string; name: string }[] = [];
    const used = new Set<number>();
    for (const a of added) {
      const idx = removed.findIndex((r, i) => !used.has(i) && r.sprite === a.sprite);
      if (idx >= 0) {
        used.add(idx);
        movePairs.push({ from: removed[idx].id, to: a.id, name: pieceName(a.sprite!) });
      }
    }
    const eaten = removed.filter((_, i) => !used.has(i));

    if (movePairs.length) {
      return movePairs.map(p => `${side}${p.name} ${p.from}→${p.to}`).join('；')
        + (eaten.length ? `（吃${eaten.map(r => pieceName(r.sprite!)).join('、')}）` : '');
    }
    if (added.length === 1) {
      return `${side}落子于 ${added[0].id}`;
    }
    if (removed.length && next.message && !next.message.includes('轮到')) return next.message;
  } catch {
    // view 解析失败时退化为通用描述
  }
  return next.message && !next.message.includes('轮到') ? next.message : `${side}行棋`;
}

/** 判断一步是否为实质着法（值得入谱）：手数增加或分出胜负。 */
export function isRealMove(prev: GameState, next: GameState): boolean {
  return next.moves > prev.moves || next.status !== prev.status;
}
