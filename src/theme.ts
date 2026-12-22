/** 牌类主题：花色样式 + 牌面样式 + 牌背款式 + 牌桌桌面，选择保存在本地。 */
export type SuitStyle = 'default' | 'code' | 'four';
export type FaceStyle = 'classic' | 'letter' | 'big';
export type BackStyle =
  | 'yuci-blue' | 'yuci-red' | 'yuci-floral' | 'kaito'
  | 'bicycle' | 'liuqian' | 'amuro-brown' | 'amuro-blue'
  | 'gold' | 'neon' | 'cny' | 'xmas' | 'nebula';
export type FeltStyle =
  | 'green' | 'blue' | 'red' | 'wood' | 'gold'
  | 'kaito' | 'night' | 'sakura' | 'ink';

export interface Theme {
  suit: SuitStyle;
  face: FaceStyle;
  back: BackStyle;
  felt: FeltStyle;
}

export const SUIT_OPTIONS: { id: SuitStyle; name: string }[] = [
  { id: 'default', name: '默认花色' },
  { id: 'code', name: '代码花色' },
  { id: 'four', name: '四色花色' },
];

export const FACE_OPTIONS: { id: FaceStyle; name: string }[] = [
  { id: 'classic', name: '经典牌面' },
  { id: 'letter', name: '字母牌面（J/Q/K 简约）' },
  { id: 'big', name: '大字牌面（看得更清）' },
];

export const BACK_OPTIONS: { id: BackStyle; name: string; file: string }[] = [
  { id: 'yuci-blue', name: 'Yuci蓝背', file: 'back.svg' },
  { id: 'yuci-red', name: 'Yuci红背', file: 'back-yuci-red.svg' },
  { id: 'yuci-floral', name: 'Yuci花背', file: 'back-yuci-floral.svg' },
  { id: 'kaito', name: '黑羽快斗同款', file: 'back-kaito.svg' },
  { id: 'bicycle', name: '单车牌', file: 'back-bicycle.svg' },
  { id: 'liuqian', name: '刘谦同款', file: 'back-liuqian.svg' },
  { id: 'amuro-brown', name: '安室透同款（棕）', file: 'back-amuro-brown.svg' },
  { id: 'amuro-blue', name: '安室透同款（蓝黄）', file: 'back-amuro-blue.svg' },
  { id: 'gold', name: '鎏金黑', file: 'back-gold.svg' },
  { id: 'neon', name: '夜光荧光', file: 'back-neon.svg' },
  { id: 'cny', name: '春节红金', file: 'back-cny.svg' },
  { id: 'xmas', name: '圣诞礼物', file: 'back-xmas.svg' },
  { id: 'nebula', name: '渐变星云', file: 'back-nebula.svg' },
];

export const FELT_OPTIONS: { id: FeltStyle; name: string }[] = [
  { id: 'green', name: '绿呢桌面' },
  { id: 'blue', name: '蓝呢桌面' },
  { id: 'red', name: '红呢桌面' },
  { id: 'wood', name: '木纹桌面' },
  { id: 'gold', name: '鎏金桌面' },
  { id: 'kaito', name: '怪盗基德（星空蓝）' },
  { id: 'night', name: '夜空（深蓝繁星）' },
  { id: 'sakura', name: '樱花粉' },
  { id: 'ink', name: '墨玉黑' },
];

const KEY = 'chess-card-theme';
const DEFAULT: Theme = { suit: 'default', face: 'classic', back: 'yuci-blue', felt: 'green' };
let current: Theme = load();
const listeners = new Set<() => void>();

function load(): Theme {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (!raw) return { ...DEFAULT };
    const parsed = JSON.parse(raw) as Partial<Theme>;
    if (!SUIT_OPTIONS.some(o => o.id === parsed.suit)) parsed.suit = DEFAULT.suit;
    if (!FACE_OPTIONS.some(o => o.id === parsed.face)) parsed.face = DEFAULT.face;
    if (!BACK_OPTIONS.some(o => o.id === parsed.back)) parsed.back = DEFAULT.back;
    if (!FELT_OPTIONS.some(o => o.id === parsed.felt)) parsed.felt = DEFAULT.felt;
    return parsed as Theme;
  } catch { return { ...DEFAULT }; }
}

/** 把桌面主题同步到 <html data-felt="...">，CSS 据此切换牌桌配色。 */
function applyFelt(felt: FeltStyle) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.felt = felt;
}
applyFelt(current.felt);

export function getTheme(): Theme { return current; }

export function setTheme(patch: Partial<Theme>): Theme {
  current = { ...current, ...patch };
  if (patch.felt) applyFelt(current.felt);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(current));
  } catch { /* 隐私模式下忽略 */ }
  listeners.forEach(fn => fn());
  return current;
}

export function onThemeChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function backImage(style: BackStyle = current.back): string {
  const opt = BACK_OPTIONS.find(o => o.id === style) ?? BACK_OPTIONS[0];
  return `./assets/cards/${opt.file}`;
}
