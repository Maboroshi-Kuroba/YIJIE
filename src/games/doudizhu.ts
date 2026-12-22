/**
 * 斗地主游戏状态机：三人局（1 玩家 + 2 AI），叫分定地主，出牌压牌，胜负结算。
 * 通过 Game 接口接入合集；三人座位存在 data 里（state.turn 仅作兼容）。
 */
import type { Game, GameState, GameAction, GameView, ViewNode, HandGroup } from '../types';
import {
  type Card, type Combo, parseCombo, beats, shuffledSuitedDeck, sortSuited,
  candidateCombos, typeName, cardLabel, suitCardLabel, suitPower,
} from '../doudizhu-rules';

export type Phase = 'bid' | 'play' | 'over';

export interface DdData {
  phase: Phase;
  hands: Card[][];                       // 三家手牌，seat 0=玩家(下) 1=左AI 2=右AI
  handSuits: number[][];                 // 与 hands 对齐的真实花色（0♠1♥2♣3♦，王=-1）
  bottom: Card[];                        // 三张底牌
  bottomSuits: number[];                 // 底牌花色
  suitMode: boolean;                     // 是否玩花色：同点数按 ♦<♣<♥<♠ 比大小
  current: number;                       // 当前行动座位
  landlord: number;                      // -1 未定
  bids: number[];                        // 每家叫分：-1 未叫 / 0 不叫 / 1..3
  bidStart: number;
  bidTurns: number;
  highest: number;
  highestSeat: number;
  selected: number[];                    // 玩家选中的手牌下标
  lastCombo: Combo | null;
  lastSeat: number;                      // 上一手出牌者，-1 无
  passCount: number;                     // 连续不出数
  plays: { seq: number; seat: number; cards: Card[]; suits: number[]; type: string; suitText?: string }[];  // 出牌记录（渲染用，seq 稳定定位）
  deskFrom: number;                     // 桌面当前一轮的首手 seq；更早的牌已收走
  winner: number;                        // -1 未定 / 0 地主胜 / 1 农民胜
  rnd: number;                           // 简易随机种子
  dealSeq: number;                       // 发牌序号：每次重发递增，用于触发发牌动画
  magicUsed: boolean;                    // 魔术假洗牌 CD：每把限一次，打完这把刷新
  groups: HandGroup[];                   // 理牌分区：整手牌拆成的牌型区（下标随出牌失效）
}

const clampSeat = (s: number) => ((s % 3) + 3) % 3;
const nextSeat = (s: number) => clampSeat(s + 1);

function nextRand(d: DdData): number {
  // xorshift32，保证 AI 搜索可复现
  let x = d.rnd | 0;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  d.rnd = x >>> 0;
  return d.rnd / 4294967296;
}

/** 用给定的整副牌（前 3 张为底牌，随后依次是三家手牌）发牌。 */
function applyDeck(d: DdData, deck: { rank: Card; suit: number }[]) {
  d.dealSeq = (d.dealSeq ?? 0) + 1;
  const bottom = deck.slice(0, 3);
  d.bottom = bottom.map(c => c.rank);
  d.bottomSuits = bottom.map(c => c.suit);
  d.hands = [];
  d.handSuits = [];
  for (let seat = 0; seat < 3; seat++) {
    const part = deck.slice(3 + seat * 17, 3 + (seat + 1) * 17);
    const sorted = sortSuited(part.map(c => c.rank), part.map(c => c.suit));
    d.hands.push(sorted.ranks);
    d.handSuits.push(sorted.suits);
  }
  d.bids = [-1, -1, -1];
  d.bidTurns = 0;
  d.highest = 0;
  d.highestSeat = -1;
  d.landlord = -1;
  d.current = d.bidStart;
  d.selected = [];
  d.lastCombo = null;
  d.lastSeat = -1;
  d.passCount = 0;
  d.plays = [];
  d.deskFrom = 1;
  d.winner = -1;
  d.groups = [];
  d.phase = 'bid';
}

function deal(d: DdData) {
  applyDeck(d, shuffledSuitedDeck(() => nextRand(d)));
}

