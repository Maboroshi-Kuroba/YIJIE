import { games } from './games/index';
import { planFx, type FxStep } from './fx';
import { chooseAiMove, AI_LEVELS, AI_THINK_MS, type AiLevel, type BoardIntent } from './ai';
import { personaOf, cardBombScene, type QuoteKind } from './persona';
import { isVoiceEnabled, setVoiceEnabled, speakLine, voiceSupported } from './voice';
import { ddAiStep } from './doudizhu-ai';
import { unoAiStep } from './uno-ai';
import { gdAiStep } from './guandan-ai';
import { tavernAiStep, tavernTick, CALL_TICKS } from './games/tavern';
import { renderCardTable, renderUnoTable, renderGuandanTable, unoCard } from './card-table';
import { renderTavernTable } from './tavern-table';
import { pokerFace } from './poker-face';
import { getTheme, setTheme, SUIT_OPTIONS, FACE_OPTIONS, BACK_OPTIONS, FELT_OPTIONS, backImage, type SuitStyle, type FaceStyle, type BackStyle, type FeltStyle } from './theme';
import { moveNotation, isRealMove, type MoveRecord } from './notation';
import type { DdData } from './games/doudizhu';
import type { UnoData } from './games/uno';
import type { TavernData } from './games/tavern';
import { gdSettleRound, gdRunTributes, type GdData } from './games/guandan';
import type { Game, GameState, ViewLine, ViewNode } from './types';
import { readCardIntent, type OpponentIntent } from './intent';
import { detectBoardTalk, type BoardTalkEvent } from './board-talk';
import { flipView, shouldAutoFlip } from './board-flip';
import { royalTargetOf, makeShatterPlan, type RoyalTarget } from './shatter';
import { drawShatter, cancelShatter } from './shatter-view';
import { comboFxKind, playComboFx, clearComboFx } from './big-fx';
import { playDealScene, sceneBusy } from './table-scene';
import { clear3dFigures, hidePersona3d, sync3dFigures, syncPersona3d } from './character-3d';
import type { UpdateConfig, UpdateState } from './update-types';
import { applyI18n, gameText, getLocale, LOCALE_LABEL, nextLocale, setLocale, t, trDynamic } from './i18n';

function syncLangUi() {
  const el = document.getElementById('btn-lang-text');
  if (el) el.textContent = LOCALE_LABEL[getLocale()];
}
applyI18n();
syncLangUi();
document.getElementById('btn-lang')?.addEventListener('click', () => setLocale(nextLocale()));

type CardData = DdData | UnoData | GdData;
const cardData = (s: GameState) => s.data as CardData;

/** 牌类动画只在真正「发牌」或「出牌」时触发；选牌、切开关、复盘都不要重播。 */
const seenDealSeq = new Map<string, number>();
const seenPlaySeq = new Map<string, number>();
function cardFxFlags(d: CardData) {
  const key = game.id;
  const dealSeq = (d as DdData | GdData).dealSeq ?? 0;
  const plays = (d as DdData | GdData).plays as { seq?: number }[] | undefined;
  const discard = (d as UnoData).discard;
  const playSeq = discard?.length ?? (plays?.length ? plays[plays.length - 1].seq ?? 0 : 0);
  const isNewDeal = seenDealSeq.get(key) !== dealSeq;
  if (isNewDeal) { seenDealSeq.set(key, dealSeq); seenPlaySeq.set(key, 0); }
  const prev = seenPlaySeq.get(key) ?? 0;
  const animatePlay = playSeq > prev;
  seenPlaySeq.set(key, playSeq);
  return { animateDeal: isNewDeal, animatePlay };
}
/** 牌类 AI 走子：斗地主阶段化叫分/出牌，UNO/掼蛋直接返回新状态。 */
function cardAiStep(s: GameState, seat: number, level: AiLevel): { bid?: number; next?: GameState } {
  if (game.id === 'doudizhu') return ddAiStep(s, seat, level);
  if (game.id === 'guandan') return { next: gdAiStep(s, seat, level) };
  if (game.id === 'tavern') return { next: tavernAiStep(s, seat, level) };
  return { next: unoAiStep(s, seat, level) };
}

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const boardEl = $('board');
const handEl = $('hand-area');
const actionsEl = $('actions');
const toastEl = $('toast');

let game: Game = games[0];
let state: GameState = game.init();
let history: GameState[] = [];
let record: MoveRecord[] = [];      // 棋谱：每手局面快照，下标 0 为开局
let reviewIndex = -1;               // -1 表示实时对弈；>=0 表示正在复盘第几手
let toastTimer = 0;
let activeFx = 0;            // 递增序号，用于给每段动画发令牌
const liveAnims = new Set<number>();
let drag: DragState | null = null;
let suppressClick = false;

const boardAreaEl = $('board-area');
const cardTableEl = $('card-table');
let ddTimer = 0;
let ddToken = 0;

/* ---------------- 斗地主：玩家操作 + AI 自动走子 ---------------- */
function cancelDdAi() { ddToken++; window.clearTimeout(ddTimer); ddTimer = 0; }

let tvCallTimer = 0;
/** 双面酒馆开牌倒计时：每 500ms 推进一 tick，期间只更新横幅秒数与进度条，到点才摊牌。 */
function syncTavernCallTimer() {
  if (tvCallTimer) { window.clearInterval(tvCallTimer); tvCallTimer = 0; }
  if (game.id !== 'tavern' || state.status !== 'playing') return;
  if ((state.data as TavernData).phase !== 'call' || !(state.data as TavernData).pendingCall) return;
  tvCallTimer = window.setInterval(() => {
    if (game.id !== 'tavern' || state.status !== 'playing' || (state.data as TavernData).phase !== 'call') {
      syncTavernCallTimer(); return;
    }
    const next = tavernTick(state);
    const nd = next.data as TavernData;
    if (nd.phase === 'call') {
      state = next;
      const sec = cardTableEl.querySelector<HTMLElement>('.tv-call-sec');
      if (sec) sec.textContent = t('tav.callSec', { n: Math.ceil(nd.callWait / 2) });
      const bar = cardTableEl.querySelector<HTMLElement>('.tv-call-bar-fill');
      if (bar) bar.style.width = `${Math.max(0, Math.round(nd.callWait / CALL_TICKS * 100))}%`;
    } else {
      syncTavernCallTimer();
      ddApply(() => next);
    }
  }, 500);
}

function ddApply(fn: () => GameState, allowFinished = false) {
  if (reviewIndex >= 0) { toast('复盘模式下不可操作，请先「退出复盘」'); return; }
  if (state.status !== 'playing' && !allowFinished) return;
  const before = state;
  const prevTurn = before.turn;
  const next = fn();
  if (next === state || (next.message === state.message && next.moves === state.moves && next.data === state.data)) {
    // 选中变化不计手但仍要重绘
    if (next !== state) { state = next; renderCard(); }
    return;
  }
  history.push(structuredClone(before));
  state = next;
  recordMove(before, prevTurn);
  renderCard();
  if (state.status !== 'playing') {
    if (next.message !== before.message) toast(state.message);
  } else ddScheduleAi();
}

function ddScheduleAi() {
  if (!game.cardGame || state.status !== 'playing') return;
  const d = cardData(state);
  // 酒馆摊牌结算时不能继续派 AI 行动；开牌阶段若被开者是 AI，则由该 AI 决定磕头/掀桌/接受
  const tvData = game.id === 'tavern' ? (d as unknown as TavernData) : null;
  if (tvData && tvData.phase !== 'play' && !(tvData.phase === 'call' && tvData.pendingCall?.target !== 0)) return;
  // 掼蛋玩家受贡时等玩家点牌还贡，不让 AI 抢行动
  if (game.id === 'guandan' && (d as unknown as GdData).pendingBack) return;
  if (d.current === 0) return;
  cancelDdAi();
  say('thinking', true);
  const token = ddToken;
  const gameId = game.id;
  const seat = d.current;
  const baseDelay = gameId === 'uno' ? 420 : gameId === 'guandan' ? 460 : 480;
  // 真实牌桌上还在发牌/洗牌时先等演出结束再行动，避免 AI 重绘把场景层冲掉
  const arm = (ms: number) => {
    ddTimer = window.setTimeout(() => {
      ddTimer = 0;
      if (token !== ddToken || game.id !== gameId || state.status !== 'playing') return;
      if (sceneBusy()) { arm(240); return; }
      const cur = cardData(state);
      if (cur.current !== seat) return;
      // AI 出手前先读牌：对手剩几张、谁在憋大招、队友是不是要跑了
      const seenIntent = readCardIntent(state, gameId, seat);
      const step = cardAiStep(state, seat, aiLevel);
      let next: GameState | null = null;
      // 斗地主叫分阶段：AI 的叫分要经 action 入口（复用实时座位的修复）
      if (gameId === 'doudizhu' && (cur as DdData).phase === 'bid' && step.bid !== undefined) {
        next = game.action!(state, `bid-${step.bid}`);
      } else if (step.next) next = step.next;
      if (!next) { say('idle'); toast('AI 无法行动，重开一局'); return; }
      if (next === state) return;   // AI 无事可做：静默结束，避免递归重绘
      const before = state;
      const prevTurn = before.turn;
      history.push(structuredClone(before));
      state = next;
      recordMove(before, prevTurn);
      renderCard();
      if (state.status !== 'playing') {
        const playerWon = state.status === 'win0';
        say(playerWon ? 'win' : 'lose');
        toast(state.message);
      } else {
        // 连炸现场：AI 自己甩炸 → 嚣张台词；被玩家的炸压住（pass）→ 崩溃台词。
        const scene = cardBombScene(next);
        const mineBomb = !!scene && scene.lastSeat === seat && scene.lastIsBomb;
        if (mineBomb) say('counter');
        else if (scene && scene.lastIsBomb && scene.lastSeat !== seat) {
          // 被玩家的炸压住：崩溃台词。两个 AI 相继 pass 时只朗读第一个，避免互相掐断。
          const line = personaQuote('bombed');
          setAiHint(line);
        }
        else if (seenIntent && seenIntent.urgency >= 0.65 && Math.random() < 0.7) {
          // 读出了对手的意图：把「你想跑 / 你在憋大招」点破
          sayRead(seenIntent);
        }
        else {
          say('moved');
        }
        ddScheduleAi();   // 连续多个 AI 座位行动
      }
    }, ms);
  };
  arm(baseDelay);
}

