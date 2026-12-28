/** 双面酒馆专用牌桌：官方 20 张身份牌、四选一角色、开牌阶段与结算（全量中英日 i18n）。 */
import type { GameState } from './types';
import { backImage } from './theme';
import { aiFigureHtml, turnRingHtml, seatAngle } from './table-scene';
import type { TavernData, TCard, TavernRole } from './games/tavern';
import { isWild, mustChallenge, ROLES, tavern } from './games/tavern';
import { t, trDynamic } from './i18n';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const face = tavernFace;

const seatLabel = (seat: number) => (seat === 0 ? t('tav.you') : t(`tav.seat${seat}`));
const suitLabel = (idx: number) => t(`tav.suit${idx}`);
const roleLabel = (r: TavernRole) => t(`tav.role.${r}`);
const skillLabel = (r: TavernRole) => t(`tav.skill.${r}`);

const FACE_STYLE = [
  { dark: '#3b0d16', light: '#8e1b2c', accent: '#ff7788', tag: 'I' },  // 内鬼
  { dark: '#0d2b3d', light: '#1a6e8c', accent: '#7be5ff', tag: 'C' },  // 船员
  { dark: '#2a1742', light: '#5d3892', accent: '#d7b4ff', tag: 'N' },  // 中立
  { dark: '#573d0b', light: '#c39424', accent: '#fff0a8', tag: 'W' },  // 万能
];
const THEME_COLOR = ['#ff8595', '#8ae6ff', '#d9b8ff'];

/** 官方身份牌：内鬼 / 船员 / 中立 / 万能，矢量绘制，不显示点数。 */
export function tavernFace(c: TCard, mini = false): string {
  const st = FACE_STYLE[c.suit] ?? FACE_STYLE[0];
  const label = esc(suitLabel(c.suit));
  const icon = c.suit === 0
    // 内鬼：尖角 + 獠牙
    ? `<path d="M18 36 L21 19 L30 29 Q35 27 40 29 L49 19 L52 36" fill="none" stroke="${st.accent}" stroke-width="3" stroke-linejoin="round"/>
       <path d="M23 38 Q35 31 47 38 L45 56 Q35 65 25 56 Z" fill="${st.accent}" fill-opacity=".18" stroke="${st.accent}" stroke-width="2"/>
       <ellipse cx="30" cy="44" rx="3" ry="2.6" fill="${st.accent}"/><ellipse cx="40" cy="44" rx="3" ry="2.6" fill="${st.accent}"/>
       <path d="M29 55 L32 59 L35 55 L38 59 L41 55" fill="none" stroke="${st.accent}" stroke-width="2" stroke-linecap="round"/>`
    : c.suit === 1
    // 船员：宇航头盔
    ? `<path d="M35 26 L35 20 M41 20 L29 20" stroke="${st.accent}" stroke-width="2.4" stroke-linecap="round"/>
       <circle cx="35" cy="46" r="17" fill="${st.accent}" fill-opacity=".12" stroke="${st.accent}" stroke-width="2.6"/>
       <rect x="24" y="39" width="22" height="13" rx="6.5" fill="${st.accent}" fill-opacity=".45" stroke="${st.accent}" stroke-width="1.6"/>
       <path d="M27 58 Q35 63 43 58" fill="none" stroke="${st.accent}" stroke-width="2" stroke-linecap="round"/>`
    : c.suit === 2
    // 中立：双面面具
    ? `<path d="M21 34 Q35 27 49 34 L48 52 Q35 66 22 52 Z" fill="${st.accent}" fill-opacity=".15" stroke="${st.accent}" stroke-width="2.4"/>
       <path d="M26 42 Q30 39 33 42 M37 42 Q40 39 44 42" fill="none" stroke="${st.accent}" stroke-width="2" stroke-linecap="round"/>
       <text x="35" y="56" text-anchor="middle" font-size="15" font-weight="800" fill="${st.accent}" font-family="system-ui,sans-serif">?</text>`
    // 万能：八芒星
    : `<path d="M35 24 L39.5 39.5 L55 44 L39.5 48.5 L35 64 L30.5 48.5 L15 44 L30.5 39.5 Z" fill="${st.accent}" fill-opacity=".35" stroke="${st.accent}" stroke-width="2"/>
       <circle cx="21" cy="28" r="2" fill="${st.accent}"/><circle cx="49" cy="60" r="2" fill="${st.accent}"/>`;
  return `<div class="dd-card face tv-card-face${isWild(c) ? ' gold' : ''}${mini ? ' mini' : ''}">
    <svg viewBox="0 0 70 100" preserveAspectRatio="xMidYMid meet">
      <defs><linearGradient id="tvg${c.suit}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${st.light}"/><stop offset="1" stop-color="${st.dark}"/>
      </linearGradient></defs>
      <rect x="2" y="2" width="66" height="96" rx="7" fill="url(#tvg${c.suit})" stroke="${st.accent}" stroke-width="2"/>
      <rect x="6" y="6" width="58" height="88" rx="4" fill="none" stroke="${st.accent}" stroke-opacity=".35" stroke-width="1"/>
      <text x="11" y="18" font-size="10" font-weight="800" fill="${st.accent}" font-family="system-ui,sans-serif">${st.tag}</text>
      ${icon}
      <rect x="7" y="75" width="56" height="17" rx="3" fill="#000" fill-opacity=".38"/>
      <text x="35" y="87.5" text-anchor="middle" font-size="${label.length > 6 ? 7.6 : 9.5}" font-weight="800" fill="${st.accent}" font-family="system-ui,sans-serif">${label}</text>
    </svg>
  </div>`;
}

