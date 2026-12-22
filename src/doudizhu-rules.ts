/**
 * 斗地主纯规则引擎：牌型识别、比较、发牌与手牌分解。
 * 不依赖 DOM，供游戏逻辑、AI 与测试共用。
 *
 * 牌用数字表示 rank：3..10 为本身，11=J，12=Q，13=K，14=A，15=2，16=小王，17=大王。
 */

export type Card = number;          // rank 3..17
export type ComboType =
  | 'single' | 'pair' | 'triple' | 'triple1' | 'triple2'
  | 'straight' | 'doubleStraight' | 'plane' | 'plane1' | 'plane2'
  | 'four2' | 'bomb' | 'rocket';

export interface Combo {
  type: ComboType;
  main: number;                      // 用于比较的主 rank
  cards: Card[];
  count: number;                     // 牌张数
  mainSuit?: number;                 // 主牌花色战力（玩花色模式用）：♦0 < ♣1 < ♥2 < ♠3
  cardSuits?: number[];              // 每张牌的花色，与 cards 对齐（提示精确选牌用）
}

export const RANK_LABEL: Record<number, string> = {
  3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王',
};

const SUITS = ['♠', '♥', '♣', '♦'];
/** 花色槽位 0♠ 1♥ 2♣ 3♦ 对应的中文名，用于出牌播报。 */
export const SUIT_NAME = ['黑桃', '红桃', '梅花', '方块'];
export const suitOf = (card: Card) => card >= 16 ? '' : SUITS[(card * 7) % 4];
export const isRed = (card: Card) => card >= 16 ? card === 17 : card % 2 === 1;
export const cardLabel = (card: Card) => RANK_LABEL[card] ?? String(card);
/** 带花色的牌面文字：王不带花色，其余如「黑桃3」。 */
export const suitCardLabel = (card: Card, suit: number) =>
  card >= 16 || suit < 0 ? cardLabel(card) : `${SUIT_NAME[suit] ?? ''}${cardLabel(card)}`;
/** 花色强弱：♦0 < ♣1 < ♥2 < ♠3（与 faceSuits 槽位 3♦/2♣/1♥/0♠ 相反）。 */
export const suitPower = (suit: number) => 3 - suit;
/** 斗地主各花色的数值槽位：0♠ 1♥ 2♣ 3♦。 */
export const SUIT_SLOT = { SPADE: 0, HEART: 1, CLUB: 2, DIAMOND: 3 };

/**
 * 给一组牌分配「显示花色」槽位（0=♠ 1=♥ 2=♣ 3=♦，王为 -1）。
 * 斗地主规则里花色没有意义（没有同花顺），同一 rank 最多 4 张，
 * 因此按「该 rank 第几次出现」依次分配四种花色，保证不会有两张外观相同的牌。
 * 手牌始终按 rank 排序，移除牌后相对次序不变，所以槽位在整局中稳定。
 */
export function faceSuits(cards: Card[]): number[] {
  const seen = new Map<Card, number>();
  return cards.map(c => {
    if (c >= 16) return -1;
    const k = seen.get(c) ?? 0;
    seen.set(c, k + 1);
    return k % SUITS.length;
  });
}

/** 一张带真实花色的牌：suit 0♠ 1♥ 2♣ 3♦，王为 -1。 */
export interface SuitedCard { rank: Card; suit: number }

/** 生成一副 54 张带花色的牌并洗匀。 */
export function shuffledSuitedDeck(rand: () => number = Math.random): SuitedCard[] {
  const deck: SuitedCard[] = [];
  for (let r = 3; r <= 15; r++) for (let s = 0; s < 4; s++) deck.push({ rank: r, suit: s });
  deck.push({ rank: 16, suit: -1 }, { rank: 17, suit: -1 });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** 按 rank 降序、同 rank 按花色战力降序排序，ranks 与 suits 同步调整。 */
export function sortSuited(ranks: Card[], suits: number[]): { ranks: Card[]; suits: number[] } {
  const pairs = ranks.map((r, i) => ({ r, s: suits[i] ?? -1 }));
  pairs.sort((a, b) => b.r - a.r || suitPower(b.s) - suitPower(a.s));
  return { ranks: pairs.map(p => p.r), suits: pairs.map(p => p.s) };
}

/** 生成一副 54 张牌并洗匀（Fisher-Yates）。返回 rank 数组，可重复。 */
export function shuffledDeck(rand: () => number = Math.random): Card[] {
  return shuffledSuitedDeck(rand).map(c => c.rank);
}

/** 手牌排序：大王→小王→2→A→…→3，同 rank 聚在一起。 */
export function sortHand(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => b - a);
}