function fresh(seed = (Math.random() * 0xffffffff) >>> 0, suitMode = false): DdData {
  const d: DdData = {
    phase: 'bid', hands: [], handSuits: [], bottom: [], bottomSuits: [], suitMode,
    current: 0, landlord: -1,
    bids: [-1, -1, -1], bidStart: 0, bidTurns: 0,
    highest: 0, highestSeat: -1, selected: [], lastCombo: null, lastSeat: -1,
    passCount: 0, plays: [], deskFrom: 1, winner: -1, rnd: seed >>> 0 || 1, dealSeq: 0, magicUsed: false, groups: [],
  };
  d.bidStart = Math.floor(nextRand(d) * 3);
  deal(d);
  return d;
}

/** 出牌播报：每张牌都带真实花色，例如「黑桃3 红桃K」。 */
function playLabel(cards: Card[], suits: number[]): string {
  return cards.map((c, i) => suitCardLabel(c, suits[i] ?? 0)).join(' ');
}

/** 玩花色时补充主花色，战力槽位 0♦ 1♣ 2♥ 3♠。 */
function mainSuitText(power?: number): string {
  return power === undefined ? '' : `（主花色 ${['方块', '梅花', '红桃', '黑桃'][power] ?? ''}）`;
}

function stateWith(d: DdData, message: string, prev?: GameState): GameState {
  if (prev) {
    return { ...prev, turn: d.current as 0 | 1, message, data: d, moves: prev.moves + 1 };
  }
  return { turn: d.current as 0 | 1, status: 'playing', message, data: d, moves: 0 };
}

function clone(d: DdData): DdData {
  return {
    ...d,
    hands: d.hands.map(h => [...h]),
    handSuits: d.handSuits.map(h => [...h]),
    bottom: [...d.bottom],
    bottomSuits: [...d.bottomSuits],
    bids: [...d.bids],
    selected: [...d.selected],
    plays: d.plays.map(p => ({ ...p, cards: [...p.cards], suits: [...p.suits] })),
    lastCombo: d.lastCombo ? { ...d.lastCombo, cards: [...d.lastCombo.cards] } : null,
    groups: (d.groups ?? []).map(g => ({ ...g, indices: [...g.indices] })),
  };
}

/* ---------------- 对外操作 ---------------- */

export function ddInit(seed?: number, suitMode = false): GameState {
  const d = fresh(seed, suitMode);
  return stateWith(d, '叫地主阶段：请选择叫分或「不叫」');
}

/** 切换玩法（花色开/关）：只改变比牌规则，保留当前手牌与牌局进度。 */
export function ddSetSuitMode(s: GameState, suitMode: boolean): GameState {
  const d = clone(s.data as DdData);
  if (d.suitMode === suitMode) return s;
  d.suitMode = suitMode;
  d.selected = [];
  d.groups = [];   // 比牌规则变了，分区失效
  return { ...s, data: d, message: `${suitMode ? '已开启' : '已关闭'}玩花色` };
}

/**
 * 魔术假洗牌：玩家在面板里把整副牌排好顺序后，按原发牌规则重新发。
 * 桌面上看到的「洗牌」只是演的（完全假洗牌）；每把限一次，打完这把刷新。
 * base 牌序 = [底牌3张, 你17张, 左AI17张, 右AI17张]，perm 是对 base 的排列。
 */
export function ddMagicShuffle(s: GameState, perm: number[]): GameState {
  const d = clone(s.data as DdData);
  if (d.phase !== 'bid' || d.magicUsed) return s;
  const base: { rank: Card; suit: number }[] = [];
  for (let i = 0; i < d.bottom.length; i++) base.push({ rank: d.bottom[i], suit: d.bottomSuits[i] ?? 0 });
  for (let seat = 0; seat < 3; seat++)
    for (let i = 0; i < d.hands[seat].length; i++) base.push({ rank: d.hands[seat][i], suit: d.handSuits[seat][i] ?? 0 });
  if (base.length !== 54 || perm.length !== 54) return s;
  if (perm.some(p => !Number.isInteger(p) || p < 0 || p >= 54) || new Set(perm).size !== 54) return s;
  applyDeck(d, perm.map(i => base[i]));
  d.magicUsed = true;
  return stateWith(d, '请叫分', s);
}

