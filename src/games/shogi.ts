import type { Game, GameState, Player, ViewNode } from '../types';
import { cellId, clone, gridLines, parseCell } from './common';

type Kind = 'K' | 'R' | 'B' | 'G' | 'S' | 'N' | 'L' | 'P';
type Piece = { owner: Player; kind: Kind; promo: boolean };
const CELL = 50, OX = 14, OY = 14;
const BACK: Kind[] = ['L', 'N', 'S', 'G', 'K', 'G', 'S', 'N', 'L'];
const BASE_LABEL: Record<Player, Record<Kind, string>> = {
  0: { K: '玉', R: '飛', B: '角', G: '金', S: '銀', N: '桂', L: '香', P: '歩' },
  1: { K: '王', R: '飛', B: '角', G: '金', S: '銀', N: '桂', L: '香', P: '歩' },
};
const CAN_PROMOTE: Kind[] = ['R', 'B', 'S', 'N', 'L', 'P'];
const HAND_ORDER: Kind[] = ['R', 'B', 'G', 'S', 'N', 'L', 'P'];

const fwd = (p: Player) => p === 0 ? -1 : 1;
const zone = (r: number, p: Player) => p === 0 ? r <= 2 : r >= 6;
const lastRow = (p: Player) => p === 0 ? 0 : 8;
const nearLast = (r: number, p: Player) => p === 0 ? r <= 1 : r >= 7;
const inBoard = (r: number, c: number) => r >= 0 && r < 9 && c >= 0 && c < 9;

function initBoard() {
  const b: (Piece | null)[][] = Array.from({ length: 9 }, () => Array<Piece | null>(9).fill(null));
  const put = (r: number, c: number, owner: Player, kind: Kind, promo = false) => { b[r][c] = { owner, kind, promo }; };
  // 先手阵型放在下方，后手阵型由它旋转 180° 得到，保证双方严格镜像
  const first: [number, number, Kind][] = [
    ...BACK.map((k, c) => [8, c, k] as [number, number, Kind]),
    [7, 7, 'R'], [7, 1, 'B'],   // 飛車在 2八、角行在 8八；后手经 180° 镜像落在 8二 / 2二
    ...Array.from({ length: 9 }, (_, c) => [6, c, 'P'] as [number, number, Kind]),
  ];
  for (const [r, c, k] of first) put(r, c, 0, k);
  for (const [r, c, k] of first) put(8 - r, 8 - c, 1, k);
  return b;
}

function stepMoves(b: (Piece | null)[][], r: number, c: number): string[] {
  const p = b[r][c]!;
  const f = fwd(p.owner);
  const out: string[] = [];
  const add = (y: number, x: number) => { if (inBoard(y, x) && b[y][x]?.owner !== p.owner) out.push(cellId(y, x)); };
  const slide = (dy: number, dx: number) => {
    let y = r + dy, x = c + dx;
    while (inBoard(y, x)) {
      if (b[y][x]) { if (b[y][x]!.owner !== p.owner) out.push(cellId(y, x)); break; }
      out.push(cellId(y, x)); y += dy; x += dx;
    }
  };
  const gold = () => [[f, 0], [f, 1], [f, -1], [0, 1], [0, -1], [-f, 0]].forEach(([dy, dx]) => add(r + dy, c + dx));
  const king = () => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([dy, dx]) => add(r + dy, c + dx));
  switch (p.kind) {
    case 'K': king(); break;
    case 'G': gold(); break;
    case 'S':
      if (p.promo) gold();
      else [[f, 0], [f, 1], [f, -1], [-f, 1], [-f, -1]].forEach(([dy, dx]) => add(r + dy, c + dx));
      break;
    case 'N':
      if (p.promo) gold();
      else { add(r + 2 * f, c + 1); add(r + 2 * f, c - 1); }
      break;
    case 'L':
      if (p.promo) gold(); else slide(f, 0);
      break;
    case 'P': if (p.promo) gold(); else add(r + f, c); break;
    case 'R':
      slide(1, 0); slide(-1, 0); slide(0, 1); slide(0, -1);
      if (p.promo) king();
      break;
    case 'B':
      slide(1, 1); slide(1, -1); slide(-1, 1); slide(-1, -1);
      if (p.promo) king();
      break;
  }
  return [...new Set(out)];
}

