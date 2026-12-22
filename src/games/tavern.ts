/**
 * 双面酒馆：四人各 5 张，方片万能；每局指定一个非方片主题花色。
 * 逆时针轮流出 1~3 张；怀疑上家出的牌不全是主题牌可以「开牌」，
 * 输家吃一枪（三发里两空一实），中实弹淘汰，最后一人幸存。
 * 本模式不提供魔术控牌 / 换手牌 / AI 等级选择。
 */
import type { Game, GameState, GameAction, GameView } from '../types';
import type { AiLevel } from '../ai';

export interface TCard { id: string; suit: number; rank: number; }   // suit 0♠ 1♥ 2♣ 3♦(万能)
export const SUITS = ['♠', '♥', '♣', '♦'];
export const SUIT_NAME = ['黑桃', '红心', '梅花', '方片'];
export const RANK_NAME: Record<number, string> = {
  1: 'A', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K',
};
export const isWild = (c: TCard) => c.suit === 3;
export const isTheme = (c: TCard, theme: number) => c.suit === theme || isWild(c);
export const seatName = (s: number) => ['你', '西家', '对家', '东家'][s] ?? `座位${s}`;
export const cardText = (c: TCard) => SUITS[c.suit];   // 只看花色，点数不参与玩法

export interface Reveal {
  cards: TCard[];
  ok: boolean;          // true=开牌成功（上家受罚）
  challenger: number;
  target: number;
  live: boolean;        // false=中实弹淘汰
  shot: number;         // 抽到的弹序号
}
export interface TavernData {
  hands: TCard[][];
  theme: number;
  current: number;
  lastPlay: { seat: number; cards: TCard[] } | null;
  ammo: number[][];     // 每座 3 发：1 实 2 空
  alive: boolean[];
  outOrder: number[];   // 淘汰先后
  phase: 'play' | 'reveal' | 'over';
  reveal: Reveal | null;
  revealDismissed: boolean; // 玩家已关掉开牌结果弹窗（只是界面状态，不影响规则）
  winner: number;       // 幸存者座位，-1 未定
  selected: number[];
  impostor: number;     // 彩蛋：被双面人顶替的 AI 座位（1西/2对/3东），-1 表示本局没有
  dealSeq: number;
  rnd: number;
}

/** 彩蛋：整场约 1/4 概率随机挑一个 AI 座位换成双面人，开场定下后不随发牌换座位。 */
function rollImpostor(d: TavernData): void {
  d.impostor = rand(d) < 0.25 ? 1 + Math.floor(rand(d) * 3) : -1;
}

const nextSeat = (s: number) => (s + 3) % 4;   // 0→3→2→1→0 逆时针

function rand(d: TavernData): number {
  let x = d.rnd | 0;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  d.rnd = x >>> 0;
  return d.rnd / 4294967296;
}

