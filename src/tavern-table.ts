/** 双面酒馆专用牌桌：主题花色、四人弹药、摊牌开牌与名次结算（全量中英日 i18n）。 */
import type { GameState } from './types';
import { pokerFace } from './poker-face';
import { backImage } from './theme';
import { aiFigureHtml, turnRingHtml, seatAngle } from './table-scene';
import type { TavernData, TCard } from './games/tavern';
import { SUITS, isWild, mustChallenge } from './games/tavern';
import { t, trDynamic } from './i18n';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const seatLabel = (seat: number) => (seat === 0 ? t('tav.you') : t(`tav.seat${seat}`));
const suitLabel = (idx: number) => t(`tav.suit${idx}`);

function face(c: TCard, mini = false): string {
  // 双面酒馆只看花色（主题花色 / 方片万能），点数没有作用，牌面只画花色不画点数
  return pokerFace({ rank: c.rank === 1 ? 14 : c.rank, suit: c.suit, gold: isWild(c), mini, suitOnly: true });
}

function ammoView(d: TavernData, seat: number): string {
  const left = d.ammo[seat].length;
  // 只公开剩余发数：哪发是空弹对自己和对手都保密
  const who = seatLabel(seat);
  return `<span class="tv-ammo" title="${esc(t('tav.ammoTitle', { who, n: left }))}">${Array.from({ length: 3 }, (_, i) =>
    `<i class="${i < left ? 'unknown' : 'used'}"></i>`).join('')}</span>`;
}

/** 彩蛋：某 AI 座位被双面人顶替时用官方立绘顶掉通用形象，座位名做标记。 */
export function impostorSeat(d: TavernData): boolean {
  return d.impostor >= 1 && d.impostor <= 3;
}

function seatView(d: TavernData, seat: number): string {
  const pos = seat === 1 ? 'left' : seat === 2 ? 'top' : 'right';
  const out = !d.alive[seat];
  const isImpostor = d.impostor === seat;
  // 三位酒馆客人各用一位合集角色的 3D 立绘；彩蛋触发时其中一位被双面人顶替
  const guest = ['doudizhu', 'guandan', 'uno'][seat - 1] ?? 'doudizhu';
  const figure = isImpostor
    ? `<div class="ai-figure tv-impostor${d.current === seat && !out ? ' active' : ''}${out ? ' out' : ''}" data-seat="${seat}" data-game="tavern"></div>`
    : aiFigureHtml(seat, { active: d.current === seat && !out, out, gameId: guest });
  const baseName = esc(seatLabel(seat));
  const name = isImpostor ? `${baseName}<span class="tv-impostor-tag">${esc(t('tav.impostor'))}</span>` : baseName;
  return `<div class="tv-seat tv-${pos}${d.current === seat && !out ? ' active' : ''}${out ? ' out' : ''}">
    <div class="dd-avatar">${figure}${out ? `<span class="tv-out-tag">${esc(t('tav.out'))}</span>` : ''}</div>
    <div class="dd-seat-name">${name} <span class="dd-count">${esc(t('tav.cards', { n: d.hands[seat].length }))}</span></div>
    ${ammoView(d, seat)}
    <div class="tv-fan">${Array.from({ length: Math.min(d.hands[seat].length, 5) }, (_, i) =>
      `<span class="tv-fan-card" style="--i:${i}"><span class="dd-card back"><img src="${backImage()}" alt="${esc(t('tav.cardBack'))}"></span></span>`).join('')}</div>
  </div>`;
}

