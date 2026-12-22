/**
 * 掼蛋游戏状态机：四人局（玩家 seat0 + 3 AI），对家两两搭档（0&2、1&3）。
 * 两副牌，级牌从 2 逐级升到 A，红桃级牌百搭；末游向头游进贡，头游还牌。
 * 四人座位绕桌：0=南(你) 1=西 2=北(对家) 3=东，轮转 0→3→2→1→0（逆时针出牌）。
 */
import type { Game, GameState, GameAction, GameView, HandGroup } from '../types';
import {
  type GCard, type GCombo, parseGCombo, compareG, shuffledDeck, sortHand,
  isWild, isLevel, isJokerCard, power, levelRank, levelLabel, LEVEL_A,
  candidateCombos, TYPE_NAME, cardLabel, isBomb,
} from '../guandan-rules';

export type GdPhase = 'tribute' | 'play' | 'over';

/** 进贡：贡方交出最大牌（不含百搭），受方还一张小牌。 */
interface Tribute { from: number; to: number; card?: GCard; back?: GCard }

export interface GdData {
  level: number;                        // 当前级别 0..12（0=打2, 12=打A）
  suitMode: boolean;                    // 是否玩花色：同点数按 ♦<♣<♥<♠ 分胜负
  hands: GCard[][];                     // 四家手牌
  current: number;                      // 当前行动座位
  phase: GdPhase;
  last: GCombo | null;                  // 本轮待压的牌
  lastSeat: number;                     // last 的出牌者
  leader: number;                       // 新一轮领出者
  passCount: number;                    // 连续不出人数
  finishOrder: number[];                // 已出完牌的座位顺序
  selected: number[];                   // 玩家选中的手牌下标
  plays: { seq: number; seat: number; cards: GCard[]; type: string }[];
  deskFrom: number;                     // 桌面当前一轮的首手 seq；之前的牌已收走（plays 仍作完整流水）
  tributes: Tribute[];                  // 本局进贡安排
  tributeStep: number;                  // 当前进贡步骤
  pendingBack: GCard | null;            // 玩家待还的牌（受贡时）
  tributeLog: string[];                 // 本局进贡/还贡流水（牌桌常驻显示）
  lastRound: string;                    // 上一局结算说明
  rnd: number;
  dealSeq: number;                      // 发牌序号：每次重发递增，用于触发发牌动画
  magicUsed: boolean;                   // 魔术假洗牌 CD：每局限一次，打完这局刷新
  winner: number;                       // -1 未定 / 0 南队胜 / 1 东西队胜
  groups: HandGroup[];                  // 理牌分区：整手牌拆成的牌型区（下标随出牌失效）
  tidyOn: boolean;                      // 理牌视图开关：开了保持分区，再点恢复初始排序
}

const nextSeat = (s: number) => (s + 3) % 4;   // 0→3→2→1→0
/** 下一个仍在牌局中的座位（跳过已出完牌者）。 */
function nextActive(d: GdData, s: number): number {
  let cur = nextSeat(s);
  for (let i = 0; i < 4 && d.finishOrder.includes(cur); i++) cur = nextSeat(cur);
  return cur;
}
/** 仍在牌局中（尚未出完牌）的人数。 */
export const activeCount = (d: GdData) => 4 - d.finishOrder.length;
/** 结束本轮所需的「不出」人数：剩余未获胜人数 − 1。
 *  四人都在场要 3 家不出；有人头游后剩 3 人只要 2 家；剩两人时 1 家即可。 */
export const passesToClose = (d: GdData) => Math.max(1, activeCount(d) - 1);
export const partnerOf = (s: number) => (s + 2) % 4;
export const teamOf = (s: number) => s % 2 === 0 ? 0 : 1;
export const seatName = (s: number) => ['你', '西家', '对家', '东家'][s] ?? `座位${s}`;

function nextRand(d: GdData): number {
  let x = d.rnd | 0;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  d.rnd = x >>> 0;
  return d.rnd / 4294967296;
}