function ammoView(d: TavernData, seat: number): string {
  const left = d.ammo[seat].length;
  // 只公开剩余发数：哪发是空弹对自己和对手都保密
  const who = seatLabel(seat);
  return `<span class="tv-ammo" title="${esc(t('tav.ammoTitle', { who, n: left }))}">${Array.from({ length: 3 }, (_, i) =>
    `<i class="${i < left ? 'unknown' : 'used'}"></i>`).join('')}</span>`;
}

function roleView(d: TavernData, seat: number): string {
  const r = d.roles[seat];
  const left = d.skillLeft[seat];
  const badge = r === 'bean'
    ? (d.ghost[seat] ? `<em class="tv-ghost">${esc(t('tav.ghost'))}</em>` : '')
    : `<em>${esc(t('tav.left', { n: left }))}</em>`;
  return `<span class="tv-role-tag tv-role-${r}">${esc(roleLabel(r))}·${esc(skillLabel(r))}${badge}</span>`;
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
  const peeking = d.peekView?.by === 0 && d.peekView.target === seat;
  return `<div class="tv-seat tv-${pos}${d.current === seat && !out ? ' active' : ''}${out ? ' out' : ''}${peeking ? ' peeking' : ''}">
    <div class="dd-avatar">${figure}${out ? `<span class="tv-out-tag">${esc(t('tav.out'))}</span>` : ''}</div>
    <div class="dd-seat-name">${name} <span class="dd-count">${esc(t('tav.cards', { n: d.hands[seat].length }))}</span></div>
    ${roleView(d, seat)}
    ${ammoView(d, seat)}
    <div class="tv-fan">${Array.from({ length: Math.min(d.hands[seat].length, 5) }, (_, i) =>
      `<span class="tv-fan-card" style="--i:${i}"><span class="dd-card back"><img src="${backImage()}" alt="${esc(t('tav.cardBack'))}"></span></span>`).join('')}</div>
  </div>`;
}

const actionLabel = (id: string, phase: TavernData['phase']): string => {
  switch (id) {
    case 'play': return t('tav.play');
    case 'challenge': return t('tav.challengeBet');
    case 'clear': return t('tav.cancel');
    case 'next': return t(phase === 'over' ? 'tav.playAgain' : 'tav.nextRound');
    case 'dismiss': return t(phase === 'over' ? 'tav.viewTable' : 'tav.closeTable');
    case 'peek': return t('tav.skill.goose');
    case 'flip': return t('tav.skill.egg');
    case 'beg': return t('tav.skill.shark');
    case 'accept': return t('tav.accept');
    default: return id;
  }
};