export function renderTavernTable(container: HTMLElement, s: GameState, handlers: {
  onSelect: (idx: number) => void;
  onAction: (id: string) => void;
}): void {
  const d = s.data as TavernData;
  const forced = mustChallenge(d, 0);
  const playable = d.phase === 'play' && d.current === 0 && !forced;
  const sel = new Set(d.selected);
  const last = d.lastPlay;
  const reveal = d.reveal;
  const order = d.selected.map((idx, i) => `<span class="tv-pick"><b>${i + 1}</b>${face(d.hands[0][idx])}</span>`).join('');
  // 整副牌 13×3 + 方片 7 = 46 张；每局发出 5 张/家，并从牌堆翻开 1 张定主题，余下留在牌堆
  const drawLeft = Math.max(0, 46 - d.hands.reduce((a, h) => a + h.length, 0) - 1);
  const backAlt = esc(t('tav.cardBack'));

  container.innerHTML = `
    <div class="tv-bar">
      <span class="tv-theme">${esc(t('tav.theme'))} <b style="color:${d.theme === 1 ? '#ff8a8a' : '#f4e7c4'}">${SUITS[d.theme]} ${esc(suitLabel(d.theme))}</b></span>
      <span class="tv-note">${esc(t('tav.note'))}</span>
      <span class="tv-remain">${esc(t('tav.alive', { n: d.alive.filter(Boolean).length }))}</span>
    </div>
    <div class="tv-table">
      ${turnRingHtml(d.current, 4)}
      <div class="tv-grid">
        <div class="tv-cell tv-cell-top">${seatView(d, 2)}</div>
        <div class="tv-cell tv-cell-left">${seatView(d, 1)}</div>
        <div class="tv-cell tv-cell-center">
          <div class="tv-center">
            <div class="tv-deck" title="${esc(t('tav.deckTitle', { n: drawLeft }))}">
              <span class="tv-deck-card"><span class="dd-card back"><img src="${backImage()}" alt="${backAlt}"></span></span>
              <span class="tv-deck-count">${drawLeft}</span>
            </div>
            ${!last || !/^(.+?) 出了 \d+ 张牌(｜全员无牌，重新发牌)?$/.test(s.message) ? `<div class="dd-status-line">${esc(trDynamic(s.message))}</div>` : ''}
            ${last ? (() => {
              // 出牌从出牌者座位前「打」到桌面中央：起点按座位方向偏出去
              const a = seatAngle(last.seat, 4) * Math.PI / 180;
              const fx = (Math.cos(a) * 230).toFixed(0), fy = (Math.sin(a) * 165).toFixed(0);
              return `<div class="tv-last-label">${esc(t('tav.justPlayed', { who: seatLabel(last.seat), n: last.cards.length }))}</div>
              <div class="tv-last-cards">${last.cards.map((_, i) =>
                `<span class="tv-pile-card" style="--i:${i};--cr:${(last.seat * 3 + i * 5) % 5 - 2}deg;--cx:${(i * 4 + last.seat) % 7 - 3}px;--fx:${fx}px;--fy:${fy}px"><span class="dd-card back"><img src="${backImage()}" alt="${backAlt}"></span></span>`).join('')}</div>`;
            })() : `<div class="tv-last-empty">${esc(t('tav.waitPlay'))}</div>`}
          </div>
        </div>
        <div class="tv-cell tv-cell-right">${seatView(d, 3)}</div>
      </div>
      <div class="tv-me">
        <div class="dd-me-info"><div class="dd-avatar"><span>${esc(t('tav.you'))}</span></div>
          <div class="dd-seat-name">${esc(t('tav.myHand'))} <span class="dd-count">${esc(t('tav.cards', { n: d.hands[0].length }))}</span></div>${ammoView(d, 0)}</div>
        <div class="tv-hand">${d.hands[0].map((c, i) => {
          const orderIdx = d.selected.indexOf(i);
          return `<button type="button" class="tv-card-slot${orderIdx >= 0 ? ' selected' : ''}${playable ? ' interactive' : ''}" data-idx="${i}"
            ${playable ? '' : 'disabled'}>${face(c)}${orderIdx >= 0 ? `<span class="dd-sel-order">${orderIdx + 1}</span>` : ''}</button>`;
        }).join('')}</div>
      </div>
    </div>
    ${playable && order ? `<div class="tv-picks"><span>${esc(t('tav.pending'))}</span>${order}</div>` : ''}
    <div class="dd-actions"><div class="dd-action-row">
      ${d.phase === 'over' ? `<span class="tv-result">${esc(trDynamic(s.message))}</span>
           <button class="dd-btn primary" data-action="next">${esc(t('tav.playAgain'))}</button>`
        : d.phase === 'reveal' ? `<button class="dd-btn primary" data-action="next">${esc(t('tav.nextRound'))}</button>`
        : forced ? `<span class="tv-forced">${esc(t('tav.forced'))}</span>
           <button class="dd-btn primary" data-action="challenge">${esc(t('tav.challengeBet'))}</button>`
        : `<button class="dd-btn primary" data-action="play" ${d.selected.length && d.selected.length <= 3 ? '' : 'disabled'}>${esc(t('tav.play'))}</button>
           <button class="dd-btn" data-action="challenge" ${last && last.seat !== 0 ? '' : 'disabled'}>${esc(t('tav.challengeBet'))}</button>
           <button class="dd-btn ghost" data-action="clear">${esc(t('tav.cancel'))}</button>`}
    </div></div>
    ${reveal && !d.revealDismissed ? `<div class="tv-reveal"><div class="tv-reveal-card">
      <button class="tv-reveal-close" data-action="dismiss" aria-label="${esc(t('tav.closeAria'))}">×</button>
      <div class="tv-reveal-title">${d.phase === 'over'
        ? esc(t('tav.endSurvive', { who: seatLabel(d.winner) }))
        : reveal.ok ? esc(t('tav.revealWin')) : esc(t('tav.revealLose'))}</div>
      <div class="tv-reveal-cards">${reveal.cards.map(c => face(c, true)).join('')}</div>
      <div class="tv-reveal-detail">${reveal.cards.map(c => SUITS[c.suit]).join(' ')}｜${esc(t('tav.themeShort', { suit: `${SUITS[d.theme]} ${suitLabel(d.theme)}` }))}</div>
      <div class="tv-shot ${reveal.live ? 'safe' : 'hit'}">${esc(t(reveal.live ? 'tav.blankSurvive' : 'tav.liveHit'))}</div>
      ${d.phase === 'over' ? `<div class="tv-reveal-final">${esc(trDynamic(s.message))}</div>` : ''}
      <div class="tv-reveal-actions">
        <button class="dd-btn ghost" data-action="dismiss">${esc(t(d.phase === 'over' ? 'tav.viewTable' : 'tav.closeTable'))}</button>
        <button class="dd-btn primary" data-action="next">${esc(t(d.phase === 'over' ? 'tav.playAgain' : 'tav.nextRound'))}</button>
      </div>
    </div></div>` : ''}
  `;

  container.querySelectorAll<HTMLButtonElement>('.tv-card-slot.interactive').forEach(btn => {
    btn.addEventListener('click', () => handlers.onSelect(Number(btn.dataset.idx)));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(btn => {
    btn.addEventListener('click', () => handlers.onAction(btn.dataset.action!));
  });
  const overlay = container.querySelector<HTMLElement>('.tv-reveal');
  overlay?.addEventListener('click', e => {
    if (!(e.target as HTMLElement).closest('.tv-reveal-card')) handlers.onAction('dismiss');
  });
}