function clone(d: GdData): GdData {
  return {
    ...d,
    hands: d.hands.map(h => h.map(c => ({ ...c }))),
    selected: [...d.selected],
    finishOrder: [...d.finishOrder],
    plays: d.plays.map(p => ({ ...p, cards: p.cards.map(c => ({ ...c })) })),
    tributes: d.tributes.map(t => ({
      ...t, card: t.card ? { ...t.card } : undefined, back: t.back ? { ...t.back } : undefined,
    })),
    last: d.last ? { ...d.last, cards: d.last.cards.map(c => ({ ...c })) } : null,
    pendingBack: d.pendingBack ? { ...d.pendingBack } : null,
    tributeLog: [...(d.tributeLog ?? [])],
    groups: (d.groups ?? []).map(g => ({ ...g, indices: [...g.indices] })),
  };
}

/** 用给定的整副牌发牌（每 27 张依次给 0/1/2/3 座）。 */
function applyDeck(d: GdData, deck: GCard[]) {
  d.dealSeq = (d.dealSeq ?? 0) + 1;
  d.hands = [0, 1, 2, 3].map(() => sortHand(deck.splice(0, 27), d.level));
  d.tributes = [];
  d.tributeStep = 0;
  d.pendingBack = null;
  d.last = null;
  d.lastSeat = -1;
  d.passCount = 0;
  d.finishOrder = [];
  d.selected = [];
  d.plays = [];
  d.deskFrom = 1;
  d.tributeLog = [];
  d.groups = [];
  d.tidyOn = false;   // 重新发牌：理牌视图回到默认关闭
  d.phase = 'play';
  d.current = 0;
  d.leader = 0;
}

function deal(d: GdData) {
  applyDeck(d, shuffledDeck(() => nextRand(d)));
  // 新一局随机一家先手（进贡后的 leader 另按进贡规则定，不在这里）
  const start = Math.floor(nextRand(d) * 4) % 4;
  d.current = start;
  d.leader = start;
}

/** 最大非百搭牌（进贡用）。 */
function tributeCard(hand: GCard[], level: number): GCard | null {
  const pool = hand.filter(c => !isWild(c, level));
  if (!pool.length) return null;
  return [...pool].sort((a, b) => power(b, level) - power(a, level))[0];
}
/** 最小牌（还贡用）。excludeId：不要拿刚收到的贡牌原样还回去。 */
function backCard(hand: GCard[], level: number, excludeId?: string): GCard | null {
  const pool = excludeId ? hand.filter(c => c.id !== excludeId) : hand;
  const src = pool.length ? pool : hand;
  if (!src.length) return null;
  return [...src].sort((a, b) => power(a, level) - power(b, level))[0];
}
function removeCard(hand: GCard[], card: GCard) {
  const i = hand.findIndex(c => c.id === card.id);
  if (i >= 0) hand.splice(i, 1);
}

/** 结算一局：升级、重新发牌、安排进贡。返回是否整场结束。 */
function settle(d: GdData): { over: boolean; text: string } {
  const order = [...d.finishOrder];   // 复制：deal() 会清空 d.finishOrder
  if (order.length < 3) return { over: false, text: '' };
  while (order.length < 4) {
    const left = [0, 1, 2, 3].find(s => !order.includes(s));
    if (left === undefined) break;
    order.push(left);
  }
  const [top, second, third] = order;
  const topTeam = teamOf(top);
  // 升级：对家头二名升3级；头三名升2级；头末名升1级
  let up = 1;
  if (teamOf(second) === topTeam) up = 3;
  else if (teamOf(third) === topTeam) up = 2;
  const prevLevel = d.level;
  d.level += up;
  const clearedA = prevLevel <= LEVEL_A && d.level > LEVEL_A;
  const winnerTeam = topTeam;

  const names = order.map((s, i) => `${['头游', '二游', '三游', '末游'][i]} ${seatName(s)}`).join('、');
  const teamName = winnerTeam === 0 ? '南队(你+对家)' : '西东队';
  const text = `${names}；${teamName}胜，升 ${up} 级（${levelLabel(prevLevel)}→${clearedA ? '过A！' : levelLabel(d.level)}）`;

  if (clearedA) {
    d.phase = 'over';
    d.winner = winnerTeam;
    return { over: true, text };
  }

  // 重新发牌（新级别），再安排进贡
  deal(d);
  d.magicUsed = false;   // 新一局：魔术假洗牌 CD 刷新
  const losers = order.filter(s => teamOf(s) !== topTeam);
  const winners = order.filter(s => teamOf(s) === topTeam);
  d.tributes = losers.map((from, i) => ({ from, to: winners[i % winners.length] }));
  d.tributeStep = 0;
  d.pendingBack = null;
  return { over: false, text };
}

