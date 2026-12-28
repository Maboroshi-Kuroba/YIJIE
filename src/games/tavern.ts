/**
 * 双面酒馆：四人各 5 张，方片万能；每轮指定一个非方片主题花色。
 * 逆时针轮流出 1~3 张；怀疑上家出的牌不全是主题牌可以「开牌」，
 * 输家吃一枪（三发里两空一实），中实弹淘汰，最后一人幸存。
 * 开局四选一角色：大鹅偷看 / 鲨鱼磕头 / 小糖豆赖皮 / 蛋仔掀桌。
 */
import type { Game, GameState, GameAction, GameView } from '../types';
import type { AiLevel } from '../ai';

export interface TCard { id: string; suit: number; rank: number; }   // suit 0♠ 1♥ 2♣ 3♦(万能)
export const SUITS = ['♠', '♥', '♣', '♦'];
export const SUIT_NAME = ['黑桃', '红心', '梅花', '方片'];
export const RANK_NAME: Record<number, string> = {
  1: 'A', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K',
};
export const ROLES = ['goose', 'shark', 'bean', 'egg'] as const;
export type TavernRole = typeof ROLES[number];
export const ROLE_NAME: Record<TavernRole, string> = {
  goose: '大鹅', shark: '鲨鱼', bean: '小糖豆', egg: '蛋仔',
};
export const ROLE_SKILL: Record<TavernRole, string> = {
  goose: '偷看', shark: '磕头', bean: '赖皮', egg: '掀桌',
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
  live: boolean;        // false=中实弹淘汰（或触发赖皮）
  revived: boolean;     // 赖皮发动，鬼魂继续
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
  phase: 'choose' | 'play' | 'call' | 'reveal' | 'over';
  reveal: Reveal | null;
  revealDismissed: boolean; // 玩家已关掉开牌结果弹窗（只是界面状态，不影响规则）
  winner: number;       // 幸存者座位，-1 未定
  selected: number[];
  impostor: number;     // 彩蛋：被双面人顶替的 AI 座位（1西/2对/3东），-1 表示本局没有
  // 正牌四角色与技能
  roles: TavernRole[];
  chooseRole: TavernRole | null;   // null 表示还没完成四选一
  skillLeft: number[];   // 偷看/磕头/掀桌各 2 次；小糖豆被动为 0
  peekOpen: boolean[];   // 该座本轮是否已开启偷看窗口（同一轮内不限次）
  peekMode: boolean;     // 玩家点「偷看」后选目标（界面状态）
  peekView: { by: number; target: number; cards: TCard[] } | null;
  laiUsed: boolean[];    // 赖皮一次性被动是否已发动
  ghost: boolean[];      // 鬼魂状态
  pendingCall: { challenger: number; target: number } | null;   // 开牌阶段
  callWait: number;      // 开牌倒计时剩余 tick（每 500ms 一跳，到 0 自动摊牌）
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

function shuffle<T>(arr: T[], d: TavernData): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand(d) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 四角色各占一座；双面人顶替的座位强制小糖豆（赖皮）。 */
function assignRoles(d: TavernData, playerRole?: TavernRole): void {
  const list: TavernRole[] = playerRole
    ? [playerRole, ...shuffle(ROLES.filter(r => r !== playerRole), d)]
    : shuffle([...ROLES], d);
  // 小糖豆是全场唯一被动：玩家选了小糖豆就不触发双面人顶替，避免两个赖皮
  if (playerRole === 'bean') d.impostor = -1;
  if (d.impostor >= 1 && d.impostor <= 3) {
    const bean = list.indexOf('bean');
    if (bean >= 1) [list[bean], list[d.impostor]] = [list[d.impostor], list[bean]];
  }
  d.roles = list;
  d.skillLeft = list.map(r => r === 'bean' ? 0 : 2);
  d.laiUsed = [false, false, false, false];
  d.ghost = [false, false, false, false];
  d.peekOpen = [false, false, false, false];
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
  d.pendingCall = null;
  d.callWait = 0;
  d.peekOpen = [false, false, false, false];
  d.peekMode = false;
  d.peekView = null;
  d.selected = [];
  d.current = d.alive[start] ? start : nextAlive(d, start);
}

function fresh(seed = Date.now(), pick: TavernRole | 'choose' = 'goose'): TavernData {
  const d: TavernData = {
    hands: [[], [], [], []], theme: 0, current: 0, lastPlay: null,
    ammo: [[], [], [], []], alive: [true, true, true, true], outOrder: [],
    phase: 'play', reveal: null, revealDismissed: false, winner: -1, selected: [],
    impostor: -1, roles: ['goose', 'shark', 'bean', 'egg'], chooseRole: null,
    skillLeft: [2, 2, 0, 2], peekOpen: [false, false, false, false], peekMode: false,
    peekView: null, laiUsed: [false, false, false, false], ghost: [false, false, false, false],
    pendingCall: null, callWait: 0, dealSeq: 0, rnd: seed >>> 0 || 1,
  };
  d.ammo = d.alive.map(() => {
    const a = [0, 0, 1];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand(d) * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  });
  rollImpostor(d);
  assignRoles(d, pick === 'choose' ? undefined : pick);
  dealRound(d, Math.floor(rand(d) * 4) % 4);
  if (pick === 'choose') {
    d.phase = 'choose';
    d.chooseRole = null;
  } else {
    d.chooseRole = pick;
  }
  return d;
}

function withData(s: GameState, d: TavernData, message: string): GameState {
  return { ...s, turn: (d.current === 0 ? 0 : 1) as 0 | 1, data: d, message, moves: s.moves + 1 };
}

export function tavernInit(seed?: number, pick: TavernRole | 'choose' = 'goose'): GameState {
  const d = fresh(seed, pick);
  if (d.phase === 'choose') {
    return { turn: 0, status: 'playing', data: d, moves: 0, message: '选择你的角色' };
  }
  const who = d.current === 0 ? '你先手' : `${seatName(d.current)}先手`;
  return { turn: (d.current === 0 ? 0 : 1) as 0 | 1, status: 'playing', data: d, moves: 0, message: `开局：${who}，主题 ${SUITS[d.theme]} ${SUIT_NAME[d.theme]}，方片是万能牌` };
}

/** 四选一：定下玩家角色后打乱三个 AI 的角色，双面人座位仍强制小糖豆。 */
export function tavernChooseRole(s: GameState, role: TavernRole): GameState {
  const d = structuredClone(s.data as TavernData);
  if (d.phase !== 'choose' || !ROLES.includes(role)) return s;
  assignRoles(d, role);
  d.chooseRole = role;
  dealRound(d, Math.floor(rand(d) * 4) % 4);
  const who = d.current === 0 ? '你先手' : `${seatName(d.current)}先手`;
  return withData(s, d, `开局：${ROLE_NAME[role]} · ${who}，主题 ${SUITS[d.theme]} ${SUIT_NAME[d.theme]}，方片是万能牌`);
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
  return { ...s, data: { ...d, selected: [], peekMode: false } };
}

/** 场上还有多人、但只剩某一家有牌时，这家不能再出牌，只能开上家的牌推进淘汰。 */
export function mustChallenge(d: TavernData, seat: number): boolean {
  if (d.phase !== 'play' || d.current !== seat || !d.alive[seat] || !d.lastPlay) return false;
  if (d.alive.filter(Boolean).length <= 1) return false;
  const armed = d.alive.map((alive, i) => alive && d.hands[i].length > 0 ? i : -1).filter(i => i >= 0);
  return armed.length === 1 && armed[0] === seat && d.lastPlay.seat !== seat;
}

/** 大鹅偷看：首次发动消耗 1 次机会并开启本轮窗口，同一轮内可不限次指定目标。 */
export function tavernPeek(s: GameState, seat: number, target: number): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'play' || !d.alive[seat] || d.roles[seat] !== 'goose') return s;
  if (target === seat || !d.alive[target] || !d.hands[target].length) return s;
  if (!d.peekOpen[seat]) {
    if (d.skillLeft[seat] <= 0) return s;
    d.skillLeft[seat]--;
    d.peekOpen[seat] = true;
  }
  d.peekView = { by: seat, target, cards: [...d.hands[target]] };
  d.peekMode = false;
  return withData(s, d, seat === 0 ? `偷看：${seatName(target)} 的手牌已公开` : `${seatName(seat)} 伸长脖子偷看了 ${seatName(target)}`);
}

