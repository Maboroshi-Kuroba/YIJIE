/**
 * UNO 游戏状态机：三人局（1 玩家 + 2 AI），颜色/数字匹配出牌，
 * 功能牌（跳过/反转/+2/万能/万能+4），抽牌，先出完者胜。
 * 通过 Game 接口接入合集；三人座位存在 data 里（state.turn 仅作兼容）。
 */
import type { Game, GameState, GameView, GameAction, ViewNode } from '../types';
import {
  type UnoCard, type UnoColor, type CardColor, COLORS, COLOR_NAME,
  makeDeck, shuffle, canPlay, isWild, cardText, VALUE_NAME,
} from '../uno-rules';

export type UnoPhase = 'play' | 'color' | 'over';

export interface UnoData {
  phase: UnoPhase;
  hands: UnoCard[][];              // 三家手牌：0=玩家(下) 1=左AI 2=右AI
  drawPile: UnoCard[];             // 抽牌堆
  discard: UnoCard[];              // 弃牌堆，末张为顶牌
  current: number;                 // 当前行动座位
  dir: 1 | -1;                     // 出牌方向
  currentColor: CardColor;         // 当前有效颜色（万能牌后锁定）
  selected: number;                // 玩家选中手牌下标，-1 无
  pendingWild: number;             // 玩家打出万能牌待变色时，出的牌下标
  challenged: boolean;             // 本局是否已尝试质疑 +4
  winner: number;                  // -1 未定
  rnd: number;
  calledUno: boolean[];            // 各座位是否已喊 UNO
  dealSeq: number;                 // 发牌序号：每次重发递增，用于触发发牌动画
  magicUsed: boolean;              // 魔术假洗牌 CD：本局限一次，重开刷新
}

const clampSeat = (s: number) => ((s % 3) + 3) % 3;
const nextSeat = (s: number, dir: 1 | -1) => clampSeat(s + dir);
const seatName = (seat: number) => ['你', '左边', '右边'][seat] ?? `座位${seat}`;

function nextRand(d: UnoData): number {
  let x = d.rnd | 0;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  d.rnd = x >>> 0;
  return d.rnd / 4294967296;
}

/** 从抽牌堆补牌，抽空时把弃牌堆（除顶牌）洗回。 */
function drawOne(d: UnoData): UnoCard | null {
  if (!d.drawPile.length) {
    const top = d.discard.pop()!;
    d.drawPile = shuffle(d.discard, () => nextRand(d));
    d.discard = top ? [top] : [];
  }
  return d.drawPile.pop() ?? null;
}

function fresh(seed = (Math.random() * 0xffffffff) >>> 0): UnoData {
  const d: UnoData = {
    phase: 'play', hands: [[], [], []], drawPile: [], discard: [],
    current: 0, dir: 1, currentColor: 'w', selected: -1, pendingWild: -1,
    challenged: false, winner: -1, rnd: seed >>> 0 || 1, calledUno: [false, false, false],
    dealSeq: 0, magicUsed: false,
  };
  const deck = shuffle(makeDeck(), () => nextRand(d));
  for (let i = 0; i < 7; i++) for (let s = 0; s < 3; s++) d.hands[s].push(deck.pop()!);
  d.drawPile = deck;                          // 剩余牌作为抽牌堆
  // 顶牌：跳过起手功能牌，保证第一手是数字牌
  let top = d.drawPile.pop()!;
  while (isWild(top) || top.v === 'skip' || top.v === 'rev' || top.v === 'draw2') {
    d.drawPile.unshift(top); top = d.drawPile.pop()!;
  }
  d.discard = [top];
  d.currentColor = top.c;
  // 起手玩家随机：真 UNO 由庄家/上局赢家决定，这里每局随机一家，玩家不总是先手
  d.current = Math.floor(nextRand(d) * 3) % 3;
  return d;
}

function clone(d: UnoData): UnoData {
  return {
    ...d,
    hands: d.hands.map(h => h.map(c => ({ ...c }))),
    drawPile: d.drawPile.map(c => ({ ...c })),
    discard: d.discard.map(c => ({ ...c })),
    calledUno: [...d.calledUno],
  };
}

function stateWith(d: UnoData, message: string, prev?: GameState): GameState {
  if (prev) {
    return {
      ...prev, turn: (d.current === 0 ? 0 : 1) as 0 | 1,
      status: d.phase === 'over' ? (d.winner === 0 ? 'win0' : 'win1') : 'playing',
      message, data: d, moves: prev.moves + 1,
    };
  }
  return { turn: (d.current === 0 ? 0 : 1) as 0 | 1, status: 'playing', message, data: d, moves: 0 };
}