/** 自动执行进贡/还贡直到轮到玩家还牌或进入打牌。 */
function autoTribute(d: GdData): string[] {
  const logs: string[] = [];
  // 进贡流水要常驻牌桌：只塞进 message 的话，玩家一点还贡就被下一句覆盖了。
  const note = (text: string) => { logs.push(text); d.tributeLog.push(text); };
  while (d.tributeStep < d.tributes.length) {
    const t = d.tributes[d.tributeStep];
    if (!t.card) {
      const card = tributeCard(d.hands[t.from], d.level);
      if (!card) { d.tributeStep++; continue; }
      removeCard(d.hands[t.from], card);
      t.card = card;
      // 关键：贡牌必须真正进入受贡方手牌。以前只扣贡方、不进受方，
      // 结果 AI 给玩家进贡时玩家手里凭空少一张（全桌也少一张），看起来就是「没收到」。
      d.hands[t.to].push(card);
      d.hands[t.to] = sortHand(d.hands[t.to], d.level);
      refreshTidy(d);
      note(`${seatName(t.from)}向${seatName(t.to)}进贡${cardLabel(card, d.level)}（已加入${seatName(t.to)}手牌）`);
    }
    if (!t.back) {
      if (t.to === 0) {
        d.pendingBack = t.card;   // 玩家要选一张还回去
        d.hands[0] = sortHand(d.hands[0], d.level);
        refreshTidy(d);
        note(`🎁 请点一张手牌还给${seatName(t.from)}（还牌会回到对方手里）`);
        return logs;
      }
      // AI 自动还一张小牌；不能把刚收到的贡牌原样退回去
      const back = backCard(d.hands[t.to], d.level, t.card?.id);
      if (back) {
        removeCard(d.hands[t.to], back);
        t.back = back;
        d.hands[t.from].push(back);
        d.hands[t.from] = sortHand(d.hands[t.from], d.level);
        d.hands[t.to] = sortHand(d.hands[t.to], d.level);
        refreshTidy(d);
      }
      note(`${seatName(t.to)}还${back ? cardLabel(back, d.level) : '无牌'}（已交给${seatName(t.from)}）`);
    }
    d.tributeStep++;
  }
  // 进贡完成：由第一个进贡方（或头游）领出
  d.phase = 'play';
  d.leader = d.tributes.length ? d.tributes[0].from : 0;
  d.current = d.leader;
  d.last = null;
  d.lastSeat = -1;
  d.passCount = 0;
  d.finishOrder = [];
  d.plays = [];
  d.selected = [];
  d.hands = d.hands.map(h => sortHand(h, d.level));
  refreshTidy(d);
  logs.push(`${seatName(d.leader)}先出牌`);
  return logs;
}

function stateWith(d: GdData, message: string, prev?: GameState): GameState {
  if (prev) return { ...prev, turn: d.current as 0 | 1, message, data: d, moves: prev.moves + 1 };
  return { turn: d.current as 0 | 1, status: 'playing', message, data: d, moves: 0 };
}