function deck(d: TavernData): TCard[] {
  const out: TCard[] = [];
  for (let suit = 0; suit < 4; suit++) {
    // 方片（万能）刻意少放：13→7 张，摸到概率明显低于其他花色
    for (let rank = 1; rank <= (suit === 3 ? 7 : 13); rank++) {
      out.push({ id: `${suit}-${rank}`, suit, rank });
    }
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand(d) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function nextAlive(d: TavernData, from: number): number {
  let cur = from;
  for (let i = 0; i < 4; i++) {
    cur = nextSeat(cur);
    if (d.alive[cur]) return cur;
  }
  return from;
}

/** 下一位还能出牌的人：跳过淘汰者和手牌出完的人；全员无牌返回 -1。 */
function nextPlayable(d: TavernData, from: number): number {
  let cur = from;
  for (let i = 0; i < 4; i++) {
    cur = nextSeat(cur);
    if (d.alive[cur] && d.hands[cur].length) return cur;
  }
  return -1;
}

function dealRound(d: TavernData, start: number) {
  d.dealSeq++;
  const cards = deck(d);
  d.hands = [[], [], [], []];
  for (let seat = 0; seat < 4; seat++) {
    if (d.alive[seat]) {
      d.hands[seat] = cards.splice(0, 5).sort((a, b) => b.rank - a.rank || a.suit - b.suit);
    }
  }
  d.theme = Math.floor(rand(d) * 3);          // 0♠ / 1♥ / 2♣，绝不抽到方片
  d.lastPlay = null;
  d.phase = 'play';
  d.reveal = null;
  d.revealDismissed = false;
  d.selected = [];
  d.current = d.alive[start] ? start : nextAlive(d, start);
}

function fresh(seed = Date.now()): TavernData {
  const d: TavernData = {
    hands: [[], [], [], []], theme: 0, current: 0, lastPlay: null,
    ammo: [1, 0, 0].map(() => []), alive: [true, true, true, true], outOrder: [],
    phase: 'play', reveal: null, revealDismissed: false, winner: -1, selected: [], impostor: -1, dealSeq: 0, rnd: seed >>> 0 || 1,
  };
  d.ammo = d.alive.map(() => {
    const a = [0, 0, 1];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand(d) * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  });
  // 首局随机一家先手（后续局由出牌者接风，见 tavernNext）
  dealRound(d, Math.floor(rand(d) * 4) % 4);
  rollImpostor(d);
  return d;
}

function withData(s: GameState, d: TavernData, message: string): GameState {
  return { ...s, turn: (d.current === 0 ? 0 : 1) as 0 | 1, data: d, message, moves: s.moves + 1 };
}

export function tavernInit(seed?: number): GameState {
  const d = fresh(seed);
  const who = d.current === 0 ? '你先手' : `${seatName(d.current)}先手`;
  return { turn: (d.current === 0 ? 0 : 1) as 0 | 1, status: 'playing', data: d, moves: 0, message: `开局：${who}，主题 ${SUITS[d.theme]} ${SUIT_NAME[d.theme]}，方片是万能牌` };
}

export function tavernSelect(s: GameState, idx: number): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'play' || d.current !== 0) return s;
  const hand = d.hands[0];
  if (!hand[idx]) return s;
  const i = d.selected.indexOf(idx);
  const selected = i >= 0 ? d.selected.filter(x => x !== idx) : [...d.selected, idx].slice(-3);
  return { ...s, data: { ...d, selected } };
}

export function tavernClear(s: GameState): GameState {
  const d = s.data as TavernData;
  return { ...s, data: { ...d, selected: [] } };
}

/** 出牌：1~3 张，不必与主题花色相同。 */
/** 场上还有多人、但只剩某一家有牌时，这家不能再出牌，只能开上家的牌推进淘汰。 */
export function mustChallenge(d: TavernData, seat: number): boolean {
  if (d.phase !== 'play' || d.current !== seat || !d.alive[seat] || !d.lastPlay) return false;
  if (d.alive.filter(Boolean).length <= 1) return false;
  const armed = d.alive.map((alive, i) => alive && d.hands[i].length > 0 ? i : -1).filter(i => i >= 0);
  return armed.length === 1 && armed[0] === seat && d.lastPlay.seat !== seat;
}

export function tavernPlay(s: GameState, seat: number, indices?: number[]): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'play' || d.current !== seat || !d.alive[seat]) return s;
  if (mustChallenge(d, seat)) return tavernChallenge(s, seat);
  const sel = indices ?? (seat === 0 ? d.selected : []);
  if (!sel.length || sel.length > 3) return s;
  const hand = d.hands[seat];
  if (sel.some(i => !hand[i])) return s;
  const cards = sel.map(i => hand[i]);
  for (const i of [...sel].sort((a, b) => b - a)) hand.splice(i, 1);
  d.lastPlay = { seat, cards };
  d.selected = [];
  const next = nextPlayable(d, seat);
  if (next < 0) {
    // 所有存活者手牌都出完才重发；只是下家没牌就跳过他，继续轮转
    dealRound(d, nextAlive(d, seat));
    return withData(s, d, `${seatName(seat)} 出了 ${cards.length} 张牌｜全员无牌，重新发牌`);
  }
  d.current = next;
  // 只报张数，不能把对手出的具体牌广播出去（否则「开牌」就没意义了）
  return withData(s, d, `${seatName(seat)} 出了 ${cards.length} 张牌`);
}

