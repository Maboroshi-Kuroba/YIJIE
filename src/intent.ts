/**
 * 对手意图引擎（纯数据层，不依赖 ai.ts / 游戏模块，避免循环引用）。
 *
 * 之前 AI 只评估「我走完这步自己多爽」，从不站在对手角度想「他想干什么」。
 * 这里把「读牌 / 读威胁」抽象成统一结构，供 ai.ts（棋类压制）、三个牌类 AI
 * （读牌调整决策）与 persona.ts（把看出来的意图说出口）共用。
 *
 * 设计原则：只用鸭子类型读 GameState.data，不 import 任何游戏实现，
 * 这样 18 款游戏谁都能接，也不会产生循环依赖。
 */
import type { GameState } from './types';

/** 意图种类。 */
export type IntentKind =
  | 'mate'      // 对手下一步能将死 / 直接取胜
  | 'capture'   // 对手下一步想吃我的大子
  | 'win'       // 对手快要连线 / 达成胜利条件
  | 'run'       // 牌类：敌方只剩一两张，马上要跑
  | 'lurk'      // 牌类：敌方一直不出，八成在憋炸弹 / 大牌
  | 'build'     // 对手在搭阵型 / 凑牌型 / 出子占点
  | 'none';

export interface OpponentIntent {
  kind: IntentKind;
  /** 具体目标，如「f3 的马」「右家」「五连」。 */
  target: string;
  /** 0..1，越高越急。台词与压制力度都看它。 */
  urgency: number;
  /** 给玩家看的中文短句，台词会把它念出来。 */
  line: string;
  /** 威胁来自哪个座位（牌类用；棋类为 -1）。 */
  seat?: number;
  /** 手里还剩几张（牌类用）。 */
  cardsLeft?: number;
  /** 这条意图里的「对手」其实是队友（该让路，不该喊别想跑）。 */
  ally?: boolean;
}

/* ---------------- 牌类：读牌 ---------------- */

type Play = { seat?: number; cards?: unknown[]; type?: string; pass?: boolean };
type CardData = {
  hands?: unknown[][];
  landlord?: number;
  plays?: Play[];
  lastSeat?: number;
  current?: number;
  discard?: { c?: string }[];
};

const SEAT_NAMES: Record<string, string[]> = {
  doudizhu: ['你', '左家', '右家'],
  guandan: ['你', '西家', '对家', '东家'],
  uno: ['你', '左家', '右家'],
};

/** 相对 seat 的敌方座位（斗地主按地主/农民阵营，掼蛋按对家队伍，UNO 各自为战）。 */
export function enemySeats(gameId: string, seat: number, landlord: number | undefined, n: number): number[] {
  const seats = Array.from({ length: n }, (_, i) => i).filter(i => i !== seat);
  if (gameId === 'doudizhu' && landlord !== undefined && landlord >= 0) {
    const iAmLandlord = seat === landlord;
    return seats.filter(i => (i === landlord) !== iAmLandlord);
  }
  if (gameId === 'guandan') return seats.filter(i => i % 2 !== seat % 2);
  return seats;   // UNO：其余两家都是对手
}

/** 队友座位（掼蛋 / 斗地主农民配合用）。 */
export function allySeats(gameId: string, seat: number, landlord: number | undefined, n: number): number[] {
  const seats = Array.from({ length: n }, (_, i) => i).filter(i => i !== seat);
  if (gameId === 'doudizhu' && landlord !== undefined && landlord >= 0) {
    const iAmLandlord = seat === landlord;
    return seats.filter(i => (i === landlord) === iAmLandlord);
  }
  if (gameId === 'guandan') return seats.filter(i => i % 2 === seat % 2);
  return [];
}

const isPass = (p: Play) => p.pass === true || !p.cards?.length || p.type === '不出';

/** 某个座位最近连续「不出」的次数。 */
function passStreak(plays: Play[], seat: number): number {
  let n = 0;
  for (let i = plays.length - 1; i >= 0; i--) {
    const p = plays[i];
    if (p.seat === undefined) break;
    if (p.seat === seat && isPass(p)) { n++; continue; }
    if (p.seat === seat) break;
  }
  return n;
}