function attacks(b: (Piece | null)[][], r: number, c: number, by: Player) {
  const t = cellId(r, c);
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (b[y][x]?.owner === by && stepMoves(b, y, x).includes(t)) return true;
  return false;
}

function kingPos(b: (Piece | null)[][], p: Player): [number, number] {
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (b[r][c]?.kind === 'K' && b[r][c]!.owner === p) return [r, c];
  return [-1, -1];
}

function safeTargets(b: (Piece | null)[][], r: number, c: number) {
  const me = b[r][c]!.owner;
  return stepMoves(b, r, c).filter(id => {
    const [tr, tc] = parseCell(id);
    const t = clone(b);
    t[tr][tc] = t[r][c]; t[r][c] = null;
    const [kr, kc] = kingPos(t, me);
    return !attacks(t, kr, kc, 1 - me as Player);
  });
}

function anyLegal(b: (Piece | null)[][], p: Player, hand: Record<Player, Kind[]>) {
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    if (b[r][c]?.owner === p && safeTargets(b, r, c).length) return true;
  }
  for (const k of hand[p]) {
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (canDrop(b, p, k, r, c, hand, false)) return true;
  }
  return false;
}

function canDrop(b: (Piece | null)[][], p: Player, k: Kind, r: number, c: number, hands: Record<Player, Kind[]>, deep = true) {
  if (b[r][c]) return false;
  if ((k === 'P' || k === 'L') && r === lastRow(p)) return false;
  if (k === 'N' && nearLast(r, p)) return false;
  // 二歩：同一列已有己方未升级的步，不得再打入步
  if (k === 'P') {
    for (let y = 0; y < 9; y++) if (b[y][c]?.kind === 'P' && b[y][c]!.owner === p && !b[y][c]!.promo) return false;
  }
  const tmp = clone(b);
  tmp[r][c] = { owner: p, kind: k, promo: false };
  const [kr, kc] = kingPos(tmp, p);
  if (attacks(tmp, kr, kc, 1 - p as Player)) return false;
  // 「行き所のない駒」禁手已由开头的 lastRow(步/香末行) 与 nearLast(桂末两行) 覆盖。
  // 前方是否被棋子挡住不影响合法性：香车前路空列一样能走，不能再误判成死驹。
  // 打歩诘禁手：用步打入直接将死对方是反则。
  // deep=false 供 anyLegal（诘み判定）内部调用，避免递归；误差方向是宁可漏判（少判非法）。
  if (deep && k === 'P') {
    const [er, ec] = kingPos(tmp, (1 - p) as Player);
    if (attacks(tmp, er, ec, p) && !anyLegal(tmp, (1 - p) as Player, hands)) return false;
  }
  return true;
}

const spriteOf = (p: Piece) => `./assets/shogi-v2/${p.owner}-${p.kind}${p.promo ? 'p' : ''}.svg`;

