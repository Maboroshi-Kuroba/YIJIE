/**
 * UNO AI：按难度决定出哪张牌、万能牌选什么颜色、何时抽牌。
 * 六档难度：低档随手出、高档优先功能牌与清牌策略。
 * 返回完整新状态，供 renderer 的牌类 AI 调度统一提交。
 */
import type { GameState } from './types';
import type { AiLevel } from './ai';
import {
  type UnoData, unoPlay, unoChooseColor, unoDraw, unoPass,
  unoPlayableIdx, unoSeatName,
} from './games/uno';
import { type UnoColor, COLORS, isWild, cardText, type UnoCard } from './uno-rules';
import { readCardIntent, enemySeats } from './intent';

const RANK: Record<AiLevel, number> = {
  novice: 0, rookie: 1, beginner: 2, master: 3, expert: 4, king: 5,
};

/** 一张牌的"价值"：越高越该留到后面；数值越小越该先出。 */
function playPriority(card: UnoCard, handSize: number): number {
  const size = handSize;
  if (card.v === 'wild4') return 1000;                    // 最强，最后用
  if (card.v === 'wild') return 900;
  if (card.v === 'draw2') return 500;
  if (card.v === 'skip' || card.v === 'rev') return 400;
  // 数字牌：大数字先出（留小牌好接）
  const n = Number(card.v);
  return Number.isFinite(n) ? n : 100;
}

/** 选一个对我方最有利的颜色：统计手里该色牌数，最多者胜。 */
function bestColor(hand: UnoCard[]): UnoColor {
  const count: Record<UnoColor, number> = { r: 0, y: 0, b: 0, g: 0 };
  for (const c of hand) if (!isWild(c)) count[c.c as UnoColor]++;
  let best: UnoColor = 'r';
  for (const c of COLORS) if (count[c] > count[best]) best = c;
  return best;
}

/** 读牌：找出最紧急的「对手马上要跑」信号（剩 1 张最急）。 */
function runThreat(s: GameState, seat: number): { foe: number; left: number } | null {
  const d = s.data as UnoData;
  const intent = readCardIntent(s, 'uno', seat);
  if (!intent || intent.kind !== 'run' || intent.seat === undefined) return null;
  const enemies = enemySeats('uno', seat, undefined, d.hands.length);
  if (!enemies.includes(intent.seat)) return null;
  return { foe: intent.seat, left: d.hands[intent.seat]?.length ?? intent.cardsLeft ?? 1 };
}

/**
 * 对手要跑时，换色不选自己最多的颜色，而是选「弃牌堆里出现最多」的颜色
 * ——那种颜色被打出去得最多，对手手里剩下的概率最低，最容易卡住他。
 * 这是不看对手手牌、只靠公开信息的记牌，和真人思路一致。
 */
function blockingColor(d: UnoData, seat: number, fallback: UnoColor): UnoColor {
  const seen: Record<UnoColor, number> = { r: 0, y: 0, b: 0, g: 0 };
  for (const c of d.discard ?? []) if (!isWild(c)) seen[c.c as UnoColor]++;
  const mine: Record<UnoColor, number> = { r: 0, y: 0, b: 0, g: 0 };
  for (const c of d.hands[seat] ?? []) if (!isWild(c)) mine[c.c as UnoColor]++;
  // 弃牌堆里越多越好，自己手里有该色则更稳（换完色自己还能接上）
  const ranked = [...COLORS].sort((a, b) => (seen[b] - seen[a]) || (mine[b] - mine[a]));
  return ranked[0] ?? fallback;
}

/** AI 执行一步：返回新状态。 */
export function unoAiStep(s: GameState, seat: number, level: AiLevel): GameState {
  const d = s.data as UnoData;
  const threat = runThreat(s, seat);
  if (d.phase === 'color') {
    const own = bestColor(d.hands[seat]);
    // 高难度：对手只差一张时换到他最可能没有的颜色，卡住他
    const color = RANK[level] >= 2
      ? (threat && threat.left <= 1 ? blockingColor(d, seat, own) : own)
      : COLORS[Math.floor(Math.random() * 4)];
    return unoChooseColor(s, color);
  }
  if (d.phase !== 'play' || d.current !== seat) return s;

  const playable = unoPlayableIdx(s, seat);
  if (!playable.length) return unoDraw(s, seat);

  const skill = RANK[level];
  // 低难度：随手出；但对手只差一张时也会本能地扔功能牌卡他
  if (skill <= 1) {
    if (threat && threat.left <= 1 && skill >= 1) {
      const block = playable.find(i => {
        const v = d.hands[seat][i].v;
        return v === 'skip' || v === 'draw2' || v === 'wild4' || v === 'rev';
      });
      if (block !== undefined) return unoPlay(s, seat, block);
    }
    const idx = playable[Math.floor(Math.random() * playable.length)];
    return unoPlay(s, seat, idx);
  }

  // 挑"最该先出"的牌：手牌多时优先出功能牌与万能+4 抢节奏；手牌少（<=2）时优先出普通牌保功能牌收尾
  const hand = d.hands[seat];
  const scored = playable.map(idx => ({
    idx,
    score: playPriority(hand[idx], hand.length) + Math.random() * (skill >= 4 ? 0.5 : 30),
  }));
  // 对手马上要跑：功能牌（跳过 / +2 / +4 / 反转）一律提前，逼他抽牌或跳过这一手
  if (threat && threat.left <= 2) {
    for (const x of scored) {
      const v = hand[x.idx].v;
      if (v === 'skip' || v === 'draw2' || v === 'wild4' || v === 'rev') x.score = -1000 + x.score / 1000;
    }
  }
  scored.sort((a, b) => a.score - b.score);   // 小分优先出

  // 高难度：手牌 <=2 时，若有功能牌，倾向先出功能牌一次性收掉（对手来不及反应）
  let chosen = scored[0].idx;
  if (skill >= 4 && hand.length <= 3) {
    const finisher = scored.find(x => hand[x.idx].v === 'wild4' || hand[x.idx].v === 'wild' || hand[x.idx].v === 'draw2');
    if (finisher) chosen = finisher.idx;
  }
  // 中人级偶尔失误：选次优
  if (skill === 2 && scored.length > 1 && Math.random() < 0.25) chosen = scored[1].idx;
  return unoPlay(s, seat, chosen);
}

/** 供测试/日志：AI 决策描述。 */
export function unoAiDescribe(s: GameState, seat: number, level: AiLevel): string {
  const d = s.data as UnoData;
  const playable = unoPlayableIdx(s, seat);
  if (!playable.length) return `${unoSeatName(seat)}（${level}）无牌可出，抽牌`;
  const hand = d.hands[seat];
  const best = playable.reduce((a, b) => playPriority(hand[a], hand.length) <= playPriority(hand[b], hand.length) ? a : b);
  return `${unoSeatName(seat)}（${level}）可出 ${playable.length} 张，倾向 ${cardText(hand[best])}`;
}
