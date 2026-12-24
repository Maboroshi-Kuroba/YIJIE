import type { Game, GameState, Player, ViewNode } from '../types';import { cellId, clone, gridLines, parseCell } from './common';

type Kind = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';
type Piece = { owner: Player; kind: Kind };
const CELL = 52, OX = 16, OY = 16;
// 立体车削 3D 棋子（与 3D 王图标统一）；旧版 assets/chess 与 chess-v2 原样保留作历史素材。
const spriteOf = (p: Piece) => `./assets/chess-v3/${p.owner === 0 ? 'white' : 'black'}-${p.kind}.svg`;
const startRow: Kind[] = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];

function initBoard() {
  const b: (Piece | null)[][] = Array.from({ length: 8 }, () => Array<Piece | null>(8).fill(null));
  for (let c = 0; c < 8; c++) {
    b[0][c] = { owner: 1, kind: startRow[c] };
    b[1][c] = { owner: 1, kind: 'P' };
    b[6][c] = { owner: 0, kind: 'P' };
    b[7][c] = { owner: 0, kind: startRow[c] };
  }
  return b;
}

function attacks(b: (Piece | null)[][], r: number, c: number, by: Player) {
  const knight = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  const diag = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const orth = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const p = b[y][x];
    if (!p || p.owner !== by) continue;
    if (p.kind === 'P') { if (y + (by === 0 ? -1 : 1) === r && Math.abs(x - c) === 1) return true; continue; }
    if (p.kind === 'N') { if (knight.some(([dy, dx]) => y + dy === r && x + dx === c)) return true; continue; }
    if (p.kind === 'K') { if (Math.max(Math.abs(y - r), Math.abs(x - c)) === 1) return true; continue; }
    const dirs = p.kind === 'B' ? diag : p.kind === 'R' ? orth : [...diag, ...orth];
    for (const [dy, dx] of dirs) {
      let ny = y + dy, nx = x + dx;
      while (ny >= 0 && ny < 8 && nx >= 0 && nx < 8) {
        if (ny === r && nx === c) return true;
        if (b[ny][nx]) break;
        ny += dy; nx += dx;
      }
    }
  }
  return false;
}

function kingPos(b: (Piece | null)[][], p: Player): [number, number] {
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (b[r][c]?.kind === 'K' && b[r][c]!.owner === p) return [r, c];
  return [-1, -1];
}

function pseudo(b: (Piece | null)[][], r: number, c: number, d: any): string[] {
  const p = b[r][c]!;
  const out: string[] = [];
  const push = (y: number, x: number) => {
    if (y < 0 || y >= 8 || x < 0 || x >= 8) return false;
    const t = b[y][x];
    if (!t || t.owner !== p.owner) { out.push(cellId(y, x)); return !t; }
    return false;
  };
  const knight = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  const diag = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const orth = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (p.kind === 'P') {
    const dir = p.owner === 0 ? -1 : 1, home = p.owner === 0 ? 6 : 1;
    if (!b[r + dir]?.[c]) {
      push(r + dir, c);
      if (r === home && !b[r + 2 * dir]?.[c]) out.push(cellId(r + 2 * dir, c));
    }
    for (const dx of [-1, 1]) {
      const y = r + dir, x = c + dx;
      if (y < 0 || y >= 8 || x < 0 || x >= 8) continue;
      const target = b[y][x];
      if (target && target.owner !== p.owner) out.push(cellId(y, x));
      // 吃过路兵：斜前方是空格，但旁边必须有刚走两格的敌方兵
      if (!target && d.ep && d.ep[0] === y && d.ep[1] === x &&
          b[r]?.[x]?.kind === 'P' && b[r][x]!.owner !== p.owner) out.push(cellId(y, x));
    }
  } else if (p.kind === 'N') {
    knight.forEach(([dy, dx]) => push(r + dy, c + dx));
  } else if (p.kind === 'K') {
    [...diag, ...orth].forEach(([dy, dx]) => push(r + dy, c + dx));
    const row = p.owner === 0 ? 7 : 0;
    const ks = p.owner === 0 ? 'wK' : 'bK', qs = p.owner === 0 ? 'wQ' : 'bQ';
    if (r === row && c === 4) {
      if (d.castle[ks] && !b[row][5] && !b[row][6] && !attacks(b, row, 5, (1 - p.owner) as Player) && !attacks(b, row, 6, (1 - p.owner) as Player)) out.push(cellId(row, 6));
      if (d.castle[qs] && !b[row][1] && !b[row][2] && !b[row][3] && !attacks(b, row, 3, (1 - p.owner) as Player) && !attacks(b, row, 2, (1 - p.owner) as Player)) out.push(cellId(row, 2));
    }
  } else {
    const dirs = p.kind === 'B' ? diag : p.kind === 'R' ? orth : [...diag, ...orth];
    for (const [dy, dx] of dirs) {
      let y = r + dy, x = c + dx;
      while (y >= 0 && y < 8 && x >= 0 && x < 8) {
        if (!push(y, x)) break;
        y += dy; x += dx;
      }
    }
  }
  return [...new Set(out)];
}