/** 统计每个 rank 的张数，键按 rank 升序。 */
function tally(cards: Card[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const c of cards) m.set(c, (m.get(c) ?? 0) + 1);
  return new Map([...m.entries()].sort((a, b) => a[0] - b[0]));
}

/** 判断 ranks 是否为连续段（不含 2、王），长度 n。 */
function runOf(entries: [number, number][], n: number): boolean {
  if (entries.length !== n) return false;
  const rs = entries.map(e => e[0]);
  if (rs[n - 1] > 14) return false;
  return rs[n - 1] - rs[0] === n - 1;
}

/** 识别一组牌的牌型；非法组合返回 null。suits 与 cards 对齐，用于花色比大小。 */
export function parseCombo(cards: Card[], suits?: number[]): Combo | null {
  const n = cards.length;
  if (n === 0) return null;
  const t = tally(cards);
  const es = [...t.entries()];
  const sizes = es.map(e => e[1]).sort((a, b) => a - b);
  const mk = (type: ComboType, main: number): Combo => {
    // 主牌花色战力：同点数里最大的花色；王无花色
    let mainSuit: number | undefined;
    if (suits) {
      const ps = cards.map((c, i) => c === main && (suits[i] ?? -1) >= 0 ? suitPower(suits[i]) : -1);
      if (ps.some(x => x >= 0)) mainSuit = Math.max(...ps);
    }
    return { type, main, cards: [...cards], count: n, mainSuit, cardSuits: suits ? [...suits] : undefined };
  };

  if (n === 1) return mk('single', es[0][0]);
  if (n === 2 && es.length === 1) return mk('pair', es[0][0]);
  if (n === 2 && es.length === 2 && t.has(16) && t.has(17)) return mk('rocket', 17);
  if (n === 3 && es.length === 1) return mk('triple', es[0][0]);
  if (n === 4 && es.length === 1 && sizes[0] === 4) return mk('bomb', es[0][0]);

  if (n === 4 && es.length === 2) {
    const tri = es.find(e => e[1] === 3);
    if (tri && tri[0] < 16) return mk('triple1', tri[0]);
  }
  if (n === 5 && es.length === 2 && sizes.join(',') === '2,3') {
    const tri = es.find(e => e[1] === 3);
    if (tri && tri[0] < 16) return mk('triple2', tri[0]);
  }

  if (n >= 5 && es.length === n && sizes.every(s => s === 1) && runOf(es, n))
    return mk('straight', es[es.length - 1][0]);

  if (n >= 6 && n % 2 === 0 && es.length === n / 2 && sizes.every(s => s === 2) && runOf(es, n / 2))
    return mk('doubleStraight', es[es.length - 1][0]);

  // 飞机（纯三顺）：n%3==0 且全为三张
  if (n >= 6 && n % 3 === 0 && es.length === n / 3 && sizes.every(s => s === 3) && runOf(es, n / 3))
    return mk('plane', es[es.length - 1][0]);

  // 飞机带单：n%4==0，其中 n/4 个连续三张，其余为单张
  if (n >= 8 && n % 4 === 0) {
    const k = n / 4;
    const tris = es.filter(e => e[1] === 3);
    const rest = es.filter(e => e[1] !== 3);
    if (tris.length === k && rest.length === k && runOf(tris, k))
      return mk('plane1', tris[tris.length - 1][0]);
    // 4 个三张也可拆成 3 个三张 + 4 张散牌？不允许，需严格 k 个三张
  }

  // 飞机带对：n%5==0，其中 n/5 个连续三张，其余为对子
  if (n >= 10 && n % 5 === 0) {
    const k = n / 5;
    const tris = es.filter(e => e[1] === 3);
    const pairs = es.filter(e => e[1] === 2);
    if (tris.length === k && pairs.length === k && runOf(tris, k))
      return mk('plane2', tris[tris.length - 1][0]);
  }

  // 四带二：4 张相同 + 两单 或 两对
  if (n === 6 && es.length === 3 && sizes.join(',') === '1,1,4') {
    const four = es.find(e => e[1] === 4)!;
    return mk('four2', four[0]);
  }
  if (n === 8 && es.length === 3 && sizes.join(',') === '2,2,4') {
    const four = es.find(e => e[1] === 4)!;
    return mk('four2', four[0]);
  }
  return null;
}

