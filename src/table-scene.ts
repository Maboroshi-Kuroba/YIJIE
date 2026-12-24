/**
 * 牌桌「完整场景」层：
 *  - 每家座位前的 AI 立体形象（SVG 立牌，带底座、投影与轻微呼吸）
 *  - 桌面纹路：米色光圈，圈上的小三角指向当前该行动的座位
 *  - 鸽尾假洗牌：直接演在真实牌桌的桌布上（真实桌布/主题/木纹桌沿），不再盖一张新桌子
 *  - 发牌场景：在真实牌桌上先假洗牌，再从真实起手座位按真实方向逐张发到座位面前；出局座位不发言
 *
 * 只做「演」，不碰任何规则状态；牌序、手牌、发牌结果一律由游戏层决定。
 */
import { backImage } from './theme';
import { t } from './i18n';

/** 座位在桌面上的极角（deg；0=右，90=下，180=左，270=上）。 */
export function seatAngle(seat: number, seatCount: number): number {
  return seatCount <= 3 ? ([90, 180, 0][seat] ?? 90) : ([90, 180, 270, 0][seat] ?? 90);
}

/** 上一次箭头指向的座位：重绘画布后让箭头从旧位置滑到新位置，像真的在桌上转过去。 */
let lastTurnSeat = -1;
let lastTurnCount = 0;

/** 米色光圈（桌子纹路）+ 圈上指向当前行动者的小三角。 */
export function turnRingHtml(current: number, seatCount: number): string {
  const a = seatAngle(current, seatCount);
  const rad = a * Math.PI / 180;
  const x = 50 + Math.cos(rad) * 50;
  const y = 50 + Math.sin(rad) * 50;
  const pa = lastTurnSeat >= 0 ? seatAngle(lastTurnSeat, lastTurnCount) : a;
  const prad = pa * Math.PI / 180;
  const px = 50 + Math.cos(prad) * 50, py = 50 + Math.sin(prad) * 50;
  const moving = pa !== a;
  lastTurnSeat = current;
  lastTurnCount = seatCount;
  return `<div class="scene-turn-ring" aria-hidden="true">
    <span class="scene-turn-arrow${moving ? ' moving' : ''}" style="--ax:${x.toFixed(2)}%;--ay:${y.toFixed(2)}%;--arot:${a + 90}deg;--pax:${px.toFixed(2)}%;--pay:${py.toFixed(2)}%;--prot:${pa + 90}deg"></span>
  </div>`;
}

/**
 * 座位外侧的 AI 实时 3D 形象占位：由 character-3d.ts 按 data-game 创建 WebGL 人物，
 * 站在牌桌外而非摆在桌面上；label 显示角色名，active 时高亮。
 */
export function aiFigureHtml(
  seat: number,
  opts: { label?: string; active?: boolean; out?: boolean; gameId?: string } = {},
): string {
  const label = opts.label ? `<span class="ai-figure-name">${esc(opts.label)}</span>` : '';
  return `<div class="ai-figure${opts.active ? ' active' : ''}${opts.out ? ' out' : ''}" data-seat="${seat}" data-game="${opts.gameId ?? 'doudizhu'}">${label}
  </div>`;
}

/** 转义 HTML 特殊字符（名字角标用）。 */
function esc(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

const back = () => `<img src="${backImage()}" alt="牌背">`;

/** 当前正在显示的牌桌元素（斗地主 / 掼蛋 / UNO / 双面酒馆共用同一套场景层）。 */
function activeTable(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('#card-table .dd-table, #card-table .gd-table, #card-table .uno-table, #card-table .tv-table');
}

/** 清掉正在演出的桌面场景层，并恢复被暂时隐藏的手牌 / 牌背。 */
export function clearScenes(): void {
  document.querySelectorAll<HTMLElement>('.table-fx, .shuffle-scene, .deal-scene').forEach(el => el.remove());
  document.querySelectorAll<HTMLElement>('.fx-dealing, .fx-collecting').forEach(el => {
    el.classList.remove('fx-dealing', 'fx-collecting');
  });
  document.body?.classList.remove('fx-collecting');
}

/** 最近一次场景请求的序号：后发的场景会顶掉还没开演的旧场景。 */
let sceneSeq = 0;
/** 等下一帧再量牌桌尺寸和座位位置：牌桌刚渲染/刚进沉浸态时布局还没落定，当场量会量到旧尺寸。 */
const nextFrame = (fn: () => void) => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => fn());
  else fn();
};