function renderCard() {
  // 牌类不走 render()：角标（洗牌 CD / 换牌 / 玩花色）也要跟着牌桌重绘刷新
  queueMicrotask(syncImmersiveControls);
  const d = cardData(state);
  boardAreaEl.hidden = true;
  cardTableEl.hidden = false;
  actionsEl.innerHTML = '';
  $('status').textContent = trDynamic(state.message);
  $('move-count').textContent = `第 ${state.moves} 手`;
  const dot = $('turn-dot');
  const seatColors = ['#2f6df6', '#d64545', '#3a9e6f', '#c98a1f'];
  dot.style.background = seatColors[(d.current ?? 0) % 4];
  dot.style.border = 'none';
  $('btn-undo').setAttribute('disabled', String(history.length === 0));
  const handlers = {
    onSelect: (idx: number) => {
      if (!playerTurn()) { toast('等 AI 走完再操作'); return; }
      ddApply(() => game.click(state, String(idx)));
    },
    onAction: (id: string) => {
      if (id === 'wait') return;
      if (!playerTurn()) { toast('等 AI 走完再操作'); return; }
      // 酒馆终局后仍要能关结算弹窗 / 点「再来一局」，放行这两类收尾操作
      const allowFinished = game.id === 'tavern' && state.status !== 'playing';
      ddApply(() => game.action!(state, id), allowFinished);
    },
    onLevel: (lv: AiLevel) => { aiLevel = lv; aiLevelEl.value = lv; setAiHint(`难度：${levelName()}`); },
    onSuitMode: (on: boolean) => {
      ddApply(() => game.action!(state, on ? 'suit-on' : 'suit-off'));
      toast(on ? '已开启玩花色：♦ < ♣ < ♥ < ♠' : '已关闭玩花色');
    },
  };
  const fx = reviewIndex >= 0 ? { animateDeal: false, animatePlay: false } : cardFxFlags(d);
  if (game.id === 'tavern') renderTavernTable(cardTableEl, state, handlers);
  else if (game.id === 'uno') renderUnoTable(cardTableEl, state, aiLevel, handlers, fx.animateDeal, fx.animatePlay);
  else if (game.id === 'guandan') renderGuandanTable(cardTableEl, state, aiLevel, handlers, fx.animateDeal, fx.animatePlay);
  else renderCardTable(cardTableEl, state, aiLevel, handlers, fx.animateDeal, fx.animatePlay);
  sync3dFigures(cardTableEl);
  requestAnimationFrame(() => sync3dFigures(cardTableEl));
  if (fx.animatePlay) {
    const plays = (d as { plays?: { type?: string; cards?: unknown[]; pass?: boolean }[] }).plays;
    const last = plays?.[plays.length - 1];
    if (last?.type) playComboFx(comboFxKind(last.type, last.cards?.length ?? 0));
  }
  // 新的一局：整个桌面上先假洗牌，再从真实起手座位按真实方向逐张发牌。
  // 每家张数取真实手牌：酒馆已出局的座位手牌为 0，不再给他发牌。
  if (fx.animateDeal) {
    const tavern = game.id === 'tavern';
    const guandan = game.id === 'guandan';
    const uno = game.id === 'uno';
    const seats = guandan || tavern ? 4 : 3;
    const hands = (d as { hands?: unknown[] }).hands;
    // 每家真实手牌张数（酒馆淘汰者为 0；场景里最多演 12 张并按总量压缩间隔）
    const seatHands = Array.isArray(hands)
      ? Array.from({ length: seats }, (_, s) => Array.isArray(hands[s]) ? (hands[s] as unknown[]).length : 0)
      : undefined;
    // 斗地主/UNO 顺时针递增；掼蛋 0→3→2→1 与酒馆 0→3→2→1 都是逆时针递减
    const clockwise = !tavern && !guandan;
    // 真实起手座位：UNO 当前行动者；掼蛋/酒馆 current；斗地主叫分起点
    const startSeat = uno || guandan || tavern
      ? ((d as { current?: number }).current ?? 0)
      : ((d as { bidStart?: number }).bidStart ?? (d as { current?: number }).current ?? 0);
    // 牌堆张数与发完后的落位、翻首张都取真实牌局：
    // 斗地主 54 = 51 手牌 + 3 张底牌；掼蛋 108 全发完；
    // UNO 108 = 21 手牌 + 1 顶牌 + 抽牌堆；双面酒馆 46 = 手牌 + 1 主题牌 + 牌堆。
    const dealtCards = (hands ?? []).reduce<number>((a, h) => a + (Array.isArray(h) ? h.length : 0), 0);
    let deckTotal = 54, deckLeft = 3, deckAnchor = '.dd-bottom-cards';
    let flipCard: string | undefined, flipAnchor: string | undefined;
    if (guandan) { deckTotal = 108; deckLeft = 0; deckAnchor = undefined; }
    else if (uno) {
      const ud = d as UnoData;
      deckTotal = 108; deckLeft = ud.drawPile.length; deckAnchor = '.uno-deck';
      const top = ud.discard[ud.discard.length - 1];
      if (top) { flipCard = unoCard(top); flipAnchor = '.uno-discard-stack'; }
    } else if (tavern) {
      const theme = (d as unknown as TavernData).theme;
      deckTotal = 46; deckLeft = Math.max(0, 46 - dealtCards - 1); deckAnchor = '.tv-deck';
      flipCard = pokerFace({ rank: 14, suit: theme, suitOnly: true });
    }
    playDealScene({
      seatCount: seats,
      clockwise,
      startSeat: ((startSeat % seats) + seats) % seats,
      seatHands,
      perSeat: 5,
      seatNames: seats === 4 ? ['你', '西家', '对家', '东家'] : ['你', '左家', '右家'],
      deckTotal, deckLeft, deckAnchor, flipCard, flipAnchor,
    });
  }
  syncTavernCallTimer();
}

/* ---------------- 人机对弈 ---------------- */
const aiEnabledEl = $('ai-enabled') as HTMLInputElement;
const aiLevelEl = $('ai-level') as HTMLSelectElement;
const aiSideEl = $('ai-side') as HTMLSelectElement;
const aiHintEl = $('ai-hint');
let aiEnabled = false;
let aiLevel: AiLevel = 'beginner';
let aiSide: 0 | 1 = 1;        // AI 默认执后手
let aiThinking = false;
let aiTimer = 0;
let aiToken = 0;              // 递增令牌，取消过期的 AI 计算
let suppressGreeting = false; // AI 走子后的 render 不重复播报 idle

const playerTurn = () => reviewIndex < 0 && (!!game.solo || !!game.cardGame || !aiEnabled || state.turn !== aiSide);
const levelName = () => AI_LEVELS.find(l => l.id === aiLevel)?.name ?? '';

/** 让当前游戏的角色按情境说一句话（生成式，避免重复）。intent 用于「识破对手意图」台词。 */
function say(kind: QuoteKind, thinking = false, intent?: OpponentIntent | null, target?: string): string {
  const p = personaOf(game.id);
  if (!p) return '';
  const line = p.quote(kind, state, levelName(), aiSide, intent, target);
  setAiHint(line, thinking);
  // 思考中的内心话不朗读，避免和落子后的台词互相打断。
  if (!thinking && isVoiceEnabled()) speakLine(line, game.id);
  return line;
}

function setAiHint(text: string, thinking = false) {
  aiHintEl.textContent = text;
  aiHintEl.classList.toggle('thinking', thinking);
  const p = personaOf(game.id);
  if (p) $('persona-quote').textContent = text;
  const imSpeech = document.getElementById('im-speech');
  if (imSpeech) { imSpeech.textContent = text; imSpeech.hidden = !text; }
}

/** 棋类平时静默：不显示台词气泡，也不朗读。 */
const isBoardGame = () => !game.solo && !game.cardGame;
function quietAi() { setAiHint(''); }

let lastBoardTalkAt = 0;
function sayBoardEvent(ev: BoardTalkEvent, target?: string) {
  // 事件名与 QuoteKind 一一对应：主动/被动严格分开，target 为具体棋子名
  say(ev, false, undefined, target);
  lastBoardTalkAt = Date.now();
}

function personaQuote(kind: QuoteKind, intent?: OpponentIntent | null) {
  const p = personaOf(game.id);
  if (!p) return '';
  return p.quote(kind, state, levelName(), aiSide, intent);
}

/** 最近一次「识破意图」朗读时间：连续多个 AI 座位行动时只朗读第一句，避免互相掐断。 */
let lastReadVoiceAt = 0;
function sayRead(intent: OpponentIntent) {
  const now = Date.now();
  if (now - lastReadVoiceAt < 900) {
    setAiHint(personaQuote('read', intent));   // 只显示文字，不朗读
  } else {
    lastReadVoiceAt = now;
    say('read', false, intent);
  }
}

function renderPersona() {
  const card = $('persona-card');
  const p = personaOf(game.id);
  if (!p) { card.hidden = true; hidePersona3d(); return; }
  card.hidden = false;
  // 牌类周围已经有座位上的 3D 角色，资料卡只保留文字台词，不再在左上角放一个悬浮迷你小人
  const cardMode = !!game.cardGame;
  card.classList.toggle('card-quote-only', cardMode);
  const avatar = $('persona-avatar');
  $('persona-name').textContent = p.name;
  $('persona-title').textContent = p.title;
  $('persona-motto').textContent = p.motto;
  if (cardMode) { hidePersona3d(); return; }
  syncPersona3d(avatar, p.id);
  requestAnimationFrame(() => syncPersona3d(avatar, p.id));
}

function cancelAi() {
  aiToken++;
  window.clearTimeout(aiTimer);
  aiTimer = 0;
  aiThinking = false;
}