export const shogi: Game = {
  id: 'shogi', name: '将棋', icon: '将',
  desc: '九路九行，吃下的子变成持驹，可花一手打入棋盘空格。',
  rules: [
    '每方 20 枚：玉、飞、角、金×2、银×2、桂×2、香×2、步×9。先手先行。',
    '银走前方与斜前后；金走前、斜前、左右与正后；桂只跳前方两个斜点；香只向前直走；步走一格。',
    '飞车走直线、角行走斜线；进入敌阵三行可升级（龙王、龙马、成银、成桂、成香、と金）。',
    '步、香到最后一排，桂到最后两排必须升级。',
    '被吃的棋子会变回未升级的样子，成为你的「持驹」；花一手把任意持驹打到棋盘空格上，打入后照常能走、进敌阵照样能升级。',
    '打入禁手：同一列已有自己的步就不能再打步（二歩）；步、香不能打最后一排、桂不能打最后两排（打下去就再也走不动）；也不能用打入的步直接把对方玉将死（打歩诘）。',
    '任何一步都不能让自己的玉被将军，被将军必须先应将。将死敌玉即胜；将棋没有逼和，无合法着法判负。',
  ],
  init: () => ({
    turn: 0, status: 'playing', message: '先手先行',
    data: { board: initBoard(), hand: { 0: [], 1: [] }, selected: null, dropKind: null, pending: null, last: null },
    moves: 0,
  }),
  view(s) {
    const b = s.data.board as (Piece | null)[][];
    const pending = s.data.pending;
    // 等待升级决策时清掉选子高亮，避免用户误以为还能继续走子
    const sel: string | null = pending ? null : s.data.selected;
    const legalIds = sel ? safeTargets(b, ...(parseCell(sel) as [number, number])) : [];
    const dropKind: Kind | null = s.data.dropKind;
    const dropIds = dropKind
      ? Array.from({ length: 81 }, (_, i) => [Math.floor(i / 9), i % 9] as [number, number])
        .filter(([r, c]) => canDrop(b, s.turn, dropKind, r, c, s.data.hand))
        .map(([r, c]) => cellId(r, c))
      : [];
    const nodes: ViewNode[] = [];
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
      const id = cellId(r, c), p = b[r][c];
      const fade = zone(r, (1 - s.turn) as Player);
      nodes.push({
        id, x: OX + c * CELL + CELL / 2, y: OY + r * CELL + CELL / 2,
        shape: 'rect' as const, w: CELL - 1, h: CELL - 1,
        fill: fade ? '#f8f1e4' : '#f4ecd9', stroke: '#d8c9a8', clickable: s.status === 'playing',
        active: legalIds.includes(id) || dropIds.includes(id) ? 'target' : undefined,
      });
      if (p) nodes.push({
        id, x: OX + c * CELL + CELL / 2, y: OY + r * CELL + CELL / 2,
        r: 19, sprite: spriteOf(p),
        clickable: s.status === 'playing' && !pending, active: sel === id || s.data.last === id ? 'selected' : undefined,
      });
    }
    // 升级决策就地渲染成棋盘上的两个大按钮，避免按钮区在下方看不到
    if (pending) {
      const cy = OY + 4 * CELL + CELL / 2;
      nodes.push({
        id: '__promote', x: OX + 3 * CELL + CELL / 2, y: cy,
        shape: 'rect', w: 128, h: 46, fill: '#2f6df6', stroke: '#1e4fb0',
        label: '升级', labelColor: '#fff', clickable: true,
      });
      nodes.push({
        id: '__stay', x: OX + 6 * CELL + CELL / 2, y: cy,
        shape: 'rect', w: 128, h: 46, fill: '#ffffff', stroke: '#9aa3b1',
        label: '不升级', labelColor: '#232830', clickable: true,
      });
    }
    return { width: OX * 2 + 9 * CELL, height: OY * 2 + 9 * CELL, lines: gridLines(9, 9, CELL, OX, OY, '#b9a986'), nodes };
  },
  hand: (s) => {
    const h = s.data.hand as Record<Player, Kind[]>;
    // 持驹按价值排序显示：飛、角、金、銀、桂、香、歩
    const order = (k: Kind) => HAND_ORDER.indexOf(k);
    return [0, 1].flatMap(p => [...h[p]].sort((a, b) => order(a) - order(b)).map((k, i) => ({
      kind: `${k}#${i}`, label: BASE_LABEL[p][k], owner: p as Player,
      sprite: `./assets/shogi-v2/${p}-${k}.svg`,
    })));
  },
  clickHand(s, kind) {
    const base = kind.split('#')[0] as Kind;
    if (s.data.hand[s.turn].includes(base) === false) return s;
    const data = clone(s.data);
    data.dropKind = data.dropKind === base ? null : base;
    data.selected = null;
    return { ...s, data, message: data.dropKind ? `已拿起「${BASE_LABEL[s.turn][base]}」，点击空位打入` : '已放下' };
  },
  click(s, id) {
    // 棋盘上的就地升级按钮：直接完成决策，不依赖页面下方的按钮区
    if (id === '__promote' || id === '__stay') {
      if (!s.data.pending) return s;
      const data = clone(s.data);
      const { fr, fc, tr, tc } = data.pending;
      data.pending = null;
      return commit(s, data, fr, fc, tr, tc, id === '__promote');
    }
    if (s.data.pending) return { ...s, message: '请在棋盘上点「升级」或「不升级」完成这步棋' };
    const data = clone(s.data);
    const b = data.board as (Piece | null)[][];
    const [r, c] = parseCell(id);

    if (data.dropKind) {
      const k = data.dropKind as Kind;
      if (!canDrop(b, s.turn, k, r, c, data.hand)) return { ...s, message: '这里不能打入' };
      const idx = data.hand[s.turn].indexOf(k);
      data.hand[s.turn].splice(idx, 1);
      b[r][c] = { owner: s.turn, kind: k, promo: false };
      data.dropKind = null; data.last = id;
      return finishTurn(s, data, r, c);
    }

    const clicked = b[r][c];
    if (!data.selected && (!clicked || clicked.owner !== s.turn)) return { ...s, message: '请先点选自己的棋子' };
    if (clicked?.owner === s.turn) {
      data.selected = data.selected === id ? null : id;
      return { ...s, data, message: data.selected ? '已选中，点高亮格移动' : '已取消选择' };
    }
    const [fr, fc] = parseCell(data.selected);
    if (!safeTargets(b, fr, fc).includes(id)) return { ...s, message: '这步棋不合法' };
    const piece = b[fr][fc]!;
    const can = !piece.promo && CAN_PROMOTE.includes(piece.kind) && (zone(fr, s.turn) || zone(r, s.turn));
    const must = can && (
      (piece.kind === 'P' || piece.kind === 'L') && r === lastRow(s.turn) ||
      piece.kind === 'N' && nearLast(r, s.turn)
    );
    if (can && !must) {
      data.pending = { fr, fc, tr: r, tc: c };
      return { ...s, data, message: '是否升级这枚棋子？' };
    }
    return commit(s, data, fr, fc, r, c, must);
  },
  actions: (s) => s.data.pending ? [{ id: 'promote', label: '升级' }, { id: 'stay', label: '不升级' }] : [],
  action(s, id) {
    if (!s.data.pending) return s;
    const data = clone(s.data);
    const { fr, fc, tr, tc } = data.pending;
    data.pending = null;
    return commit(s, data, fr, fc, tr, tc, id === 'promote');
  },
};