function fresh(seed = (Math.random() * 0xffffffff) >>> 0, suitMode = false): GdData {
  const d: GdData = {
    level: 0, suitMode, hands: [], current: 0, phase: 'play', last: null, lastSeat: -1, leader: 0,
    passCount: 0, finishOrder: [], selected: [], plays: [], deskFrom: 1, tributes: [], tributeStep: 0,
    pendingBack: null, tributeLog: [], lastRound: '', rnd: seed >>> 0 || 1, winner: -1, dealSeq: 0, magicUsed: false, groups: [], tidyOn: false,
  };
  deal(d);
  return d;
}

export function gdInit(seed?: number, suitMode = false): GameState {
  const d = fresh(seed, suitMode);
  const who = d.current === 0 ? '你先出牌' : `${seatName(d.current)}先出牌`;
  return stateWith(d, `第 ${d.level + 1} 局 · 打 ${levelLabel(d.level)}${d.suitMode ? ' · 玩花色' : ''}｜${who}`);
}

/** 切换玩法（花色开/关）：只改变比牌规则，保留当前手牌与牌局进度。 */
export function gdSetSuitMode(s: GameState, suitMode: boolean): GameState {
  const d = clone(s.data as GdData);
  if (d.suitMode === suitMode) return s;
  d.suitMode = suitMode;
  d.selected = [];
  refreshTidy(d);   // 比牌规则变了，理牌开着就按新规则重算分区
  return { ...s, data: d, message: `${suitMode ? '已开启' : '已关闭'}玩花色 · 第 ${d.level + 1} 局 · 打 ${levelLabel(d.level)}` };
}

/** 本局能否魔术假洗牌：还没出过牌、没进贡、CD 未用。 */
export function gdCanMagic(d: GdData): boolean {
  return d.phase === 'play' && !d.magicUsed && d.plays.length === 0
    && !d.pendingBack && d.tributes.length === 0 && d.finishOrder.length === 0;
}

/**
 * 魔术假洗牌：玩家把整副牌（108 张）排好顺序后按原规则重发。
 * base 牌序 = [你27张, 西家27, 对家27, 东家27]，perm 是对 base 的排列。
 * 每局限一次，打完这局刷新；「换一手牌」不会刷新 CD。
 */
export function gdMagicShuffle(s: GameState, perm: number[]): GameState {
  const d = clone(s.data as GdData);
  if (!gdCanMagic(d)) return s;
  const base = d.hands.flat();
  if (base.length !== 108 || perm.length !== 108) return s;
  if (perm.some(p => !Number.isInteger(p) || p < 0 || p >= 108) || new Set(perm).size !== 108) return s;
  applyDeck(d, perm.map(i => base[i]));
  d.magicUsed = true;
  return stateWith(d, `第 ${d.level + 1} 局 · 打 ${levelLabel(d.level)}｜你先出牌`, s);
}

/** 玩家还贡：选一张手牌还给进贡方。 */
export function gdReturn(s: GameState, idx: number): GameState {
  const d = clone(s.data as GdData);
  if (!d.pendingBack) return s;
  const card = d.hands[0][idx];
  if (!card) return s;
  const t = d.tributes[d.tributeStep];
  // 防御：即使绕过 UI，也不允许把刚进贡来的那张牌原样还回去。
  if (t?.card && card.id === t.card.id) {
    return { ...s, message: `${cardLabel(card, d.level)}是刚进贡来的牌，不能原样还回去，请另选一张` };
  }
  removeCard(d.hands[0], card);
  if (t) {
    t.back = card;
    d.hands[t.from].push(card);
    d.hands[t.from] = sortHand(d.hands[t.from], d.level);
    d.tributeLog.push(`你向${seatName(t.from)}还了${cardLabel(card, d.level)}（已加入对方手牌）`);
  }
  d.hands[0] = sortHand(d.hands[0], d.level);
  refreshTidy(d);
  d.pendingBack = null;
  d.tributeStep++;
  const logs = autoTribute(d);
  return stateWith(d, `你还了${cardLabel(card, d.level)}｜${logs.join('；')}`, s);
}