/** 场景是否正在演出（桌面场景层存在）。 */
export const sceneBusy = () => typeof document !== 'undefined'
  && !!document.querySelector('.table-fx, .shuffle-scene, .deal-scene');

/** 场景是否正在演出时优先尊重「减少动态效果」：直接跳过演出。 */
const reduceMotion = () => typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 按真实牌桌尺寸算出场景里牌的大小（随窗口/牌桌缩放，不会撑出桌面）。 */
function cardSize(table: HTMLElement): { cw: number; ch: number } {
  const r = table.getBoundingClientRect();
  // 与沉浸态真实手牌同尺寸（84 × 120）：落到手里时不会「变大」一下
  const cw = Math.round(Math.max(42, Math.min(84, Math.min(r.width / 13, r.height / 6.4))));
  return { cw, ch: Math.round(cw * 1.43) };
}

/** 各牌桌上真实可见的牌/牌堆选择器：控牌开场要把它们全部收回中央牌堆。 */
const COLLECT_SELECTORS = [
  '.dd-hand-row .dd-card-slot', '.uno-hand-row .uno-card-slot', '.tv-hand .tv-card-slot',
  '.dd-fan .dd-fan-card', '.uno-fan .uno-fan-card', '.tv-fan .tv-fan-card',
  '.dd-bottom-cards .dd-card', '.uno-deck', '.uno-discard-stack .uno-discard-card',
  '.tv-last-cards .tv-pile-card', '.tv-deck',
].join(', ');

/**
 * 量出桌面上各家真实牌/牌堆的位置，生成「飞回中央牌堆」的动画卡片。
 * 每组抽样少量代表牌，让四家的牌都明显往桌心收，而不是只演中央一叠。
 */
function collectCardsHtml(table: HTMLElement, rect: DOMRect, center: { x: number; y: number }): string {
  const groups = new Map<string, HTMLElement[]>();
  table.querySelectorAll<HTMLElement>(COLLECT_SELECTORS).forEach(el => {
    const key = el.className.toString().split(/\s+/)[0] || el.parentElement?.className.toString().split(/\s+/)[0] || 'pile';
    const arr = groups.get(key) ?? [];
    arr.push(el);
    groups.set(key, arr);
  });
  const out: string[] = [];
  let k = 0;
  groups.forEach(items => {
    // 每组抽最多 6 张（均匀取样），避免几十张同时飞造成视觉糊成一团
    const step = Math.max(1, Math.floor(items.length / 6));
    const picked: HTMLElement[] = [];
    for (let i = 0; i < items.length && picked.length < 6; i += step) picked.push(items[i]);
    if (items.length && picked[picked.length - 1] !== items[items.length - 1]) picked.push(items[items.length - 1]);
    picked.forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      const sx = r.left + r.width / 2 - rect.left;
      const sy = r.top + r.height / 2 - rect.top;
      out.push(`<span class="fx-card fx-collect-card" style="--sx:${sx.toFixed(1)}px;--sy:${sy.toFixed(1)}px;--ex:${center.x.toFixed(1)}px;--ey:${center.y.toFixed(1)}px;--di:${k}">${back()}</span>`);
      k++;
    });
  });
  return out.join('');
}

export interface ShuffleSceneOpts {
  caption?: string;
  duration?: number;
  /** 开场先把四家手牌/牌背/牌堆收到中央，再演鸽尾洗牌。 */
  collect?: boolean;
  /** 演完后是否继续隐藏真实牌（控牌面板打开期间用；关闭面板时调用 releaseCollect）。 */
  keepHidden?: boolean;
  onDone?: () => void;
}

/** 控牌收牌阶段仍在隐藏真实牌时，由面板关闭逻辑调用恢复。 */
export function releaseCollect(): void {
  document.querySelectorAll<HTMLElement>('.fx-collecting').forEach(el => el.classList.remove('fx-collecting'));
  document.body?.classList.remove('fx-collecting');
}

/**
 * 鸽尾假洗牌：直接铺在当前真实牌桌的桌布上（沿用主题桌布与木纹桌沿）。
 * collect=true 时先把四家手牌、AI 牌背、底牌/抽牌堆/弃牌堆全部收到中央，再演两叠交错洗牌。
 * 只演动画，牌序完全不变。
 */