function commit(s: GameState, data: any, fr: number, fc: number, tr: number, tc: number, promote: boolean): GameState {
  const b = data.board as (Piece | null)[][];
  const piece = b[fr][fc]!;
  const captured = b[tr][tc];
  if (captured) {
    const base = captured.kind;
    data.hand[s.turn].push(base);
    if (base === 'K') {
      b[tr][tc] = piece; b[fr][fc] = null;
      // 玉将已被夺走、不在盘上，用显式标记告诉渲染层：炸的是它，爆心在落点格。
      data.fallen = { id: cellId(tr, tc), sprite: spriteOf(captured) };
      return { ...s, data, status: s.turn === 0 ? 'win0' : 'win1' as const, message: '夺得敌方玉，获胜！', moves: s.moves + 1 };
    }
  }
  b[tr][tc] = { ...piece, promo: piece.promo || promote };
  b[fr][fc] = null;
  data.selected = null; data.last = cellId(tr, tc);
  return finishTurn(s, data, tr, tc);
}

function finishTurn(s: GameState, data: any, r: number, c: number): GameState {
  const b = data.board as (Piece | null)[][];
  const next: Player = s.turn === 0 ? 1 : 0;
  const [kr, kc] = kingPos(b, next);
  const checked = attacks(b, kr, kc, s.turn);
  const state: GameState = { ...s, data, turn: next, moves: s.moves + 1, message: checked ? '王手！' : '轮到对方走棋' };
  if (!anyLegal(b, next, data.hand)) {
    // 诘み（将死）：输方的玉/王仍在盘上，记下来做炸开碎裂动画。
    data.fallen = { id: cellId(kr, kc), sprite: spriteOf({ owner: next, kind: 'K', promo: false }) };
    return { ...state, status: s.turn === 0 ? 'win0' : 'win1', message: '对方玉无路可走，获胜！' };
  }
  return state;
}