function applyMove(b: (Piece | null)[][], fr: number, fc: number, tr: number, tc: number, d: any, promo: Kind = 'Q') {
  const p = b[fr][fc]!;
  b[tr][tc] = p; b[fr][fc] = null;
  if (p.kind === 'P' && d.ep && tr === d.ep[0] && tc === d.ep[1] && fr !== tr && fc !== tc) b[fr][tc] = null;
  if (p.kind === 'K' && Math.abs(tc - fc) === 2) {
    const row = fr;
    if (tc === 6) { b[row][5] = b[row][7]; b[row][7] = null; }
    else { b[row][3] = b[row][0]; b[row][0] = null; }
  }
  // 升变种类由玩家（或 AI）决定；合法性模拟时默认变后即可，
  // 因为无论变哪种，占格与遮挡都相同，不影响「己方王是否被将军」。
  if (p.kind === 'P' && (tr === 0 || tr === 7)) b[tr][tc] = { owner: p.owner, kind: promo };
  return b;
}

function legal(b: (Piece | null)[][], r: number, c: number, d: any) {
  const me = b[r][c]!.owner;
  return pseudo(b, r, c, d).filter(id => {
    const [tr, tc] = parseCell(id);
    const test = applyMove(clone(b), r, c, tr, tc, d);
    const [kr, kc] = kingPos(test, me);
    return !attacks(test, kr, kc, 1 - me as Player);
  });
}

function anyLegal(b: (Piece | null)[][], player: Player, d: any) {
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (b[r][c]?.owner === player && legal(b, r, c, d).length) return true;
  return false;
}

type Promo = { fr: number; fc: number; tr: number; tc: number };
/** 兵到底线可自选升变成后/车/象/马；升马常用来同时捉王与后（捉双）。 */
const PROMO_CHOICES: [Kind, string][] = [['Q', '后'], ['R', '车'], ['B', '象'], ['N', '马']];

/** 落子并完成一手（升变种类由调用方给定）。 */
function commitMove(s: GameState, data: any, fr: number, fc: number, tr: number, tc: number, promo: Kind): GameState {
  const b = data.board as (Piece | null)[][];
  const moving = b[fr][fc]!;
  const captured = b[tr][tc];
  const promoted = moving.kind === 'P' && (tr === 0 || tr === 7);
  applyMove(b, fr, fc, tr, tc, data, promo);
  if (moving.kind === 'K') { data.castle[s.turn === 0 ? 'wK' : 'bK'] = false; data.castle[s.turn === 0 ? 'wQ' : 'bQ'] = false; }
  if (moving.kind === 'R' && fr === (s.turn === 0 ? 7 : 0)) {
    if (fc === 0) data.castle[s.turn === 0 ? 'wQ' : 'bQ'] = false;
    if (fc === 7) data.castle[s.turn === 0 ? 'wK' : 'bK'] = false;
  }
  if ((tr === 0 || tr === 7) && captured?.kind === 'R') {
    if (tc === 0) data.castle[tr === 0 ? 'bQ' : 'wQ'] = false;
    if (tc === 7) data.castle[tr === 0 ? 'bK' : 'wK'] = false;
  }
  data.ep = moving.kind === 'P' && Math.abs(tr - fr) === 2 ? [(tr + fr) / 2, tc] : null;
  data.selected = null; data.last = cellId(tr, tc);
  delete data.promo;
  if (promoted) data.promoChoice = `${cellId(tr, tc)}=${promo}`;
  const next: Player = s.turn === 0 ? 1 : 0;
  const [kr, kc] = kingPos(b, next);
  const inCheck = attacks(b, kr, kc, s.turn);
  const nextState: GameState = { ...s, data, turn: next, moves: s.moves + 1, message: inCheck ? '将军！' : '轮到对方走棋' };
  if (!anyLegal(b, next, data)) {
    // 将死（不是逼和）时记下被将死的王，用于终局的炸开碎裂动画。
    if (inCheck) data.fallen = { id: cellId(kr, kc), sprite: spriteOf({ owner: next, kind: 'K' }) };
    return { ...nextState, status: inCheck ? (s.turn === 0 ? 'win0' : 'win1') : 'draw', message: inCheck ? '将死！获胜' : '逼和' };
  }
  return nextState;
}