export function playShuffleScene(opts: ShuffleSceneOpts = {}): void {
  if (typeof document === 'undefined') return;
  const token = ++sceneSeq;
  nextFrame(() => {
    if (token !== sceneSeq) return;
    clearScenes();
    const table = activeTable();
    if (!table || reduceMotion()) { opts.onDone?.(); return; }
    const rect = table.getBoundingClientRect();
    const { cw, ch } = cardSize(table);
    const center = { x: rect.width * 0.5, y: rect.height * 0.44 };
    const collectDelay = opts.collect ? 880 : 0;
    const dur = collectDelay + (opts.duration ?? 2950);
    const collected = opts.collect ? collectCardsHtml(table, rect, center) : '';
    if (opts.collect) {
      table.classList.add('fx-collecting');
      if (opts.keepHidden) document.body.classList.add('fx-collecting');
    }
    const layer = document.createElement('div');
    layer.className = 'table-fx shuffle-scene';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.setProperty('--cw', `${cw}px`);
    layer.style.setProperty('--ch', `${ch}px`);
    layer.style.setProperty('--collect-delay', `${collectDelay}ms`);
    // 偶数位去左半叠、奇数位去右半叠：落进中央时正好一张左一张右地交错
    const cards = Array.from({ length: 10 }, (_, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      return `<span class="fx-card fx-weave-card" style="--i:${i};--di:${i};--side:${side};--hx:${(side * cw * 0.98).toFixed(1)}px;--rot:${((i * 5) % 9) - 4}deg;--ez:${(i * 1.6).toFixed(2)}px">${back()}</span>`;
    }).join('');
    // 洗牌动画本身够清楚了，不再往桌面上贴「假洗牌」这类解释字幕
    const caption = opts.caption ? `<div class="fx-caption">🪄 ${opts.caption}</div>` : '';
    layer.innerHTML = `
    ${caption}
    ${collected}
    <div class="fx-deck">
      <span class="fx-stack-shadow"></span>
      ${cards}
    </div>
    <div class="fx-tip">${t('stage.dealSkip')}</div>`;
    table.appendChild(layer);
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      document.removeEventListener('click', close, true);
      layer.remove();
      if (!opts.keepHidden) releaseCollect();
      opts.onDone?.();
    };
    // 捕获阶段监听：场景本身不吃点击，点哪儿都能跳过，且点击照常传给下面的按钮
    document.addEventListener('click', close, { capture: true, once: true });
    window.setTimeout(close, dur);
  });
}

export interface DealSceneOpts {
  seatCount: number;
  /** 座位号递增的方向是否为顺时针。斗地主/UNO 顺时针，掼蛋/双面酒馆逆时针。 */
  clockwise: boolean;
  /** 每家真实手牌张数；0 表示该座位已出局，不发牌。缺省时统一按 perSeat。 */
  seatHands?: number[];
  /** 每家发几张（只影响画面上飞出的牌数，seatHands 缺省时用）。 */
  perSeat?: number;
  /** 真实起手座位（当前行动者），缺省才随机。 */
  startSeat?: number;
  seatNames?: string[];
  caption?: string;
  /** 发牌前整副牌张数；发牌过程中牌堆数字从它逐张递减。 */
  deckTotal?: number;
  /** 发完 + 翻首张后剩余牌堆张数；>0 时牌堆会动画滑到 deckAnchor 位置。 */
  deckLeft?: number;
  /** 剩余牌堆最终落位的真实 DOM 选择器（如 .uno-deck / .tv-deck / .dd-bottom-cards）。 */
  deckAnchor?: string;
  /** 发牌后要翻开的第一张牌面 HTML（UNO 顶牌、双面酒馆主题牌）。 */
  flipCard?: string;
  /** 翻开的牌最终落位选择器（如 UNO 弃牌堆）；不传则翻在桌心。 */
  flipAnchor?: string;
  onDone?: () => void;
}

/**
 * 按真实每家张数算出飞牌的座位顺序：按「家」依次发 —— 先给第一家连续发满 x 张，
 * 再给下一家 x 张……x 为该模式单家的手牌张数（画面上限 12 张）。出局（0 张）座位跳过。
 * 返回依次落牌的座位号，长度等于总张数。抽成纯函数便于验证方向与出局跳过。
 */
export function dealSequence(seatHands: number[], startSeat: number, clockwise: boolean): number[] {
  const n = seatHands.length;
  if (!n) return [];
  const totals = seatHands.map(v => Math.max(0, Math.min(12, v)));
  const total = totals.reduce((a, b) => a + b, 0);
  const start = ((startSeat % n) + n) % n;
  const out: number[] = [];
  for (let step = 0; step < n; step++) {
    const seat = (start + (clockwise ? step : n - step)) % n;
    for (let k = 0; k < totals[seat]; k++) out.push(seat);
  }
  return out;
}