/** a 能否压过 b（b 为 null 表示自由出牌）。suitMode 开启时同点数按花色 ♦<♣<♥<♠ 比。 */
export function beats(a: Combo, b: Combo | null, suitMode = false): boolean {
  if (!b) return true;
  if (a.type === 'rocket') return true;
  if (b.type === 'rocket') return false;
  if (a.type === 'bomb' && b.type !== 'bomb') return true;
  if (b.type === 'bomb' && a.type !== 'bomb') return false;
  if (a.type !== b.type || a.count !== b.count) return false;
  if (a.main !== b.main) return a.main > b.main;
  if (suitMode && a.mainSuit !== undefined && b.mainSuit !== undefined)
    return a.mainSuit > b.mainSuit;
  return false;
}

/** 牌型中文名。 */
export function typeName(t: ComboType): string {
  const names: Record<ComboType, string> = {
    single: '单张', pair: '对子', triple: '三张', triple1: '三带一', triple2: '三带二',
    straight: '顺子', doubleStraight: '连对', plane: '飞机', plane1: '飞机带单',
    plane2: '飞机带对', four2: '四带二', bomb: '炸弹', rocket: '王炸',
  };
  return names[t];
}

/** 从手牌里按 rank 取指定张数，同时带出花色。 */
function takeRanks(hand: Card[], ranks: number[], suits?: number[]): { cards: Card[]; suits?: number[] } | null {
  const pool = hand.map((c, i) => ({ c, s: suits?.[i] ?? -1 }));
  const out: Card[] = [];
  const outSuits: number[] = [];
  for (const r of ranks) {
    const i = pool.findIndex(x => x.c === r);
    if (i < 0) return null;
    out.push(pool[i].c);
    outSuits.push(pool[i].s);
    pool.splice(i, 1);
  }
  return { cards: out, suits: suits ? outSuits : undefined };
}

/**
 * 玩花色时，把「按点数取出的牌」展开成多种花色选择：
 * 对主牌（main）的每一组同点数牌，枚举所有花色组合，
 * 每个主花色战力只保留一组（优先保留最省大花色的组合）。
 * 这样 AI / 提示才有「用 ♣9 还是 ♠9 去压 ♦9」的选择，而不是永远取排序最前的 ♠。
 */
function suitVariants(
  picked: { cards: Card[]; suits?: number[] },
  hand: Card[],
  handSuits?: number[],
): { cards: Card[]; suits?: number[] }[] {
  if (!handSuits || !picked.suits || !picked.cards.length) return [picked];
  const combo = parseCombo(picked.cards, picked.suits);
  if (!combo || combo.main >= 16) return [picked];        // 王无花色，不展开

  const main = combo.main;
  const need = picked.cards.filter(c => c === main).length;
  // 手里该点数的所有可用花色
  const pool: number[] = [];
  for (let i = 0; i < hand.length; i++) if (hand[i] === main && handSuits[i] >= 0) pool.push(handSuits[i]);
  if (pool.length <= need) return [picked];               // 只有一种选法

  // 枚举 pool 里取 need 张的组合，按最大花色战力分组，每组留「和最小」的一组
  const groups = new Map<number, number[]>();
  const choose = (start: number, cur: number[]) => {
    if (cur.length === need) {
      const power = Math.max(...cur.map(suitPower));
      const sum = cur.reduce((a, s) => a + suitPower(s), 0);
      const prev = groups.get(power);
      if (prev === undefined || sum < prev.reduce((a, s) => a + suitPower(s), 0)) groups.set(power, [...cur]);
      return;
    }
    for (let i = start; i < pool.length; i++) { cur.push(pool[i]); choose(i + 1, cur); cur.pop(); }
  };
  choose(0, []);

  return [...groups.values()].map(chosen => {
    const suits = [...picked.suits!];
    let k = 0;
    for (let i = 0; i < picked.cards.length; i++) {
      if (picked.cards[i] === main) suits[i] = chosen[k++];
    }
    return { cards: [...picked.cards], suits };
  });
}

/**
 * 枚举手牌能打出的「典型」出牌（供 AI 与提示使用）。
 * 不穷举所有子集，只生成每类牌型中最有代表性的组合（同 main 只保留最小附加牌），
 * 保证规模可控（几百个以内）。玩花色时，同点数不同花色会各生成一个候选。
 */