/**
 * 读牌：从敌方手牌数、连续不出、出牌趋势判断「对手想干什么」。
 * 返回最紧急的一条意图；没有明确威胁时返回 null。
 */
export function readCardIntent(s: GameState, gameId: string, seat: number): OpponentIntent | null {
  const d = s.data as CardData | undefined;
  if (!d?.hands?.length) return null;
  const n = d.hands.length;
  const names = SEAT_NAMES[gameId] ?? d.hands.map((_, i) => `座位${i}`);
  const enemies = enemySeats(gameId, seat, d.landlord, n);
  const allies = allySeats(gameId, seat, d.landlord, n);
  const plays = d.plays ?? [];
  const found: OpponentIntent[] = [];

  // ① 敌方马上要跑：剩 1 张最急，2 张次之。这是斗地主/UNO 最该读出来的信号。
  for (const e of enemies) {
    const left = d.hands[e]?.length ?? 0;
    if (left <= 0 || left > 2) continue;
    const name = names[e] ?? `座位${e}`;
    found.push({
      kind: 'run',
      target: name,
      seat: e,
      cardsLeft: left,
      urgency: left <= 1 ? 1 : 0.82,
      line: left <= 1
        ? `${name}只剩 1 张了，这是要跑`
        : `${name}只剩 2 张，得压住`,
    });
  }

  // ② 敌方一直不出却还攥着一把牌：八成在憋炸弹 / 等大牌。
  for (const e of enemies) {
    const left = d.hands[e]?.length ?? 0;
    const streak = passStreak(plays, e);
    if (left < 6 || streak < 2) continue;
    const name = names[e] ?? `座位${e}`;
    found.push({
      kind: 'lurk',
      target: name,
      seat: e,
      cardsLeft: left,
      urgency: 0.55,
      line: `${name}连着 ${streak} 手不出，肯定在憋大招`,
    });
  }

  // ③ 敌方最近在凑大牌型（顺子/同花顺/三带等），或连续压牌抢节奏。
  const recent = plays.slice(-6).filter(p => !isPass(p));
  const bigTypes = /顺子|连对|飞机|三带|同花顺|炸弹|王炸/;
  const foeBig = recent.filter(p => enemies.includes(p.seat ?? -1) && p.type && bigTypes.test(p.type));
  if (foeBig.length >= 2) {
    const name = names[foeBig[foeBig.length - 1].seat ?? -1] ?? '对手';
    found.push({
      kind: 'build',
      target: name,
      urgency: 0.38,
      line: `${name}连着走大牌，是在凑牌型吧`,
    });
  }

  // ④ 队友（掼蛋对家 / 斗地主农民）快走完：该让牌，别压自己人。
  for (const a of allies) {
    const left = d.hands[a]?.length ?? 99;
    if (left > 0 && left <= 2) {
      const name = names[a] ?? `座位${a}`;
      found.push({
      kind: 'run',
      target: name,
      seat: a,
      cardsLeft: left,
      urgency: 0.7,
      ally: true,
      line: `${name}只剩 ${left} 张，这手我让给他`,
    });
    }
  }

  if (!found.length) return null;
  found.sort((a, b) => b.urgency - a.urgency);
  return found[0];
}

/** 给台词用的一句话（把意图念出来，附一点角色口吻）。 */
export function intentLine(intent: OpponentIntent): string {
  switch (intent.kind) {
    case 'mate':
    case 'win':
      return `${intent.line}？这手我先堵上`;
    case 'capture':
      return `${intent.line}？我先挪开`;
    case 'run':
      return intent.ally ? `${intent.line}，别压自己人` : `${intent.line}，别想跑`;
    case 'lurk':
      return `${intent.line}，我盯着呢`;
    case 'build':
      return `${intent.line}，我看见了`;
    default:
      return intent.line;
  }
}