/** 蛋仔掀桌：任意时刻（轮到别人、别人开牌中都能掀）强制全场重新发牌，保留存活、弹药与技能次数。 */
export function tavernFlip(s: GameState, seat: number): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'play' && d.phase !== 'call') return s;
  if (!d.alive[seat] || d.roles[seat] !== 'egg' || d.skillLeft[seat] <= 0) return s;
  d.skillLeft[seat]--;
  dealRound(d, nextAlive(d, seat));
  return withData(s, d, `${seatName(seat)} 掀桌！全员重新发牌`);
}

/** 开牌倒计时：6 个 500ms tick = 3 秒，期间可磕头/掀桌，到点自动摊牌。 */
export const CALL_TICKS = 6;

/** 发起开牌：统一进入开牌阶段并起倒计时，不瞬间结算。 */
export function tavernCall(s: GameState, seat: number): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'play' || d.current !== seat || !d.alive[seat] || !d.lastPlay) return s;
  const target = d.lastPlay.seat;
  if (target === seat || !d.alive[target]) return s;
  d.pendingCall = { challenger: seat, target };
  d.phase = 'call';
  d.callWait = CALL_TICKS;
  d.current = target;
  d.peekMode = false;
  d.peekView = null;
  return withData(s, d, `开牌阶段：${seatName(target)} 可磕头求饶或掀桌`);
}