/** 叫分。score=0 表示不叫；必须高于当前最高分（除非不叫）。 */
export function ddBid(s: GameState, seat: number, score: number): GameState {
  const d = clone(s.data as DdData);
  if (d.phase !== 'bid' || d.current !== seat) return s;
  if (score < 0 || score > 3) return s;
  if (score !== 0 && score <= d.highest) return s;
  d.bids[seat] = score;
  if (score > d.highest) { d.highest = score; d.highestSeat = seat; }
  d.bidTurns++;

  if (score === 3) return finishBid(s, d);
  if (d.bidTurns >= 3) {
    if (d.highestSeat < 0 || d.highest === 0) {
      // 都不叫：重新发牌
      deal(d);
      return stateWith(d, '都不叫，重新发牌：请选择叫分或「不叫」', s);
    }
    return finishBid(s, d);
  }
  d.current = nextSeat(d.current);
  return stateWith(d, `${seatName(seat)} ${score ? `叫 ${score} 分` : '不叫'}，轮到 ${seatName(d.current)}`, s);
}

function finishBid(s: GameState, d: DdData): GameState {
  d.landlord = d.highestSeat >= 0 ? d.highestSeat : d.bidStart;
  // 底牌连同花色一起并入地主手牌，并按同花色规则重排
  const merged = sortSuited(
    [...d.hands[d.landlord], ...d.bottom],
    [...d.handSuits[d.landlord], ...d.bottomSuits],
  );
  d.hands[d.landlord] = merged.ranks;
  d.handSuits[d.landlord] = merged.suits;
  d.current = d.landlord;
  d.phase = 'play';
  d.lastCombo = null;
  d.lastSeat = -1;
  d.passCount = 0;
  d.plays = [];
  return stateWith(d, `${seatName(d.landlord)} 当地主，拿到 ${d.bottom.length} 张底牌，请出牌`, s);
}

export const seatName = (seat: number) => ['你', '左边', '右边'][seat] ?? `座位${seat}`;

/** 玩家点击手牌：切换选中。 */
export function ddToggleSelect(s: GameState, idx: number): GameState {
  const d = clone(s.data as DdData);
  if (d.phase !== 'play' || d.current !== 0) return s;
  if (idx < 0 || idx >= d.hands[0].length) return s;
  const i = d.selected.indexOf(idx);
  if (i >= 0) d.selected.splice(i, 1); else d.selected.push(idx);
  return { ...s, data: d };             // 不计手，仅更新状态
}

/** 清空选择。 */
export function ddClearSelect(s: GameState): GameState {
  const d = clone(s.data as DdData);
  d.selected = [];
  return { ...s, data: d };
}

/** 从当前选中下标取出牌，识别牌型并打出。 */
export function ddPlay(s: GameState, seat: number, indices?: number[]): GameState {
  const d = clone(s.data as DdData);
  if (d.phase !== 'play' || d.current !== seat) return s;
  const sel = indices ?? (seat === 0 ? d.selected : []);
  if (!sel.length) return s;
  const hand = d.hands[seat];
  const handSuits = d.handSuits[seat];
  const cards = sel.map(i => hand[i]);
  const cardSuits = sel.map(i => handSuits[i]);
  if (cards.some(c => c === undefined)) return s;
  const combo = parseCombo(cards, cardSuits);
  if (!combo) return stateWith(d, `「${playLabel(cards, cardSuits)}」不是合法牌型`, s);
  if (!beats(combo, d.lastCombo, d.suitMode)) return stateWith(d, `压不过上一手（${d.lastCombo ? typeName(d.lastCombo.type) : ''}）`, s);

  // 从大到小移除，手牌与花色同步
  const remove = [...sel].sort((a, b) => b - a);
  for (const i of remove) { hand.splice(i, 1); handSuits.splice(i, 1); }
  // 牌与花色必须一起排序，否则桌面小牌的角标会配错花色
  const sorted = sortSuited(cards, cardSuits);
  const label = playLabel(sorted.ranks, sorted.suits);
  d.plays.push({
    seq: (d.plays[d.plays.length - 1]?.seq ?? 0) + 1,
    seat, cards: sorted.ranks, suits: sorted.suits,
    type: typeName(combo.type), suitText: label,
  });
  d.lastCombo = combo;
  d.lastSeat = seat;
  d.passCount = 0;
  d.selected = [];
  d.groups = [];   // 手牌下标已变，分区作废

  if (hand.length === 0) {
    d.phase = 'over';
    d.winner = seat === d.landlord ? 0 : 1;
    return {
      ...s, turn: seat as 0 | 1, data: d, moves: s.moves + 1,
      status: d.winner === 0 ? 'win0' : 'win1',
      message: `${seatName(seat)} 出完牌！${d.winner === 0 ? '地主胜' : '农民胜'}`,
    };
  }
  d.current = nextSeat(seat);
  return stateWith(d, `${seatName(seat)} 出 ${typeName(combo.type)} ${label}${mainSuitText(d.suitMode ? combo.mainSuit : undefined)}`, s);
}

