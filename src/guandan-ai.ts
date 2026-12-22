/**
 * 掼蛋 AI：按难度选牌。核心策略——
 * 低档随机出能压的牌；高档优先不压对家、保留炸弹、先走小牌、帮搭档。
 * 返回完整新状态供 renderer 的牌类 AI 调度统一提交。
 */
import type { GameState } from './types';
import type { AiLevel } from './ai';
import {
  type GCombo, candidateCombos, isBomb, compareG, power,
} from './guandan-rules';
import {
  type GdData, gdPlay, gdPass, gdReturn, teamOf, seatName,
} from './games/guandan';
import { readCardIntent, enemySeats, allySeats } from './intent';

const RANK: Record<AiLevel, number> = {
  novice: 0, rookie: 1, beginner: 2, master: 3, expert: 4, king: 5,
};

/** 出一手牌的"代价"：越小越该先出。炸弹代价高（想留着）。 */
function cost(combo: GCombo, handSize: number, level: number): number {
  if (combo.type === 'rocket') return 5000;
  if (combo.type === 'bomb') return 2000 + combo.count * 100 + combo.main;
  if (combo.type === 'flushStraight') return 1000 + combo.main;
  // 普通牌型：张数越多越优先（快走牌），主点数越小越先出
  return (10 - combo.count) * 100 + combo.main;
}

/** AI 执行一步：还贡 / 出牌 / 不出。 */
export function gdAiStep(s: GameState, seat: number, aiLevel: AiLevel): GameState {
  const d = s.data as GdData;
  const rank = RANK[aiLevel];

  // 还贡：还最小牌。正常对局里 renderer 在 current=0 时不调度 AI（玩家点牌还贡），
  // 这里保留 seat=0 的自动还牌，供自动对局 / 回归测试驱动流程继续。
  if (d.pendingBack) {
    if (seat !== 0) return s;
    let best = -1;
    for (let i = 0; i < d.hands[0].length; i++) {
      if (d.hands[0][i].id === d.pendingBack.id) continue;   // 贡牌不能原样还回去
      if (best < 0 || power(d.hands[0][i], d.level) < power(d.hands[0][best], d.level)) best = i;
    }
    return best >= 0 ? gdReturn(s, best) : s;
  }
  if (d.phase !== 'play' || d.current !== seat) return s;

  // 轮回到上一出牌者本人 → 开新轮（与状态机 resetRound 保持一致）
  if (d.last && d.lastSeat === seat) {
    d.last = null;
    d.lastSeat = -1;
    d.passCount = 0;
  }

  const combos = candidateCombos(d.hands[seat], d.level, d.last, d.suitMode);

  // 读牌：敌方剩 1~2 张要跑（必须压死，别送小单张）、队友快走完（让路）
  const intent = readCardIntent(s, 'guandan', seat);
  const enemies = enemySeats('guandan', seat, undefined, d.hands.length);
  const allies = allySeats('guandan', seat, undefined, d.hands.length);
  const foeRunning = !!intent && intent.kind === 'run' && intent.seat !== undefined
    && enemies.includes(intent.seat) && intent.urgency >= 0.8;
  const allyRunning = !!intent && intent.kind === 'run' && intent.seat !== undefined
    && allies.includes(intent.seat);

  // 低档：随机出（仍有 30% 概率选便宜牌，避免完全乱出）
  if (rank <= 1 && combos.length) {
    // 敌方要跑时低档也不送单张小牌
    const pool = foeRunning
      ? (combos.filter(c => c.cards.length >= 2).length
          ? combos.filter(c => c.cards.length >= 2) : combos)
      : combos;
    const pick = Math.random() < 0.3
      ? pool.reduce((a, b) => cost(a, d.hands[seat].length, d.level) <= cost(b, d.hands[seat].length, d.level) ? a : b)
      : pool[Math.floor(Math.random() * pool.length)];
    return gdPlay(s, seat, pick.cards.map(c => d.hands[seat].findIndex(h => h.id === c.id)));
  }

  // 高档：不压对家（搭档已出最大的牌时，除非自己能一把走完）；队友要跑时中档也让路
  if ((rank >= 3 || allyRunning) && d.last && d.lastSeat >= 0 && teamOf(d.lastSeat) === teamOf(seat)) {
    const canFinish = combos.some(c => c.cards.length === d.hands[seat].length);
    if (!canFinish) return gdPass(s, seat);
    const finisher = combos.filter(c => c.cards.length === d.hands[seat].length)
      .sort((a, b) => cost(a, d.hands[seat].length, d.level) - cost(b, d.hands[seat].length, d.level))[0];
    if (finisher) return gdPlay(s, seat, finisher.cards.map(c => d.hands[seat].findIndex(h => h.id === c.id)));
  }

  if (!combos.length) return gdPass(s, seat);

  // 有能一次性走完的牌 → 直接走
  const finisher = combos.find(c => c.cards.length === d.hands[seat].length && !isBomb(c));
  if (finisher && rank >= 2) {
    return gdPlay(s, seat, finisher.cards.map(c => d.hands[seat].findIndex(h => h.id === c.id)));
  }

  // 按代价排序，高档多考虑：保留炸弹到最后 / 优先多张牌。
  // 敌方要跑时改口径：不送单张小牌（他接一张就走），且愿意动用炸弹压死。
  const effCost = (c: GCombo): number => {
    let v = cost(c, d.hands[seat].length, d.level);
    if (foeRunning) {
      if (c.cards.length === 1 && !isBomb(c)) v += 800;
      if (isBomb(c)) v *= 0.45;
    }
    return v;
  };
  const sorted = [...combos].sort((a, b) => effCost(a) - effCost(b));
  let pick = sorted[0];
  // 中低档有概率选次优，制造失误；敌方马上要跑时不放水
  if (!foeRunning && rank <= 3 && sorted.length > 1 && Math.random() < (4 - rank) * 0.15) {
    pick = sorted[Math.min(sorted.length - 1, 1 + Math.floor(Math.random() * 2))];
  }
  // 若手里有大牌可压但对家刚出，避免压对家（已在上面处理）

  return gdPlay(s, seat, pick.cards.map(c => d.hands[seat].findIndex(h => h.id === c.id)));
}

/** 供 renderer 判断是否需要 AI 还贡（玩家还贡时 seat=0 不走 AI）。 */
export const gdNeedsPlayerBack = (d: GdData) => !!d.pendingBack;