/** 推进开牌倒计时：中途 AI 蛋仔可抢掀桌，倒计时归零自动摊牌。 */
export function tavernTick(s: GameState): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'call' || !d.pendingCall) return s;
  if (d.callWait === CALL_TICKS - 3) {
    const { target } = d.pendingCall;
    // 蛋仔随时能掀桌：哪怕开的是别人（尤其自己的对家）
    for (let aiSeat = 1; aiSeat <= 3; aiSeat++) {
      if (aiSeat === target || !d.alive[aiSeat] || d.roles[aiSeat] !== 'egg' || d.skillLeft[aiSeat] <= 0) continue;
      const partner = target === (aiSeat + 2) % 4;
      if (rand(d) < (partner ? 0.85 : 0.35)) return tavernFlip(s, aiSeat);
    }
  }
  if (d.callWait > 1) return { ...s, data: { ...d, callWait: d.callWait - 1 } };
  return tavernChallenge(s, d.pendingCall.challenger);
}

/** 鲨鱼磕头：在开牌阶段取消开牌，不摊牌也不吃枪。双人单挑时不可用。 */
export function tavernBeg(s: GameState, seat: number): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'call' || d.pendingCall?.target !== seat) return s;
  if (d.roles[seat] !== 'shark' || d.skillLeft[seat] <= 0 || d.alive.filter(Boolean).length <= 2) return s;
  d.skillLeft[seat]--;
  const challenger = d.pendingCall.challenger;
  d.pendingCall = null;
  d.callWait = 0;
  d.phase = 'play';
  d.current = nextPlayable(d, challenger);
  return withData(s, d, `${seatName(seat)} 磕头求饶，取消开牌`);
}

/** 出牌：1~3 张，不必与主题花色相同。 */
export function tavernPlay(s: GameState, seat: number, indices?: number[]): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'play' || d.current !== seat || !d.alive[seat]) return s;
  if (mustChallenge(d, seat)) return tavernCall(s, seat);
  const sel = indices ?? (seat === 0 ? d.selected : []);
  if (!sel.length || sel.length > 3) return s;
  const hand = d.hands[seat];
  if (sel.some(i => !hand[i])) return s;
  const cards = sel.map(i => hand[i]);
  for (const i of [...sel].sort((a, b) => b - a)) hand.splice(i, 1);
  d.lastPlay = { seat, cards };
  d.selected = [];
  d.peekMode = false;
  d.peekView = null;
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
  if (d.phase === 'play' || d.phase === 'call' || d.phase === 'choose' || d.revealDismissed) return s;
  return { ...s, data: { ...d, revealDismissed: true } };
}