/** 不出。仅在有上一手且不是自己刚出时允许；两人连续不出则由上一出牌者重新领出。 */
export function ddPass(s: GameState, seat: number): GameState {
  const d = clone(s.data as DdData);
  if (d.phase !== 'play' || d.current !== seat) return s;
  if (!d.lastCombo || d.lastSeat === seat) return stateWith(d, '本轮由你先出，不能不出', s);
  d.passCount++;
  d.plays.push({ seq: (d.plays[d.plays.length - 1]?.seq ?? 0) + 1, seat, cards: [], suits: [], type: '不出' });
  d.selected = [];
  if (d.passCount >= 2) {
    // 两家不出 → 由「上一手出牌者」重新领出（回到 lastSeat），
    // 不是从第二个不出的人往后数（那样会轮到第一个不出的人，是错的）。
    const leader = d.lastSeat;
    d.deskFrom = (d.plays[d.plays.length - 1]?.seq ?? 0) + 1;
    d.lastCombo = null;
    d.lastSeat = -1;
    d.passCount = 0;
    // plays 留作完整流水；deskFrom 之前的牌已收走，不再摊在桌面
    d.current = leader >= 0 ? leader : nextSeat(nextSeat(seat));
    return stateWith(d, `${seatName(d.current)} 两家不出，重新领出`, s);
  }
  d.current = nextSeat(seat);
  return stateWith(d, `${seatName(seat)} 不出`, s);
}

/** 提示：选中一组能压过上一手的最小出牌；无牌可压则清空并提示。 */
export function ddHint(s: GameState): GameState {
  const d = clone(s.data as DdData);
  if (d.phase !== 'play' || d.current !== 0) return s;
  const all = candidateCombos(d.hands[0], d.handSuits[0], d.suitMode);
  const ok = all.filter(c => beats(c, d.lastCombo, d.suitMode));
  if (!ok.length) {
    d.selected = [];
    return { ...s, data: d, message: '没有能压过的牌，点「不出」' };
  }
  // 优先非炸弹，按 count/main 升序
  ok.sort((a, b) => {
    const wa = a.type === 'bomb' || a.type === 'rocket' ? 1000 : 0;
    const wb = b.type === 'bomb' || b.type === 'rocket' ? 1000 : 0;
    return wa - wb || a.count - b.count || a.main - b.main;
  });
  const hand = d.hands[0];
  const handSuits = d.handSuits[0];
  const pool = hand.map((c, i) => ({ c, s: handSuits[i], i }));
  const idxs: number[] = [];
  // 玩花色时按 rank+花色精确匹配，保证选中后 mainSuit 与比较结果一致
  const wantSuits = ok[0].cardSuits;
  for (let k = 0; k < ok[0].cards.length; k++) {
    const c = ok[0].cards[k];
    const wantS = wantSuits?.[k];
    const at = pool.findIndex(x => x.c === c && (wantS === undefined || x.s === wantS));
    const fallback = pool.findIndex(x => x.c === c);
    const use = at >= 0 ? at : fallback;
    if (use >= 0) { idxs.push(pool[use].i); pool.splice(use, 1); }
  }
  d.selected = idxs.sort((a, b) => a - b);
  return { ...s, data: d, message: `提示：${typeName(ok[0].type)} ${playLabel(ok[0].cards, ok[0].cardSuits ?? [])}${mainSuitText(d.suitMode ? ok[0].mainSuit : undefined)}` };
}

