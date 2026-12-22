/**
 * 斗地主专用牌桌渲染：三人座位、手牌扇形、底牌、出牌堆、叫分/出牌操作。
 * 牌面用 HTML/CSS 渲染（点数 + 花色，红黑），牌背按主题取 assets/cards/ 下的对应 svg。
 */
import type { GameState, HandGroup } from './types';
import type { Card } from './doudizhu-rules';
import { faceSuits } from './doudizhu-rules';
import type { DdData } from './games/doudizhu';
import { seatName } from './games/doudizhu';
import type { UnoData } from './games/uno';
import { unoSeatName, canPlay, unoCanMagic } from './games/uno';
import { type UnoCard, type UnoColor, COLORS, COLOR_HEX, COLOR_NAME, VALUE_NAME, isWild } from './uno-rules';
import { AI_LEVELS, type AiLevel } from './ai';
import type { GCard } from './guandan-rules';
import { RANK_LABEL as GD_RANK_LABEL, cardLabel as gdCardLabel, isWild as gdIsWild, isLevel as gdIsLevel } from './guandan-rules';
import type { GdData } from './games/guandan';
import { seatName as gdSeatName, teamOf as gdTeamOf, gdCanMagic, passesToClose as gdPassesToClose } from './games/guandan';
import { pokerFace } from './poker-face';
import { backImage } from './theme';
import { aiFigureHtml, playShuffleScene, releaseCollect, sceneBusy, seatAngle, turnRingHtml } from './table-scene';

/** 一张牌面：suitIdx 为真实花色槽位（0♠1♥2♣3♦，-1=王）。 */
function faceCard(card: Card, suitIdx = 0, extra = ''): string {
  return pokerFace({ rank: card, suit: card >= 16 ? -1 : suitIdx, mini: extra.includes('mini') });
}

/** 一组小牌（出牌记录/底牌）带花色：优先用传入的真实花色。 */
function miniCardList(cards: Card[], suits?: number[]): string[] {
  const fallback = suits ? [] : faceSuits(cards);
  return cards.map((c, i) => faceCard(c, suits?.[i] ?? fallback[i] ?? 0, 'mini'));
}
/** 出牌散落在桌面上：座位决定大致方向，手数决定偏移与旋转。 */
export interface ScatterPlay {
  seq: number;                          // 稳定序号：新增出牌时旧牌位置不变
  seat: number;
  who: string;
  type?: string;
  suitText?: string;
  pass?: boolean;
  cards: string[];
  fresh?: boolean;                      // 最新一手：触发飞入动画
}
/** 沉浸全屏会统一放大卡牌，摊宽/散落预算跟着同一个倍率走（与 --card-zoom 同源）。 */
function cardZoom(): number {
  // 单测会在 Node 里直接调 scatterDesk 等纯函数，那里没有 DOM
  if (typeof document === 'undefined' || typeof getComputedStyle === 'undefined') return 1;
  const v = parseFloat(getComputedStyle(document.body).getPropertyValue('--card-zoom'));
  return Number.isFinite(v) && v > 0 ? v : 1;
}

/** 桌面上的一张牌：在中央牌堆里歪斜叠放，越新的牌越往上堆。 */
function scatterCard(card: string, i: number, seq: number, group: number): string {
  const cr = ((seq * 17 + i * 11 + group * 7) % 23) - 11;
  const cx = ((seq * 13 + i * 9 + group * 5) % 19) - 9;
  const cy = ((seq * 7 + i * 13 + group * 11) % 17) - 8;
  return `<span class="dd-scatter-card" style="--cr:${cr}deg;--cx:${cx}px;--cy:${cy}px;--ml:${i ? -14 : 0}px">${card}</span>`;
}
export function scatterDesk(plays: ScatterPlay[], seatCount: number): string {
  // 不再按固定手数截断：传进来的就是当前一轮的全部出牌，少一张都会让牌数对不上。
  if (!plays.length) return '<div class="dd-desk-empty">— 桌面 —</div>';
  return plays.map((p, k) => {
    // 位置只依赖 seq（出牌序号），不依赖切片下标 k；否则新增一手会让整桌牌跳位
    const t = p.seq;
    // 牌堆固定在桌子中央，只有很小的错位；越晚出的组越往上叠
    const x = 50 + (((t * 11 + p.seat * 7) % 9) - 4) * 1.6;
    const y = 38 + (((t * 5 + p.seat * 13) % 7) - 3) * 1.4;
    const grot = ((t * 13 + p.seat * 9) % 15) - 7;
    // 出牌动画起点 = 出牌者座位方向：牌从自己面前立着的地方「打」到桌面中央
    const a = seatAngle(p.seat, seatCount) * Math.PI / 180;
    const fx = (Math.cos(a) * 260).toFixed(0), fy = (Math.sin(a) * 190).toFixed(0);
    const cards = p.cards.map((h, i) => scatterCard(h, i, t, k)).join('');
    return `<div class="dd-desk-play${p.pass ? ' pass' : ''}${p.fresh ? ' fresh' : ''}" style="--px:${x.toFixed(1)}%;--py:${y.toFixed(1)}%;--grot:${grot}deg;--z:${k};--fx:${fx}px;--fy:${fy}px">
      <span class="dd-desk-who">${esc(p.who)}</span>
      ${p.pass ? '<span class="dd-desk-pass">不出</span>' : cards}
    </div>`;
  }).join('');
}

/** 已点选的手牌单独摊在桌面上方：按点击顺序编号、并排展开，后点的绝不会压住先点的。 */
function selectedTray(cards: string[]): string {
  if (!cards.length) return '';
  return `<div class="dd-selected-tray">${cards.map((c, i) =>
    `<span class="dd-tray-card" style="--i:${i}"><b>${i + 1}</b>${c}</span>`).join('')}</div>`;
}

/** 对手座位下方摆最近一手牌：整手都摊开，长牌型用负边距压窄，不用「+N」藏牌。 */
function seatPlayed(cards: string[], passed: boolean): string {
  if (passed) return '<div class="dd-played pass">不出</div>';
  if (!cards.length) return '';
  return `<div class="dd-played dd-played-cards${cards.length > 4 ? ' many' : ''}">${cards.join('')}</div>`;
}