function scheduleAi(fromPlayer = true) {
  if (game.solo || game.cardGame || !aiEnabled || state.status !== 'playing' || state.turn !== aiSide) return;
  cancelAi();
  aiThinking = true;
  const board = isBoardGame();
  if (!board) say('thinking', true);
  $('status').textContent = t('stage.aiThinking');
  const token = aiToken;
  // 玩家上一手的被动事件（被吃/被将/被捉双/被牵制）已在 apply 中播报，这里只记录时间避免抢话
  const talkAtSchedule = lastBoardTalkAt;
  // 让「思考中」先绘制出来，再做同步搜索
  aiTimer = window.setTimeout(() => {
    aiTimer = 0;
    if (token !== aiToken || !aiEnabled || state.status !== 'playing' || state.turn !== aiSide) {
      aiThinking = false;
      return;
    }
    let next: GameState | null = null;
    // AI 走之前先站在对手角度想「他想干啥」，看出来的意图留给落子后的台词
    let seenIntent: BoardIntent | null = null;
    try { next = chooseAiMove(game, state, aiLevel, Math.random, i => { seenIntent = i; }); }
    catch (err) { console.error('AI 走子失败', err); }
    aiThinking = false;
    if (token !== aiToken) return;
    if (!next) { if (board) quietAi(); else say('idle'); render(); return; }
    const prev = game.view(state);
    const before = state;
    const prevTurn = before.turn;
    history.push(structuredClone(before));
    state = next;
    recordMove(before, prevTurn);
    suppressGreeting = true;
    render(prev);
    if (state.status !== 'playing') {
      if (board) {
        const d = detectBoardTalk(game.id, before, state, aiSide, aiSide);
        if (d) sayBoardEvent(d.event, d.target);
        else {
          const aiWon = state.status === (aiSide === 0 ? 'win0' : 'win1');
          say(aiWon ? 'win' : 'lose');
        }
      } else {
        const aiWon = state.status === (aiSide === 0 ? 'win0' : 'win1');
        say(aiWon ? 'win' : 'lose');
      }
      toast(state.message);
    } else if (board) {
      const d = detectBoardTalk(game.id, before, state, aiSide, aiSide);
      // 刚报过玩家的「被吃/被将」时，AI 回敬将军或将杀可以说，普通吃子不抢话
      const playerJustSpoke = lastBoardTalkAt !== talkAtSchedule && Date.now() - lastBoardTalkAt < 2500;
      const important = d && (d.event === 'mate' || d.event === 'checkmated' || d.event === 'check');
      if (d && (!playerJustSpoke || important)) sayBoardEvent(d.event, d.target);
      else if (!playerJustSpoke) quietAi();
      if (state.turn === aiSide) scheduleAi(false);  // 飞行棋掷出 6 后仍是 AI 回合
    } else {
      // 看穿了对手的明确威胁，就把「你想干啥」点破，比普通的落子点评更像人
      if (seenIntent && seenIntent.urgency >= 0.65 && Math.random() < 0.75) sayRead(seenIntent);
      else say('moved');
      if (state.turn === aiSide) scheduleAi(false);  // 飞行棋掷出 6 后仍是 AI 回合
    }
    // 思考时长按档位递增，让「正在思考」清晰可见；高难度搜索可能超时，取两者较长
  }, AI_THINK_MS[aiLevel] ?? 400);
}

function maybeAi() {
  if (game.solo) { say('idle'); return; }
  if (game.cardGame) return;   // 牌类由 ddScheduleAi 发言
  if (aiEnabled && state.status === 'playing' && state.turn === aiSide) scheduleAi(true);
  else if (!aiThinking) {
    if (aiEnabled) { if (isBoardGame()) quietAi(); else say('idle'); }
    else setAiHint('选择难度后即可与电脑对弈');
  }
}

function resetAiContext() {
  cancelAi();
  cancelDdAi();
  maybeAi();
}

function toast(text: string) {
  toastEl.textContent = trDynamic(text);
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 1800);
}

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function spriteSize(n: ViewNode) { return (n.r ?? 15) * 2 + 2; }

