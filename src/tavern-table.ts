/** 双面酒馆专用牌桌：主题花色、四人弹药、摊牌开牌与名次结算。 */
import type { GameState } from './types';
import { pokerFace } from './poker-face';
import { backImage } from './theme';
import { aiFigureHtml, turnRingHtml, seatAngle } from './table-scene';
import type { TavernData, TCard } from './games/tavern';
import { SUITS, SUIT_NAME, isWild, seatName, mustChallenge } from './games/tavern';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function face(c: TCard, mini = false): string {
  // 双面酒馆只看花色（主题花色 / 方片万能），点数没有作用，牌面只画花色不画点数
  return pokerFace({ rank: c.rank === 1 ? 14 : c.rank, suit: c.suit, gold: isWild(c), mini, suitOnly: true });
}

function ammoView(d: TavernData, seat: number): string {
  const left = d.ammo[seat].length;
  // 只公开剩余发数：哪发是空弹对自己和对手都保密
  const who = seat === 0 ? '你' : seatName(seat);
  return `<span class="tv-ammo" title="${who}剩 ${left} 发（空实未知）">${Array.from({ length: 3 }, (_, i) =>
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
  const name = isImpostor ? `${esc(seatName(seat))}<span class="tv-impostor-tag">双面人</span>` : esc(seatName(seat));
  return `<div class="tv-seat tv-${pos}${d.current === seat && !out ? ' active' : ''}${out ? ' out' : ''}">
    <div class="dd-avatar">${figure}${out ? '<span class="tv-out-tag">淘汰</span>' : ''}</div>
    <div class="dd-seat-name">${name} <span class="dd-count">${d.hands[seat].length} 张</span></div>
    ${ammoView(d, seat)}
    <div class="tv-fan">${Array.from({ length: Math.min(d.hands[seat].length, 5) }, (_, i) =>
      `<span class="tv-fan-card" style="--i:${i}"><span class="dd-card back"><img src="${backImage()}" alt="牌背"></span></span>`).join('')}</div>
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

  container.innerHTML = `
    <div class="tv-bar">
      <span class="tv-theme">本局主题 <b style="color:${d.theme === 1 ? '#ff8a8a' : '#f4e7c4'}">${SUITS[d.theme]} ${SUIT_NAME[d.theme]}</b></span>
      <span class="tv-note">只看花色，点数无影响 · 方片 ♦ 万能（牌堆里更少）· 逆时针每人出 1~3 张 · 可开上家的牌赌一枪</span>
      <span class="tv-remain">场上 ${d.alive.filter(Boolean).length} 人</span>
    </div>
    <div class="tv-table">
      ${turnRingHtml(d.current, 4)}
      <div class="tv-grid">
        <div class="tv-cell tv-cell-top">${seatView(d, 2)}</div>
        <div class="tv-cell tv-cell-left">${seatView(d, 1)}</div>
        <div class="tv-cell tv-cell-center">
          <div class="tv-center">
            <div class="tv-deck" title="剩余牌堆 ${drawLeft} 张">
              <span class="tv-deck-card"><span class="dd-card back"><img src="${backImage()}" alt="牌背"></span></span>
              <span class="tv-deck-count">${drawLeft}</span>
            </div>
            <div class="dd-status-line">${esc(s.message)}</div>
            ${last ? (() => {
              // 出牌从出牌者座位前「打」到桌面中央：起点按座位方向偏出去
              const a = seatAngle(last.seat, 4) * Math.PI / 180;
              const fx = (Math.cos(a) * 230).toFixed(0), fy = (Math.sin(a) * 165).toFixed(0);
              return `<div class="tv-last-label">${esc(seatName(last.seat))} 刚出 ${last.cards.length} 张</div>
              <div class="tv-last-cards">${last.cards.map((_, i) =>
                `<span class="tv-pile-card" style="--i:${i};--cr:${(last.seat * 7 + i * 11) % 15 - 7}deg;--cx:${(i * 9 + last.seat * 3) % 13 - 6}px;--fx:${fx}px;--fy:${fy}px"><span class="dd-card back"><img src="${backImage()}" alt="牌背"></span></span>`).join('')}</div>`;
            })() : '<div class="tv-last-empty">等待出牌</div>'}
          </div>
        </div>
        <div class="tv-cell tv-cell-right">${seatView(d, 3)}</div>
      </div>
      <div class="tv-me">
        <div class="dd-me-info"><div class="dd-avatar"><span>你</span></div>
          <div class="dd-seat-name">你的手牌 <span class="dd-count">${d.hands[0].length} 张</span></div>${ammoView(d, 0)}</div>
        <div class="tv-hand">${d.hands[0].map((c, i) => {
          const orderIdx = d.selected.indexOf(i);
          return `<button type="button" class="tv-card-slot${orderIdx >= 0 ? ' selected' : ''}${playable ? ' interactive' : ''}" data-idx="${i}"
            ${playable ? '' : 'disabled'}>${face(c)}${orderIdx >= 0 ? `<span class="dd-sel-order">${orderIdx + 1}</span>` : ''}</button>`;
        }).join('')}</div>
      </div>
    </div>
    ${playable && order ? `<div class="tv-picks"><span>待出：</span>${order}</div>` : ''}
    <div class="dd-actions"><div class="dd-action-row">
      ${d.phase === 'over' ? `<span class="tv-result">${esc(s.message)}</span>
           <button class="dd-btn primary" data-action="next">再来一局</button>`
        : d.phase === 'reveal' ? '<button class="dd-btn primary" data-action="next">下一局</button>'
        : forced ? `<span class="tv-forced">场上只剩你有牌 · 必须开牌</span>
           <button class="dd-btn primary" data-action="challenge">开牌（赌一枪）</button>`
        : `<button class="dd-btn primary" data-action="play" ${d.selected.length && d.selected.length <= 3 ? '' : 'disabled'}>出牌</button>
           <button class="dd-btn" data-action="challenge" ${last && last.seat !== 0 ? '' : 'disabled'}>开牌（赌一枪）</button>
           <button class="dd-btn ghost" data-action="clear">取消</button>`}
    </div></div>
    ${reveal && !d.revealDismissed ? `<div class="tv-reveal"><div class="tv-reveal-card">
      <button class="tv-reveal-close" data-action="dismiss" aria-label="关闭开牌结果">×</button>
      <div class="tv-reveal-title">${d.phase === 'over'
        ? `游戏结束 · ${esc(seatName(d.winner))} 幸存`
        : reveal.ok ? '开牌成功 · 上家受罚' : '开牌失败 · 自己受罚'}</div>
      <div class="tv-reveal-cards">${reveal.cards.map(c => face(c, true)).join('')}</div>
      <div class="tv-reveal-detail">${reveal.cards.map(c => SUITS[c.suit]).join(' ')}｜主题 ${SUITS[d.theme]}</div>
      <div class="tv-shot ${reveal.live ? 'safe' : 'hit'}">${reveal.live ? '空弹 · 存活' : '实弹 · 淘汰！'}</div>
      ${d.phase === 'over' ? `<div class="tv-reveal-final">${esc(s.message)}</div>` : ''}
      <div class="tv-reveal-actions">
        <button class="dd-btn ghost" data-action="dismiss">${d.phase === 'over' ? '看最后牌桌' : '关闭看牌桌'}</button>
        <button class="dd-btn primary" data-action="next">${d.phase === 'over' ? '再来一局' : '下一局'}</button>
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
