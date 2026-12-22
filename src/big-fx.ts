/**
 * 牌类特殊牌型全屏特效。
 * 只负责「出牌瞬间」的一次性演出：大标题 + 冲击环 + 放射线，1.2 秒后自动移除。
 * 与棋盘将死碎裂、假洗牌面板互不干扰（独立 DOM 层、pointer-events:none）。
 */

export type ComboFxKind = 'rocket' | 'superbomb' | 'bomb' | 'flush' | 'straight' | 'steel';

const KIND_TEXT: Record<ComboFxKind, string> = {
  rocket: '天王炸', superbomb: '超级炸弹', bomb: '炸弹',
  flush: '同花顺', straight: '顺子', steel: '钢板',
};

/** 把牌型名（各游戏中文 TYPE_NAME / typeName）映射为特效种类，纯函数便于测试。 */
export function comboFxKind(type: string, count = 0): ComboFxKind | null {
  if (/天王炸|王炸|火箭/.test(type)) return 'rocket';
  if (/超级炸弹/.test(type)) return 'superbomb';
  if (/炸弹/.test(type)) return count >= 6 ? 'superbomb' : 'bomb';
  if (/同花顺/.test(type)) return 'flush';
  if (/顺子/.test(type)) return 'straight';
  if (/钢板/.test(type)) return 'steel';
  return null;
}

let timer = 0;

/** 播放一次全屏特效；重复调用会先清掉上一次，避免叠字。 */
export function playComboFx(kind: ComboFxKind | null) {
  if (!kind || typeof document === 'undefined') return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelector('.combo-fx')?.remove();
  clearTimeout(timer);
  const layer = document.createElement('div');
  layer.className = `combo-fx combo-fx--${kind}`;
  layer.innerHTML = `
    <div class="combo-fx-rings"><i></i><i></i><i></i></div>
    <div class="combo-fx-rays"></div>
    <div class="combo-fx-text">${KIND_TEXT[kind]}</div>
  `;
  document.body.appendChild(layer);
  timer = window.setTimeout(() => layer.remove(), 1250);
}

/** 复盘/切游戏时清场。 */
export function clearComboFx() {
  clearTimeout(timer);
  document.querySelector('.combo-fx')?.remove();
}
