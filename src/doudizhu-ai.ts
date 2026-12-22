/**
 * 斗地主 AI：叫分决策 + 跟牌/领出策略。
 * 难度越高，叫分判断越准、越会保留炸弹与配合队友。
 */
import type { GameState } from './types';
import type { Card, Combo } from './doudizhu-rules';
import { beats, candidateCombos, handPower, type ComboType } from './doudizhu-rules';
import type { DdData } from './games/doudizhu';
import { ddPass, ddPlay } from './games/doudizhu';
import type { AiLevel } from './ai';
import { readCardIntent, enemySeats as foeSeatsOf } from './intent';

const LEVEL_RANK: Record<AiLevel, number> = {
  novice: 0, rookie: 1, beginner: 2, master: 3, expert: 4, king: 5,
};

/** 是否在乎队友：低难度会误压队友。 */
function caresTeammate(level: AiLevel) { return LEVEL_RANK[level] >= 2; }
/** 是否会保留炸弹：低难度动不动就炸。 */
function savesBomb(level: AiLevel) { return LEVEL_RANK[level] >= 3; }

function rand() { return Math.random(); }

/** AI 叫分：返回 0..3。 */
export function ddAiBid(s: GameState, seat: number, level: AiLevel): number {
  const d = s.data as DdData;
  const power = handPower(d.hands[seat]);
  const skill = LEVEL_RANK[level];
  // 阈值随难度降低而抬高（更容易乱叫/不叫）
  const threshold = 46 - skill * 3;
  let score = power >= threshold + 30 ? 3 : power >= threshold + 14 ? 2 : power >= threshold ? 1 : 0;
  if (skill <= 1) {
    // 新手：随机增减一档
    const r = rand();
    if (r < 0.15) score = Math.max(0, score - 1);
    if (r > 0.9) score = Math.min(3, score + 1);
  }
  if (score <= d.highest) return 0;
  return score;
}

/** 是否为敌人（相对 seat 而言）：地主与农民互为敌人。 */
function isEnemy(d: DdData, seat: number, other: number): boolean {
  const seatLandlord = seat === d.landlord;
  const otherLandlord = other === d.landlord;
  return seatLandlord !== otherLandlord;
}

/** 组合代价：越小越优先打出。炸弹/王炸代价高。 */
function comboCost(c: Combo): number {
  const base = c.count * 10 + c.main;
  const bombPenalty = c.type === 'rocket' ? 4000 : c.type === 'bomb' ? 2000 : 0;
  return base + bombPenalty;
}

