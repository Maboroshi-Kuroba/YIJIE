/**
 * 掼蛋纯规则引擎：两副牌、级牌、红桃百搭、牌型识别与比较。
 * 不依赖 DOM，供状态机、AI 与测试共用。
 *
 * 牌点编码：3..10 为本身，11=J，12=Q，13=K，14=A，15=2，16=小王，17=大王。
 *   注意 15 只是「2」的编码（沿用扑克惯例、牌面渲染依赖它），不是战力。
 * 花色：0=♠ 1=♥ 2=♣ 3=♦；王为 -1。
 * 级牌：当前级别 rank（打2→15，打3→3…打A→14），战力 15.5，介于 A 与小王之间。
 *   2 平时是全场最小的牌（战力 2），绝不能压 A；只有「打2」这一局它才是级牌、才能压 A。
 * 红桃级牌是百搭（癞子），可充当任意牌（不可变王）。
 */
export type GCard = { id: string; rank: number; suit: number };
export type GComboType =
  | 'single' | 'pair' | 'triple' | 'triple2'
  | 'straight' | 'flushStraight' | 'doubleSeq' | 'tripleSeq'
  | 'bomb' | 'rocket';

export interface GCombo {
  type: GComboType;
  count: number;
  main: number;          // 比较主战力
  cards: GCard[];
  mainSuit?: number;     // 主牌花色战力（玩花色模式）：♦0 < ♣1 < ♥2 < ♠3
}

/** 花色强弱：♦0 < ♣1 < ♥2 < ♠3（suit 槽位 3♦/2♣/1♥/0♠ 取反）。 */
export const suitPower = (suit: number) => 3 - suit;
/** 一手牌中主牌（点数/战力等于 main）的最高花色战力。 */
function comboMainSuit(cards: GCard[], level: number, main: number): number | undefined {
  let best: number | undefined;
  for (const c of cards) {
    if (c.suit < 0 || power(c, level) !== main) continue;
    const sp = suitPower(c.suit);
    if (best === undefined || sp > best) best = sp;
  }
  return best;
}

export const RANK_LABEL: Record<number, string> = {
  3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王',
};
export const SUIT_CHAR = ['♠', '♥', '♣', '♦'];
const SUIT_NAME = ['黑桃', '红桃', '梅花', '方块'];

/** 级别序号 0..12：0=打2, 1=打3 … 12=打A。 */
export const LEVEL_MIN = 0;
export const LEVEL_A = 12;
export const levelRank = (level: number) => level <= 0 ? 15 : level + 2;   // 0→2(15), 1→3, 12→A(14)
export const levelLabel = (level: number) => RANK_LABEL[levelRank(level)];
export const isJokerCard = (c: GCard) => c.rank >= 16;
export const isLevel = (c: GCard, level: number) => c.rank === levelRank(level);
/** 红桃级牌 = 百搭。 */
export const isWild = (c: GCard, level: number) => c.rank === levelRank(level) && c.suit === 1;

/** 单牌战力：大王17 > 小王16 > 级牌15.5 > A14 > … > 3 > 普通2(=2)。 */
export function power(c: GCard, level: number): number {
  if (c.rank === 17) return 17;
  if (c.rank === 16) return 16;
  if (isLevel(c, level)) return 15.5;
  if (c.rank === 15) return 2;   // 2 不当级时是最小牌，不能再压 A
  return c.rank;
}
export const cardLabel = (c: GCard, level: number) => {
  if (isJokerCard(c)) return RANK_LABEL[c.rank];
  const base = isLevel(c, level) ? `${RANK_LABEL[c.rank]}(级)` : RANK_LABEL[c.rank];
  return `${SUIT_NAME[c.suit]}${base}`;
};