export const chess: Game = {
  id: 'chess', name: '国际象棋', icon: '国',
  desc: '八乘八棋盘，将死对方国王即胜。',
  rules: [
    '白棋先走。王走一格；后走直线与斜线；车走直线；象走斜线；马走日字；兵直行、斜吃。',
    '兵首步可走两格，吃过路兵、王车易位均已实现。',
    '兵走到底线不再强制变后：可自选升变成后、车、象、马；升马有时能同时捉王与后（捉双），升车/象可避免逼和。',
    '不能走出使己方王被将军的棋；被将军时必须应将。',
    '对方王无处可逃且被将军为将死；无棋可走但未被将军为逼和。',
  ],
  init: () => ({
    turn: 0, status: 'playing', message: '白棋先手',
    data: { board: initBoard(), castle: { wK: true, wQ: true, bK: true, bQ: true }, ep: null, selected: null, last: null },
    moves: 0,
  }),
  view(s) {
    const b = s.data.board as (Piece | null)[][];
    const promo = s.data.promo as Promo | null | undefined;
    // 等升变决策时清掉选子高亮，避免误以为还能继续走别的子
    const sel: string | null = promo ? null : s.data.selected;
    const legalIds = sel ? legal(b, ...(parseCell(sel) as [number, number]), s.data) : [];
    const nodes: ViewNode[] = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const id = cellId(r, c), p = b[r][c];
      nodes.push({
        id, x: OX + c * CELL + CELL / 2, y: OY + r * CELL + CELL / 2,
        shape: 'rect' as const, w: CELL, h: CELL,
        fill: (r + c) % 2 ? '#d9b88c' : '#f3e5c8', stroke: '#c9ab7e', clickable: s.status === 'playing' && !promo,
        active: legalIds.includes(id) ? 'target' : s.data.last === id ? 'last' : undefined,
      });
      if (p) nodes.push({
        id, x: OX + c * CELL + CELL / 2, y: OY + r * CELL + CELL / 2,
        r: 17, sprite: spriteOf(p),
        clickable: s.status === 'playing' && !promo,
        active: sel === id ? 'selected' : undefined,
      });
    }
    // 升变选择就地画在棋盘中央，四个按钮都点得到
    if (promo) {
      const w = 92, gap = 8, cy = OY + 4 * CELL;
      const startX = (OX * 2 + 8 * CELL - (4 * w + 3 * gap)) / 2;
      PROMO_CHOICES.forEach(([k, label], i) => {
        const primary = k === 'Q';
        nodes.push({
          id: `__promo_${k}`, x: startX + w / 2 + i * (w + gap), y: cy,
          shape: 'rect', w, h: 48,
          fill: primary ? '#2f6df6' : '#ffffff',
          stroke: primary ? '#1e4fb0' : '#9aa3b1',
          label: `升${label}`, labelColor: primary ? '#fff' : '#232830', clickable: true,
        });
      });
    }
    return { width: OX * 2 + 8 * CELL, height: OY * 2 + 8 * CELL, nodes };
  },
  click(s, id) {
    // 棋盘上的就地升变按钮：直接完成决策
    if (id.startsWith('__promo_')) {
      if (!s.data.promo) return s;
      const { fr, fc, tr, tc } = s.data.promo as Promo;
      return commitMove(s, clone(s.data), fr, fc, tr, tc, id.slice(8) as Kind);
    }
    if (s.data.promo) return { ...s, message: '请先选择升变成后、车、象还是马' };
    const data = clone(s.data);
    const b = data.board as (Piece | null)[][];
    const [r, c] = parseCell(id);
    const clicked = b[r][c];
    if (!data.selected && (!clicked || clicked.owner !== s.turn)) return { ...s, message: '请先点选自己的棋子' };
    if (clicked?.owner === s.turn) {
      data.selected = data.selected === id ? null : id;
      return { ...s, data, message: data.selected ? '已选中，点高亮格落子' : '已取消选择' };
    }
    const [fr, fc] = parseCell(data.selected);
    if (!legal(b, fr, fc, data).includes(id)) return { ...s, message: '这步棋不合法' };
    const moving = b[fr][fc]!;
    if (moving.kind === 'P' && (r === 0 || r === 7)) {
      data.selected = null;
      data.promo = { fr, fc, tr: r, tc: c };
      return { ...s, data, message: '兵到底线：选择升变成后 / 车 / 象 / 马' };
    }
    return commitMove(s, data, fr, fc, r, c, 'Q');
  },
  actions: (s) => (s.data.promo as Promo | null)
    ? PROMO_CHOICES.map(([k, label]) => ({ id: `promo_${k}`, label: `升变：${label}` }))
    : [],
  action(s, id) {
    if (!s.data.promo || !id.startsWith('promo_')) return s;
    const { fr, fc, tr, tc } = s.data.promo as Promo;
    return commitMove(s, clone(s.data), fr, fc, tr, tc, id.slice(6) as Kind);
  },
};