export interface DealDeckPlan {
  deckTotal: number;     // 发牌前牌堆张数
  dealt: number;         // 飞向各家的张数
  flip: number;          // 发牌后翻开的第一张（0 或 1）
  deckLeft: number;      // 发完并翻牌后剩下的牌堆张数
  /** 每飞出一张后牌堆该显示的真实余量（长度 dealt） */
  counts: number[];
  flipAt: number;        // 翻首张开始时刻(ms)
  settleAt: number;      // 剩余牌堆滑向落位时刻(ms)
  duration: number;      // 整段演出总时长(ms)
}

/** 牌堆递减与翻牌时序：纯函数，确保牌数守恒、画面数字和真实牌局一致。 */
export function dealDeckPlan(opts: {
  dealt: number;
  deckTotal?: number;
  deckLeft?: number;
  flip?: boolean | number;
  flyStart?: number;
  gap?: number;
}): DealDeckPlan {
  const dealt = Math.max(0, Math.floor(opts.dealt));
  const flip = opts.flip ? 1 : 0;
  const flyStart = opts.flyStart ?? 1680;
  const gap = opts.gap ?? 105;
  const deckLeft = Math.max(0, opts.deckLeft ?? ((opts.deckTotal ?? dealt + flip) - dealt - flip));
  const deckTotal = Math.max(dealt + flip + deckLeft, opts.deckTotal ?? (dealt + flip + deckLeft));
  // 画面每家最多演 12 张，真实发牌可能更多：按真实张数缩放每次飞牌的扣减量，
  // 保证第一张前是 deckTotal、发完时是 flip + deckLeft、翻牌后正好 deckLeft。
  const toDeal = Math.max(0, deckTotal - flip - deckLeft);
  const counts = Array.from({ length: dealt }, (_, k) =>
    Math.max(0, deckTotal - Math.round((k + 1) * toDeal / Math.max(1, dealt))));
  const flipAt = flyStart + dealt * gap + 80;
  const settleAt = flipAt + (flip ? 400 : 0);
  const duration = settleAt + (flip ? 950 : 650);
  return { deckTotal, dealt, flip, deckLeft, counts, flipAt, settleAt, duration };
}

/**
 * 发牌场景：就在真实牌桌上演 —— 中央牌堆先快速假洗牌，再从真实起手座位
 * 按真实方向逐张飞到座位面前（座位位置直接量当前牌桌上的头像位置）。
 * 每家发牌张数取自真实手牌：已出局的座位（0 张）跳过，不再给「死人」发牌。
 * 只演画面，不改变游戏真正的发牌结果与行动顺序。
 */
export function playDealScene(opts: DealSceneOpts): void {
  if (typeof document === 'undefined') return;
  const token = ++sceneSeq;
  nextFrame(() => {
    if (token !== sceneSeq) return;
    runDealScene(opts);
  });
}