/** 关掉开牌结果弹窗：只改界面状态，不推进牌局。终局（over）同样允许关闭。 */
export function tavernDismiss(s: GameState): GameState {
  const d = s.data as TavernData;
  if (d.phase === 'play' || d.revealDismissed) return s;
  return { ...s, data: { ...d, revealDismissed: true } };
}

/** 开牌：只能开自己的上家（也就是刚出牌的人）。 */
export function tavernChallenge(s: GameState, seat: number): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'play' || d.current !== seat || !d.lastPlay) return s;
  const target = d.lastPlay.seat;
  if (target === seat) return s;    // 不能开自己的牌
  const cards = d.lastPlay.cards;
  const ok = !cards.every(c => isTheme(c, d.theme));   // 有非主题且非万能牌 → 开牌成功
  const punished = ok ? target : seat;
  // 三发打完重新上膛：两空一实，位置随机
  if (!d.ammo[punished].length) d.ammo[punished] = [0, 0, 1].sort(() => rand(d) - 0.5);
  const shotIdx = Math.floor(rand(d) * d.ammo[punished].length);
  const live = d.ammo[punished][shotIdx] === 0;
  d.ammo[punished].splice(shotIdx, 1);
  if (!live) {
    d.alive[punished] = false;
    d.outOrder.push(punished);
  }
  const left = d.alive.filter(Boolean).length;
  d.phase = left === 1 ? 'over' : 'reveal';
  d.revealDismissed = false;
  d.reveal = { cards: [...cards], ok, challenger: seat, target, live, shot: shotIdx };
  d.selected = [];
  if (left === 1) {
    d.winner = d.alive.findIndex(Boolean);
    const place = d.outOrder.includes(0) ? 4 - d.outOrder.indexOf(0) : 1;
    return {
      ...s, data: d, status: d.winner === 0 ? 'win0' : 'win1', turn: 0,
      message: `开牌${ok ? '成功' : '失败'}，${seatName(punished)} ${live ? '是空弹，逃过一劫' : '中实弹，淘汰'}｜${seatName(d.winner)}幸存，你第 ${place} 名`,
    };
  }
  const text = `开牌${ok ? '成功' : '失败'}：${seatName(punished)} ${live ? '空弹，存活' : '实弹，淘汰！'}｜摊牌结果已公开`;
  return withData(s, d, text);
}

/** 开牌结算后进入下一局：重新发牌、重定主题，顺序接着走。 */
export function tavernNext(s: GameState): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'reveal') return s;
  const from = d.reveal?.challenger ?? d.current;
  dealRound(d, from);
  return withData(s, d, `新一局：主题 ${SUITS[d.theme]} ${SUIT_NAME[d.theme]}，方片是万能牌`);
}

/** 牌局已结束（剩最后一人）后「再来一局」：重置四人、弹匣与主题，重新开局。 */
export function tavernRestart(s: GameState): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'over') return s;
  const next = tavernInit((d.rnd * 1664525 + 1013904223) >>> 0);
  // 发牌序号接着递增，保证每次「再来一局」都会播发牌场景
  const nd = next.data as TavernData;
  nd.dealSeq = d.dealSeq + 1;
  return { ...next, data: nd, message: `再来一局｜${next.message}` };
}