/** 生成两副牌共 108 张并洗匀。 */
export function shuffledDeck(rand: () => number = Math.random): GCard[] {
  const deck: GCard[] = [];
  for (let copy = 0; copy < 2; copy++) {
    for (let r = 3; r <= 15; r++) {
      for (let s = 0; s < 4; s++) deck.push({ id: `c${copy}-${s}-${r}`, rank: r, suit: s });
    }
    deck.push({ id: `c${copy}-j16`, rank: 16, suit: -1 });
    deck.push({ id: `c${copy}-j17`, rank: 17, suit: -1 });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** 手牌排序：王 → 级牌 → A … → 3 → 2（2 当级时排到前面），同点按花色 ♠ ♥ ♣ ♦ 从左到右。 */
export function sortHand(cards: GCard[], level: number): GCard[] {
  return [...cards].sort((a, b) =>
    power(b, level) - power(a, level) || a.suit - b.suit || a.rank - b.rank);
}

/* ---------------- 牌型识别 ---------------- */

/** 不含百搭的纯牌型识别。 */
function parsePlain(cards: GCard[], level: number): GCombo | null {
  const n = cards.length;
  if (!n) return null;
  const ranks = cards.map(c => c.rank);
  const pows = cards.map(c => power(c, level));
  const maxPower = Math.max(...pows);
  const sameRank = ranks.every(r => r === ranks[0]);
  const suits = cards.map(c => c.suit);

  // 王炸：两张大王 + 两张小王
  if (n === 4 && cards.every(c => isJokerCard(c)) &&
      ranks.filter(r => r === 17).length === 2 && ranks.filter(r => r === 16).length === 2) {
    return { type: 'rocket', count: 4, main: 100, cards };
  }
  // 炸弹：≥4 张同点（两副牌最多 8 张，张数越多越大；bombScore 按 count 分强弱）
  if (n >= 4 && sameRank) {
    return { type: 'bomb', count: n, main: maxPower, cards };
  }
  // 单/对/三
  if (n === 1) return { type: 'single', count: 1, main: maxPower, cards };
  if (n === 2 && sameRank) return { type: 'pair', count: 2, main: maxPower, cards };
  if (n === 3 && sameRank) return { type: 'triple', count: 3, main: maxPower, cards };
  // 三带二：3 同点 + 1 对
  if (n === 5) {
    const cnt = new Map<number, number>();
    ranks.forEach(r => cnt.set(r, (cnt.get(r) ?? 0) + 1));
    const entries = [...cnt.entries()];
    if (entries.length === 2 && entries.some(([, v]) => v === 3) && entries.some(([, v]) => v === 2)) {
      const mainRank = entries.find(([, v]) => v === 3)![0];
      const main = Math.max(...cards.filter(c => c.rank === mainRank).map(c => power(c, level)));
      return { type: 'triple2', count: 5, main, cards };
    }
  }
  // 顺子 / 同花顺：≥5 张，点数连续（3..A，不含 2 和王）
  if (n >= 5 && ranks.every(r => r >= 3 && r <= 14) && new Set(ranks).size === n) {
    const sorted = [...ranks].sort((a, b) => a - b);
    const consec = sorted.every((r, i) => i === 0 || r === sorted[i - 1] + 1);
    if (consec) {
      const flush = suits.every(s => s === suits[0]);
      return { type: flush ? 'flushStraight' : 'straight', count: n, main: maxPower, cards };
    }
  }
  // 连对：≥6 张偶数，每两张同点且点数连续
  if (n >= 6 && n % 2 === 0) {
    const cnt = new Map<number, number>();
    ranks.forEach(r => cnt.set(r, (cnt.get(r) ?? 0) + 1));
    const entries = [...cnt.entries()];
    if (entries.length === n / 2 && entries.every(([, v]) => v === 2)) {
      const rs = entries.map(([r]) => r).sort((a, b) => a - b);
      if (rs.every((r, i) => r >= 3 && r <= 14 && (i === 0 || r === rs[i - 1] + 1))) {
        return { type: 'doubleSeq', count: n, main: maxPower, cards };
      }
    }
  }
  // 钢板：≥6 张且 3 的倍数，每三张同点且点数连续
  if (n >= 6 && n % 3 === 0) {
    const cnt = new Map<number, number>();
    ranks.forEach(r => cnt.set(r, (cnt.get(r) ?? 0) + 1));
    const entries = [...cnt.entries()];
    if (entries.length === n / 3 && entries.every(([, v]) => v === 3)) {
      const rs = entries.map(([r]) => r).sort((a, b) => a - b);
      if (rs.every((r, i) => r >= 3 && r <= 14 && (i === 0 || r === rs[i - 1] + 1))) {
        return { type: 'tripleSeq', count: n, main: maxPower, cards };
      }
    }
  }
  return null;
}

/** 炸弹类优先级分（越大越强）。 */
function bombScore(c: GCombo): number {
  if (c.type === 'rocket') return 10000;
  if (c.type === 'flushStraight') return 9000 + c.main;
  return 8000 + c.count * 100 + c.main;   // 5 张炸 > 4 张炸，同级比点数
}
export const isBomb = (c: GCombo) => c.type === 'bomb' || c.type === 'flushStraight' || c.type === 'rocket';

/** 比较：>0 a 大，<0 b 大，0=不可比/同强。suitMode 时同主点按花色 ♦<♣<♥<♠ 分胜负。 */
export function compareG(a: GCombo, b: GCombo | null, suitMode = false): number {
  if (!b) return 1;
  const ab = isBomb(a), bb = isBomb(b);
  if (ab && bb) {
    const bombDiff = bombScore(a) - bombScore(b);
    if (bombDiff || !suitMode) return bombDiff;
    return (a.mainSuit ?? 0) - (b.mainSuit ?? 0);
  }
  if (ab) return 1;
  if (bb) return -1;
  if (a.type !== b.type || a.count !== b.count) return 0;
  if (a.main !== b.main) return a.main - b.main;
  if (suitMode) return (a.mainSuit ?? 0) - (b.mainSuit ?? 0);
  return 0;
}

/** 牌型强度序（用于百搭选最强）：单<对<三<三带二<顺子<连对<钢板<同花顺<炸弹<王炸。 */
const TYPE_RANK: Record<GComboType, number> = {
  single: 1, pair: 2, triple: 3, triple2: 4,
  straight: 5, doubleSeq: 6, tripleSeq: 7, flushStraight: 8,
  bomb: 9, rocket: 10,
};
/** 综合强度（先牌型，再炸弹分/主点），用于百搭挑最强可出牌型。 */
function strength(c: GCombo): number {
  return TYPE_RANK[c.type] * 100000 + (isBomb(c) ? bombScore(c) : c.main);
}

/**
 * 百搭替代候选：只需枚举点数（对子/三张/炸弹/顺子/连对/钢板都只看点数），
 * 花色固定给 0；若已选牌全同花色则额外用该花色试一次以凑同花顺。
 */
function wildCandidates(normal: GCard[]): GCard[] {
  const out: GCard[] = [];
  const suitSet = new Set(normal.map(c => c.suit));
  const suits = suitSet.size === 1 ? [...suitSet] : [0];
  for (const s of suits) for (let r = 3; r <= 15; r++) out.push({ id: 'w', rank: r, suit: s });
  return out;
}

/**
 * 识别一手牌（可含百搭）。百搭按点数定向补全，取能形成的最强牌型。
 * 红桃级牌最多 2 张（两副牌各一张），枚举量很小。
 */
export function parseGCombo(cards: GCard[], level: number): GCombo | null {
  const wilds = cards.filter(c => isWild(c, level));
  const normal = cards.filter(c => !isWild(c, level));
  let raw: GCombo | null;
  if (!wilds.length) {
    raw = parsePlain(cards, level);
  } else if (wilds.length > 2) {
    return null;
  } else {
    const cands = wildCandidates(normal);
    raw = parsePlain(normal, level);   // 百搭也可当"废牌"不参与主牌型（如单出百搭）
    const trySet = (chosen: GCard[]) => {
      const combo = parsePlain([...normal, ...chosen], level);
      if (combo && (!raw || strength(combo) > strength(raw))) raw = combo;
    };
    if (wilds.length === 1) {
      for (const c of cands) trySet([c]);
    } else {
      for (let i = 0; i < cands.length; i++) {
        for (let j = i; j < cands.length; j++) trySet([cands[i], cands[j]]);
      }
    }
    // 兜底：整手都是百搭时至少能出单张/对子
    if (!raw) raw = parsePlain(cards, level);
    if (raw) raw = { ...raw, cards };
  }
  if (raw) raw.mainSuit = comboMainSuit(raw.cards, level, raw.main);
  return raw;
}

/** 手牌里按点数聚合。 */
function groupByRank(hand: GCard[]) {
  const g = new Map<number, GCard[]>();
  for (const c of hand) {
    if (isJokerCard(c)) continue;
    if (!g.has(c.rank)) g.set(c.rank, []);
    g.get(c.rank)!.push(c);
  }
  return g;
}

/**
 * 按牌型生成能压过 last 的候选（不做 C(n,k) 暴力枚举，避免性能爆炸）。
 * 每个候选都经 parseGCombo 校验（含百搭）。
 */
export function candidateCombos(hand: GCard[], level: number, last: GCombo | null, suitMode = false): GCombo[] {
  const out: GCombo[] = [];
  const seen = new Set<string>();
  const add = (subset: GCard[]) => {
    if (!subset.length || subset.length > hand.length) return;
    const combo = parseGCombo(subset, level);
    if (!combo || compareG(combo, last, suitMode) <= 0) return;
    const key = subset.map(c => c.id).sort().join('|');
    if (seen.has(key)) return;
    seen.add(key);
    out.push(combo);
  };

  const ranks = [...groupByRank(hand).keys()].sort((a, b) => a - b);
  const wilds = hand.filter(c => isWild(c, level));
  const groups = groupByRank(hand);
  const take = (r: number, n: number) => (groups.get(r) ?? []).slice(0, n);
  const jokers16 = hand.filter(c => c.rank === 16);
  const jokers17 = hand.filter(c => c.rank === 17);

  // 1) 单张/对子/三张/炸弹（两副牌同点最多 8 张，全部枚举；含百搭补足）
  for (const r of ranks) {
    add(take(r, 1));
    const len = groups.get(r)!.length;
    for (let k = 2; k <= len && k <= 8; k++) add(take(r, k));
  }
  if (jokers16.length) add([jokers16[0]]);
  if (jokers17.length) add([jokers17[0]]);
  // 王炸
  if (jokers16.length >= 2 && jokers17.length >= 2) add([...jokers16.slice(0, 2), ...jokers17.slice(0, 2)]);
  // 百搭补足：对/三/炸（百搭+同点最多凑 8 张炸）
  for (const w of wilds) {
    add([w]);
    for (const r of ranks) {
      const g = groups.get(r)!;
      for (let k = 1; k <= Math.min(g.length, 7); k++) add([...g.slice(0, k), w]);
    }
    if (jokers16.length) add([jokers16[0], w]);
    if (jokers17.length) add([jokers17[0], w]);
  }

  // 2) 三带二：每个三张配每个对子
  for (const r3 of ranks) {
    if (groups.get(r3)!.length < 3) continue;
    for (const r2 of ranks) {
      if (r2 === r3 || groups.get(r2)!.length < 2) continue;
      add([...take(r3, 3), ...take(r2, 2)]);
    }
  }

  // 3) 顺子（5~12 连续，3..A）：纯牌 + 百搭插空
  const seqRanks = ranks.filter(r => r >= 3 && r <= 14);
  for (let start = 3; start <= 14; start++) {
    for (let len = 5; start + len - 1 <= 14; len++) {
      const need = Array.from({ length: len }, (_, i) => start + i);
      const have = need.filter(r => groups.has(r));
      if (have.length + wilds.length < len) continue;
      const missing = need.filter(r => !groups.has(r)).length;
      if (missing > wilds.length) continue;
      add([...need.flatMap(r => take(r, 1)), ...wilds.slice(0, missing)]);
      // 同花顺：取同一花色
      for (let s = 0; s < 4; s++) {
        const same = need.filter(r => (groups.get(r) ?? []).some(c => c.suit === s));
        if (same.length + wilds.length === len) {
          add([...same.map(r => groups.get(r)!.find(c => c.suit === s)!), ...wilds.slice(0, len - same.length)]);
        }
      }
    }
  }

  // 4) 连对（≥3 对连续）与钢板（≥2 组连续三张）
  for (let start = 3; start <= 14; start++) {
    for (let len = 2; start + len - 1 <= 14; len++) {
      const need = Array.from({ length: len }, (_, i) => start + i);
      if (need.every(r => (groups.get(r) ?? []).length >= 2)) {
        add(need.flatMap(r => take(r, 2)));
      }
      if (len >= 2 && need.every(r => (groups.get(r) ?? []).length >= 3)) {
        add(need.flatMap(r => take(r, 3)));
      }
    }
  }

  return out;
}

export const TYPE_NAME: Record<GComboType, string> = {
  single: '单张', pair: '对子', triple: '三张', triple2: '三带二',
  straight: '顺子', flushStraight: '同花顺', doubleSeq: '连对', tripleSeq: '钢板',
  bomb: '炸弹', rocket: '王炸',
};