function runDealScene(opts: DealSceneOpts): void {
  clearScenes();
  const table = activeTable();
  if (!table || reduceMotion()) { opts.onDone?.(); return; }
  const rect = table.getBoundingClientRect();
  const { cw, ch } = cardSize(table);
  const n = opts.seatCount;
  const fallback = opts.perSeat ?? 5;
  // 每家真实张数：有 seatHands 就按真实手牌，0 张（出局）不发；否则统一按 perSeat
  const perSeat = (s: number) => {
    const v = opts.seatHands?.[s] ?? fallback;
    return Math.max(0, Math.min(12, v));
  };
  const seatTotals = Array.from({ length: n }, (_, s) => perSeat(s));
  const totalCards = seatTotals.reduce((a, b) => a + b, 0);
  const start = opts.startSeat ?? Math.floor(Math.random() * n);
  const sequence = dealSequence(seatTotals, start, opts.clockwise);
  const center = { x: rect.width * 0.5, y: rect.height * 0.44 };
  const q = (sel: string) => table.querySelector<HTMLElement>(sel);

  /** 量出某座位在桌面上的落牌点（相对牌桌左上角像素）。 */
  const anchorOf = (seat: number): { x: number; y: number } => {
    if (seat === 0) {
      // 自己：落在下方手牌区上沿（发完牌后手牌就在那里摊开）
      const hand = q('.tv-hand') ?? q('.gd-hand') ?? q('.dd-hand-row') ?? q('.uno-hand-row');
      if (hand) {
        const r = hand.getBoundingClientRect();
        const x = r.left + r.width / 2 - rect.left;
        const y = Math.max(rect.height * 0.58, Math.min(rect.height * 0.9, r.top - rect.top - ch * 0.42));
        return { x, y };
      }
      return { x: center.x, y: rect.height * 0.84 };
    }
    const sel = n >= 4
      ? (seat === 1 ? '.tv-seat.tv-left, .gd-seat.gd-left'
        : seat === 2 ? '.tv-seat.tv-top, .gd-seat.gd-top'
        : '.tv-seat.tv-right, .gd-seat.gd-right')
      : (seat === 1 ? '.dd-seat.left, .uno-seat.left' : '.dd-seat.right, .uno-seat.right');
    const el = q(sel);
    if (el) {
      // 发牌时对手的牌背扇（.dd-fan/.tv-fan/.uno-fan）被藏起来但占位还在，
      // 直接落在那把扇子的位置上，演完淡入时牌堆不会「跳」一下。
      const fan = el.querySelector<HTMLElement>('.dd-fan, .tv-fan, .uno-fan');
      const fr = fan?.getBoundingClientRect();
      if (fr && fr.width > 4 && fr.height > 4) {
        return { x: fr.left + fr.width / 2 - rect.left, y: fr.top + fr.height / 2 - rect.top };
      }
      // AI 立绘站在桌外了，落点取座位本身而不是立绘，避免牌飞到桌沿外
      const r = el.getBoundingClientRect();
      let x = r.left + r.width / 2 - rect.left;
      let y = r.bottom - rect.top + ch * 0.16;
      // 往桌子中心收一点：牌要落在座位前的桌布上，而不是压在头像/名字上
      x += (center.x - x) * 0.18;
      y += (center.y - y) * 0.26;
      return { x, y };
    }
    const a = seatAngle(seat, n) * Math.PI / 180;
    return { x: center.x + Math.cos(a) * rect.width * 0.34, y: center.y + Math.sin(a) * rect.height * 0.34 };
  };

  // 每张牌的间隔：放慢到约 95~150ms 一张，让玩家看清逐张落牌，不再一闪而过
  const gap = Math.round(Math.max(95, Math.min(150, 3300 / Math.max(1, totalCards))));
  const flyStart = 1680;     // 桌面中央先假洗牌（ms），随后逐张慢发
  const given = new Array<number>(n).fill(0);      // 每家已发张数（用于摊牌偏移）
  const fly: string[] = [];
  sequence.forEach((seat, k) => {
    const a = anchorOf(seat);
    const seatTotal = seatTotals[seat];
    const idx = given[seat]++;
    // 自己的牌在下方摊成一排，对手的牌在座位前叠成一小摞；牌多时摊得更开
    const spreadX = (idx - (seatTotal - 1) / 2) * cw * (seat === 0 ? (seatTotal > 5 ? 0.46 : 0.24) : 0.1);
    const spreadY = (idx - (seatTotal - 1) / 2) * ch * (seat === 0 ? 0.035 : 0.018);
    const tx = Math.max(cw * 0.55, Math.min(rect.width - cw * 0.55, a.x + spreadX));
    const ty = Math.max(ch * 0.55, Math.min(rect.height - ch * 0.55, a.y + spreadY));
    const rot = (idx - (seatTotal - 1) / 2) * 6 + ((k * 13) % 9) - 4;
    fly.push(`<span class="fx-card fx-fly-card" style="--tx:${tx.toFixed(1)}px;--ty:${ty.toFixed(1)}px;--fx:${(center.x - tx).toFixed(1)}px;--fy:${(center.y - ty).toFixed(1)}px;--rot:${rot.toFixed(1)}deg;--z:${(idx * 2 + 2).toFixed(1)}px;--di:${k}">${back()}</span>`);
  });

  const plan = dealDeckPlan({
    dealt: sequence.length, deckTotal: opts.deckTotal, deckLeft: opts.deckLeft,
    flip: !!opts.flipCard, flyStart, gap,
  });

  /** 量一个真实落点相对牌桌左上角的位置（用于剩余牌堆与翻开的牌）。 */
  const pointOf = (sel?: string): { x: number; y: number } => {
    const el = sel ? q(sel) : null;
    if (!el) return center;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return center;
    return { x: r.left + r.width / 2 - rect.left, y: r.top + r.height / 2 - rect.top };
  };
  const remainAt = pointOf(opts.deckAnchor);
  const flipAt = pointOf(opts.flipAnchor ?? (plan.deckLeft > 0 ? opts.deckAnchor : undefined));

  // 中央牌堆：先快速假洗牌，再随每一张飞出的牌逐层变薄（不再原封不动摆一叠）
  const stackLayers = Math.min(Math.max(1, plan.dealt), 10);
  const layerStep = Math.max(1, plan.dealt) * gap / stackLayers;
  const deckCards = Array.from({ length: stackLayers }, (_, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    // 最上层（i 最大）最先被发走
    const drainAt = flyStart + (stackLayers - 1 - i) * layerStep;
    return `<span class="fx-card fx-riffle-card" style="--i:${i};--side:${side};--hx:${(side * cw * 0.62).toFixed(1)}px;--rot:${((i * 7) % 11) - 5}deg;--ez:${(i * 1.5).toFixed(2)}px;--dd:${drainAt.toFixed(0)}ms">${back()}</span>`;
  }).join('');

  // 牌堆计数 + 剩余牌：始终显示当前真实余量（即使归零也显示 0），
  // 发完后剩余整摞滑到它在牌桌上的真实位置（抽牌堆/底牌/酒馆牌堆）。
  const remainLayers = Math.min(8, plan.deckLeft);
  const remainHtml = `
    <div class="fx-remain-deck${plan.deckLeft ? '' : ' empty'}" style="--dx:${(remainAt.x - center.x).toFixed(1)}px;--dy:${(remainAt.y - center.y).toFixed(1)}px;--settle-at:${plan.settleAt}ms">
      ${plan.deckLeft ? `<span class="fx-stack-shadow"></span>
      ${Array.from({ length: remainLayers }, (_, i) =>
        `<span class="fx-card fx-remain-card" style="--ez:${(i * 1.4).toFixed(2)}px">${back()}</span>`).join('')}` : ''}
      <span class="fx-pile-count" data-role="pile-count">${plan.deckTotal}</span>
    </div>`;
  // 发牌后翻开第一张：背面朝上从牌堆抬起，再 3D 翻成正面
  const flipHtml = opts.flipCard ? `
    <div class="fx-flip-card" style="--x:${flipAt.x.toFixed(1)}px;--y:${flipAt.y.toFixed(1)}px;--flip-at:${plan.flipAt}ms">
      <div class="fx-flip-inner">
        <div class="fx-flip-front">${opts.flipCard}</div>
        <div class="fx-flip-back">${back()}</div>
      </div>
    </div>` : '';

  const layer = document.createElement('div');
  layer.className = 'table-fx deal-scene';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.setProperty('--cw', `${cw}px`);
  layer.style.setProperty('--ch', `${ch}px`);
  layer.style.setProperty('--fly-start', `${flyStart}ms`);
  layer.style.setProperty('--gap', `${gap}ms`);
  // 同上：发牌演出不贴字幕解释，谁先出牌由状态栏和牌局本身告诉你
  const caption = opts.caption ? `<div class="fx-caption">🃏 ${opts.caption}</div>` : '';
  layer.innerHTML = `
    ${caption}
    <div class="fx-deal-deck"><span class="fx-stack-shadow"></span>${deckCards}</div>
    ${remainHtml}
    ${flipHtml}
    ${fly.join('')}
    <div class="fx-tip">${t('stage.dealSkip')}</div>`;
  table.classList.add('fx-dealing');
  table.appendChild(layer);

  // 牌堆数字随每张飞出的牌同步递减，翻完第一张落到最终余量
  const countEl = layer.querySelector<HTMLElement>('[data-role="pile-count"]');
  const timers: number[] = [];
  if (countEl) {
    plan.counts.forEach((left, k) => {
      timers.push(window.setTimeout(() => { countEl.textContent = String(left); }, flyStart + k * gap + 220));
    });
    if (plan.flip) timers.push(window.setTimeout(() => { countEl.textContent = String(plan.deckLeft); }, plan.flipAt + 260));
  }

  let done = false;
  const close = () => {
    if (done) return;
    timers.forEach(id => window.clearTimeout(id));
    document.removeEventListener('click', close, true);
    layer.remove();
    table.classList.remove('fx-dealing');
    opts.onDone?.();
  };
  document.addEventListener('click', close, { capture: true, once: true });
  window.setTimeout(close, plan.duration);
}
