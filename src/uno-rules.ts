/**
 * UNO 纯规则引擎：108 张牌堆、匹配判定、功能牌效果文案。
 * 不依赖 DOM，供游戏状态机、AI、测试共用。
 */
export type UnoColor = 'r' | 'y' | 'b' | 'g';
export type CardColor = UnoColor | 'w';          // w = 万能牌（打出后锁定为某实色）
export type UnoValue =
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'
  | 'skip' | 'rev' | 'draw2' | 'wild' | 'wild4';

export interface UnoCard { c: CardColor; v: UnoValue }

export const COLORS: UnoColor[] = ['r', 'y', 'b', 'g'];
export const COLOR_HEX: Record<CardColor, string> = {
  r: '#e53935', y: '#f2b705', b: '#1e88e5', g: '#2eaa4d', w: '#23272f',
};
export const COLOR_NAME: Record<UnoColor, string> = { r: '红', y: '黄', b: '蓝', g: '绿' };
export const VALUE_NAME: Record<UnoValue, string> = {
  '0': '0', '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
  skip: '跳过', rev: '反转', draw2: '+2', wild: '万能', wild4: '万能+4',
};

/** 标准 108 张：每色 0×1、1-9×2、skip/rev/draw2×2，加 wild/wild4 各 4。 */
export function makeDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  for (const c of COLORS) {
    deck.push({ c, v: '0' });
    for (let n = 1; n <= 9; n++) deck.push({ c, v: String(n) as UnoValue }, { c, v: String(n) as UnoValue });
    for (const v of ['skip', 'rev', 'draw2'] as UnoValue[]) deck.push({ c, v }, { c, v });
  }
  for (let i = 0; i < 4; i++) deck.push({ c: 'w', v: 'wild' }, { c: 'w', v: 'wild4' });
  return deck;
}

/** Fisher-Yates 洗牌，可传随机源便于复现。 */
export function shuffle<T>(arr: T[], rand: () => number = Math.random): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const isWild = (card: UnoCard) => card.c === 'w';
export const isAction = (card: UnoCard) =>
  card.v === 'skip' || card.v === 'rev' || card.v === 'draw2' || card.v === 'wild4';

/** 一张牌能否压在当前顶牌上：万能牌通杀；否则同色、或同数字/同符号。 */
export function canPlay(card: UnoCard, top: UnoCard, currentColor: CardColor): boolean {
  if (isWild(card)) return true;
  if (card.c === currentColor) return true;
  return card.v === top.v;
}

/** 牌的中文短描述，用于棋谱/播报。 */
export function cardText(card: UnoCard): string {
  if (isWild(card)) return VALUE_NAME[card.v];
  return `${COLOR_NAME[card.c as UnoColor]}${VALUE_NAME[card.v]}`;
}