/** 开牌结算：只能开自己的上家（也就是刚出牌的人）。 */
export function tavernChallenge(s: GameState, seat: number): GameState {
  const d = s.data as TavernData;
  const inCall = d.phase === 'call' && d.pendingCall?.challenger === seat;
  if (!((d.phase === 'play' && d.current === seat) || inCall) || !d.lastPlay) return s;
  const target = d.lastPlay.seat;
  if (target === seat) return s;    // 不能开自己的牌
  d.pendingCall = null;
  d.callWait = 0;
  const cards = d.lastPlay.cards;
  const ok = !cards.every(c => isTheme(c, d.theme));   // 有非主题且非万能牌 → 开牌成功
  const punished = ok ? target : seat;
  // 三发打完重新上膛：两空一实，位置随机
  if (!d.ammo[punished].length) d.ammo[punished] = [0, 0, 1].sort(() => rand(d) - 0.5);
  const shotIdx = Math.floor(rand(d) * d.ammo[punished].length);
  const live = d.ammo[punished][shotIdx] === 0;
  d.ammo[punished].splice(shotIdx, 1);
  let revived = false;
  if (!live) {
    if (d.roles[punished] === 'bean' && !d.laiUsed[punished]) {
      // 小糖豆赖皮：首次被击杀变鬼魂继续
      d.laiUsed[punished] = true;
      d.ghost[punished] = true;
      revived = true;
    } else {
      d.alive[punished] = false;
      d.ghost[punished] = false;
      d.outOrder.push(punished);
    }
  }
  const left = d.alive.filter(Boolean).length;
  d.phase = left === 1 ? 'over' : 'reveal';
  d.revealDismissed = false;
  d.reveal = { cards: [...cards], ok, challenger: seat, target, live, revived, shot: shotIdx };
  d.selected = [];
  d.peekMode = false;
  d.peekView = null;
  const suffix = revived ? `｜${seatName(punished)} 赖皮：谁说我死了，我没死！` : '';
  if (left === 1) {
    d.winner = d.alive.findIndex(Boolean);
    const place = d.outOrder.includes(0) ? 4 - d.outOrder.indexOf(0) : 1;
    return {
      ...s, data: d, status: d.winner === 0 ? 'win0' : 'win1', turn: 0,
      message: `开牌${ok ? '成功' : '失败'}，${seatName(punished)} ${live ? '是空弹，逃过一劫' : '中实弹，淘汰'}｜${seatName(d.winner)}幸存，你第 ${place} 名${suffix}`,
    };
  }
  const text = `开牌${ok ? '成功' : '失败'}：${seatName(punished)} ${live ? '空弹，存活' : '实弹，淘汰！'}｜摊牌结果已公开${suffix}`;
  return withData(s, d, text);
}

/** 开牌结算后进入下一轮：重新发牌、重定主题，顺序接着走。 */
export function tavernNext(s: GameState): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'reveal') return s;
  const from = d.reveal?.challenger ?? d.current;
  dealRound(d, from);
  return withData(s, d, `下一轮：主题 ${SUITS[d.theme]} ${SUIT_NAME[d.theme]}，方片是万能牌`);
}

/** 牌局已结束（剩最后一人）后「再来一局」：同角色重开，重置弹匣、技能与主题。 */
export function tavernRestart(s: GameState): GameState {
  const d = s.data as TavernData;
  if (d.phase !== 'over') return s;
  const next = tavernInit((d.rnd * 1664525 + 1013904223) >>> 0, d.chooseRole ?? d.roles[0]);
  // 发牌序号接着递增，保证每次「再来一局」都会播发牌场景
  const nd = next.data as TavernData;
  nd.dealSeq = d.dealSeq + 1;
  return { ...next, data: nd, message: `再来一局｜${next.message}` };
}