export function unoInit(seed?: number): GameState {
  const d = fresh(seed);
  const top = d.discard[d.discard.length - 1];
  const who = d.current === 0 ? '你先出牌' : `${seatName(d.current)}先出牌`;
  return stateWith(d, `开局：${who}，顶牌 ${cardText(top)}，出同色或同数字`);
}

/** 本局能否魔术假洗牌：刚发完牌（弃牌堆只有顶牌）、CD 未用。
 *  起手随机后 current 未必是玩家，不能用 current===0 判断「没动过」，改看弃牌堆长度。 */
export function unoCanMagic(d: UnoData): boolean {
  return d.phase === 'play' && !d.magicUsed
    && d.discard.length === 1 && d.hands.length === 3
    && d.hands.every(h => h.length === 7)
    && d.calledUno.every(x => !x);
}

/**
 * 魔术假洗牌：玩家在面板里把整副 108 张排好顺序，按该顺序重发。
 * base 牌序约定 = [你7张, 左AI7张, 右AI7张, 抽牌堆…, 顶牌]（见 renderUnoTable）。
 * 前 7 张发给你，接着 7+7 给两家 AI；之后从牌堆末尾找第一张数字牌作顶牌，
 * 其余进抽牌堆。桌面上看到的「洗牌」只是演的，牌序完全由玩家决定。
 * 每局限一次；重开一局由 fresh() 刷新 CD。
 */
export function unoMagicShuffle(s: GameState, perm: number[]): GameState {
  const d = clone(s.data as UnoData);
  if (!unoCanMagic(d)) return s;
  const base = [...d.hands[0], ...d.hands[1], ...d.hands[2], ...d.drawPile, ...d.discard];
  if (base.length !== 108 || perm.length !== 108) return s;
  if (perm.some(p => !Number.isInteger(p) || p < 0 || p >= 108) || new Set(perm).size !== 108) return s;
  const deck = perm.map(i => base[i]);

  d.hands = [deck.slice(0, 7), deck.slice(7, 14), deck.slice(14, 21)];
  const rest = deck.slice(21);
  // 顶牌必须是数字牌（与 fresh 一致：从堆尾往前找，功能牌留在抽牌堆里）
  let topAt = -1;
  for (let i = rest.length - 1; i >= 0; i--) {
    const c = rest[i];
    if (!isWild(c) && c.v !== 'skip' && c.v !== 'rev' && c.v !== 'draw2') { topAt = i; break; }
  }
  if (topAt < 0) topAt = rest.length - 1;   // 兜底：整副牌里数字牌占多数，实际不会走到
  const top = rest.splice(topAt, 1)[0];
  d.drawPile = rest;
  d.discard = [top];
  d.currentColor = top.c as CardColor;
  d.current = 0;
  d.dir = 1;
  d.selected = -1;
  d.pendingWild = -1;
  d.challenged = false;
  d.winner = -1;
  d.calledUno = [false, false, false];
  d.phase = 'play';
  d.dealSeq = (d.dealSeq ?? 0) + 1;
  d.magicUsed = true;
  return stateWith(d, `顶牌 ${cardText(top)}，请出牌`, s);
}

/** 玩家点击手牌：切换选中（仅在可出牌时允许选）。 */
export function unoToggleSelect(s: GameState, idx: number): GameState {
  const d = s.data as UnoData;
  if (d.phase !== 'play' || d.current !== 0) return s;
  const card = d.hands[0][idx];
  if (!card) return s;
  const top = d.discard[d.discard.length - 1];
  if (!canPlay(card, top, d.currentColor)) {
    return { ...s, message: `${cardText(card)} 不能压 ${cardText(top)}（颜色/数字不符）` };
  }
  const next = clone(d);
  next.selected = next.selected === idx ? -1 : idx;
  return { ...s, data: next, message: next.selected >= 0 ? `已选 ${cardText(card)}` : '已取消选择' };
}