/** 牌型强度：理牌分区时优先拆出大牌型，避免一手牌碎成十几个单张区。 */
const DD_TIDY_TIER: Record<string, number> = {
  rocket: 100, bomb: 90, flushStraight: 80, straight: 70,
  tripleSeq: 65, doubleSeq: 60, triple2: 50, triple: 40, pair: 30, single: 10,
};

/**
 * 理牌分区：把「整手牌」贪心拆成若干个互不重叠的牌型区。
 * 每轮优先从「能压过当前桌面牌」的候选里挑最强的一手当新区，
 * 因此第一区永远是当前局面的最佳牌型；实在没有可压牌型时才退而求其次拆剩余牌。
 * 只排布、不自动选中任何牌——选牌仍由玩家点区名或点单张完成（与「提示」区分开）。
 */
export function ddSplitHand(hand: Card[], suits: number[], suitMode: boolean, last: Combo | null): HandGroup[] {
  let pool = hand.map((c, i) => ({ c, s: suits[i] ?? 0, i }));
  const groups: HandGroup[] = [];
  const MAX_GROUPS = 8;
  while (pool.length && groups.length < MAX_GROUPS) {
    const combos = candidateCombos(pool.map(x => x.c), pool.map(x => x.s), suitMode);
    if (!combos.length) break;
    const beatable = combos.filter(c => beats(c, last, suitMode));
    const from = beatable.length ? beatable : combos;   // 当前局面能压的优先
    from.sort((a, b) =>
      (DD_TIDY_TIER[b.type] ?? 0) - (DD_TIDY_TIER[a.type] ?? 0)
      || b.count - a.count || b.main - a.main);
    const want = from[0];
    const rest = [...pool];
    const idxs: number[] = [];
    for (let k = 0; k < want.cards.length; k++) {
      const c = want.cards[k], wantS = want.cardSuits?.[k];
      let at = rest.findIndex(x => x.c === c && (wantS === undefined || x.s === wantS));
      if (at < 0) at = rest.findIndex(x => x.c === c);
      if (at >= 0) { idxs.push(rest[at].i); rest.splice(at, 1); }
    }
    if (idxs.length !== want.cards.length) break;
    groups.push({
      indices: idxs.sort((a, b) => a - b),
      label: `${typeName(want.type)}·${want.cards.length}张`,
      type: want.type,
      canBeat: !!last && beatable.length > 0,   // 领出时没有「压过桌面」这回事
    });
    pool = rest;
  }
  if (pool.length) {
    groups.push({ indices: pool.map(x => x.i).sort((a, b) => a - b), label: `零散 ${pool.length} 张`, type: 'leftover', canBeat: false });
  }
  return groups;
}

/** 理牌：重排成牌型分区视图，清空已选牌但不替玩家做选择。 */
export function ddTidy(s: GameState): GameState {
  const d = clone(s.data as DdData);
  if (d.phase !== 'play' || d.current !== 0) return s;
  d.selected = [];
  d.groups = ddSplitHand(d.hands[0], d.handSuits[0], d.suitMode, d.lastCombo);
  if (!d.groups.length) return { ...s, data: d, message: '理牌：这手牌暂时分不出牌型区' };
  const first = d.groups[0];
  const lead = !d.lastCombo ? '本轮领出' : first.canBeat ? '可以压过桌面' : '没有能压过桌面的牌';
  return { ...s, data: d, message: `理牌：按当前局面分成 ${d.groups.length} 区，首区「${first.label}」· ${lead}｜点区名可选中整区` };
}