/** 玩家点击手牌：切换选中（还贡阶段则直接还牌）。 */
export function gdToggleSelect(s: GameState, idx: number): GameState {
  const d = clone(s.data as GdData);
  if (d.pendingBack) return gdReturn({ ...s, data: d }, idx);
  if (d.phase !== 'play' || d.current !== 0) return s;
  if (idx < 0 || idx >= d.hands[0].length) return s;
  const i = d.selected.indexOf(idx);
  if (i >= 0) d.selected.splice(i, 1); else d.selected.push(idx);
  return { ...s, data: d };
}
export function gdClearSelect(s: GameState): GameState {
  const d = clone(s.data as GdData);
  d.selected = [];
  return { ...s, data: d };
}

/** 下一手的 seq：收轮时用它标出「旧牌已收走」的分界。 */
const nextSeq = (d: GdData) => (d.plays[d.plays.length - 1]?.seq ?? 0) + 1;

/** 轮回到上一出牌者本人 → 一圈已结束，清空 last 让他自由领出。 */
function resetRound(d: GdData) {
  if (d.last && d.lastSeat === d.current) {
    d.deskFrom = nextSeq(d);
    d.last = null;
    d.lastSeat = -1;
    d.passCount = 0;
    // plays 保留完整流水；deskFrom 之后的牌才是桌面上仍摊着的这一轮
  }
}

/** 出牌：seat 从手牌按 indices 取牌，需能压过 last。 */
export function gdPlay(s: GameState, seat: number, indices?: number[]): GameState {
  const d = clone(s.data as GdData);
  if (d.phase !== 'play' || d.current !== seat) return s;
  resetRound(d);
  const prev = d.last;          // 被压掉的上一手，用来解释「级牌怎么压过了 A」
  const sel = indices ?? (seat === 0 ? d.selected : []);
  if (!sel.length) return s;
  const hand = d.hands[seat];
  const cards = sel.map(i => hand[i]).filter(Boolean);
  if (cards.length !== sel.length) return s;
  const combo = parseGCombo(cards, d.level);
  if (!combo) return stateWith(d, `「${cards.map(c => cardLabel(c, d.level)).join(' ')}」不是合法牌型`, s);
  if (compareG(combo, d.last, d.suitMode) <= 0) return stateWith(d, '压不过上一手', s);

  const remove = [...sel].sort((a, b) => b - a);
  for (const i of remove) hand.splice(i, 1);
  d.plays.push({ seq: (d.plays[d.plays.length - 1]?.seq ?? 0) + 1, seat, cards: combo.cards, type: TYPE_NAME[combo.type] });
  d.last = combo;
  d.lastSeat = seat;
  d.passCount = 0;
  d.selected = [];
  // 理牌开着：手牌下标变了就按新牌重算分区，不取消理牌视图
  refreshTidy(d);

  let msg = `${seatName(seat)} 出 ${TYPE_NAME[combo.type]} ${combo.cards.map(c => cardLabel(c, d.level)).join(' ')}${isBomb(combo) ? ' 💥' : ''}`;
  // 最反直觉的一幕：对 A 被对 2 压掉。点明这是级牌规则，不是 bug。
  if (prev && !isBomb(combo) && prev.main <= 14 &&
      combo.cards.some(c => isLevel(c, d.level) && !isJokerCard(c))) {
    msg += `｜本局打${levelLabel(d.level)}，${levelLabel(d.level)}是级牌，比 A 大`;
  }

  // 出完牌
  if (!hand.length) {
    d.finishOrder.push(seat);
    if (d.finishOrder.length >= 3) {
      const res = settle(d);
      if (res.over) {
        return {
          ...s, turn: seat as 0 | 1, data: d, moves: s.moves + 1,
          status: d.winner === 0 ? 'win0' : 'win1',
          message: `${msg}｜${res.text}｜全场结束！`,
        };
      }
      d.lastRound = res.text;
      const logs = autoTribute(d);   // 重新发牌？见下方说明：settle 只结算，deal 由外部处理
      return stateWith(d, `${msg}｜${res.text}｜${logs.join('；')}`, s);
    }
    d.current = nextActive(d, seat);
    // 出牌者出完就不再是 lastSeat 的候选人：其余在场者按 passesToClose 全都不出后，
    // gdPass 会把出牌权交给下一位在场者（接风），这里保持 last 供他们继续压或不出。
    return stateWith(d, `${msg}｜${seatName(seat)}出完牌！`, s);
  }
  d.current = nextActive(d, seat);
  return stateWith(d, msg, s);
}