/** 桌面上仍摊着的这一轮：更早的牌已收走，plays 本身保留完整流水。 */
export function onDesk<T extends { seq: number }>(d: { plays: T[]; deskFrom?: number }): T[] {
  const from = d.deskFrom ?? 1;
  return d.plays.filter(p => p.seq >= from);
}

/** 已收走的牌数：给桌面一个明确去处，避免看起来像是牌凭空消失。 */
function collectedCount(d: { plays: { seq: number; cards: unknown[] }[]; deskFrom?: number }): number {
  const from = d.deskFrom ?? 1;
  return d.plays.filter(p => p.seq < from).reduce((n, p) => n + p.cards.length, 0);
}

function backCard(extra = ''): string {
  return `<div class="dd-card back ${extra}"><img src="${backImage()}" alt="牌背"></div>`;
}

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ---------------- 我要洗牌（魔术假洗牌） ---------------- */

/**
 * 控牌界面里的鸽尾假洗牌：所有牌先收成一叠，两半逐张交错插回，再摊开恢复原位。
 * 只做动画，magic.order 一点不动。
 */
function animatePanelShuffle(overlay: HTMLElement): void {
  const grid = overlay.querySelector<HTMLElement>('.magic-grid');
  if (!grid) return;
  const gr = grid.getBoundingClientRect();
  const cx = gr.left + gr.width / 2, cy = gr.top + gr.height / 2;
  [...grid.querySelectorAll<HTMLElement>('.magic-card')].forEach((el, k) => {
    const r = el.getBoundingClientRect();
    el.style.setProperty('--dx', `${(cx - (r.left + r.width / 2)).toFixed(0)}px`);
    el.style.setProperty('--dy', `${(cy - (r.top + r.height / 2)).toFixed(0)}px`);
    el.style.setProperty('--di', String(k));
    el.style.setProperty('--side', k % 2 ? '1' : '-1');
  });
  grid.classList.remove('collecting', 'weaving', 'spreading');
  void grid.offsetWidth;                 // 强制重排，连点两次也能重播
  grid.classList.add('collecting');
  window.setTimeout(() => { grid.classList.remove('collecting'); grid.classList.add('weaving'); }, 620);
  window.setTimeout(() => { grid.classList.remove('weaving'); grid.classList.add('spreading'); }, 1900);
  window.setTimeout(() => grid.classList.remove('spreading'), 2600);
}

/** 面板编辑状态：open=面板开着；order[牌堆位置]=base 牌下标；sel=选中的牌堆位置。 */
interface MagicEditor { open: boolean; order: number[]; sel: number[]; }
let magic: MagicEditor | null = null;
/** 真实牌桌正在演鸽尾假洗牌时，等演完再打开编排面板。 */
let pendingMagicBuild: (() => void) | null = null;

/**
 * 挂载「我要洗牌」按钮与整副牌编排面板。
 * cards 即 base 牌序（与游戏侧 magic-deck 约定一致）；mineStart/mineCount 是发给你自己的牌堆区段。
 * 面板状态跨重绘保留（AI 思考等触发 rerender 时不丢编辑进度）。
 */