function renderChoose(container: HTMLElement, handlers: { onAction: (id: string) => void }): void {
  container.innerHTML = `<div class="tv-choose">
    <h2 class="tv-choose-title">${esc(t('tav.chooseTitle'))}</h2>
    <p class="tv-choose-hint">${esc(t('tav.chooseHint'))}</p>
    <div class="tv-choose-grid">${ROLES.map(r => `<button type="button" class="tv-role-card tv-role-${r}" data-action="choose:${r}">
      <span class="tv-role-name">${esc(roleLabel(r))}</span>
      <span class="tv-role-skill">${esc(skillLabel(r))}</span>
      <span class="tv-role-desc">${esc(t(`tav.skillDesc.${r}`))}</span>
    </button>`).join('')}</div>
  </div>`;
  container.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(btn => {
    btn.addEventListener('click', () => handlers.onAction(btn.dataset.action!));
  });
}

export function renderTavernTable(container: HTMLElement, s: GameState, handlers: {
  onSelect: (idx: number) => void;
  onAction: (id: string) => void;
}): void {
  const d = s.data as TavernData;
  if (d.phase === 'choose') { renderChoose(container, handlers); return; }
  const forced = mustChallenge(d, 0);
  const playable = d.phase === 'play' && d.current === 0 && !forced;
  const last = d.lastPlay;
  const reveal = d.reveal;
  const order = d.selected.map((idx, i) => `<span class="tv-pick"><b>${i + 1}</b>${face(d.hands[0][idx], true)}</span>`).join('');
  // 官方牌池 20 张：内鬼6 / 船员6 / 中立6 / 万能2；发牌时每人 5 张，出牌不回堆
  const drawLeft = Math.max(0, 20 - 5 * d.alive.filter(Boolean).length);
  const backAlt = esc(t('tav.cardBack'));
  const call = d.phase === 'call' ? d.pendingCall : null;
  const callQuote = call ? (call.target === 0 ? '' : d.roles[call.target] === 'shark' ? t('tav.begQuote') : d.roles[call.target] === 'egg' ? t('tav.flipQuote') : '') : '';
  const peek = d.peekView?.by === 0 ? d.peekView : null;
  const eggCanFlip = d.phase === 'call' && d.pendingCall?.target !== 0 && d.alive[0] && d.roles[0] === 'egg' && d.skillLeft[0] > 0;
  const actionList = tavern.actions(s) ?? [];
  const renderAction = (id: string) => {
    if (id === 'wait' || id === 'dismiss') return '';
    const cls = id === 'play' || id === 'challenge' || id === 'next' || id === 'beg' || id === 'flip' ? 'dd-btn primary' : 'dd-btn';
    const disabled = (id === 'play' && (!d.selected.length || d.selected.length > 3))
      || (id === 'challenge' && (!last || last.seat === 0)) ? ' disabled' : '';
    return `<button class="${cls}" data-action="${id}"${disabled}>${esc(actionLabel(id, d.phase))}</button>`;
  };

  container.innerHTML = `
    <div class="tv-bar">
      <span class="tv-theme">${esc(t('tav.theme'))} <b style="color:${THEME_COLOR[d.theme] ?? '#f4e7c4'}">${esc(suitLabel(d.theme))}</b></span>
      <span class="tv-note">${esc(t('tav.note'))}</span>
      <span class="tv-remain">${esc(t('tav.alive', { n: d.alive.filter(Boolean).length }))}</span>
    </div>
    <div class="tv-table">
      ${turnRingHtml(d.current, 4)}
      ${call ? `<div class="tv-call-banner"><b>${esc(t('tav.callBanner'))}</b>
        <span>${esc(callQuote || t('tav.callPrompt', { who: seatLabel(call.target) }))}</span></div>` : ''}
      <div class="tv-grid">
        <div class="tv-cell tv-cell-top">${seatView(d, 2)}</div>
        <div class="tv-cell tv-cell-left">${seatView(d, 1)}</div>
        <div class="tv-cell tv-cell-center">
          <div class="tv-center">
            <div class="tv-deck" title="${esc(t('tav.deckTitle', { n: drawLeft }))}">
              <span class="tv-deck-card"><span class="dd-card back"><img src="${backImage()}" alt="${backAlt}"></span></span>
              <span class="tv-deck-count">${drawLeft}</span>
            </div>
            ${!last || /^(.+?) 出了 \d+ 张牌(｜全员无牌，重新发牌)?$/.test(s.message) ? `<div class="dd-status-line">${esc(trDynamic(s.message))}</div>` : ''}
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
          <div class="dd-seat-name">${esc(t('tav.myHand'))} <span class="dd-count">${esc(t('tav.cards', { n: d.hands[0].length }))}</span></div>
          ${roleView(d, 0)}${ammoView(d, 0)}</div>
        <div class="tv-hand">${d.hands[0].map((c, i) => {
          const orderIdx = d.selected.indexOf(i);
          return `<button type="button" class="tv-card-slot${orderIdx >= 0 ? ' selected' : ''}${playable ? ' interactive' : ''}" data-idx="${i}"
            ${playable ? '' : 'disabled'}>${face(c)}${orderIdx >= 0 ? `<span class="dd-sel-order">${orderIdx + 1}</span>` : ''}</button>`;
        }).join('')}</div>
      </div>
    </div>
    ${playable && order ? `<div class="tv-picks"><span>${esc(t('tav.pending'))}</span>${order}</div>` : ''}
    ${d.peekMode && playable ? `<div class="tv-peek-targets"><span>${esc(t('tav.peekPrompt'))}</span>
      ${[1, 2, 3].filter(i => d.alive[i] && d.hands[i].length).map(i => `<button class="dd-btn" data-action="peek:${i}">${esc(seatLabel(i))}</button>`).join('')}
    </div>` : ''}
    ${peek ? `<div class="tv-peek-panel"><div class="tv-peek-head">
      <span>${esc(t('tav.peekShown', { who: seatLabel(peek.target) }))}${d.peekOpen[0] ? ` · ${esc(t('tav.peekFree'))}` : ''}</span>
      <button class="dd-btn ghost" data-action="clear">${esc(t('tav.cancel'))}</button>
    </div><div class="tv-reveal-cards">${peek.cards.map(c => face(c, true)).join('')}</div></div>` : ''}
    <div class="dd-actions"><div class="dd-action-row">
      ${forced && d.phase === 'play' ? `<span class="tv-forced">${esc(t('tav.forced'))}</span>` : ''}
      ${d.phase === 'call' && d.pendingCall?.target === 0 ? `<div class="tv-quote">${esc(d.roles[0] === 'shark' ? t('tav.begQuote') : d.roles[0] === 'egg' ? t('tav.flipQuote') : '')}</div>` : ''}
      ${eggCanFlip ? `<div class="tv-quote">${esc(t('tav.flipQuote'))}</div>` : ''}
      ${actionList.map(a => renderAction(a.id)).join('')}
    </div></div>
    ${reveal && !d.revealDismissed ? `<div class="tv-reveal"><div class="tv-reveal-card">
      <button class="tv-reveal-close" data-action="dismiss" aria-label="${esc(t('tav.closeAria'))}">×</button>
      <div class="tv-reveal-title">${d.phase === 'over'
        ? esc(t('tav.endSurvive', { who: seatLabel(d.winner) }))
        : reveal.ok ? esc(t('tav.revealWin')) : esc(t('tav.revealLose'))}</div>
      <div class="tv-reveal-cards">${reveal.cards.map(c => face(c, true)).join('')}</div>
      <div class="tv-reveal-detail">${reveal.cards.map(c => esc(suitLabel(c.suit))).join(' ')}｜${esc(t('tav.themeShort', { suit: suitLabel(d.theme) }))}</div>
      <div class="tv-shot ${reveal.live ? 'safe' : reveal.revived ? 'revived' : 'hit'}">${esc(reveal.revived ? t('tav.soulQuote') : t(reveal.live ? 'tav.blankSurvive' : 'tav.liveHit'))}</div>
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