/** AI：怀疑上家时开牌；否则出 1~2 张（优先出非主题牌迷惑对手）。 */
export function tavernAiStep(s: GameState, seat: number, level: AiLevel): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'play' || d.current !== seat || !d.alive[seat]) return s;
  if (mustChallenge(d, seat)) return tavernChallenge(s, seat);
  if (d.lastPlay && d.hands[seat].length) {
    // AI 同样看不到上家牌面，只能按「主题牌占牌堆约 85%」和出的张数估算说谎概率。
    const count = d.lastPlay.cards.length;
    const truthChance = Math.pow(0.85, count);
    const bold = level === 'king' || level === 'expert' || rand(d) < 0.35;
    if (bold && rand(d) > truthChance) return tavernChallenge(s, seat);
  }
  const hand = d.hands[seat];
  const off = hand.map((c, i) => ({ c, i })).filter(x => !isTheme(x.c, d.theme));
  const pool = off.length ? off : hand.map((c, i) => ({ c, i }));
  const take = Math.min(pool.length, 1 + Math.floor(rand(d) * 2));
  const idxs = pool.slice(0, take).map(x => x.i);
  return tavernPlay(s, seat, idxs.length ? idxs : [0]);
}

export const tavern: Game = {
  id: 'tavern', name: '双面酒馆', icon: '🃏', cardGame: true,
  desc: '方片万能，四人均 5 张；开牌赌命，三弹一实',
  rules: [
    '四人各 5 张，只看花色（点数不参与比较）；方片是万能牌，可当任意主题牌，但牌堆里方片更少、摸到概率最低。',
    '每局随机指定一个非方片主题花色（黑桃/红心/梅花）。逆时针出牌，每人每次出 1~3 张，可以出与主题不同的牌。',
    '怀疑上家出的牌不全是主题牌时可以「开牌」，把上家这手牌摊开：只要有一张非主题且非方片，开牌成功，上家受罚；全是主题牌（方片也算）则开牌失败，开牌者自己受罚。',
    '惩罚是「一枪」：每人 3 发子弹，2 空 1 实，随机抽一发。哪发是空弹对所有人保密（包括自己），只公开还剩几发；空弹存活，实弹淘汰。',
    '下家手牌出完就直接跳过他，轮到下一个还有牌的人；全员都出完牌才重新发牌，牌局不会卡住。',
    '场上还剩多人但只有一家有牌时，这家不能再出牌，必须开上家最后一手牌赌一枪。',
    '淘汰到只剩一人时结束：幸存者第一名，倒数第二个淘汰的第二名，以此类推。',
  ],
  init: () => tavernInit(),
  view: (): GameView => ({ width: 1, height: 1, nodes: [{ id: '__cardgame__', x: 0, y: 0, w: 1, h: 1, label: '' }] }),
  click: (s, id) => tavernSelect(s, Number(id)),
  actions: (s): GameAction[] => {
    const d = s.data as TavernData;
    if (d.phase === 'over') return [{ id: 'next', label: '再来一局' }];
    if (d.phase === 'reveal') return d.revealDismissed
      ? [{ id: 'next', label: '下一局' }]
      : [{ id: 'dismiss', label: '关闭结果' }, { id: 'next', label: '下一局' }];
    if (d.current !== 0) return [{ id: 'wait', label: `${seatName(d.current)} 行动中…` }];
    return [
      { id: 'play', label: '出牌' },
      { id: 'challenge', label: '开牌' },
      { id: 'clear', label: '取消' },
    ];
  },
  action: (s, id) => {
    const d = s.data as TavernData;
    if (id === 'next') return d.phase === 'over' ? tavernRestart(s) : tavernNext(s);
    if (id === 'dismiss') return tavernDismiss(s);
    if (id === 'wait') return s;
    if (id === 'clear') return tavernClear(s);
    if (d.phase !== 'play' || d.current !== 0) return s;
    if (id === 'play') return tavernPlay(s, 0);
    if (id === 'challenge') return tavernChallenge(s, 0);
    return s;
  },
};