export function candidateCombos(hand: Card[], suits?: number[], suitMode = false): Combo[] {
  const out: Combo[] = [];
  const pick = (ranks: number[]) => takeRanks(hand, ranks, suits);
  const push = (picked: { cards: Card[]; suits?: number[] } | null) => {
    if (!picked || !picked.cards.length) return;
    const variants = suitMode ? suitVariants(picked, hand, suits) : [picked];
    for (const v of variants) {
      const c = parseCombo(v.cards, v.suits);
      if (c) out.push(c);
    }
  };
  const t = tally(hand);
  const ranks = [...t.keys()];                       // 升序
  const singles = ranks.map(r => r);
  const pairs = ranks.filter(r => t.get(r)! >= 2);
  const triples = ranks.filter(r => t.get(r)! >= 3);
  const quads = ranks.filter(r => t.get(r)! >= 4);

  // 单 / 对 / 三
  for (const r of singles) push(pick([r]));
  for (const r of pairs) push(pick([r, r]));
  for (const r of triples) push(pick([r, r, r]));

  // 三带一 / 三带二：每个三张配手牌里最小的单张 / 对子（不与三张同 rank）
  for (const r of triples) {
    const spare = ranks.filter(x => x !== r);
    if (spare.length) push(pick([r, r, r, spare[0]]));
    const sparePair = pairs.filter(x => x !== r);
    if (sparePair.length) push(pick([r, r, r, sparePair[0], sparePair[0]]));
  }

  // 顺子：枚举所有长度 >=5 的连续段
  for (let len = 5; len <= 12; len++) {
    for (let s = 3; s + len - 1 <= 14; s++) {
      const seg: number[] = [];
      for (let r = s; r < s + len; r++) seg.push(r);
      if (seg.every(r => t.has(r))) push(pick(seg));
    }
  }

  // 连对：连续对子
  for (let len = 3; len <= 10; len++) {
    for (let s = 3; s + len - 1 <= 14; s++) {
      const seg: number[] = [];
      for (let r = s; r < s + len; r++) seg.push(r, r);
      if (seg.filter((_, i) => i % 2 === 0).every(r => t.get(r)! >= 2)) push(pick(seg));
    }
  }

  // 飞机（纯）+ 带单 + 带对
  for (let len = 2; len <= 6; len++) {
    for (let s = 3; s + len - 1 <= 14; s++) {
      const triRanks: number[] = [];
      for (let r = s; r < s + len; r++) triRanks.push(r);
      if (!triRanks.every(r => t.get(r)! >= 3)) continue;
      const body = triRanks.flatMap(r => [r, r, r]);
      push(pick(body));                              // 飞机本体
      // 带单：取不在三张里的最小 len 张（允许对子拆开作单）
      const wings = ranks.filter(r => !triRanks.includes(r)).slice(0, len);
      if (wings.length === len) push(pick([...body, ...wings]));
      // 带对：取不在三张里的最小 len 个对子
      const wingPairs = pairs.filter(r => !triRanks.includes(r)).slice(0, len);
      if (wingPairs.length === len) push(pick([...body, ...wingPairs.flatMap(r => [r, r])]));
    }
  }

  // 炸弹、王炸、四带二
  for (const r of quads) {
    push(pick([r, r, r, r]));
    const others = ranks.filter(x => x !== r);
    if (others.length >= 2) push(pick([r, r, r, r, others[0], others[1]]));
    const otherPairs = pairs.filter(x => x !== r);
    if (otherPairs.length >= 2) push(pick([r, r, r, r, otherPairs[0], otherPairs[0], otherPairs[1], otherPairs[1]]));
  }
  if (t.has(16) && t.has(17)) push(pick([16, 17]));

  // 去重（按牌型+main+牌集合；玩花色时还要带花色，避免同点数不同花色被误删）
  const seen = new Set<string>();
  return out.filter(c => {
    const cardsKey = [...c.cards].sort((a, b) => a - b).join(',');
    const suitKey = suitMode && c.cardSuits ? `:${c.cardSuits.join(',')}` : '';
    const k = `${c.type}:${c.main}:${cardsKey}${suitKey}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** 手牌强度评分，用于叫地主决策：0..100。 */
export function handPower(hand: Card[]): number {
  let score = 0;
  const t = tally(hand);
  if (t.has(17)) score += 18;
  if (t.has(16)) score += 13;
  score += (t.get(15) ?? 0) * 7;
  score += (t.get(14) ?? 0) * 3;
  for (const [, n] of t) if (n === 4) score += 16;
  // 顺子潜力
  const rs = [...t.keys()];
  for (let s = 3; s <= 10; s++) {
    if ([0, 1, 2, 3, 4].every(i => t.has(s + i))) score += 4;
  }
  return Math.min(100, score);
}