/** 结算功能牌效果并把行动权交给下一家。 */
function resolveCard(d: UnoData, seat: number, card: UnoCard, chosenColor?: UnoColor): string {
  let skipNext = false;
  let extraDraw = 0;
  const before = seatName(seat);
  const text = cardText(card);
  let effect = '';

  if (isWild(card)) {
    const color = chosenColor ?? COLORS[0];
    d.currentColor = color;
    effect = `，指定${COLOR_NAME[color]}`;
  } else {
    d.currentColor = card.c as CardColor;
  }

  switch (card.v) {
    case 'skip': skipNext = true; effect += '，跳过下家'; break;
    case 'rev': d.dir = d.dir === 1 ? -1 : 1; effect += '，方向反转'; break;
    case 'draw2': extraDraw = 2; skipNext = true; effect += '，下家抽 2 张'; break;
    case 'wild4': extraDraw = 4; skipNext = true; effect += '，下家抽 4 张'; break;
    default: break;
  }

  let victim = nextSeat(seat, d.dir);
  if (extraDraw) {
    for (let i = 0; i < extraDraw; i++) {
      const c = drawOne(d);
      if (c) d.hands[victim].push(c);
    }
  }
  if (skipNext) victim = nextSeat(victim, d.dir);
  d.current = victim;
  return `${before} 出 ${text}${effect} → 轮到 ${seatName(victim)}`;
}

/** 打出一张牌（seat=0 时用选中牌；其他座位需传 idx）。万能牌进入变色阶段。 */
export function unoPlay(s: GameState, seat: number, idx?: number): GameState {
  const d = clone(s.data as UnoData);
  if (d.phase !== 'play' || d.current !== seat) return s;
  const at = idx ?? d.selected;   // 传入下标优先（AI / 测试），否则用玩家选中项
  if (at < 0 || at >= d.hands[seat].length) return s;
  const card = d.hands[seat][at];
  const top = d.discard[d.discard.length - 1];
  if (!canPlay(card, top, d.currentColor)) {
    return stateWith(d, `${cardText(card)} 不能压 ${cardText(top)}`, s);
  }
  d.hands[seat].splice(at, 1);
  d.selected = -1;
  d.calledUno[seat] = false;
  d.discard.push(card);             // 打出的牌立即进入弃牌堆（含万能牌）

  // 手牌出完 → 胜利
  if (!d.hands[seat].length) {
    d.phase = 'over';
    d.winner = seat;
    d.current = seat;
    return {
      ...s, data: d, moves: s.moves + 1,
      turn: (seat === 0 ? 0 : 1) as 0 | 1,
      status: seat === 0 ? 'win0' : 'win1',
      message: `${seatName(seat)} 出完手牌！${seat === 0 ? '你赢了！' : `${seatName(seat)} 获胜`}`,
    };
  }

  if (isWild(card)) {
    d.phase = 'color';
    d.pendingWild = seat;
    return stateWith(d, `${seatName(seat)} 打出 ${cardText(card)}，请选择颜色`, s);
  }

  // 出到剩一张时自动提示喊 UNO（此处不强制，玩家可点「喊 UNO」）
  const msg = resolveCard(d, seat, card);
  return stateWith(d, d.hands[seat].length === 1
    ? `${msg}｜注意：${seatName(seat)} 只剩 1 张！` : msg, s);
}

/** 万能牌变色：玩家选颜色后结算效果。 */
export function unoChooseColor(s: GameState, color: UnoColor): GameState {
  const d = clone(s.data as UnoData);
  if (d.phase !== 'color') return s;
  const seat = d.pendingWild;
  const wild = d.discard[d.discard.length - 1];  // 就是刚打出的万能牌
  d.phase = 'play';
  d.pendingWild = -1;
  const msg = resolveCard(d, seat, wild, color);
  return stateWith(d, `指定了${COLOR_NAME[color]}，${msg}`, s);
}

/** 抽一张牌（无牌可出时）。抽到后可立即出（留在手上，下回合或本回合再出）。 */
export function unoDraw(s: GameState, seat: number): GameState {
  const d = clone(s.data as UnoData);
  if (d.phase !== 'play' || d.current !== seat) return s;
  const card = drawOne(d);
  if (!card) return stateWith(d, '牌堆空了', s);
  d.hands[seat].push(card);
  const top = d.discard[d.discard.length - 1];
  // 抽到能出的牌则留在手上，turn 不变（玩家可立即出）；否则直接过给下家
  if (!canPlay(card, top, d.currentColor)) {
    d.current = nextSeat(seat, d.dir);
    return stateWith(d, `${seatName(seat)} 抽了一张，不能出 → 轮到 ${seatName(d.current)}`, s);
  }
  if (seat === 0) d.selected = d.hands[0].length - 1;
  return stateWith(d, `${seatName(seat)} 抽到 ${cardText(card)}，可以立即打出`, s);
}