/** 不出。领出轮（last=null 或 lastSeat===seat）不能不出。 */
export function gdPass(s: GameState, seat: number): GameState {
  const d = clone(s.data as GdData);
  if (d.phase !== 'play' || d.current !== seat) return s;
  resetRound(d);
  if (!d.last || d.lastSeat === seat) return stateWith(d, '本轮由你领出，不能不出', s);
  d.passCount++;
  d.plays.push({ seq: (d.plays[d.plays.length - 1]?.seq ?? 0) + 1, seat, cards: [], type: '不出' });
  d.selected = [];
  // 不是固定「两家不出」：要除出牌者外、仍在牌局中的人都接不上，才把出牌权还给上一出牌者。
  const need = passesToClose(d);
  const leader = d.lastSeat;
  if (d.passCount >= need) {
    // 其余在场者都不出 → last 出牌者领出新轮；若其已出完则交给下一位在场者
    d.deskFrom = nextSeq(d);
    d.last = null;
    d.lastSeat = -1;
    d.passCount = 0;
    // 不清空 d.plays：出过的牌留在桌面上
    if (leader < 0 || d.finishOrder.includes(leader)) {
      d.current = nextActive(d, leader >= 0 ? leader : d.leader);
    } else {
      d.current = leader;
    }
    return stateWith(d, `${seatName(seat)} 不出｜${need} 家接不上，${seatName(d.current)} 重新领出`, s);
  }
  d.current = nextActive(d, seat);
  return stateWith(d, `${seatName(seat)} 不出｜已 ${d.passCount}/${need} 家不出`, s);
}

/** 提示：选出一组能压过 last 的最小牌。 */
export function gdHint(s: GameState): GameState {
  const d = clone(s.data as GdData);
  if (d.phase !== 'play' || d.current !== 0) return s;
  resetRound(d);
  const combos = candidateCombos(d.hands[0], d.level, d.last, d.suitMode);
  if (!combos.length) {
    d.selected = [];
    return { ...s, data: d, message: '没有能压过的牌，点「不出」' };
  }
  combos.sort((a, b) => a.count - b.count || a.main - b.main);
  const want = combos[0];
  const pool = d.hands[0].map((c, i) => ({ c, i }));
  const idxs: number[] = [];
  for (const c of want.cards) {
    const at = pool.findIndex(x => x.c.id === c.id);
    if (at >= 0) { idxs.push(pool[at].i); pool.splice(at, 1); }
  }
  d.selected = idxs.sort((a, b) => a - b);
  return { ...s, data: d, message: `提示：${TYPE_NAME[want.type]}（${want.cards.length}张）` };
}

/** 牌型强度：理牌分区时先拆大牌型，避免 27 张牌碎成一堆单张区。 */
const GD_TIDY_TIER: Record<string, number> = {
  rocket: 100, bomb: 90, flushStraight: 80, straight: 70,
  tripleSeq: 65, doubleSeq: 60, triple2: 50, triple: 40, pair: 30, single: 10,
};