/** 点区名：手动选中整个牌型区（理牌本身不自动选牌）。 */
export function ddSelectGroup(s: GameState, n: number): GameState {
  const d = clone(s.data as DdData);
  const g = d.groups?.[n];
  if (!g || d.phase !== 'play' || d.current !== 0) return s;
  d.selected = [...g.indices];
  return { ...s, data: d, message: `已选第 ${n + 1} 区：${g.label}（${g.indices.length}张）` };
}

/* ---------------- Game 接口 ---------------- */

export const doudizhu: Game = {
  id: 'doudizhu',
  name: '斗地主',
  icon: '🂡',
  desc: '三人经典，叫分定地主，农民联手对抗',
  cardGame: true,
  rules: [
    '54 张牌三人分，各 17 张，留 3 张底牌；叫分最高者当地主并拿走底牌。',
    '地主先出，顺时针轮转；后手须出同牌型且更大的牌，或出炸弹/王炸，也可「不出」。',
    '牌型：单张、对子、三张、三带一/二、顺子（≥5）、连对（≥3对）、飞机、四带二、炸弹、王炸。',
    '两家连续不出时，由上一出牌者重新领出。先出完手牌者胜：地主出完地主胜，任一农民出完农民胜。',
    '可选玩法「玩花色」：开启后同点数、同牌型时按花色大小分胜负（♦ < ♣ < ♥ < ♠）；关闭时只看点数。切换保留当前牌局，不重新发牌；想换牌可点牌桌上方「换一手牌」。',
  ],
  init: () => ddInit(),
  view: (s): GameView => {
    const d = s.data as DdData;
    const nodes: ViewNode[] = [];
    // 牌类用专用渲染层，这里给出占位节点让通用渲染器不报错
    nodes.push({ id: '__cardgame__', x: 0, y: 0, w: 1, h: 1, label: '' });
    return { width: 1, height: 1, nodes };
  },
  click: (s, id) => {
    // 牌桌 DOM 点击走 renderer 专用路径；这里兼容数字下标
    const n = Number(id);
    return Number.isInteger(n) ? ddToggleSelect(s, n) : s;
  },
  actions: (s): GameAction[] => {
    const d = s.data as DdData;
    const list: GameAction[] = [];
    if (d.phase === 'bid') {
      if (d.current !== 0) return [{ id: 'wait', label: `${seatName(d.current)} 叫牌中…` }];
      list.push({ id: 'bid-0', label: '不叫' });
      for (let i = Math.max(d.highest + 1, 1); i <= 3; i++) list.push({ id: `bid-${i}`, label: `${i} 分` });
    } else if (d.phase === 'play') {
      if (d.current !== 0) return [{ id: 'wait', label: `${seatName(d.current)} 出牌中…` }];
      list.push({ id: 'play', label: '出牌' });
      list.push({ id: 'pass', label: '不出' });
      list.push({ id: 'hint', label: '提示' });
      list.push({ id: 'clear', label: '取消选择' });
    }
    return list;
  },
  action: (s, id) => {
    const d = s.data as DdData;
    if (id === 'wait') return s;
    if (id === 'suit-on') return ddSetSuitMode(s, true);
    if (id === 'suit-off') return ddSetSuitMode(s, false);
    if (id === 're-deal') {
      const d = clone(s.data as DdData);
      deal(d);
      return stateWith(d, '已换一手牌：请选择叫分或「不叫」', s);
    }
    if (id.startsWith('magic-deck:')) {
      return ddMagicShuffle(s, id.slice(11).split(',').map(Number));
    }
    if (d.phase === 'bid') {
      if (!id.startsWith('bid-')) return s;
      const score = Number(id.slice(4));
      // 用实时座位：玩家 UI 走这条时 current 恒为 0；AI 叫分也复用同一入口
      return ddBid(s, d.current, score);
    }
    if (id === 'play') return ddPlay(s, d.current);
    if (id === 'pass') return ddPass(s, d.current);
    if (id === 'hint') return ddHint(s);
    if (id === 'tidy') return ddTidy(s);
    if (id.startsWith('group:')) return ddSelectGroup(s, Number(id.slice(6)));
    if (id === 'clear') return ddClearSelect(s);
    return s;
  },
};

export { parseCombo, beats, candidateCombos, typeName, cardLabel };