function mountMagicShuffle(container: HTMLElement, opts: {
  cards: string[];
  mineStart: number;
  mineCount: number;
  canOpen: boolean;
  cdTitle: string;
  note?: string;                 // 各游戏自己的发牌位说明；不传则用通用说明
  onConfirm: (perm: number[]) => void;
}) {
  const btn = container.querySelector<HTMLButtonElement>('.dd-magic');
  if (!btn) return;
  btn.disabled = !opts.canOpen;
  btn.title = opts.canOpen ? '排好牌序后发牌，每局一次' : opts.cdTitle;
  if (!magic?.open) { document.querySelector('.magic-overlay')?.remove(); }
  if (!opts.canOpen) return;

  const build = () => {
    document.querySelector('.magic-overlay')?.remove();
    if (!magic?.open) return;
    const overlay = document.createElement('div');
    overlay.className = 'magic-overlay';
    const inMine = (p: number) => p >= opts.mineStart && p < opts.mineStart + opts.mineCount;
    overlay.innerHTML = `
      <div class="magic-panel">
        <div class="magic-head">
          <b>🪄 控牌</b>
          <span>${esc(opts.note ?? '点一张再点另一张可对换位置；选中多张点「发给我」会把它们放进你的发牌位（绿框区）。')}</span>
        </div>
        <div class="magic-grid">${magic.order.map((baseIdx, pos) =>
          `<span class="magic-card${inMine(pos) ? ' mine' : ''}${magic!.sel.includes(pos) ? ' sel' : ''}" data-p="${pos}" style="--di:${pos % 17}">${opts.cards[baseIdx]}</span>`).join('')}</div>
        <div class="magic-toolbar">
          <button class="dd-btn" data-m="give">发给我（${magic.sel.length}）</button>
          <button class="dd-btn" data-m="swap" ${magic.sel.length === 2 ? '' : 'disabled'}>对换（选 2 张）</button>
          <button class="dd-btn ghost" data-m="fake">演示洗牌</button>
          <button class="dd-btn ghost" data-m="clearsel">取消选择</button>
          <span class="magic-flex"></span>
          <button class="dd-btn primary" data-m="ok">确认发牌</button>
          <button class="dd-btn" data-m="cancel">关闭</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    overlay.querySelectorAll<HTMLElement>('.magic-card').forEach(el => {
      el.addEventListener('click', () => {
        const p = Number(el.dataset.p);
        const at = magic!.sel.indexOf(p);
        if (at >= 0) magic!.sel.splice(at, 1);
        else magic!.sel.push(p);
        build();
      });
    });
    overlay.querySelectorAll<HTMLButtonElement>('[data-m]').forEach(b => {
      b.addEventListener('click', () => {
        const m = magic!;
        const act = b.dataset.m;
        if (act === 'cancel') { magic = null; releaseCollect(); build(); return; }
        if (act === 'clearsel') { m.sel = []; build(); return; }
        if (act === 'swap') {
          if (m.sel.length === 2) {
            [m.order[m.sel[0]], m.order[m.sel[1]]] = [m.order[m.sel[1]], m.order[m.sel[0]]];
            m.sel = [];
          }
          build(); return;
        }
        if (act === 'give') {
          // 把选中的牌移进自己的发牌位：与选区外被腾出的位置两两对换
          const use = m.sel.slice(0, opts.mineCount);
          const selSet = new Set(use);
          const targets: number[] = [];
          for (let p = opts.mineStart; p < opts.mineStart + opts.mineCount; p++) if (!selSet.has(p)) targets.push(p);
          const freed = use.filter(p => !inMine(p));
          for (let k = 0; k < Math.min(targets.length, freed.length); k++) {
            [m.order[targets[k]], m.order[freed[k]]] = [m.order[freed[k]], m.order[targets[k]]];
          }
          m.sel = [];
          build(); return;
        }
        if (act === 'fake') {
          // 收成一叠 → 鸽尾交错洗牌 → 继续摊开；牌序一点不动
          animatePanelShuffle(overlay);
          return;
        }
        if (act === 'ok') {
          const perm = [...m.order];
          magic = null;
          releaseCollect();
          build();
          opts.onConfirm(perm);
        }
      });
    });
  };

  btn.addEventListener('click', () => {
    if (sceneBusy()) return;
    if (!magic || magic.order.length !== opts.cards.length) {
      magic = { open: true, order: opts.cards.map((_, i) => i), sel: [] };
    } else magic.open = true;
    // 先把四家手牌/牌背/底牌/牌堆收回中央，再演鸽尾假洗牌，最后打开编排面板（牌序不动）
    pendingMagicBuild = build;
    playShuffleScene({
      collect: true,
      keepHidden: true,
      onDone: () => {
        const fn = pendingMagicBuild;
        pendingMagicBuild = null;
        fn?.();
      },
    });
  });
  if (magic?.open && !pendingMagicBuild) build();
}

/* ---------------- 理牌分区视图 ---------------- */
const GROUP_GAP = 16;   // 区与区之间额外留的空档，肉眼能把区隔开
const GROUP_COLORS = ['#ffd76a', '#8fd3ff', '#a8e6a3', '#f3b1d0', '#c9b6f5', '#f7c98b', '#9fd8d0', '#c3cbd6'];
const groupColor = (i: number) => GROUP_COLORS[i % GROUP_COLORS.length];

/** 把整手牌按分区重排：order[显示位]=原手牌下标，offsets[显示位]=之前累计的区空隙。 */
function groupLayout(groups: HandGroup[], n: number) {
  const map = new Map<number, number>();
  const order: number[] = [];
  groups.forEach((g, gi) => g.indices.forEach(i => {
    if (i >= 0 && i < n && !map.has(i)) { map.set(i, gi); order.push(i); }
  }));
  for (let i = 0; i < n; i++) if (!map.has(i)) { map.set(i, -1); order.push(i); }
  const offsets: number[] = [];
  let acc = 0, prev = -2;
  order.forEach((idx, pos) => {
    const gi = map.get(idx)!;
    if (prev !== -2 && gi !== prev && gi >= 0) acc += GROUP_GAP;
    offsets[pos] = acc;
    prev = gi;
  });
  return { map, order, offsets, totalGap: acc };
}

/** 区名标签：太挤的相邻区上下错行，避免标签互相盖住或压住牌面。 */
function groupTags(groups: HandGroup[], layout: ReturnType<typeof groupLayout>, xAt: (p: number) => number): string {
  let lastX = -Infinity, upper = false;
  return groups.map((g, gi) => {
    const pos = layout.order.findIndex(i => layout.map.get(i) === gi);
    if (pos < 0) return '';
    const x = xAt(pos);
    upper = x - lastX < 96 ? !upper : false;
    lastX = x;
    const short = g.label.replace(/·\d+张$/, '');
    return `<button type="button" class="dd-group-tag${g.canBeat ? ' beat' : ''}" data-action="group:${gi}"
      style="--gx:${x.toFixed(1)}px;--gy:${upper ? -38 : -16}px;--gc:${groupColor(gi)}"
      title="点一下选中第 ${gi + 1} 区（${g.label}，${g.indices.length} 张）"><b>${gi + 1}</b>${esc(short)}${g.canBeat ? '<em>可压</em>' : ''}</button>`;
  }).join('');
}

/** 手牌扇形：按 rank 排序；有理牌分区时按区重排、区间留空并加区名标签。 */
function handRow(hand: Card[], selected: number[], interactive: boolean, handSuits?: number[], animate = false, groups: HandGroup[] = []): string {
  const n = hand.length;
  const spread = Math.min(21, 560 / Math.max(n, 1));
  const layout = groupLayout(groups, n);
  const start = -((n - 1) * spread + layout.totalGap) / 2;
  const suits = handSuits ?? faceSuits(hand);
  const xAt = (pos: number) => start + pos * spread + layout.offsets[pos];
  const tags = groupTags(groups, layout, xAt);
  const cards = layout.order.map((idx, pos) => {
    const rot = (pos - (n - 1) / 2) * 1.8;
    const dy = (pos - (n - 1) / 2) * 1.6;   // 斜向阶梯摊开：左高右低，露出每张牌顶部两角花色
    const selOrder = selected.indexOf(idx);   // 点击顺序：先点的层序更高，不会被后点的盖住
    const lift = selOrder >= 0 ? 16 : 0;
    const gi = layout.map.get(idx) ?? -1;
    return `<button type="button" class="dd-card-slot${selOrder >= 0 ? ' selected' : ''}${interactive ? ' interactive' : ''}${animate ? ' dealing' : ''}${gi >= 0 ? ' in-group' : ''}" data-idx="${idx}" data-group="${gi}"
      style="--x:${xAt(pos).toFixed(1)}px;--rot:${rot.toFixed(1)}deg;--dy:${dy.toFixed(1)}px;--lift:${lift}px;--sel-z:${selOrder >= 0 ? selected.length - selOrder : 0};--di:${idx};--gc:${groupColor(Math.max(gi, 0))}"
      ${interactive ? '' : 'disabled'}>${faceCard(hand[idx], suits[idx])}${selOrder >= 0 ? `<span class="dd-sel-order">${selOrder + 1}</span>` : ''}</button>`;
  }).join('');
  return `<div class="dd-hand-row${groups.length ? ' grouped' : ''}" style="--n:${n}">${tags}${cards}</div>`;
}

function seatView(d: DdData, seat: number, level: AiLevel, deskPlays: DdData['plays']): string {
  const isLandlord = d.landlord === seat;
  const landlord = isLandlord ? '<span class="dd-badge landlord">地主</span>' : (d.landlord >= 0 ? '<span class="dd-badge farmer">农民</span>' : '');
  const name = seatName(seat);
  const last = [...deskPlays].reverse().find(p => p.seat === seat);
  const played = last ? seatPlayed(miniCardList(last.cards, last.suits), !last.cards.length) : '';
  const count = d.hands[seat].length;
  return `<div class="dd-seat ${seat === 1 ? 'left' : 'right'}">
    <div class="dd-avatar">${aiFigureHtml(seat, { active: d.current === seat, gameId: 'doudizhu' })}${landlord}</div>
    <div class="dd-seat-name">${esc(name)} <span class="dd-count">${count} 张</span></div>
    <div class="dd-fan">${Array.from({ length: Math.min(count, 9) }, (_, i) =>
      `<span class="dd-fan-card" style="--i:${i}">${backCard()}</span>`).join('')}${count > 9 ? `<span class="dd-fan-more">+${count - 9}</span>` : ''}</div>
    ${played}
  </div>`;
}

function bidActions(d: DdData): string {
  if (d.current !== 0) return `<div class="dd-wait">${esc(seatName(d.current))} 叫牌中…</div>`;
  const opts: { id: string; label: string }[] = [{ id: 'bid-0', label: '不叫' }];
  for (let i = Math.max(d.highest + 1, 1); i <= 3; i++) opts.push({ id: `bid-${i}`, label: `${i} 分` });
  return `<div class="dd-action-row">${opts.map(o =>
    `<button class="dd-btn${o.id === 'bid-0' ? '' : ' primary'}" data-action="${o.id}">${o.label}</button>`).join('')}</div>`;
}

function playActions(d: DdData): string {
  if (d.current !== 0) return `<div class="dd-wait">${esc(seatName(d.current))} 出牌中…</div>`;
  const canPass = !!d.lastCombo && d.lastSeat !== 0;
  return `<div class="dd-action-row">
    <button class="dd-btn primary" data-action="play">出牌</button>
    <button class="dd-btn" data-action="pass" ${canPass ? '' : 'disabled'}>不出</button>
    <button class="dd-btn ghost" data-action="hint">提示</button>
    <button class="dd-btn ghost" data-action="tidy" title="把整手牌按当前局面拆成几个牌型区，不自动选牌；点区名可选中整区">理牌</button>
    <button class="dd-btn ghost" data-action="clear">取消</button>
  </div>`;
}

/** 渲染整张牌桌到 container。 */
export function renderCardTable(container: HTMLElement, s: GameState, level: AiLevel, handlers: {
  onSelect: (idx: number) => void;
  onAction: (id: string) => void;
  onLevel: (lv: AiLevel) => void;
  onSuitMode: (on: boolean) => void;
}, animateDeal = false, animatePlay = false) {
  const d = s.data as DdData;
  const interactive = s.status === 'playing' && d.current === 0;
  const bottomOpen = d.phase !== 'bid';
  const bottomHtml = d.bottom.map((c, i) => bottomOpen ? faceCard(c, d.bottomSuits?.[i] ?? 0, 'mini') : backCard('mini')).join('');
  const deskPlays = onDesk(d);
  const collected = collectedCount(d);
  const lastSeq = deskPlays[deskPlays.length - 1]?.seq ?? -1;
  const scatter = scatterDesk(deskPlays.map(p => ({
    seq: p.seq, seat: p.seat, who: seatName(p.seat), type: p.type, suitText: p.suitText, pass: !p.cards.length,
    cards: p.cards.length ? miniCardList(p.cards, p.suits) : [],
    fresh: animatePlay && p.seq === lastSeq,
  })), 3);

  container.innerHTML = `
    <div class="dd-level-bar">
      <span>AI 难度</span>
      <select id="dd-level">${AI_LEVELS.map(l => `<option value="${l.id}"${l.id === level ? ' selected' : ''}>${l.name}</option>`).join('')}</select>
      <label class="dd-suit-toggle" title="开启后同点数、同牌型按花色大小：♦ < ♣ < ♥ < ♠">
        <input type="checkbox" id="dd-suit-mode"${d.suitMode ? ' checked' : ''}> 玩花色
      </label>
      <button type="button" class="dd-btn ghost dd-redeal" data-action="re-deal" title="不退出牌局，直接重新洗牌发一手">换一手牌</button>
      <button type="button" class="dd-btn ghost dd-magic">🪄 我要洗牌</button>
      <span class="dd-level-hint">${d.suitMode ? '花色：♦ &lt; ♣ &lt; ♥ &lt; ♠' : '只看点数'}</span>
    </div>
    <div class="dd-table">
      ${turnRingHtml(d.current, 3)}
      <div class="dd-opponents">
        ${seatView(d, 1, level, deskPlays)}
        <div class="dd-bottom-pile">
          <div class="dd-bottom-label">底牌</div>
          <div class="dd-bottom-cards">${bottomHtml}</div>
        </div>
        ${seatView(d, 2, level, deskPlays)}
      </div>
      <div class="dd-center">
        <div class="dd-status-line">${esc(s.message)}</div>
        ${collected ? `<div class="dd-desk-collected">已收 ${collected} 张</div>` : ''}
      </div>
      <div class="dd-desk">${scatter}</div>
      ${selectedTray(d.selected.map(i => faceCard(d.hands[0][i], d.handSuits[0][i] ?? 0)))}
      <div class="dd-me">
        <div class="dd-me-info">
          <div class="dd-avatar"><span>你</span>${d.landlord === 0 ? '<span class="dd-badge landlord">地主</span>' : (d.landlord >= 0 ? '<span class="dd-badge farmer">农民</span>' : '')}</div>
          <div class="dd-seat-name">你的手牌 <span class="dd-count">${d.hands[0].length} 张</span></div>
        </div>
        ${handRow(d.hands[0], d.selected, interactive, d.handSuits[0], animateDeal, d.groups ?? [])}
      </div>
    </div>
    <div class="dd-actions">${s.status !== 'playing' ? '<div class="dd-result">' + esc(s.message) + '</div>'
      : (d.phase === 'bid' ? bidActions(d) : playActions(d))}</div>
  `;

  container.querySelectorAll<HTMLButtonElement>('.dd-card-slot.interactive').forEach(btn => {
    btn.addEventListener('click', () => handlers.onSelect(Number(btn.dataset.idx)));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(btn => {
    btn.addEventListener('click', () => handlers.onAction(btn.dataset.action!));
  });
  const sel = container.querySelector<HTMLSelectElement>('#dd-level');
  if (sel) sel.addEventListener('change', () => handlers.onLevel(sel.value as AiLevel));
  const suitToggle = container.querySelector<HTMLInputElement>('#dd-suit-mode');
  if (suitToggle) suitToggle.addEventListener('change', () => handlers.onSuitMode(suitToggle.checked));

  // 魔术假洗牌：base 牌序 = [底牌3张, 你17张, 左AI17张, 右AI17张]
  const ddMagicCards = [
    ...d.bottom.map((r, i) => faceCard(r, d.bottomSuits[i] ?? 0, 'mini')),
    ...d.hands.flatMap((h, seat) => h.map((r, i) => faceCard(r, d.handSuits[seat][i] ?? 0, 'mini'))),
  ];
  const ddCanMagic = s.status === 'playing' && d.phase === 'bid' && !d.magicUsed && ddMagicCards.length === 54;
  mountMagicShuffle(container, {
    cards: ddMagicCards, mineStart: 3, mineCount: 17,
    canOpen: ddCanMagic,
    cdTitle: d.magicUsed ? '本把已用过，打完这把刷新' : '只能在叫牌阶段使用',
    onConfirm: perm => handlers.onAction(`magic-deck:${perm.join(',')}`),
  });
}

/* ============================================================
 * UNO 牌桌
 * ============================================================ */

/** 一张 UNO 牌的 HTML：白底数字牌 / 黑底万能牌，斜椭圆色带。 */
export function unoCard(card: UnoCard, extra = ''): string {
  const wild = isWild(card);
  const color = wild ? '#23272f' : COLOR_HEX[card.c];
  const label = wild ? (card.v === 'wild4' ? '+4' : 'UNO') : VALUE_NAME[card.v];
  const corner = wild ? (card.v === 'wild4' ? '+4' : 'W') : VALUE_NAME[card.v];
  const dots = wild
    ? `<span class="uno-wild-dots"><i style="background:${COLOR_HEX.r}"></i><i style="background:${COLOR_HEX.y}"></i><i style="background:${COLOR_HEX.g}"></i><i style="background:${COLOR_HEX.b}"></i></span>`
    : '';
  return `<div class="uno-card${wild ? ' wild' : ''} ${extra}" style="--card-color:${color}">
    <span class="uno-corner">${esc(corner)}</span>
    <span class="uno-oval">${dots || esc(label)}</span>
    <span class="uno-corner uno-corner-b">${esc(corner)}</span>
  </div>`;
}

/** 玩家手牌扇形。interactive 时可选，能出的牌略微上浮提示。 */
function unoHandRow(d: UnoData, interactive: boolean, animate = false): string {
  const hand = d.hands[0];
  const n = hand.length;
  const top = d.discard[d.discard.length - 1];
  const spread = Math.min(34, 620 / Math.max(n, 1)) * cardZoom();
  const start = -((n - 1) * spread) / 2;
  return `<div class="uno-hand-row" style="--n:${n}">${hand.map((c, i) => {
    const rot = (i - (n - 1) / 2) * 1.6;
    const playable = canPlay(c, top, d.currentColor);
    const sel = d.selected === i;
    const lift = sel ? 22 : 0;
    return `<button type="button" class="uno-card-slot${sel ? ' selected' : ''}${interactive && playable ? ' interactive' : ''}${playable ? ' playable' : ''}${animate ? ' dealing' : ''}" data-idx="${i}"
      style="--x:${(start + i * spread).toFixed(1)}px;--rot:${rot.toFixed(1)}deg;--lift:${lift}px;--di:${i}"
      ${interactive ? '' : 'disabled'}>${unoCard(c)}</button>`;
  }).join('')}</div>`;
}

/** 对手座位：显示手牌张数扇形背面 + 最近出的牌。 */
function unoSeatView(d: UnoData, seat: number): string {
  const count = d.hands[seat].length;
  const name = unoSeatName(seat);
  const badge = d.calledUno[seat] ? '<span class="uno-badge">UNO!</span>' : '';
  return `<div class="uno-seat ${seat === 1 ? 'left' : 'right'}">
    <div class="uno-seat-head">${aiFigureHtml(seat, { active: d.current === seat, gameId: 'uno' })}<span class="uno-seat-name">${esc(name)} ${badge}</span></div>
    <div class="uno-count">${count} 张</div>
    <div class="uno-fan">${Array.from({ length: Math.min(count, 8) }, (_, i) =>
      `<span class="uno-fan-card" style="--i:${i}">${backCard()}</span>`).join('')}${count > 8 ? `<span class="uno-fan-more">+${count - 8}</span>` : ''}</div>
  </div>`;
}

/** 变色阶段：四个颜色按钮。 */
function unoColorPicker(): string {
  return `<div class="uno-color-picker"><span>选择颜色：</span>${COLORS.map(c =>
    `<button class="uno-color-btn" data-color="${c}" style="background:${COLOR_HEX[c]}" title="${COLOR_NAME[c]}"></button>`
  ).join('')}</div>`;
}

function unoActionRow(d: UnoData, s: GameState, interactive: boolean): string {
  if (!interactive) return `<div class="dd-wait">${esc(unoSeatName(d.current))} 行动中…</div>`;
  if (d.phase === 'color') return unoColorPicker();
  const top = d.discard[d.discard.length - 1];
  const canPlayAny = d.hands[0].some(c => canPlay(c, top, d.currentColor));
  const canUno = d.hands[0].length === 1 && !d.calledUno[0];
  return `<div class="dd-action-row">
    <button class="dd-btn primary" data-action="play" ${d.selected >= 0 ? '' : 'disabled'}>出牌</button>
    <button class="dd-btn" data-action="draw" ${canPlayAny ? 'disabled' : ''}>抽牌</button>
    <button class="dd-btn${canUno ? ' primary' : ''}" data-action="uno" ${canUno ? '' : 'disabled'}>喊 UNO</button>
    <button class="dd-btn ghost" data-action="hint">提示</button>
    <button class="dd-btn ghost" data-action="clear">取消</button>
  </div>`;
}

/** 渲染整张 UNO 牌桌。 */
export function renderUnoTable(container: HTMLElement, s: GameState, level: AiLevel, handlers: {
  onSelect: (idx: number) => void;
  onAction: (id: string) => void;
  onLevel: (lv: AiLevel) => void;
}, animateDeal = false, animatePlay = false) {
  const d = s.data as UnoData;
  const interactive = s.status === 'playing' && d.current === 0 && d.phase !== 'over';
  const top = d.discard[d.discard.length - 1];
  const drawCount = d.drawPile.length;
  const discard = d.discard.slice(-10);
  const unoScatter = discard.map((c, i) => {
    const k = d.discard.length - discard.length + i;
    const angle = (k * 67) * Math.PI / 180;
    const radius = 9 + (i % 4) * 6;
    // 收窄后的牌桌：弃牌散落在抽牌堆下方、手牌信息上方的这条带子里，整体略偏右让开中央状态栏
    const x = Math.max(30, Math.min(76, 58 + Math.cos(angle) * radius * 1.6));
    const y = Math.max(40, Math.min(52, 46 + Math.sin(angle) * radius * 0.5));
    const rot = ((k * 11) % 27) - 13;
    const fresh = animatePlay && i === discard.length - 1;
    return `<div class="uno-discard-card${fresh ? ' fresh' : ''}" style="--px:${x.toFixed(1)}%;--py:${y.toFixed(1)}%;--rot:${rot}deg;--z:${i}">${unoCard(c)}</div>`;
  }).join('');

  container.innerHTML = `
    <div class="dd-level-bar">
      <span>AI 难度</span>
      <select id="dd-level">${AI_LEVELS.map(l => `<option value="${l.id}"${l.id === level ? ' selected' : ''}>${l.name}</option>`).join('')}</select>
      <button type="button" class="dd-btn ghost dd-magic">🪄 我要洗牌</button>
      <span class="dd-level-hint">当前有效色：<b style="color:${COLOR_HEX[d.currentColor]}">${COLOR_NAME[d.currentColor as UnoColor] ?? '万能'}</b></span>
    </div>
    <div class="dd-table uno-table">
      ${turnRingHtml(d.current, 3)}
      <div class="dd-opponents">
        ${unoSeatView(d, 1)}
        <div class="uno-center-pile">
          <div class="uno-pile-item">
            <div class="uno-pile-label">抽牌 ${drawCount}</div>
            <div class="uno-deck">${backCard()}</div>
          </div>
        </div>
        ${unoSeatView(d, 2)}
      </div>
      <div class="dd-center">
        <div class="dd-status-line">${esc(s.message)}</div>
      </div>
      <div class="uno-discard-stack">${unoScatter}</div>
      <div class="uno-discard-label">弃牌 ${d.discard.length} 张（散落）</div>
      <div class="dd-me">
        <div class="dd-me-info"><div class="dd-avatar"><span>你</span>${d.calledUno[0] ? '<span class="uno-badge">UNO!</span>' : ''}</div>
          <div class="dd-seat-name">你的手牌 <span class="dd-count">${d.hands[0].length} 张</span></div></div>
        ${unoHandRow(d, interactive, animateDeal)}
      </div>
    </div>
    <div class="dd-actions">${s.status !== 'playing' ? '<div class="dd-result">' + esc(s.message) + '</div>'
      : unoActionRow(d, s, interactive)}</div>
  `;

  container.querySelectorAll<HTMLButtonElement>('.uno-card-slot.interactive').forEach(btn => {
    btn.addEventListener('click', () => handlers.onSelect(Number(btn.dataset.idx)));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(btn => {
    btn.addEventListener('click', () => handlers.onAction(btn.dataset.action!));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-color]').forEach(btn => {
    btn.addEventListener('click', () => handlers.onAction(`color-${btn.dataset.color}`));
  });
  const sel = container.querySelector<HTMLSelectElement>('#dd-level');
  if (sel) sel.addEventListener('change', () => handlers.onLevel(sel.value as AiLevel));

  // 魔术假洗牌：UNO 的整副牌分散在三处，base = [你7, 左AI7, 右AI7, 抽牌堆…, 顶牌]，
  // 绿框前 7 张就是自己的发牌位（与 unoMagicShuffle 的约定一致）。
  const unoMagicBase = [...d.hands[0], ...d.hands[1], ...d.hands[2], ...d.drawPile, ...d.discard];
  const unoMagicCards = unoMagicBase.map(c => `<span class="uno-magic-card">${unoCard(c)}</span>`);
  mountMagicShuffle(container, {
    cards: unoMagicCards, mineStart: 0, mineCount: 7,
    canOpen: s.status === 'playing' && unoCanMagic(d) && unoMagicCards.length === 108,
    cdTitle: d.magicUsed ? '本局已用过，重开一局刷新' : '只能在开局还没出牌时使用',
    note: '点一张再点另一张可对换；选中多张点「发给我」会把它们放进绿框的前 7 张，接着 7+7 发给两家 AI，其余进抽牌堆，并翻一张数字牌当顶牌。',
    onConfirm: perm => handlers.onAction(`magic-deck:${perm.join(',')}`),
  });
}

/* ============================================================
 * 掼蛋牌桌（四人局）
 * ============================================================ */

/** 掼蛋牌面：级牌加角标、红桃百搭画金桃。 */
function gdFaceCard(card: GCard, level: number, extra = ''): string {
  const joker = card.rank >= 16;
  const lvl = gdIsLevel(card, level) && !joker;
  const wild = gdIsWild(card, level);
  return pokerFace({
    rank: card.rank,
    suit: joker ? -1 : card.suit,
    gold: wild,               // 红桃级牌 = 百搭「金桃」
    mini: extra.includes('mini'),
    wildMark: wild,
    levelMark: lvl && !wild,
  });
}
function gdMiniCardList(cards: GCard[], level: number): string[] {
  return cards.map(c => gdFaceCard(c, level, 'mini'));
}

/** 玩家手牌扇形（27 张起步，间距自动压缩）；理牌时按区重排、留空档并加区名标签。 */
function gdHandRow(d: GdData, interactive: boolean, animate = false, noReturnId?: string): string {
  const hand = d.hands[0];
  const n = hand.length;
  const groups = d.groups ?? [];
  const layout = groupLayout(groups, n);
  // 掼蛋一手 27 张，比斗地主更密：把摊开预算放宽到 800px、间距上限提到 26px，
  // 否则每张牌只剩 ~21px 的斜窄条可以点，很容易点错邻居（实测点 3 号位中心会命中 4 号牌）。
  const z = cardZoom();
  const spread = Math.min(26, 800 / Math.max(n, 1)) * z;
  const start = -((n - 1) * spread + layout.totalGap * z) / 2;
  const xAt = (pos: number) => start + pos * spread + layout.offsets[pos] * z;
  const tags = groupTags(groups, layout, xAt);
  return `<div class="dd-hand-row gd-hand${groups.length ? ' grouped' : ''}" style="--n:${n}">${tags}${layout.order.map((idx, pos) => {
    const c = hand[idx];
    // 掼蛋摊牌方向与斗地主相反：左低右高（斗地主是左高右低、往右拨）
    const rot = ((n - 1) / 2 - pos) * 1.5;
    const dy = ((n - 1) / 2 - pos) * 1.5;
    const selOrder = d.selected.indexOf(idx);   // 点击顺序：先点的层序更高，不会被后点的盖住
    const lift = selOrder >= 0 ? 16 : 0;
    // 刚进贡来的那张牌标上「贡」并且不能点：还贡不能原样退回去，
    // 否则玩家点第一张（排序后王在最前）就把刚收到的大王还了，会以为「又没收到」。
    const gift = !!noReturnId && c.id === noReturnId;
    const clickable = interactive && !gift;
    const gi = layout.map.get(idx) ?? -1;
    return `<button type="button" class="dd-card-slot${selOrder >= 0 ? ' selected' : ''}${clickable ? ' interactive' : ''}${animate ? ' dealing' : ''}${gift ? ' gd-no-return' : ''}${gi >= 0 ? ' in-group' : ''}" data-idx="${idx}" data-group="${gi}"
      style="--x:${xAt(pos).toFixed(1)}px;--rot:${rot.toFixed(1)}deg;--dy:${dy.toFixed(1)}px;--lift:${lift}px;--sel-z:${selOrder >= 0 ? d.selected.length - selOrder : 0};--di:${idx};--gc:${groupColor(Math.max(gi, 0))}"
      ${gift ? 'title="刚进贡来的牌不能原样还回去，请另选一张"' : ''} ${clickable ? '' : 'disabled'}>${gdFaceCard(c, d.level)}${selOrder >= 0 ? `<span class="dd-sel-order">${selOrder + 1}</span>` : ''}${gift ? '<span class="gd-gift-tag">贡</span>' : ''}</button>`;
  }).join('')}</div>`;
}

/** 三家对手座位：0 玩家在底，1 西在左，2 对家在上，3 东在右。 */
function gdSeatView(d: GdData, seat: number, level: number, deskPlays: GdData['plays']): string {
  const count = d.hands[seat].length;
  const name = gdSeatName(seat);
  const partner = gdTeamOf(seat) === 0;
  const badge = partner ? '<span class="dd-badge farmer">对家</span>' : '';
  const last = [...deskPlays].reverse().find(p => p.seat === seat);
  const played = last ? seatPlayed(gdMiniCardList(last.cards, d.level), !last.cards.length) : '';
  const active = d.current === seat ? ' gd-active' : '';
  const pos = seat === 1 ? 'left' : seat === 2 ? 'top' : 'right';
  return `<div class="gd-seat gd-${pos}${active}">
    <div class="dd-avatar">${aiFigureHtml(seat, { active: d.current === seat, gameId: 'guandan' })}${badge}</div>
    <div class="dd-seat-name">${esc(name)} <span class="dd-count">${count} 张</span></div>
    <div class="dd-fan">${Array.from({ length: Math.min(count, 9) }, (_, i) =>
      `<span class="dd-fan-card" style="--i:${i}">${backCard()}</span>`).join('')}${count > 9 ? `<span class="dd-fan-more">+${count - 9}</span>` : ''}</div>
    ${played}
  </div>`;
}

/** 渲染整张掼蛋牌桌。 */
export function renderGuandanTable(container: HTMLElement, s: GameState, level: AiLevel, handlers: {
  onSelect: (idx: number) => void;
  onAction: (id: string) => void;
  onLevel: (lv: AiLevel) => void;
  onSuitMode: (on: boolean) => void;
}, animateDeal = false, animatePlay = false) {
  const d = s.data as GdData;
  // 级牌是本局唯一能压过 A 的非炸弹牌；打 2 时「2」会从小牌变成级牌，最容易被误认成 bug。
  const lvlRank = d.level <= 0 ? 15 : d.level + 2;
  const lvlName = esc(GD_RANK_LABEL[lvlRank]);
  const levelNote = `当前打 <b class="gd-level-num">${lvlName}</b> · <b>${lvlName}是级牌，比 A 大</b>`
    + (d.level <= 0 ? '（本局 2 从最小牌升为级牌）' : ' · 2 是最小牌')
    + ` · 红桃${lvlName}为百搭`;
  // 还贡阶段（pendingBack 非空）手牌必须可点——玩家要点一张还回去
  const interactive = s.status === 'playing' && d.current === 0;
  const backPhase = !!d.pendingBack;
  const active = (seat: number) => d.current === seat ? ' gd-active' : '';
  const deskPlays = onDesk(d);
  const collected = collectedCount(d);
  const lastSeq = deskPlays[deskPlays.length - 1]?.seq ?? -1;
  const scatter = scatterDesk(deskPlays.map(p => ({
    seq: p.seq, seat: p.seat, who: gdSeatName(p.seat), type: p.type, pass: !p.cards.length,
    cards: p.cards.length ? gdMiniCardList(p.cards, d.level) : [],
    fresh: animatePlay && p.seq === lastSeq,
  })), 4);

  const seat = (n: number) => gdSeatView(d, n, d.level, deskPlays);
  // 进贡/还贡流水常驻：贡牌到底进了谁的手里，一眼能查，不用去翻一闪而过的状态栏。
  const tributeBar = (d.tributeLog ?? []).length
    ? `<div class="gd-tribute-bar"><span class="gd-tribute-title">🎁 本局进贡/还贡</span>${(d.tributeLog ?? []).map(line => `<span class="gd-tribute-item">${esc(line)}</span>`).join('')}</div>`
    : '';
  container.innerHTML = `
    <div class="dd-level-bar">
      <span>AI 难度</span>
      <select id="dd-level">${AI_LEVELS.map(l => `<option value="${l.id}"${l.id === level ? ' selected' : ''}>${l.name}</option>`).join('')}</select>
      <label class="dd-suit-toggle" title="开启后同牌型同点数按花色大小：♦ < ♣ < ♥ < ♠">
        <input type="checkbox" id="dd-suit-mode"${d.suitMode ? ' checked' : ''}> 玩花色
      </label>
      <button type="button" class="dd-btn ghost dd-redeal" data-action="re-deal" title="不退出牌局，直接重新洗牌发一手">换一手牌</button>
      <button type="button" class="dd-btn ghost dd-magic">🪄 我要洗牌</button>
      <span class="dd-level-hint">第 ${Math.min(d.level + 1, 14)} 局 · ${levelNote}${d.suitMode ? ' · 花色：♦ &lt; ♣ &lt; ♥ &lt; ♠' : ''}</span>
    </div>
    ${tributeBar}
    <div class="dd-table gd-table">
      ${turnRingHtml(d.current, 4)}
      <div class="gd-grid">
        <div class="gd-cell gd-cell-top">${seat(2)}</div>
        <div class="gd-cell gd-cell-left">${seat(1)}</div>
        <div class="gd-cell gd-cell-center">
          <div class="dd-center gd-center">
            <div class="dd-status-line">${esc(s.message)}</div>
            ${collected ? `<div class="dd-desk-collected">已收 ${collected} 张</div>` : ''}
            ${d.last && d.passCount > 0 && s.status === 'playing'
              ? `<div class="gd-pass-progress">本轮已 ${d.passCount}/${gdPassesToClose(d)} 家不出 · 还差 ${Math.max(0, gdPassesToClose(d) - d.passCount)} 家，就由 ${esc(gdSeatName(d.lastSeat))} 重新领出</div>`
              : ''}
          </div>
        </div>
        <div class="gd-cell gd-cell-right">${seat(3)}</div>
        <div class="gd-cell gd-cell-bottom">
          <div class="dd-me gd-me${active(0)}">
            <div class="dd-me-info">
              <div class="dd-avatar"><span>你</span><span class="dd-badge farmer">南</span></div>
              <div class="dd-seat-name">你的手牌 <span class="dd-count">${d.hands[0].length} 张</span></div>
            </div>
            ${backPhase && d.pendingBack ? `<div class="gd-back-hint">🎁 ${esc(gdSeatName(d.tributes[d.tributeStep]?.from ?? 1))}向你进贡 <b>${esc(gdCardLabel(d.pendingBack, d.level))}</b>｜请另点一张手牌还贡，带「贡」角标的不能还</div>` : ''}
            ${gdHandRow(d, interactive, animateDeal, backPhase ? d.pendingBack?.id : undefined)}
          </div>
        </div>
      </div>
      <div class="dd-desk gd-desk">${scatter}${collected ? `<div class="dd-desk-collected">已收 ${collected} 张</div>` : ''}</div>
      ${selectedTray(d.selected.map(i => gdFaceCard(d.hands[0][i], d.level)))}
    </div>
    <div class="dd-actions">${s.status !== 'playing' ? '<div class="dd-result">' + esc(s.message) + '</div>'
      : (backPhase ? '' : `<div class="dd-action-row">
          <button class="dd-btn primary" data-action="play" ${d.selected.length ? '' : 'disabled'}>出牌</button>
          <button class="dd-btn" data-action="pass" ${d.last && d.lastSeat !== 0 ? '' : 'disabled'}>不出</button>
          <button class="dd-btn ghost" data-action="hint">提示</button>
          <button class="dd-btn ghost" data-action="tidy" title="把整手牌按当前局面拆成几个牌型区，不自动选牌；点区名可选中整区">理牌</button>
          <button class="dd-btn ghost" data-action="clear">取消</button>
        </div>`)}</div>
  `;

  container.querySelectorAll<HTMLButtonElement>('.dd-card-slot.interactive').forEach(btn => {
    btn.addEventListener('click', () => handlers.onSelect(Number(btn.dataset.idx)));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(btn => {
    btn.addEventListener('click', () => handlers.onAction(btn.dataset.action!));
  });
  const sel = container.querySelector<HTMLSelectElement>('#dd-level');
  if (sel) sel.addEventListener('change', () => handlers.onLevel(sel.value as AiLevel));
  const suitToggle = container.querySelector<HTMLInputElement>('#dd-suit-mode');
  if (suitToggle) suitToggle.addEventListener('change', () => handlers.onSuitMode(suitToggle.checked));

  // 魔术假洗牌：base 牌序 = [你27张, 西家27, 对家27, 东家27]
  const gdMagicCards = d.hands.flat().map(c => gdMiniCardList([c], d.level)[0]);
  mountMagicShuffle(container, {
    cards: gdMagicCards, mineStart: 0, mineCount: 27,
    canOpen: s.status === 'playing' && gdCanMagic(d) && gdMagicCards.length === 108,
    cdTitle: d.magicUsed ? '本局已用过，打完这局刷新' : '只能在本局还没出牌时使用',
    onConfirm: perm => handlers.onAction(`magic-deck:${perm.join(',')}`),
  });
}