/**
 * 理牌分区：把整手牌贪心拆成互不重叠的牌型区。
 * 每轮先用「能压过当前桌面牌」的候选（candidateCombos 带 last），第一区就是当前局面最佳牌型；
 * 没有可压牌型时再退回全部牌型继续拆剩余牌。只排布、不自动选牌。
 */
export function gdSplitHand(hand: GCard[], level: number, last: GCombo | null, suitMode: boolean): HandGroup[] {
  let pool = hand.map((c, i) => ({ c, i }));
  const groups: HandGroup[] = [];
  const MAX_GROUPS = 8;
  while (pool.length && groups.length < MAX_GROUPS) {
    const cards = pool.map(x => x.c);
    let combos = candidateCombos(cards, level, last, suitMode);
    const canBeat = !!last && combos.length > 0;   // 领出时没有「压过桌面」这回事
    if (!combos.length) combos = candidateCombos(cards, level, null, suitMode);
    if (!combos.length) break;
    combos.sort((a, b) =>
      (GD_TIDY_TIER[b.type] ?? 0) - (GD_TIDY_TIER[a.type] ?? 0)
      || b.count - a.count || b.main - a.main);
    const want = combos[0];
    const rest = [...pool];
    const idxs: number[] = [];
    for (const c of want.cards) {
      const at = rest.findIndex(x => x.c.id === c.id);
      if (at >= 0) { idxs.push(rest[at].i); rest.splice(at, 1); }
    }
    if (idxs.length !== want.cards.length) break;
    groups.push({
      indices: idxs.sort((a, b) => a - b),
      label: `${TYPE_NAME[want.type]}·${want.cards.length}张`,
      type: want.type,
      canBeat,
    });
    pool = rest;
  }
  if (pool.length) {
    groups.push({ indices: pool.map(x => x.i).sort((a, b) => a - b), label: `零散 ${pool.length} 张`, type: 'leftover', canBeat: false });
  }
  return groups;
}

/** 手牌变动后维持理牌视图：开着就按新手牌重算分区（下标跟随新牌），关着就不动。 */
function refreshTidy(d: GdData): void {
  if (d.tidyOn) d.groups = gdSplitHand(d.hands[0], d.level, d.last, d.suitMode);
}

/** 理牌开关：点一下进入分区视图，再点恢复初始排序。 */
export function gdTidy(s: GameState): GameState {
  const d = clone(s.data as GdData);
  if (d.phase !== 'play' || d.current !== 0 || d.pendingBack) return s;
  resetRound(d);
  d.selected = [];
  // 再点一次：关闭理牌，回到洗牌后的初始排序
  if (d.tidyOn) {
    d.tidyOn = false;
    d.groups = [];
    return { ...s, data: d, message: '已恢复初始排序' };
  }
  d.tidyOn = true;
  d.groups = gdSplitHand(d.hands[0], d.level, d.last, d.suitMode);
  if (!d.groups.length) return { ...s, data: d, message: '理牌：这手牌暂时分不出牌型区' };
  const first = d.groups[0];
  const lead = !d.last ? '本轮领出' : first.canBeat ? '可以压过桌面' : '没有能压过桌面的牌';
  return { ...s, data: d, message: `理牌：按当前局面分成 ${d.groups.length} 区，首区「${first.label}」· ${lead}｜再点可恢复初始排序` };
}

/** 点区名：手动选中整个牌型区。 */
export function gdSelectGroup(s: GameState, n: number): GameState {
  const d = clone(s.data as GdData);
  const g = d.groups?.[n];
  if (!g || d.phase !== 'play' || d.current !== 0 || d.pendingBack) return s;
  d.selected = [...g.indices];
  return { ...s, data: d, message: `已选第 ${n + 1} 区：${g.label}（${g.indices.length}张）` };
}