/** AI：开牌阶段先判断磕头/掀桌，行动时可用偷看/掀桌，再按风险决定开牌或出牌。 */
export function tavernAiStep(s: GameState, seat: number, level: AiLevel): GameState {
  const d = s.data as TavernData;
  if (!d.alive[seat]) return s;
  if (d.phase === 'call' && d.pendingCall?.target === seat) {
    const themeCount = d.hands[seat].filter(c => isTheme(c, d.theme)).length;
    const badHand = themeCount <= 1;
    if (d.roles[seat] === 'egg' && d.skillLeft[seat] > 0 && badHand && rand(d) < (level === 'beginner' ? 0.35 : 0.7)) {
      return tavernFlip(s, seat);
    }
    if (d.roles[seat] === 'shark' && d.skillLeft[seat] > 0 && d.alive.filter(Boolean).length > 2) {
      const bluff = d.lastPlay ? !d.lastPlay.cards.every(c => isTheme(c, d.theme)) : false;
      if (bluff || rand(d) < (level === 'beginner' ? 0.3 : 0.6)) return tavernBeg(s, seat);
    }
    return s;   // 接受开牌由倒计时到点统一结算，留出「开牌!!」演出时间
  }
  if (d.phase !== 'play' || d.current !== seat) return s;
  if (d.roles[seat] === 'goose' && !d.peekOpen[seat] && d.skillLeft[seat] > 0 && d.lastPlay && rand(d) < 0.65) {
    const others = [0, 1, 2, 3].filter(i => i !== seat && d.alive[i] && d.hands[i].length);
    if (others.length) {
      const target = others.includes(d.lastPlay.seat) ? d.lastPlay.seat : others[Math.floor(rand(d) * others.length)];
      return tavernPeek(s, seat, target);
    }
  }
  if (d.roles[seat] === 'egg' && d.skillLeft[seat] > 0 && d.alive.filter(Boolean).length > 2) {
    const themeCount = d.hands[seat].filter(c => isTheme(c, d.theme)).length;
    if (themeCount === 0 && rand(d) < 0.55) return tavernFlip(s, seat);
  }
  if (mustChallenge(d, seat)) return tavernCall(s, seat);
  if (d.lastPlay && d.hands[seat].length) {
    // AI 同样看不到上家牌面，只能按「主题牌占牌堆约 85%」和出的张数估算说谎概率。
    const count = d.lastPlay.cards.length;
    const truthChance = Math.pow(0.85, count);
    const bold = level === 'king' || level === 'expert' || rand(d) < 0.35;
    if (bold && rand(d) > truthChance) return tavernCall(s, seat);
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
  desc: '方片万能，四人均 5 张；四角色技能博弈，开牌赌命',
  rules: [
    '四人各 5 张，只看花色（点数不参与比较）；方片是万能牌，可当任意主题牌，但牌堆里方片更少、摸到概率最低。',
    '每轮随机指定一个非方片主题花色（黑桃/红心/梅花）。逆时针出牌，每人每次出 1~3 张，可以出与主题不同的牌。',
    '怀疑上家出的牌不全是主题牌时可以「开牌」，把上家这手牌摊开：只要有一张非主题且非方片，开牌成功，上家受罚；全是主题牌（方片也算）则开牌失败，开牌者自己受罚。',
    '惩罚是「一枪」：每人 3 发子弹，2 空 1 实，随机抽一发。哪发是空弹对所有人保密（包括自己），只公开还剩几发；空弹存活，实弹淘汰。',
    '开局四选一：大鹅「偷看」指定一人看手牌，同一轮不限次、共 2 次发动机会；鲨鱼「磕头」在被开牌阶段取消开牌，2 次，单挑时不可用；小糖豆「赖皮」全场唯一被动，首次被击杀变鬼魂继续打牌，1 次；蛋仔「掀桌」随时可发动（包括别人开牌时），强制全场重新发牌，2 次。',
    '下家手牌出完就直接跳过他，轮到下一个还有牌的人；全员都出完牌才重新发牌，牌局不会卡住。',
    '场上还剩多人但只有一家有牌时，这家不能再出牌，必须开上家最后一手牌赌一枪。',
    '淘汰到只剩一人时结束：幸存者第一名，倒数第二个淘汰的第二名，以此类推。',
  ],
  init: () => tavernInit(undefined, 'choose'),
  view: (): GameView => ({ width: 1, height: 1, nodes: [{ id: '__cardgame__', x: 0, y: 0, w: 1, h: 1, label: '' }] }),
  click: (s, id) => tavernSelect(s, Number(id)),
  actions: (s): GameAction[] => {
    const d = s.data as TavernData;
    if (d.phase === 'choose') return ROLES.map(r => ({ id: `choose:${r}`, label: `${ROLE_NAME[r]} · ${ROLE_SKILL[r]}` }));
    if (d.phase === 'over') return [{ id: 'next', label: '再来一局' }];
    if (d.phase === 'reveal') return d.revealDismissed
      ? [{ id: 'next', label: '下一轮' }]
      : [{ id: 'dismiss', label: '关闭结果' }, { id: 'next', label: '下一轮' }];
    if (d.phase === 'call') {
      const list: GameAction[] = [];
      // 蛋仔不等轮到自己、也不等被开，开牌过程中随时能掀
      if (d.alive[0] && d.roles[0] === 'egg' && d.skillLeft[0] > 0) list.push({ id: 'flip', label: '掀桌' });
      if (d.pendingCall?.target !== 0) {
        if (!list.length) list.push({ id: 'wait', label: `${seatName(d.current)} 应对开牌…` });
        return list;
      }
      if (d.roles[0] === 'shark' && d.skillLeft[0] > 0 && d.alive.filter(Boolean).length > 2)
        list.push({ id: 'beg', label: '磕头求饶' });
      list.push({ id: 'accept', label: '接受开牌' });
      return list;
    }
    if (d.current !== 0) {
      return d.alive[0] && d.roles[0] === 'egg' && d.skillLeft[0] > 0
        ? [{ id: 'flip', label: '掀桌' }, { id: 'wait', label: `${seatName(d.current)} 行动中…` }]
        : [{ id: 'wait', label: `${seatName(d.current)} 行动中…` }];
    }
    const list: GameAction[] = [];
    if (d.roles[0] === 'goose' && d.skillLeft[0] > 0) list.push({ id: 'peek', label: '偷看' });
    if (d.roles[0] === 'egg' && d.skillLeft[0] > 0) list.push({ id: 'flip', label: '掀桌' });
    list.push({ id: 'play', label: '出牌' });
    list.push({ id: 'challenge', label: '开牌（赌一枪）' });
    list.push({ id: 'clear', label: '取消' });
    return list;
  },
  action: (s, id) => {
    const d = s.data as TavernData;
    if (id.startsWith('choose:')) return tavernChooseRole(s, id.slice(7) as TavernRole);
    if (id.startsWith('peek:')) return tavernPeek(s, 0, Number(id.slice(5)));
    if (id === 'next') return d.phase === 'over' ? tavernRestart(s) : tavernNext(s);
    if (id === 'dismiss') return tavernDismiss(s);
    if (id === 'wait') return s;
    if (id === 'clear') return tavernClear(s);
    if (d.phase === 'call') {
      if (id === 'beg') return tavernBeg(s, 0);
      if (id === 'flip') return tavernFlip(s, 0);
      if (id === 'accept') return tavernChallenge(s, d.pendingCall?.challenger ?? 0);
      return s;
    }
    if (id === 'peek' && d.phase === 'play' && d.current === 0) {
      return { ...s, data: { ...d, peekMode: !d.peekMode, selected: [] } };
    }
    if (id === 'flip') return tavernFlip(s, 0);
    if (d.phase !== 'play' || d.current !== 0) return s;
    if (id === 'play') return tavernPlay(s, 0);
    if (id === 'challenge') return tavernCall(s, 0);
    return s;
  },
};