/** 主动过（抽到可出的牌后选择不出）。 */
export function unoPass(s: GameState, seat: number): GameState {
  const d = clone(s.data as UnoData);
  if (d.phase !== 'play' || d.current !== seat) return s;
  d.selected = -1;
  d.current = nextSeat(seat, d.dir);
  return stateWith(d, `${seatName(seat)} 过 → 轮到 ${seatName(d.current)}`, s);
}

/** 喊 UNO：手牌恰好剩 1 张时有效。 */
export function unoCallUno(s: GameState, seat: number): GameState {
  const d = clone(s.data as UnoData);
  if (d.hands[seat].length !== 1) return { ...s, message: '要剩最后一张牌才能喊 UNO' };
  d.calledUno[seat] = true;
  return stateWith(d, `${seatName(seat)} 喊 UNO！`, s);
}

/** 玩家提示：自动选中第一张能出的牌。 */
export function unoHint(s: GameState): GameState {
  const d = clone(s.data as UnoData);
  if (d.phase !== 'play' || d.current !== 0) return s;
  const top = d.discard[d.discard.length - 1];
  const idx = d.hands[0].findIndex(c => canPlay(c, top, d.currentColor));
  if (idx < 0) return { ...s, data: d, message: '没有能出的牌，点「抽牌」' };
  d.selected = idx;
  return { ...s, data: d, message: `提示：出 ${cardText(d.hands[0][idx])}` };
}

/** AI 判断某座位是否无牌可出。 */
export function unoPlayableIdx(s: GameState, seat: number): number[] {
  const d = s.data as UnoData;
  const top = d.discard[d.discard.length - 1];
  return d.hands[seat].map((c, i) => canPlay(c, top, d.currentColor) ? i : -1).filter(i => i >= 0);
}

/* ---------------- Game 接口 ---------------- */
export const uno: Game = {
  id: 'uno',
  name: 'UNO',
  icon: '🃏',
  desc: '经典 coloring 卡牌，匹配颜色或数字，先出完者胜',
  cardGame: true,
  rules: [
    '三人局：你 + 两位 AI，各发 7 张。轮到你时出一张与顶牌同色、或同数字/同符号的牌。',
    '功能牌：跳过（跳下家）、反转（改方向）、+2（下家抽两张并跳过）。',
    '万能牌可指定任意颜色；万能+4 再让下家抽四张并跳过。',
    '没有能出的牌就点「抽牌」：抽到能出的可立即打出，否则自动过。',
    '出到只剩一张要记得点「喊 UNO」。谁先出完手牌谁赢。',
    '可选「🪄 我要洗牌」：开局还没出牌时，把整副 108 张按你想要的顺序排好再发，前 7 张发给你、接着 7+7 给两家 AI，其余进抽牌堆。每局限一次，重开刷新。',
  ],
  init: () => unoInit(),
  view: (s): GameView => ({
    width: 1, height: 1,
    nodes: [{ id: '__cardgame__', x: 0, y: 0, w: 1, h: 1, label: '' }],
  }),
  click: (s, id) => {
    const n = Number(id);
    return Number.isInteger(n) ? unoToggleSelect(s, n) : s;
  },
  actions: (s): GameAction[] => {
    const d = s.data as UnoData;
    if (d.phase === 'color') return (COLORS as string[]).map(c => ({ id: `color-${c}`, label: COLOR_NAME[c as UnoColor] }));
    if (d.phase === 'over') return [];
    if (d.current !== 0) return [{ id: 'wait', label: `${seatName(d.current)} 行动中…` }];
    return [
      { id: 'play', label: '出牌' },
      { id: 'draw', label: '抽牌' },
      { id: 'uno', label: '喊 UNO' },
      { id: 'hint', label: '提示' },
      { id: 'clear', label: '取消选择' },
    ];
  },
  action: (s, id) => {
    const d = s.data as UnoData;
    if (id === 'wait') return s;
    if (id.startsWith('magic-deck:')) {
      return unoMagicShuffle(s, id.slice(11).split(',').map(Number));
    }
    if (d.phase === 'color') {
      if (!id.startsWith('color-')) return s;
      return unoChooseColor(s, id.slice(6) as UnoColor);
    }
    if (id === 'play') return unoPlay(s, d.current);
    if (id === 'draw') return unoDraw(s, d.current);
    if (id === 'uno') return unoCallUno(s, d.current);
    if (id === 'hint') return unoHint(s);
    if (id === 'clear') { const n = clone(d); n.selected = -1; return { ...s, data: n }; }
    return s;
  },
};

export { seatName as unoSeatName };
export { VALUE_NAME, cardText, canPlay, isWild };