/** AI 选牌：返回出牌函数要用的手牌下标数组，null 表示不出。 */
export function ddAiChoose(s: GameState, seat: number, level: AiLevel): number[] | null {
  const d = s.data as DdData;
  const hand = d.hands[seat];
  const all = candidateCombos(hand, d.handSuits[seat], d.suitMode);
  if (!all.length) return null;

  // 读牌：敌方剩 1~2 张要跑 / 一直不出在憋大招 / 队友快走完
  const intent = readCardIntent(s, 'doudizhu', seat);
  const enemies = foeSeatsOf('doudizhu', seat, d.landlord, d.hands.length);
  const foeRunning = !!intent && intent.kind === 'run' && intent.seat !== undefined
    && enemies.includes(intent.seat) && intent.urgency >= 0.8;
  const allyRunning = !!intent && intent.kind === 'run' && intent.seat !== undefined
    && !enemies.includes(intent.seat);
  const foeLurking = !!intent && intent.kind === 'lurk' && intent.seat !== undefined
    && enemies.includes(intent.seat);

  // 玩花色时，同点数下优先用「最小的能压花色」，把大花色留给关键手
  const suitTie = (a: Combo, b: Combo): number =>
    d.suitMode ? (a.mainSuit ?? 0) - (b.mainSuit ?? 0) : 0;

  // 领出：优先能一次走完的组合；否则挑代价最小的（小牌、多张、不拆炸弹）
  if (!d.lastCombo || d.lastSeat === seat) {
    const finishers = all.filter(c => c.count === hand.length);
    let pool = finishers.length ? finishers : all;
    // 敌方要跑时绝不能送小单张（他接一张就走），改走多张牌型或大单张逼他拆
    if (foeRunning && !finishers.length) {
      const multi = pool.filter(c => c.count >= 2 && c.type !== 'bomb' && c.type !== 'rocket');
      if (multi.length) pool = multi;
      else {
        const bigSingle = pool.filter(c => c.count === 1).sort((a, b) => b.main - a.main)[0];
        if (bigSingle) pool = [bigSingle];
      }
    }
    // 敌方在憋大招：别主动把炸弹翻出来给他机会
    if (foeLurking && !finishers.length) {
      const quiet = pool.filter(c => c.type !== 'bomb' && c.type !== 'rocket');
      if (quiet.length) pool = quiet;
    }
    const sorted = [...pool].sort((a, b) => {
      if (savesBomb(level)) return comboCost(a) - comboCost(b) || suitTie(a, b);
      return (a.type === 'bomb' || a.type === 'rocket' ? 1 : 0) - (b.type === 'bomb' || b.type === 'rocket' ? 1 : 0)
        || comboCost(a) - comboCost(b) || suitTie(a, b);
    });
    return indicesFor(hand, sorted[0], d.handSuits[seat]);
  }

  // 跟牌：队友出的牌默认不压（队友快走完时更要让路）
  const teammatePlayed = !isEnemy(d, seat, d.lastSeat);
  if (teammatePlayed && (caresTeammate(level) || allyRunning)) {
    // 除非队友牌很小且自己能一把出完
    const finishers = all.filter(c => beats(c, d.lastCombo!, d.suitMode) && c.count === hand.length);
    if (!finishers.length) return null;
    return indicesFor(hand, finishers.sort(suitTie)[0], d.handSuits[seat]);
  }

  const able = all.filter(c => beats(c, d.lastCombo!, d.suitMode));
  if (!able.length) return null;

  // 敌人手牌很少时更激进：允许用炸弹；否则优先最小非炸弹
  const enemySeats = [0, 1, 2].filter(x => isEnemy(d, seat, x));
  const enemyDanger = foeRunning || enemySeats.some(x => d.hands[x].length <= 2);
  const nonBombs = able.filter(c => c.type !== 'bomb' && c.type !== 'rocket');
  let pick: Combo;
  if (nonBombs.length) {
    nonBombs.sort((a, b) => {
      // 优先张数接近上一手、main 最小的；同点数下玩花色时用最小能压花色
      const da = Math.abs(a.count - d.lastCombo!.count);
      const db = Math.abs(b.count - d.lastCombo!.count);
      return da - db || a.main - b.main || suitTie(a, b);
    });
    pick = nonBombs[0];
  } else if (enemyDanger || !savesBomb(level) || LEVEL_RANK[level] <= 1) {
    able.sort((a, b) => comboCost(a) - comboCost(b) || suitTie(a, b));
    pick = able[0];
  } else {
    // 高难度且敌人不危险：留炸弹，选择不出
    return null;
  }
  // 低难度偶尔放过能压的牌，但敌人马上要跑时绝不放水
  if (LEVEL_RANK[level] <= 1 && !foeRunning && rand() < 0.3) return null;
  return indicesFor(hand, pick, d.handSuits[seat]);
}

/** 按点数+花色把组合精确映射回手牌下标（玩花色时同点数多张不能选错）。 */
function indicesFor(hand: Card[], combo: Combo, handSuits?: number[]): number[] {
  const pool = hand.map((c, i) => ({ c, s: handSuits?.[i] ?? -1, i }));
  const idxs: number[] = [];
  for (let k = 0; k < combo.cards.length; k++) {
    const c = combo.cards[k];
    const wantS = combo.cardSuits?.[k];
    // 优先按花色精确匹配；找不到再退回按点数（王无花色）
    let at = wantS !== undefined && wantS >= 0
      ? pool.findIndex(x => x.c === c && x.s === wantS)
      : -1;
    if (at < 0) at = pool.findIndex(x => x.c === c);
    if (at >= 0) { idxs.push(pool[at].i); pool.splice(at, 1); }
  }
  return idxs.sort((a, b) => a - b);
}

/** AI 执行一步：叫分阶段返回叫分，出牌阶段返回新状态。 */
export function ddAiStep(s: GameState, seat: number, level: AiLevel): { bid?: number; next?: GameState; passed?: boolean } {
  const d = s.data as DdData;
  if (d.phase === 'bid') return { bid: ddAiBid(s, seat, level) };
  if (d.phase !== 'play' || d.current !== seat) return {};
  const idxs = ddAiChoose(s, seat, level);
  if (!idxs) return { next: ddPass(s, seat), passed: true };
  return { next: ddPlay(s, seat, idxs), passed: false };
}

export { comboCost };