/* ---------------- Game 接口 ---------------- */
export const guandan: Game = {
  id: 'guandan',
  name: '掼蛋',
  icon: '🏆',
  desc: '两副牌四人战，对家搭档，级牌百搭，升级过A',
  cardGame: true,
  rules: [
    '两副牌 108 张，四人分座：你(南)、西家、对家(北)、东家；对家两两搭档（你+对家 对 西+东）。',
    '从「打2」开始，逐级升到「打A」；当前级的牌是级牌，战力仅次于大小王（比 A 大），红桃级牌是百搭，可充当任意牌（不可变王）。2 平时是全场最小的牌，只有「打2」这一局它才是级牌、才能压 A。',
    '逆时针轮流出牌，后手须出同牌型更大的牌或炸弹/王炸，也可「不出」。收轮不是固定「两家不出」：要除出牌者外仍在牌局中的人全部接不上（＝剩余未获胜人数 − 1 家不出）才把出牌权还给上一出牌者。四人都在场要 3 家不出；有人头游后剩 3 人只要 2 家；只剩两人时 1 家即可。例：你出天王炸、另外三家都不出，你继续出。',
    '牌型：单张、对子、三张、三带二、顺子、同花顺、连对、钢板、炸弹（4/5张同点）、王炸（四大王）。',
    '四人出完牌依次记头游/二游/三游/末游：搭档包揽头二名升3级，头三名升2级，头末名升1级；先过A的一方获胜。',
    '每局结算后重新发牌，败方向胜方进贡各自手中最大的非百搭牌，受贡方再还一张小牌；玩家受贡时点一张手牌完成还贡。',
    '可选玩法「玩花色」：开启后同牌型、同点数按花色大小分胜负（♦ < ♣ < ♥ < ♠）；关闭时只看点数。切换保留当前牌局，不重新发牌；想换牌可点牌桌上方「换一手牌」。',
  ],
  init: () => gdInit(),
  view: (): GameView => ({ width: 1, height: 1, nodes: [{ id: '__cardgame__', x: 0, y: 0, w: 1, h: 1, label: '' }] }),
  click: (s, id) => {
    const n = Number(id);
    return Number.isInteger(n) ? gdToggleSelect(s, n) : s;
  },
  actions: (s): GameAction[] => {
    const d = s.data as GdData;
    if (d.phase === 'over') return [];
    if (d.pendingBack) return [{ id: 'wait-back', label: '请点一张手牌还贡' }];
    if (d.current !== 0) return [{ id: 'wait', label: `${seatName(d.current)} 出牌中…` }];
    return [
      { id: 'play', label: '出牌' },
      { id: 'pass', label: '不出' },
      { id: 'hint', label: '提示' },
      { id: 'clear', label: '取消选择' },
    ];
  },
  action: (s, id) => {
    const d = s.data as GdData;
    if (id === 'wait' || id === 'wait-back') return s;
    if (id === 'suit-on') return gdSetSuitMode(s, true);
    if (id === 'suit-off') return gdSetSuitMode(s, false);
    if (id === 're-deal') {
      const next = clone(d);
      deal(next);
      return stateWith(next, `已换一手牌 · 第 ${next.level + 1} 局 · 打 ${levelLabel(next.level)}｜你先出牌`, s);
    }
    if (id.startsWith('magic-deck:')) {
      return gdMagicShuffle(s, id.slice(11).split(',').map(Number));
    }
    if (d.pendingBack) return s;
    if (id === 'play') return gdPlay(s, d.current);
    if (id === 'pass') return gdPass(s, d.current);
    if (id === 'hint') return gdHint(s);
    if (id === 'tidy') return gdTidy(s);
    if (id.startsWith('group:')) return gdSelectGroup(s, Number(id.slice(6)));
    if (id === 'clear') return gdClearSelect(s);
    return s;
  },
};

export { parseGCombo, compareG, candidateCombos, sortHand, levelLabel, levelRank };
// 供回归测试直接驱动一局结算 / 进贡流程，正常玩法不调用。
export { settle as gdSettleRound, autoTribute as gdRunTributes };