function nodeMarkup(n: ViewNode): string {
  const common = `data-id="${esc(n.id)}" class="node${n.clickable ? ' clickable' : ''}${n.sprite ? ' piece' : ''}${n.active ? ' ' + n.active : ''}"${n.opacity !== undefined ? ` opacity="${n.opacity}"` : ''}`;
  const spriteSizePx = spriteSize(n);
  let shape = '';
  if (n.sprite) {
    shape = `<image href="${esc(n.sprite)}" x="${n.x - spriteSizePx / 2}" y="${n.y - spriteSizePx / 2}" width="${spriteSizePx}" height="${spriteSizePx}"/>`;
  } else if (n.shape === 'circle' || !n.shape) {
    shape = `<circle cx="${n.x}" cy="${n.y}" r="${n.r ?? 14}" fill="${n.fill ?? '#fff'}" stroke="${n.stroke ?? '#888'}" stroke-width="1.2"/>`;
  } else if (n.shape === 'rect') {
    const w = n.w ?? 26, h = n.h ?? 26;
    shape = `<rect x="${n.x - w / 2}" y="${n.y - h / 2}" width="${w}" height="${h}" rx="4" fill="${n.fill ?? '#fff'}" stroke="${n.stroke ?? '#888'}" stroke-width="1"/>`;
  } else {
    const s = n.r ?? 15;
    const pts = [
      [n.x, n.y - s], [n.x + s * 0.9, n.y - s * 0.35],
      [n.x + s * 0.65, n.y + s * 0.9], [n.x - s * 0.65, n.y + s * 0.9],
      [n.x - s * 0.9, n.y - s * 0.35],
    ].map(p => p.join(',')).join(' ');
    shape = `<polygon points="${pts}" fill="${n.fill ?? '#fff'}" stroke="${n.stroke ?? '#888'}" stroke-width="1"/>`;
  }
  let mark = '';
  if (n.active === 'selected') {
    mark = `<circle class="mark" cx="${n.x}" cy="${n.y}" r="${(n.r ?? 15) + 5}" fill="none" stroke="#2f6df6" stroke-width="2"/>`;
  } else if (n.active === 'target') {
    mark = `<circle class="mark" cx="${n.x}" cy="${n.y}" r="${(n.r ?? 15) - 1}" fill="none" stroke="#2f6df6" stroke-width="2" stroke-dasharray="3 3"/>`;
  } else if (n.active === 'last') {
    mark = `<circle class="mark" cx="${n.x}" cy="${n.y}" r="${(n.r ?? 15) + 3}" fill="none" stroke="#d9a441" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  } else if (n.active === 'flipped') {
    mark = `<circle class="mark" cx="${n.x}" cy="${n.y}" r="${(n.r ?? 15) + 3}" fill="none" stroke="#f06d8a" stroke-width="2.5" stroke-dasharray="3 3"/>`;
  }
  const label = n.label && !n.sprite
    ? `<text x="${n.x}" y="${n.y + (n.sub ? -2 : 1)}" text-anchor="middle" dominant-baseline="middle" font-size="${n.shape === 'pentagon' ? 16 : 17}" font-weight="400" fill="${n.labelColor ?? '#232830'}" font-family="DottedSongti, Microsoft YaHei, sans-serif" pointer-events="none">${esc(n.label)}</text>`
    : '';
  const sub = n.sub
    ? `<text x="${n.x}" y="${n.y + 13}" text-anchor="middle" font-size="9" fill="${n.labelColor ?? '#888'}" pointer-events="none">${esc(n.sub)}</text>`
    : '';
  const dropRing = `<circle class="drop-ring" cx="${n.x}" cy="${n.y}" r="${Math.max(12, (n.r ?? 15) + 3)}" fill="none" stroke="#18a058" stroke-width="2.5" stroke-dasharray="4 3" pointer-events="none"/>`;
  return `<g ${common}>${shape}${mark}${label}${sub}${dropRing}</g>`;
}

/* ---------------- 移动动画 ---------------- */

const SVG_NS = 'http://www.w3.org/2000/svg';
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** 旧 DOM 被替换时，停掉仍指向旧元素的动画帧，避免空转。 */
function cancelAnims() { liveAnims.clear(); }

function animate(duration: number, tick: (t: number) => void, done?: () => void) {
  const token = ++activeFx;
  liveAnims.add(token);
  const start = performance.now();
  const frame = (now: number) => {
    if (!liveAnims.has(token)) return;
    const t = Math.min(1, (now - start) / duration);
    tick(t);
    if (t < 1) requestAnimationFrame(frame);
    else { liveAnims.delete(token); done?.(); }
  };
  requestAnimationFrame(frame);
}

function findPieceEl(step: FxStep) {
  if (step.kind === 'fade') return null;
  const nodes = boardEl.querySelectorAll<SVGGElement>('.node.piece');
  for (const el of nodes) {
    if (el.dataset.id !== step.id) continue;
    const img = el.querySelector('image');
    if (img?.getAttribute('href') === step.sprite) return el;
  }
  return null;
}

function runFx(steps: FxStep[], fxLayer: SVGGElement) {
  if (!steps.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const step of steps) {
    if (step.kind === 'fade') {
      const size = step.r * 2 + 2;
      const img = document.createElementNS(SVG_NS, 'image');
      img.setAttribute('href', step.sprite);
      img.setAttribute('x', String(step.x - size / 2));
      img.setAttribute('y', String(step.y - size / 2));
      img.setAttribute('width', String(size));
      img.setAttribute('height', String(size));
      img.setAttribute('class', 'fx-fade');
      fxLayer.appendChild(img);
      animate(200, t => img.setAttribute('opacity', String(1 - easeOut(t))), () => img.remove());
      continue;
    }
    const el = findPieceEl(step);
    if (!el) continue;
    if (step.kind === 'slide') {
      animate(240, t => {
        const k = 1 - easeOut(t);
        el.setAttribute('transform', `translate(${step.dx * k} ${step.dy * k})`);
      }, () => el.removeAttribute('transform'));
    } else {
      animate(180, t => {
        const k = easeOut(t);
        const scale = 0.45 + 0.55 * k;
        el.setAttribute('transform', `translate(${step.x} ${step.y}) scale(${scale}) translate(${-step.x} ${-step.y})`);
        el.setAttribute('opacity', String(k));
      }, () => { el.removeAttribute('transform'); el.removeAttribute('opacity'); });
    }
  }
}

/** 已经播过动画的终局 key：重复重绘时只画碎片的静止终态，不重播。 */
let lastShatterKey = '';

/** 让原棋子让位给碎片（终局后本来也不能再点，隐藏不影响交互）。 */
function hideFallenRoyal(target: RoyalTarget) {
  for (const el of boardEl.querySelectorAll<SVGGElement>('.node.piece')) {
    if (el.dataset.id !== target.id) continue;
    if (el.querySelector('image')?.getAttribute('href') === target.sprite) {
      el.style.visibility = 'hidden';
      return;
    }
  }
}

type ViewMode = '2d' | '2.5d' | '3d';
const VIEW_MODES: ViewMode[] = ['3d', '2.5d', '2d'];
let viewMode: ViewMode = (() => {
  try {
    const s = localStorage.getItem('yijie.viewMode');
    if (s === '2d' || s === '2.5d' || s === '3d') return s;
  } catch { /* ignore */ }
  return '2.5d';
})();
/** null 表示跟随「后手自动翻转」，非 null 为玩家手动指定。 */
let flipOverride: boolean | null = null;

function applyViewMode() {
  document.documentElement.dataset.viewMode = viewMode;
}
function isBoardFlipped() {
  return flipOverride ?? shouldAutoFlip(game.id, aiEnabled, aiSide);
}
function cycleViewMode() {
  viewMode = VIEW_MODES[(VIEW_MODES.indexOf(viewMode) + 1) % VIEW_MODES.length];
  try { localStorage.setItem('yijie.viewMode', viewMode); } catch { /* ignore */ }
  applyViewMode();
  syncViewControls();
  if (!game.cardGame) render();
  else if (!cardTableEl.hidden) requestAnimationFrame(() => sync3dFigures(cardTableEl));
}
function syncViewControls() {
  applyViewMode();
  const canFlip = !atHome() && !game.cardGame && !game.solo;
  const btnFlip = $('btn-flip-board') as HTMLButtonElement;
  btnFlip.hidden = !canFlip;
  btnFlip.classList.toggle('primary', canFlip && isBoardFlipped());
  $('btn-view-mode').textContent = `${t('stage.viewPrefix')}${viewMode.toUpperCase()}`;
  const sideItem = $('im-side-item');
  if (sideItem) sideItem.hidden = atHome() || !!game.solo || !!game.cardGame || $('ai-bar').style.display === 'none';
  $('im-side-label').textContent = aiSide === 0 ? t('im.sideFirst') : t('im.sideSecond');
  const flipItem = $('im-flip-item');
  if (flipItem) flipItem.hidden = !canFlip;
  $('im-flip-label').textContent = isBoardFlipped() ? t('im.flipped') : t('im.flip');
  $('im-view-label').textContent = `${t('stage.viewPrefix')}${viewMode.toUpperCase()}`;
}

function renderBoard(prev?: ReturnType<Game['view']>) {
  cancelAnims();
  cancelShatter();
  const flipped = isBoardFlipped();
  const rawV = game.view(state);
  const v = flipped ? flipView(rawV) : rawV;
  const pv = prev ? (flipped ? flipView(prev) : prev) : undefined;
  boardEl.dataset.game = game.id;
  const lineMarkup = (l: ViewLine) =>
    `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke="${l.color ?? '#d7dce4'}" stroke-width="${l.width ?? 1}"${l.dash ? ` stroke-dasharray="${l.dash}"` : ''} pointer-events="none"/>`;
  const lines = (v.lines ?? []).map(lineMarkup).join('');
  const overLines = (v.overLines ?? []).map(lineMarkup).join('');
  // 沉浸全屏按窗口等比放大：viewBox 不变，棋子、线条、命中点与碎片动画坐标全部沿用原值
  const k = boardZoom(v);
  boardEl.style.setProperty('--board-pad', `${(12 * k).toFixed(1)}px`);
  boardEl.innerHTML = `<svg width="${((v.width + 24) * k).toFixed(1)}" height="${((v.height + 24) * k).toFixed(1)}" viewBox="0 0 ${v.width} ${v.height}" xmlns="http://www.w3.org/2000/svg"><g class="board-content">${lines}${v.nodes.map(nodeMarkup).join('')}${overLines}</g><g class="fx-layer" pointer-events="none"></g></svg>`;
  const fxLayer = boardEl.querySelector<SVGGElement>('.fx-layer')!;
  runFx(planFx(pv, v), fxLayer);

  // 将死 / 困毙 / 夺得敌方玉：输方的王炸成碎片，碎片永久留在棋盘上。
  const target = royalTargetOf(game.id, state, v);
  if (!target) { lastShatterKey = ''; return; }
  hideFallenRoyal(target);
  const plan = makeShatterPlan(target.sprite, target.x, target.y, target.r, target.key);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = reviewIndex < 0 && !reduce && lastShatterKey !== target.key;
  lastShatterKey = target.key;
  drawShatter(fxLayer, plan, play);
}

function renderHand() {
  const items = game.hand?.(state) ?? [];
  if (!items.length) { handEl.innerHTML = ''; return; }
  const groups = [0, 1].filter(p => items.some(i => i.owner === p));
  handEl.innerHTML = groups.map(p => `
    <div class="hand-box">
      <h4>${p === 0 ? '先手' : '后手'} · 持将</h4>
      <div class="hand-items">${items.filter(i => i.owner === p).map(i =>
        `<button class="hand-piece${state.data?.dropKind === i.kind.split('#')[0] && state.turn === p ? ' active' : ''}" data-kind="${esc(i.kind)}" title="${esc(i.label)}"${i.sprite ? ` data-sprite="${esc(i.sprite)}"` : ''}>${i.sprite ? `<img src="${esc(i.sprite)}" alt="${esc(i.label)}">` : esc(i.label)}</button>`
      ).join('')}</div>
    </div>`).join('');
  handEl.querySelectorAll<HTMLButtonElement>('.hand-piece').forEach(el => {
    el.addEventListener('click', () => {
      if (!playerTurn()) { toast('等 AI 走完再操作'); return; }
      apply(() => game.clickHand!(state, el.dataset.kind!));
    });
  });
}

function renderActions() {
  // 牌类牌桌内部已自带出牌/开牌按钮，不再在底部重复渲染一排按钮
  if (game.cardGame) { actionsEl.innerHTML = ''; actionsEl.hidden = true; return; }
  actionsEl.hidden = false;
  const list = game.actions?.(state) ?? [];
  actionsEl.hidden = list.length === 0;
  actionsEl.innerHTML = list.map(a => `<button class="btn${a.id.startsWith('end') || a.id === 'redeploy' ? ' primary' : ''}" data-action="${esc(a.id)}">${esc(trDynamic(a.label))}</button>`).join('');
  actionsEl.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(el => {
    el.addEventListener('click', () => {
      if (!playerTurn()) { toast('等 AI 走完再操作'); return; }
      apply(() => game.action!(state, el.dataset.action!));
    });
  });
}

/* ---------------- 棋谱 / 复盘 ---------------- */
const recordPanelEl = $('record-panel');
const recordListEl = $('record-list');

/** 每局开始时初始化棋谱（第 0 手为开局）。 */
function resetRecord() {
  record = [{ no: 0, turn: state.turn, notation: trDynamic('开局'), state: structuredClone(state) }];
  reviewIndex = -1;
  document.body.classList.remove('reviewing');
  renderRecord();
}

/** 在状态真正变化后调用：记一手（须传入走子前的状态）。 */
function recordMove(prev: GameState, prevTurn: 0 | 1) {
  if (!isRealMove(prev, state)) return;
  record.push({
    no: state.moves,
    turn: prevTurn,
    notation: moveNotation(game, prev, state),
    state: structuredClone(state),
  });
  // 复盘时若刚好又落子（一般不会），跳到最新
  if (reviewIndex >= 0 && reviewIndex === record.length - 2) reviewIndex = record.length - 1;
  renderRecord();
}

/** 悔棋后按 history 长度截断棋谱（record 项数恒为 history 长度 + 1）。 */
function trimRecord() {
  const keep = history.length + 1;
  if (record.length > keep) record.length = keep;
  reviewIndex = -1;
  document.body.classList.remove('reviewing');
  $('rv-exit').hidden = true;
  $('record-hint').classList.remove('reviewing');
  $('record-hint').textContent = '点棋谱任一步即可复盘当时的局面';
  renderRecord();
}

function renderRecord() {
  $('record-count').textContent = record.length > 1 ? `共 ${record.length - 1} 手` : '尚未落子';
  if (record.length <= 1) {
    recordListEl.innerHTML = '<div class="record-empty">还没有棋谱，落子后会自动记录</div>';
    return;
  }
  recordListEl.innerHTML = record.map((m, i) =>
    `<li><button class="record-item${i === reviewIndex ? ' active' : ''}" data-review="${i}">`
    + `<span class="no">${m.no === 0 ? '始' : m.no + '.'}</span>`
    + `<span class="txt">${esc(m.notation)}</span></button></li>`
  ).join('');
  recordListEl.querySelectorAll<HTMLButtonElement>('[data-review]').forEach(el => {
    el.addEventListener('click', () => enterReview(Number(el.dataset.review)));
  });
}

/** 进入/切换复盘：把局面切到历史快照，禁用落子与 AI。 */
function enterReview(index: number) {
  if (!record.length) return;
  const i = Math.max(0, Math.min(record.length - 1, index));
  if (reviewIndex < 0) { cancelAi(); cancelDdAi(); }
  reviewIndex = i;
  document.body.classList.add('reviewing');
  $('rv-exit').hidden = false;
  const hint = $('record-hint');
  hint.classList.add('reviewing');
  hint.textContent = `正在复盘第 ${i} / ${record.length - 1} 手 · 当前局面不可落子`;
  // 逐帧重绘历史局面（不触发动画）
  state = structuredClone(record[i].state);
  render();
  renderRecord();
}

/** 退出复盘，回到实时对弈的最新局面。 */
function exitReview() {
  if (reviewIndex < 0) return;
  reviewIndex = -1;
  document.body.classList.remove('reviewing');
  $('rv-exit').hidden = true;
  const hint = $('record-hint');
  hint.classList.remove('reviewing');
  hint.textContent = '点棋谱任一步即可复盘当时的局面';
  state = structuredClone(record[record.length - 1].state);
  render();
  renderRecord();
  maybeAi();
}

function render(prev?: ReturnType<Game['view']>) {
  // 牌桌 DOM 在本函数末尾才重建，等同步代码跑完再刷新角标状态
  queueMicrotask(syncImmersiveControls);
  const isCard = !!game.cardGame;
  // 棋盘尺寸固定，宽屏时把舞台居中收窄，避免右侧一大片空白；牌类要铺满，不参与
  layoutEl.classList.toggle('board-game', !isCard);
  $('ai-bar').style.display = (game.solo || isCard) ? 'none' : '';
  const info = gameText(game.id);
  $('game-title').textContent = info.name || game.name;
  $('game-desc').textContent = info.desc || game.desc;
  $('status').textContent = trDynamic(reviewIndex >= 0
    ? `复盘 · ${state.message}` : state.message);
  if (!isCard) $('move-count').textContent = t('stage.move', { n: state.moves })
    + (reviewIndex >= 0 ? (getLocale() === 'zh' ? '（复盘）' : getLocale() === 'ja' ? '（レビュー）' : ' (review)') : '');
  if (!isCard) {
    $('turn-dot').style.background = state.turn === 0 ? '#33383f' : '#e2e6ec';
    $('turn-dot').style.border = state.turn === 0 ? 'none' : '1px solid #9aa3b1';
  }
  $('btn-undo').setAttribute('disabled', String(history.length === 0));
  const rules = (info.rules && info.rules.length === game.rules.length ? info.rules : game.rules);
  $('rules-list').innerHTML = rules.map(r => `<li>${esc(r)}</li>`).join('');
  renderPersona();
  // 每次进入/重开清空上一款残留台词；棋类只在战术事件时开口
  if (!aiThinking && !suppressGreeting) {
    if (isBoardGame()) quietAi(); else say('idle');
  }
  suppressGreeting = false;
  if (isCard) { renderCard(); ddScheduleAi(); return; }
  boardAreaEl.hidden = false;
  cardTableEl.hidden = true;
  renderBoard(prev);
  renderHand();
  renderActions();
}

function apply(fn: () => GameState) {
  if (reviewIndex >= 0) { toast('复盘模式下不可落子，请先「退出复盘」'); return; }
  if (state.status !== 'playing') { toast('本局已结束，点「重新开始」再来一局'); return; }
  const prev = game.view(state);
  const prevTurn = state.turn;
  const before = state;
  const next = fn();
  if (next === state || (next.message === state.message && next.moves === state.moves && next.data === state.data)) return;
  history.push(structuredClone(before));
  state = next;
  recordMove(before, prevTurn);
  render(prev);
  if (state.status !== 'playing') {
    // 单人游戏（扫雷/数独/华容道）终局由角色报喜/报忧；棋类报将杀/被将杀或胜负
    if (isBoardGame()) {
      const d = detectBoardTalk(game.id, before, state, prevTurn, aiSide);
      if (d) sayBoardEvent(d.event, d.target);
      else {
        const playerWon = state.status === (aiSide === 0 ? 'win1' : 'win0');
        say(playerWon ? 'win' : 'lose');
      }
    } else if (game.solo) say(state.status === 'win0' ? 'win' : 'lose');
    toast(state.message);
  } else if (game.solo) {
    say('moved');
  } else {
    // 玩家刚落子：若 AI 启用且轮到 AI，AI 被动事件由这里播报（被吃/被将/被捉双/被牵制），随后 AI 思考
    if (isBoardGame() && aiEnabled) {
      const d = detectBoardTalk(game.id, before, state, prevTurn, aiSide);
      if (d) sayBoardEvent(d.event, d.target);
      else quietAi();
    }
    maybeAi();
  }
}

/* ---------------- 拖拽移动 ---------------- */

interface DragState {
  pointerId: number;
  id: string;                  // 棋盘节点 id，持将打入时为空
  handKind?: string;
  sprite: string;
  startX: number;
  startY: number;
  active: boolean;
  ghost: HTMLElement;
  source: Element;
  targets: Set<string>;
  preview: GameState;          // 已选中/已拿起的状态，用于生成合法落点
}

function legalTargets(s: GameState) {
  return new Set(game.view(s).nodes.filter(n => n.active === 'target').map(n => n.id));
}

function markDropTargets(ids: Set<string>, on: boolean) {
  boardEl.querySelectorAll<SVGGElement>('.node').forEach(el => {
    el.classList.toggle('drop-target', on && ids.has(el.dataset.id ?? ''));
  });
}

function beginDrag(d: DragState) {
  d.active = true;
  const rect = d.source.getBoundingClientRect();
  const size = Math.max(28, Math.min(56, rect.width || rect.height || 40));
  d.ghost.style.width = `${size}px`;
  d.ghost.style.height = `${size}px`;
  d.ghost.innerHTML = `<img src="${esc(d.sprite)}" alt="">`;
  document.body.appendChild(d.ghost);
  document.body.classList.add('dragging-piece');
  d.source.classList.add('drag-source');
  markDropTargets(d.targets, true);
}

function moveGhost(d: DragState, x: number, y: number) {
  d.ghost.style.left = `${x}px`;
  d.ghost.style.top = `${y}px`;
}

function endDragVisual(d: DragState) {
  d.ghost.remove();
  document.body.classList.remove('dragging-piece');
  d.source.classList.remove('drag-source');
  markDropTargets(d.targets, false);
}

function makeGhost(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'drag-ghost';
  return el;
}

function startPointer(e: PointerEvent, id: string, handKind?: string) {
  if (e.button !== 0 || state.status !== 'playing' || drag || !playerTurn()) return;
  let preview: GameState;
  if (handKind) {
    const base = handKind.split('#')[0];
    preview = state.data?.dropKind === base ? state : game.clickHand!(state, handKind);
  } else {
    preview = state.data?.selected === id ? state : game.click(state, id);
  }
  if (preview === state && !(state.data?.selected === id || state.data?.dropKind === handKind?.split('#')[0])) return;
  const targets = legalTargets(preview);
  if (!targets.size) return;   // 该棋子当前不能移动（如五子棋已落子、围棋）
  const sprite = handKind
    ? (handEl.querySelector<HTMLElement>(`[data-kind="${CSS.escape(handKind)}"]`)?.dataset.sprite ?? '')
    : (boardEl.querySelector<SVGGElement>(`.node[data-id="${CSS.escape(id)}"].piece`)?.querySelector('image')?.getAttribute('href') ?? '');
  const source = handKind
    ? handEl.querySelector<HTMLElement>(`[data-kind="${CSS.escape(handKind)}"]`)!
    : boardEl.querySelector<SVGGElement>(`.node[data-id="${CSS.escape(id)}"].piece`)!;
  drag = {
    pointerId: e.pointerId, id, handKind, sprite,
    startX: e.clientX, startY: e.clientY, active: false,
    ghost: makeGhost(), source, targets, preview,
  };
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
}

function onPointerMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  if (!drag.active && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) beginDrag(drag);
  if (drag.active) moveGhost(drag, e.clientX, e.clientY);
}

function onPointerUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const d = drag;
  drag = null;
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  window.removeEventListener('pointercancel', onPointerCancel);
  if (!d.active) return;   // 没有真正拖动，交给 click 处理
  endDragVisual(d);
  suppressClick = true;
  window.setTimeout(() => { suppressClick = false; }, 0);
  const targetEl = document.elementFromPoint(e.clientX, e.clientY)?.closest<SVGGElement>('.node');
  const targetId = targetEl?.dataset.id;
  if (!targetId) return;
  if (!d.targets.has(targetId)) {
    if (targetId !== d.id) toast('这里不能落子');
    return;
  }
  apply(() => game.click(d.preview, targetId));
}

function onPointerCancel() {
  if (!drag) return;
  endDragVisual(drag);
  drag = null;
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  window.removeEventListener('pointercancel', onPointerCancel);
}

boardEl.addEventListener('pointerdown', e => {
  const el = (e.target as Element).closest<SVGGElement>('.node.piece');
  if (!el?.classList.contains('clickable') || !el.dataset.id) return;
  startPointer(e, el.dataset.id);
});
handEl.addEventListener('pointerdown', e => {
  const el = (e.target as Element).closest<HTMLElement>('.hand-piece');
  if (!el?.dataset.kind || !el.dataset.sprite) return;
  startPointer(e, '', el.dataset.kind);
});
boardEl.addEventListener('click', e => {
  if (suppressClick || !playerTurn()) return;
  const el = (e.target as Element).closest<SVGGElement>('.node.clickable');
  if (el?.dataset.id) apply(() => game.click(state, el.dataset.id!));
});

/* ---------------- 沉浸全屏模式（F11 / Alt+Enter） ---------------- */
let immersive = false;
let lastImmersiveKey = 0;
const immersiveUi = $('immersive-ui');
const imMenu = $('im-menu-left');

/** 主页也算全屏场景：四角只留退出键，游戏工具由 home-fscreen 样式收起。 */
function atHome(): boolean {
  return (document.getElementById('home-page') as HTMLElement).hidden === false;
}

/** 棋盘用的是 viewBox 坐标：只放大 SVG 宽高，棋子、落点、动画坐标全部不用改。 */
function boardZoom(v: { width: number; height: number }): number {
  if (!immersive) return 1;
  const availW = Math.max(320, window.innerWidth - 220);   // 左右给角标留位置
  const availH = Math.max(240, window.innerHeight - 170);  // 上下给角标留位置
  return Math.max(1, Math.min(2.4, availW / (v.width + 24), availH / (v.height + 24)));
}

/** 右下角牌类图标跟着牌桌内真实按钮的可用状态走（CD / 阶段限制不重复实现）。 */
function syncImmersiveControls() {
  if (!immersive) return;
  document.body.classList.toggle('card-mode', !atHome() && !!game.cardGame);
  const magic = document.querySelector<HTMLButtonElement>('.dd-magic');
  const redeal = document.querySelector<HTMLButtonElement>('[data-action="re-deal"]');
  const suit = document.querySelector<HTMLInputElement>('#dd-suit-mode');
  const imMagic = $('im-magic') as HTMLButtonElement;
  const imRedeal = $('im-redeal') as HTMLButtonElement;
  imMagic.disabled = !magic || magic.disabled;
  imMagic.title = magic?.title ?? t('im.magic');
  imRedeal.disabled = !redeal || redeal.disabled;
  $('im-suit').classList.toggle('on', !!suit?.checked);
  $('im-voice').classList.toggle('on', isVoiceEnabled());
  // 人机对弈入口只在支持 AI 的对弈棋类出现（solo / 牌类没有该设置）
  const aiItem = document.getElementById('im-ai-item');
  if (aiItem) aiItem.hidden = atHome() || !!game.solo || !!game.cardGame || $('ai-bar').style.display === 'none';
  syncViewControls();
}

function closeImmersivePanels() {
  imMenu.hidden = true;
  document.body.classList.remove('im-ai-open');
  $('rules-panel').style.display = 'none';
  $('record-panel').hidden = true;
  $('theme-panel').hidden = true;
  const up = document.getElementById('update-panel');
  if (up) up.hidden = true;
}

function setImmersive(on: boolean, quiet = false) {
  if (on === immersive) return;
  immersive = on;
  const home = atHome();
  document.body.classList.toggle('immersive', on);
  document.body.classList.toggle('home-fscreen', on && home);
  document.body.classList.toggle('card-mode', on && !home && !!game.cardGame);
  immersiveUi.hidden = !on;
  closeImmersivePanels();
  if (!on) $('rules-panel').style.display = '';   // 回到普通模式，规则速查恢复常驻
  // Electron 下同步切整窗全屏；浏览器/真机验证环境没这个 API 时，界面切换照常生效
  (window as any).desktop?.setFullScreen?.(on)?.catch?.(() => {});
  // 主页没有棋盘可重绘，只同步角标；牌类的牌桌是纯 CSS 自适应，不必重绘
  // （重绘会把刚铺到真实牌桌上的发牌 / 洗牌场景层冲掉，所以这里只同步角标与 card-mode）
  if (home || game.cardGame) syncImmersiveControls(); else render();
  // 3D 角色层按视口坐标定位，切沉浸态后重算位置与可见性
  requestAnimationFrame(() => {
    if (!cardTableEl.hidden) sync3dFigures(cardTableEl);
    renderPersona();
  });
  if (on && !quiet) toast(t('upd.fullscreenHint'));
}

function toggleImmersive() {
  const now = performance.now();
  if (now - lastImmersiveKey < 150) return;   // Electron IPC 与 DOM keydown 可能各来一次
  lastImmersiveKey = now;
  setImmersive(!immersive);
}

/** Esc 先收起浮层，再退出全屏；主进程 IPC 与浏览器 keydown 共用。 */
function handleEscape() {
  const up = document.getElementById('update-panel');
  if (up && !(up as HTMLElement).hidden) { closeUpdatePanel(); return; }
  if (!immersive) return;
  if (!imMenu.hidden || $('rules-panel').style.display !== 'none'
      || !$('record-panel').hidden || !$('theme-panel').hidden) closeImmersivePanels();
  else setImmersive(false);
}

const desktopApi = (window as any).desktop;
if (desktopApi) document.body.classList.add('has-desktop');
if (desktopApi?.onImmersiveKey) desktopApi.onImmersiveKey(toggleImmersive);
if (desktopApi?.onEscapeKey) desktopApi.onEscapeKey(handleEscape);
window.addEventListener('keydown', e => {
  if (e.key === 'F11' || (e.altKey && (e.key === 'Enter' || e.key === 'NumpadEnter'))) {
    e.preventDefault(); toggleImmersive(); return;
  }
  if (e.key === 'Escape') handleEscape();
});
// 棋盘是按窗口尺寸算放大倍率的，牌类用 CSS 变量自适应，不必重绘
window.addEventListener('resize', () => {
  if (immersive && !game.cardGame) render();
  requestAnimationFrame(() => {
    if (!cardTableEl.hidden) sync3dFigures(cardTableEl);
    renderPersona();
  });
});

$('btn-fullscreen').addEventListener('click', () => setImmersive(true));
$('im-exit').addEventListener('click', () => setImmersive(false));
$('im-minimize').addEventListener('click', () => { void desktopApi?.minimizeWindow?.(); });
$('im-close').addEventListener('click', () => { void desktopApi?.closeWindow?.(); });
$('im-home').addEventListener('click', showHome);
$('im-toggle-left').addEventListener('click', () => { imMenu.hidden = !imMenu.hidden; });
imMenu.querySelectorAll<HTMLButtonElement>('[data-im]').forEach(b => {
  b.addEventListener('click', () => {
    switch (b.dataset.im) {
      case 'rules': $('record-panel').hidden = true; $('btn-help').click(); break;
      case 'record': $('rules-panel').style.display = 'none'; $('btn-record').click(); break;
      case 'theme': $('btn-theme').click(); break;
      case 'update': openUpdatePanel(true); break;
      case 'voice': $('btn-voice').click(); syncImmersiveControls(); break;
      case 'lang': setLocale(nextLocale()); break;
      case 'ai': document.body.classList.toggle('im-ai-open'); break;
      case 'side': {
        if (!aiEnabledEl.checked) {
          aiEnabledEl.checked = true;
          aiEnabledEl.dispatchEvent(new Event('change'));
        }
        aiSideEl.value = aiSide === 0 ? '1' : '0';
        aiSideEl.dispatchEvent(new Event('change'));
        break;
      }
      case 'flip': flipOverride = !isBoardFlipped(); render(); break;
      case 'view': cycleViewMode(); break;
      case 'restart': $('btn-restart').click(); break;
      case 'undo': $('btn-undo').click(); break;
    }
    imMenu.hidden = true;
  });
});
$('im-magic').addEventListener('click', () => {
  const b = document.querySelector<HTMLButtonElement>('.dd-magic');
  if (!b || b.disabled) { toast(b?.title || '现在不能用'); return; }
  b.click();
});
$('im-redeal').addEventListener('click', () => {
  const b = document.querySelector<HTMLButtonElement>('[data-action="re-deal"]');
  if (b && !b.disabled) b.click();
});
$('im-suit').addEventListener('click', () => {
  const b = document.querySelector<HTMLInputElement>('#dd-suit-mode');
  if (b) { b.checked = !b.checked; b.dispatchEvent(new Event('change', { bubbles: true })); }
});
$('im-theme').addEventListener('click', () => $('btn-theme').click());
$('im-voice').addEventListener('click', () => { $('btn-voice').click(); syncImmersiveControls(); });

/* ---------------- 主页 / 游戏大厅 ---------------- */
const HOME_GROUPS: { nameKey: string; hintKey: string; ids: string[] }[] = [
  { nameKey: 'home.groupsBoard', hintKey: 'home.groupsBoardHint', ids: ['xiangqi', 'chess', 'shogi', 'gomoku', 'weiqi', 'checkers', 'animal', 'flight', 'reversi', 'connect4', 'connect6', 'junqi'] },
  { nameKey: 'home.groupsCard', hintKey: 'home.groupsCardHint', ids: ['doudizhu', 'uno', 'guandan', 'tavern'] },
  { nameKey: 'home.groupsSolo', hintKey: 'home.groupsSoloHint', ids: ['minesweeper', 'sudoku', 'klotski'] },
];
const HOME_SETTINGS: { icon: string; nameKey: string; descKey: string; target: string }[] = [
  { icon: '主', nameKey: 'home.settingTheme', descKey: 'home.settingThemeDesc', target: 'btn-theme' },
  { icon: '声', nameKey: 'home.settingVoice', descKey: 'home.settingVoiceDesc', target: 'btn-voice' },
  { icon: '语', nameKey: 'home.settingLang', descKey: 'home.settingLangDesc', target: 'btn-lang' },
  { icon: '更', nameKey: 'settings.update', descKey: 'settings.updateDesc', target: 'btn-update' },
  { icon: 'git', nameKey: 'home.settingGithub', descKey: 'home.settingGithubDesc', target: 'btn-github' },
];
const homeEl = $('home-page');
const layoutEl = $('layout');
const homeBtn = $('btn-home');

/** replaceState 不触发 hashchange，避免「点卡片 → 改 hash → 又重开一局」的循环。 */
function setHash(id: string) {
  try { window.history.replaceState(null, '', `#${id}`); } catch { /* file:// 下不可用时忽略 */ }
}

function buildHome() {
  $('home-count').textContent = String(games.length);
  $('home-groups').innerHTML = HOME_GROUPS.map(grp => {
    const list = grp.ids.map(id => games.find(g => g.id === id)).filter((g): g is Game => !!g);
    return `<section class="home-group">
      <div class="home-group-head"><h3>${esc(t(grp.nameKey))}</h3><span>${esc(t(grp.hintKey))} · ${list.length} ${esc(t('app.games'))}</span></div>
      <div class="home-grid">${list.map(g => {
        const info = gameText(g.id);
        return `
        <button class="home-card" data-game="${esc(g.id)}">
          <span class="home-card-icon">${esc(g.icon)}</span>
          <span class="home-card-name">${esc(info.name || g.name)}</span>
          <span class="home-card-desc">${esc(info.desc || g.desc)}</span>
          <span class="home-card-go">${esc(t('home.start'))}</span>
        </button>`;
      }).join('')}</div>
    </section>`;
  }).join('') + `<section class="home-group">
      <div class="home-group-head"><h3>${esc(t('settings.title'))}</h3><span>${esc(t('home.settingsHint'))} · ${HOME_SETTINGS.length}</span></div>
      <div class="home-grid">${HOME_SETTINGS.map(s => `
        <button class="home-card" data-setting="${esc(s.target)}">
          <span class="home-card-icon">${esc(s.icon)}</span>
          <span class="home-card-name">${esc(t(s.nameKey))}</span>
          <span class="home-card-desc">${esc(t(s.descKey))}</span>
          <span class="home-card-go">${esc(t('home.open'))}</span>
        </button>`).join('')}</div>
    </section>`;
  homeEl.querySelectorAll<HTMLButtonElement>('[data-game]').forEach(b => {
    b.addEventListener('click', () => {
      const g = games.find(x => x.id === b.dataset.game);
      if (g) openGame(g);
    });
  });
  homeEl.querySelectorAll<HTMLButtonElement>('[data-setting]').forEach(b => {
    b.addEventListener('click', () => document.getElementById(b.dataset.setting!)?.click());
  });
}

  function openGame(g: Game) {
  cancelAi();
  cancelDdAi();
  if (!g.cardGame) clear3dFigures();
  flipOverride = null;
  game = g;
  state = game.init();
  history = [];
  resetRecord();
  resetAiContext();
  homeEl.hidden = true;
  layoutEl.hidden = false;
  document.body.classList.remove('home-fscreen');
  // 侧边栏已移除，顶栏「← 主页」是唯一的换棋种入口，进游戏后高亮它
  homeBtn.classList.add('primary');
  homeBtn.textContent = `← ${t('top.home')}`;
  $('btn-help').hidden = false;
  setHash(g.id);
  render();
  maybeAi();
}

function showHome() {
  // 回主页前停掉后台 AI / 牌类定时器，免得回来时局面已经被偷偷改过
  cancelAi();
  cancelDdAi();
  clearComboFx();
  clear3dFigures();
  homeEl.hidden = false;
  layoutEl.hidden = true;
  homeBtn.classList.remove('primary');
  homeBtn.textContent = t('top.home');
  // 规则速查是游戏内面板，主页没有对应棋种，先收起来
  $('btn-help').hidden = true;
  closeImmersivePanels();
  if (!immersive) $('rules-panel').style.display = '';
  // 全屏是默认状态：回大厅不退出，只把游戏专属角标换成主页的极简退出键
  document.body.classList.toggle('home-fscreen', immersive);
  document.body.classList.remove('card-mode');
  syncImmersiveControls();
  setHash('home');
}

$('btn-restart').addEventListener('click', () => {
  state = game.init(); history = [];
  resetRecord();
  resetAiContext();
  render(); toast('已重新开始');
});
$('btn-undo').addEventListener('click', () => {
  if (game.cardGame) {
    // 牌类悔棋：退回到玩家自己的回合
    cancelDdAi();
    let popped = false;
    while (history.length) {
      const prev = history.pop()!;
      popped = true;
      state = prev;
      const d = cardData(state);
      if (d.current === 0 || state.status !== 'playing') break;
    }
    if (popped) { trimRecord(); render(); toast('已悔棋'); }
    else toast('没有可悔的棋');
    return;
  }
  // AI 对弈时一次悔棋回退到玩家上一手之前（玩家 + AI 各一步）
  const steps = aiEnabled && aiSide === 1 && history.length >= 2 ? 2 : 1;
  for (let i = 0; i < steps; i++) {
    const prev = history.pop();
    if (prev) state = prev;
  }
  cancelAi();
  trimRecord();
  render();
  setAiHint(aiEnabled ? '已悔棋，轮到你走棋' : '选择难度后即可与电脑对弈');
  maybeAi();
});
$('btn-help').addEventListener('click', () => {
  const p = $('rules-panel');
  p.style.display = p.style.display === 'none' ? '' : 'none';
});

/* ---------------- 棋谱 / 复盘控件 ---------------- */
$('btn-record').addEventListener('click', () => {
  const p = recordPanelEl;
  p.hidden = !p.hidden;
  if (!p.hidden) renderRecord();
});
$('rv-first').addEventListener('click', () => enterReview(0));
$('rv-prev').addEventListener('click', () => enterReview((reviewIndex < 0 ? record.length - 1 : reviewIndex) - 1));
$('rv-next').addEventListener('click', () => enterReview((reviewIndex < 0 ? record.length - 1 : reviewIndex) + 1));
$('rv-last').addEventListener('click', () => enterReview(record.length - 1));
$('rv-exit').addEventListener('click', exitReview);

/* ---------------- AI 控件事件 ---------------- */
aiLevelEl.innerHTML = AI_LEVELS.map(l => `<option value="${l.id}">${l.name}</option>`).join('');
aiLevelEl.value = aiLevel;
const aiControlHint = () => {
  const base = `难度：${levelName()} · AI 执${aiSide === 0 ? '先' : '后'}手`;
  return isBoardGame() ? base : (personaQuote('idle') || base);
};
const syncAiControls = () => {
  aiLevelEl.disabled = !aiEnabled;
  aiSideEl.disabled = !aiEnabled;
  renderPersona();
  if (!aiEnabled) setAiHint('选择难度后即可与电脑对弈');
};
aiEnabledEl.addEventListener('change', () => {
  aiEnabled = aiEnabledEl.checked;
  setAiHint(aiEnabled ? aiControlHint() : '选择难度后即可与电脑对弈');
  syncAiControls();
  if (aiEnabled) {
    // 开启时若轮到 AI（例如 AI 执先手），立刻开走
    if (state.moves === 0 && aiSide === 0) { state = game.init(); history = []; resetRecord(); render(); }
    else render();
    maybeAi();
  } else { cancelAi(); render(); }
});
aiLevelEl.addEventListener('change', () => {
  aiLevel = aiLevelEl.value as AiLevel;
  setAiHint(aiControlHint(), aiThinking);
  if (aiEnabled && state.turn === aiSide && state.status === 'playing') { state = game.init(); history = []; resetRecord(); render(); maybeAi(); }
});
aiSideEl.addEventListener('change', () => {
  aiSide = Number(aiSideEl.value) as 0 | 1;
  flipOverride = null;
  setAiHint(aiControlHint(), aiThinking);
  if (aiEnabled) { state = game.init(); history = []; resetRecord(); render(); maybeAi(); }
  else { render(); syncImmersiveControls(); }
});
$('btn-flip-board').addEventListener('click', () => {
  flipOverride = !isBoardFlipped();
  render();
});
$('btn-view-mode').addEventListener('click', cycleViewMode);
applyViewMode();
syncViewControls();
syncAiControls();

/* ---------------- AI 配音 ---------------- */
const voiceBtn = $('btn-voice') as HTMLButtonElement;
function syncVoiceBtn() {
  if (!voiceSupported()) {
    voiceBtn.disabled = true;
    voiceBtn.textContent = t('top.voice') + ' ×';
    return;
  }
  const on = isVoiceEnabled();
  voiceBtn.textContent = t(on ? 'top.voiceOn' : 'top.voiceOff');
  voiceBtn.classList.toggle('voice-on', on);
  voiceBtn.setAttribute('aria-pressed', String(on));
}
voiceBtn.addEventListener('click', () => {
  if (!voiceSupported()) return;
  const on = setVoiceEnabled(!isVoiceEnabled());
  syncVoiceBtn();
  if (on) {
    const p = personaOf(game.id);
    const line = p?.quote('idle', state, levelName(), aiSide) || 'AI 配音已开启';
    speakLine(line, game.id);
    toast('AI 配音已开启');
  } else toast('AI 配音已关闭');
});
syncVoiceBtn();

/* ---------------- 自定义主题 ---------------- */
const themePanelEl = $('theme-panel');
const themeSuitEl = $('theme-suit') as HTMLSelectElement;
const themeFaceEl = $('theme-face') as HTMLSelectElement;
const themeBackEl = $('theme-back') as HTMLSelectElement;
const themeFeltEl = $('theme-felt') as HTMLSelectElement;
themeSuitEl.innerHTML = SUIT_OPTIONS.map(o => `<option value="${o.id}">${o.name}</option>`).join('');
themeFaceEl.innerHTML = FACE_OPTIONS.map(o => `<option value="${o.id}">${o.name}</option>`).join('');
themeBackEl.innerHTML = BACK_OPTIONS.map(o => `<option value="${o.id}">${o.name}</option>`).join('');
themeFeltEl.innerHTML = FELT_OPTIONS.map(o => `<option value="${o.id}">${o.name}</option>`).join('');
function renderThemePanel() {
  const t = getTheme();
  themeSuitEl.value = t.suit;
  themeFaceEl.value = t.face;
  themeBackEl.value = t.back;
  themeFeltEl.value = t.felt;
  // 预览用 Q♥：同时能看到花色配色与 J/Q/K 牌面样式的差异。
  $('theme-preview-face').innerHTML = pokerFace({ rank: 12, suit: 1 });
  $('theme-preview-back').innerHTML = `<div class="dd-card back"><img src="${backImage()}" alt="牌背"></div>`;
}
$('btn-theme').addEventListener('click', () => {
  themePanelEl.hidden = !themePanelEl.hidden;
  if (!themePanelEl.hidden) renderThemePanel();
});
$('theme-close').addEventListener('click', () => { themePanelEl.hidden = true; });
themeSuitEl.addEventListener('change', () => {
  setTheme({ suit: themeSuitEl.value as SuitStyle });
  renderThemePanel(); render(); toast('花色样式已切换');
});
themeFaceEl.addEventListener('change', () => {
  setTheme({ face: themeFaceEl.value as FaceStyle });
  renderThemePanel(); render(); toast('牌面样式已切换');
});
themeBackEl.addEventListener('change', () => {
  setTheme({ back: themeBackEl.value as BackStyle });
  renderThemePanel(); render(); toast('牌背已切换');
});
themeFeltEl.addEventListener('change', () => {
  setTheme({ felt: themeFeltEl.value as FeltStyle });
  renderThemePanel(); toast('桌面配色已切换');
});

/* ---------------- 软件更新 ---------------- */
interface UpdateBridge {
  getState: () => Promise<UpdateState>;
  check: () => Promise<UpdateState>;
  download: () => Promise<UpdateState>;
  install: () => Promise<UpdateState>;
  setConfig: (patch: Partial<UpdateConfig>) => Promise<UpdateState>;
  onState: (cb: (s: UpdateState) => void) => void;
}
const updateBridge: UpdateBridge | undefined = (window as any).desktop?.update;
const updPanel = $('update-panel');
const updStatusEl = $('update-status');
const updProgressEl = $('update-progress');
const updBarEl = $('update-bar');
const updNotesEl = $('update-notes');
const updCheckBtn = $('update-check-btn') as HTMLButtonElement;
const updDownloadBtn = $('update-download-btn') as HTMLButtonElement;
const updInstallBtn = $('update-install-btn') as HTMLButtonElement;
const updFeedReadonly = $('update-feed-readonly');
const updFeedHint = $('update-feed-hint');
const updAutoCheck = $('update-auto-check') as HTMLInputElement;
const updAutoDownload = $('update-auto-download') as HTMLInputElement;
const updBtn = $('btn-update') as HTMLButtonElement;
const updBtnText = $('btn-update-text');
const updBtnDot = $('btn-update-dot');
const imUpdateBtn = $('im-update') as HTMLButtonElement;
const imUpdateDot = $('im-update-dot');
const updPill = $('update-pill') as HTMLButtonElement;
const updPillText = $('update-pill-text');
const updPillBarWrap = $('update-pill-bar-wrap');
const updPillBar = $('update-pill-bar-fill');
const updFoot = $('update-foot');
let updState: UpdateState | null = null;

function fmtBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 MB';
  if (n >= 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${Math.round(n)} B`;
}
function updModeLabel(mode: UpdateState['mode']): string {
  const loc = getLocale();
  return mode === 'installed' ? (loc === 'zh' ? '安装版' : loc === 'ja' ? 'インストール版' : 'Installer')
    : mode === 'portable' ? (loc === 'zh' ? '便携版' : loc === 'ja' ? 'ポータブル版' : 'Portable')
    : (loc === 'zh' ? '开发模式' : loc === 'ja' ? '開発モード' : 'Dev');
}
function updPhaseText(s: UpdateState): string {
  const ver = s.latest?.version ?? '';
  const loc = getLocale();
  const L = (zh: string, en: string, ja: string) => loc === 'zh' ? zh : loc === 'ja' ? ja : en;
  switch (s.phase) {
    case 'disabled': return s.message || L('开发模式不检查更新', 'Updates disabled in dev mode', '開発モードでは更新を確認しません');
    case 'idle': return t('upd.idle');
    case 'checking': return L('正在检查更新…', 'Checking for updates…', '更新を確認中…');
    case 'latest': return L(`已是最新版本 v${s.current}`, `Up to date (v${s.current})`, `最新版です v${s.current}`);
    case 'available': {
      const size = s.latest?.size ? `（${fmtBytes(s.latest.size)}）` : '';
      return L(`发现新版本 v${ver}${size}`, `New version v${ver}${size}`, `新バージョン v${ver}${size}`);
    }
    case 'downloading': {
      const p = s.progress;
      if (!p) return L(`正在下载 v${ver}…`, `Downloading v${ver}…`, `v${ver} をダウンロード中…`);
      const pct = p.percent > 0 ? `${p.percent}%` : '';
      const amt = p.total > 0 ? `${fmtBytes(p.received)} / ${fmtBytes(p.total)}` : fmtBytes(p.received);
      return L(`正在下载 v${ver}… ${pct} ${amt}`, `Downloading v${ver}… ${pct} ${amt}`, `v${ver} をダウンロード中… ${pct} ${amt}`).replace(/\s+/g, ' ').trim();
    }
    case 'downloaded': return L(`新版本 v${ver} 已下载并通过校验，重启即可完成更新`, `v${ver} downloaded and verified; restart to install`, `v${ver} を検証済み。再起動でインストールします`);
    case 'installing': return s.message || L('正在安装更新，程序会自动重启…', 'Installing update…', '更新をインストール中…');
    case 'error': return s.message || L('更新失败', 'Update failed', '更新に失敗しました');
    default: return s.message || '';
  }
}
function renderUpdatePanel(): void {
  const s = updState;
  if (!s) {
    $('update-current').textContent = '';
    updStatusEl.textContent = updateBridge ? (getLocale() === 'zh' ? '正在读取更新状态…' : getLocale() === 'ja' ? '更新状態を読み込み中…' : 'Loading update status…')
    : (getLocale() === 'zh' ? '当前是浏览器预览环境，自动更新只在桌面版里可用' : getLocale() === 'ja' ? 'ブラウザ预览では自動更新はデスクトップ版のみ利用可能です' : 'Auto-update is available in the desktop build only');
    updStatusEl.className = 'update-status';
    updProgressEl.hidden = true;
    updNotesEl.hidden = true;
    updCheckBtn.disabled = true;
    updDownloadBtn.hidden = true;
    updInstallBtn.hidden = true;
    updFeedReadonly.textContent = 'https://raw.githubusercontent.com/Maboroshi-Kuroba/YIJIE/main/latest.json';
    updFeedHint.textContent = t('upd.feedHint');
    return;
  }
  $('update-current').textContent = `当前 v${s.current} · ${updModeLabel(s.mode)}`;
  updStatusEl.textContent = updPhaseText(s);
  updStatusEl.className = 'update-status'
    + (s.phase === 'latest' || s.phase === 'downloaded' ? ' is-ok'
      : s.phase === 'available' || s.phase === 'downloading' ? ' is-new'
      : s.phase === 'error' ? ' is-err' : '');

  const showProgress = s.phase === 'downloading' || s.phase === 'downloaded';
  updProgressEl.hidden = !showProgress;
  if (showProgress) updBarEl.style.width = `${s.phase === 'downloaded' ? 100 : (s.progress?.percent ?? 0)}%`;

  const l = s.latest;
  if (l && (s.phase === 'available' || s.phase === 'downloading' || s.phase === 'downloaded' || s.phase === 'installing')) {
    updNotesEl.textContent = '';
    const meta = [l.pubDate ? `发布于 ${l.pubDate}` : '', l.size ? `安装包 ${fmtBytes(l.size)}` : ''].filter(Boolean).join(' · ');
    if (meta) {
      const m = document.createElement('span');
      m.className = 'update-meta';
      m.textContent = meta;
      updNotesEl.appendChild(m);
    }
    updNotesEl.appendChild(document.createTextNode(l.notes || '此次更新没有附带说明。'));
    updNotesEl.hidden = false;
  } else {
    updNotesEl.hidden = true;
  }

  const busy = s.phase === 'checking' || s.phase === 'downloading' || s.phase === 'installing';
  updCheckBtn.hidden = s.phase === 'downloading' || s.phase === 'downloaded' || s.phase === 'installing';
  updCheckBtn.disabled = !s.supported || s.phase === 'checking';
  updCheckBtn.textContent = s.phase === 'checking' ? t('upd.checking')
    : (s.phase === 'latest' || s.phase === 'error' ? t('upd.recheck') : t('upd.check'));
  updDownloadBtn.hidden = s.phase !== 'available';
  updDownloadBtn.disabled = busy;
  updDownloadBtn.textContent = t('upd.download');
  updInstallBtn.hidden = s.phase !== 'downloaded';
  updInstallBtn.disabled = false;
  updInstallBtn.textContent = t('upd.install');

  updAutoCheck.checked = s.config.autoCheck;
  updAutoDownload.checked = s.config.autoDownload;
  updAutoCheck.disabled = !s.supported || busy;
  updAutoDownload.disabled = !s.supported || busy;
  updFeedReadonly.textContent = s.feed;
  updFeedHint.textContent = t('upd.feedHint');
  const localeTag = getLocale() === 'zh' ? 'zh-CN' : getLocale() === 'ja' ? 'ja-JP' : 'en-US';
  const checkedAt = s.checkedAt ? new Date(s.checkedAt).toLocaleTimeString(localeTag, { hour: '2-digit', minute: '2-digit' }) : '';
  const shaText = getLocale() === 'zh' ? '安装包下载后会校验 SHA-256，安装前不会改动当前版本。'
    : getLocale() === 'ja' ? 'ダウンロード後に SHA-256 を検証します。インストール前は現在のバージョンを変更しません。'
    : 'SHA-256 is verified after download; your current version stays untouched until install.';
  const lastText = getLocale() === 'zh' ? `上次检查 ${checkedAt}。` : getLocale() === 'ja' ? `前回確認 ${checkedAt}。` : `Last checked ${checkedAt}.`;
  updFoot.textContent = shaText + (checkedAt ? lastText : '');
}
function renderUpdateUi(): void {
  const s = updState;
  const hasNew = !!s && (s.phase === 'available' || s.phase === 'downloading' || s.phase === 'downloaded');
  const highlight = hasNew || s?.phase === 'installing';
  const loc = getLocale();
  let label = t('upd.check');
  if (s) {
    if (s.phase === 'downloading') label = loc === 'zh' ? `更新 ${s.progress?.percent ?? 0}%` : `Update ${s.progress?.percent ?? 0}%`;
    else if (s.phase === 'available') label = loc === 'zh' ? '有新版本' : loc === 'ja' ? '新着あり' : 'Update available';
    else if (s.phase === 'downloaded') label = loc === 'zh' ? '更新就绪' : loc === 'ja' ? '準備完了' : 'Ready to install';
    else if (s.phase === 'checking') label = t('upd.checking');
    else if (s.phase === 'installing') label = loc === 'zh' ? '安装中…' : loc === 'ja' ? '導入中…' : 'Installing…';
    else if (s.phase === 'latest') label = loc === 'zh' ? '已是最新' : loc === 'ja' ? '最新版' : 'Up to date';
  }
  updBtnText.textContent = label;
  updBtn.classList.toggle('has-update', !!highlight);
  updBtnDot.hidden = !hasNew;
  updBtn.title = s ? `自动更新 · ${updPhaseText(s)}` : '检查更新';
  imUpdateBtn.classList.toggle('has-update', !!highlight);
  imUpdateDot.hidden = !hasNew;
  imUpdateBtn.title = s ? `检查更新 · ${updPhaseText(s)}` : '检查更新';

  const showPill = hasNew && updPanel.hidden;
  updPill.hidden = !showPill;
  if (showPill && s) {
    updPill.classList.toggle('downloading', s.phase === 'downloading');
    const ver = s.latest?.version ?? '';
    if (s.phase === 'available') updPillText.textContent = `发现新版本 v${ver} · 查看`;
    else if (s.phase === 'downloading') updPillText.textContent = `正在下载 v${ver} · ${s.progress?.percent ?? 0}%`;
    else updPillText.textContent = `新版本 v${ver} 已就绪 · 查看`;
    const showBar = s.phase === 'downloading' || s.phase === 'downloaded';
    updPillBarWrap.hidden = !showBar;
    updPillBar.style.width = `${s.phase === 'downloaded' ? 100 : (s.progress?.percent ?? 0)}%`;
  }
  if (!updPanel.hidden) renderUpdatePanel();
}
function openUpdatePanel(autoCheck = false): void {
  updPanel.hidden = false;
  renderUpdateUi();
  if (autoCheck && updateBridge && updState && updState.supported) {
    const ph = updState.phase;
    if (ph === 'idle' || ph === 'latest' || ph === 'error') void runUpdateCheck();
  }
}
function closeUpdatePanel(): void {
  if (updPanel.hidden) return;
  updPanel.hidden = true;
  renderUpdateUi();
}
async function runUpdateCheck(): Promise<void> {
  if (!updateBridge) return;
  try {
    const res = await updateBridge.check();
    // 状态通常已经通过 onState 推送过来；这里只在没收到事件时兜底
    if (res && (!updState || updState.phase === 'checking')) { updState = res; renderUpdateUi(); }
  } catch {
    toast(t('upd.toastFailCheck'));
  }
}
updCheckBtn.addEventListener('click', () => { void runUpdateCheck(); });
updDownloadBtn.addEventListener('click', async () => {
  if (!updateBridge) return;
  try { await updateBridge.download(); } catch { toast(t('upd.toastFailDownload')); }
});
updInstallBtn.addEventListener('click', async () => {
  if (!updateBridge) return;
  updInstallBtn.disabled = true;
  updInstallBtn.textContent = getLocale() === 'zh' ? '正在更新…' : getLocale() === 'ja' ? '更新中…' : 'Updating…';
  try { await updateBridge.install(); } catch { toast(t('upd.toastFailDownload')); }
});
updAutoCheck.addEventListener('change', async () => {
  if (!updateBridge) return;
  try {
    const res = await updateBridge.setConfig({ autoCheck: updAutoCheck.checked });
    if (res && updState?.phase !== 'downloading') { updState = res; renderUpdateUi(); }
  } catch { /* 忽略 */ }
});
updAutoDownload.addEventListener('change', async () => {
  if (!updateBridge) return;
  try {
    const res = await updateBridge.setConfig({ autoDownload: updAutoDownload.checked });
    if (res && updState?.phase !== 'downloading') { updState = res; renderUpdateUi(); }
  } catch { /* 忽略 */ }
});
$('update-close').addEventListener('click', closeUpdatePanel);
updPanel.addEventListener('click', e => { if (e.target === updPanel) closeUpdatePanel(); });
updBtn.addEventListener('click', () => openUpdatePanel(true));
imUpdateBtn.addEventListener('click', () => openUpdatePanel(true));
updPill.addEventListener('click', () => openUpdatePanel(false));

if (updateBridge) {
  updateBridge.onState(s => { updState = s; renderUpdateUi(); });
  updateBridge.getState().then(s => { updState = s; renderUpdateUi(); }).catch(() => renderUpdateUi());
  // 自动化验证钩子：?test=1 时才暴露，方便真机检查更新界面状态
  if (new URLSearchParams(location.search).has('test')) {
    (window as any).__chessUpdate = {
      state: () => updState,
      check: () => runUpdateCheck(),
      open: () => openUpdatePanel(false),
      close: () => closeUpdatePanel(),
      install: () => updateBridge.install(),
      setConfig: (patch: Partial<UpdateConfig>) => updateBridge.setConfig(patch),
    };
  }
} else {
  renderUpdateUi();
}

(window as any).desktop?.getVersion?.().then((v: string) => { $('version').textContent = `v${v}`; }).catch(() => {});

window.addEventListener('yijie:locale', () => {
  syncLangUi();
  syncVoiceBtn();
  buildHome();
  suppressGreeting = true;
  render();
  renderUpdateUi();
  renderUpdatePanel();
  syncImmersiveControls();
});

buildHome();
homeBtn.addEventListener('click', showHome);
window.addEventListener('hashchange', () => {
  const g = games.find(x => location.hash === `#${x.id}`);
  if (g) openGame(g); else showHome();
});
const deepLink = games.find(g => location.hash === `#${g.id}`);
if (deepLink) openGame(deepLink);
else showHome();
// 默认就是全屏：大厅与游戏共用同一整窗沉浸状态，启动时不弹提示
setImmersive(true, true);

// 自动化验证钩子：只在 ?test=1 时挂载，正常启动不暴露全局、也不改变任何玩法。
// 用于 CDP 真机驱动一局结算，检查进贡牌是否真的进了玩家手牌。
if (new URLSearchParams(location.search).has('test')) {
  (window as any).__chessTest = {
    getState: () => state,
    setState: (next: GameState) => { state = next; render(); },
    openGame: (id: string) => { const g = games.find(x => x.id === id); if (g) openGame(g); },
    forceTribute: () => {
      const g = games.find(x => x.id === 'guandan')!;
      if (game.id !== g.id) openGame(g);
      const d = state.data as GdData;
      d.finishOrder = [0, 2, 1];     // 玩家队包揽头二名 → 败方两家进贡，第一组进贡给玩家
      gdSettleRound(d);
      gdRunTributes(d);
      state = { ...state, data: d, message: '本局进贡/还贡' };
      render();
    },
  };
}
