/**
 * 标准扑克牌正面（纯 SVG 矢量），供斗地主、掼蛋、UNO 辅助与双面酒馆共用。
 *
 * - 立体烫金浮雕边框（压纹纸面 + 双线金框 + 四角菱花）
 * - 角标：点数 + 小花色；右下角旋转 180°
 * - 中央：2~10 按真实扑克的 pip 摆位；A 一个大花色；J/Q/K 立体宫廷人像（上下镜像）；大小王 3D 王冠图案
 * - gold 模式：花色填充金色渐变 + 发光，用于掼蛋红桃级牌（百搭「金桃」）
 * - mini 模式：简化为对应点数个花色，适合出牌记录等小尺寸场景
 * - suitOnly：只看花色，不画点数（双面酒馆）
 *
 * 牌面坐标系 70×100（宽高比 0.7，与实体扑克一致）。
 */

import { getTheme } from './theme';

export interface PokerFaceOpts {
  rank: number;        // 3..15(2), 16=小王, 17=大王
  suit: number;        // 0♠ 1♥ 2♣ 3♦；王用 -1
  gold?: boolean;      // 金桃（掼蛋百搭）
  mini?: boolean;      // 小尺寸简化版
  suitOnly?: boolean;  // 只看花色：不画点数，角标与中央都只画花色（双面酒馆）
  wildMark?: boolean;  // 显示「百搭」角标
  levelMark?: boolean; // 显示「级」角标
}

const RED = '#d32f2f';
const BLACK = '#1d2430';
const GOLD = '#c8901a';
const GOLD_LIGHT = '#ffe9a8';
/** 四色花色（国际四色牌）：黑桃黑、红桃红、梅花绿、方块蓝，同点数一眼区分。 */
const FOUR_COLOR = ['#1d2430', '#d32f2f', '#1e7a3c', '#1565c0'];

const LABEL: Record<number, string> = {
  3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王',
};

let seq = 0;

/** 花色矢量形状，定义在 24×24 坐标系。 */
function suitShape(suit: number): string {
  switch (suit) {
    case 1: // 红桃
      return '<path d="M12 22 C12 22 2 14 2 7.6 C2 3.6 5 1.6 8 1.6 C10.2 1.6 11.6 2.9 12 4.7 C12.4 2.9 13.8 1.6 16 1.6 C19 1.6 22 3.6 22 7.6 C22 14 12 22 12 22 Z"/>';
    case 3: // 方块
      return '<path d="M12 1 L23 12 L12 23 L1 12 Z"/>';
    case 2: // 梅花
      return '<circle cx="12" cy="7" r="5.4"/><circle cx="6.6" cy="15" r="5.4"/><circle cx="17.4" cy="15" r="5.4"/><path d="M10 17 L14 17 L15.6 23 L8.4 23 Z"/>';
    default: // 黑桃
      return '<path d="M12 1 C12 1 2 9 2 15 C2 18.4 5 20.4 8 20.4 C10.2 20.4 11.6 19.1 12 17.3 C12.4 19.1 13.8 20.4 16 20.4 C19 20.4 22 18.4 22 15 C22 9 12 1 12 1 Z"/><path d="M9.5 19 L14.5 19 L16 23 L8 23 Z"/>';
  }
}

/** 代码花色：♠=#，♥=<3，♣={ }，♦=<>，保持红黑配色。 */
function codeSuitShape(suit: number): string {
  const attrs = 'x="12" y="17" font-size="17" font-weight="700" text-anchor="middle" font-family="ui-monospace,Consolas,monospace"';
  switch (suit) {
    case 1: return `<text ${attrs}>&lt;3</text>`;
    case 3: return `<text ${attrs}>&lt;&gt;</text>`;
    case 2: return `<text ${attrs}>{ }</text>`;
    default: return `<text ${attrs}>#</text>`;
  }
}

/** 一个花色图形：中心 (cx,cy)，尺寸 size，可上下翻转（真扑克下半部分倒置）。 */
function pip(cx: number, cy: number, size: number, suit: number, flip: boolean, color: string): string {
  const code = getTheme().suit === 'code';
  const sc = (size / 24).toFixed(3);
  // 代码花色保持字形正立，避免倒置后读不出来；默认花色按真扑克翻转。
  const rotate = flip && !code ? 'rotate(180) ' : '';
  const shape = code ? codeSuitShape(suit) : suitShape(suit);
  return `<g transform="translate(${cx},${cy}) ${rotate}scale(${sc}) translate(-12,-12)" fill="${color}">${shape}</g>`;
}

/** 2~10 的标准 pip 摆位（x: 25/35/45，y: 29/40/51/62/73）。 */
const XL = 25, XM = 35, XR = 45, T = 29, A = 40, B = 51, C = 62, D = 73;
const PIPS: Record<number, [number, number][]> = {
  2: [[XM, T], [XM, D]],
  3: [[XM, T], [XM, B], [XM, D]],
  4: [[XL, T], [XR, T], [XL, D], [XR, D]],
  5: [[XL, T], [XR, T], [XM, B], [XL, D], [XR, D]],
  6: [[XL, T], [XR, T], [XL, B], [XR, B], [XL, D], [XR, D]],
  7: [[XL, T], [XR, T], [XM, A], [XL, B], [XR, B], [XL, D], [XR, D]],
  8: [[XL, T], [XR, T], [XM, A], [XL, B], [XR, B], [XM, C], [XL, D], [XR, D]],
  9: [[XL, T], [XR, T], [XL, A], [XR, A], [XM, B], [XL, C], [XR, C], [XL, D], [XR, D]],
  10: [[XL, T], [XR, T], [XL, A], [XR, A], [XM, 45], [XL, C], [XR, C], [XM, 58], [XL, D], [XR, D]],
};

/**
 * J/Q/K 立体宫廷人像：烫金双线画框 + 3D 王冠/羽毛帽 + 裁绒披肩与勋章，
 * 下半部按真实扑克 180° 镜像，形成完整对称宫廷牌。
 */
function courtFigure(rank: number, color: string, gid: string): string {
  let crown: string;
  if (rank === 13) { // K：尖顶王冠 + 立体十字
    crown = `<path d="M27 36 L29 25 L32 31 L35 21 L38 31 L41 25 L43 36 Z" fill="url(#${gid}c)"/>
      <path d="M35 21 L38 31 L41 25 L43 36 H35 Z" fill="#8a5d16" opacity=".28"/>
      <rect x="34.3" y="15.5" width="1.5" height="7" fill="#b8860b"/><rect x="31.6" y="17.8" width="7" height="1.5" fill="#b8860b"/>
      <rect x="33.9" y="15.5" width=".7" height="7" fill="#fff6d2" opacity=".8"/>`;
  } else if (rank === 12) { // Q：珠冠 + 宝石
    crown = `<path d="M27 36 Q35 20 43 36 Z" fill="url(#${gid}c)"/>
      <circle cx="28.4" cy="33" r="2" fill="${GOLD_LIGHT}"/><circle cx="35" cy="24" r="2.1" fill="${GOLD_LIGHT}"/><circle cx="41.6" cy="33" r="2" fill="${GOLD_LIGHT}"/>
      <path d="M32.6 32 L35 28 L37.4 32 L35 35 Z" fill="${color}" opacity=".8"/>`;
  } else { // J：翼帽 + 羽饰
    crown = `<path d="M27 36 L30 26 L38 29 L43 34 L40 37 Z" fill="url(#${gid}c)"/>
      <path d="M39 29 Q45 20 47 26" fill="none" stroke="url(#${gid}c)" stroke-width="1.7" stroke-linecap="round"/>
      <circle cx="30" cy="26.5" r="1.3" fill="${GOLD_LIGHT}"/>`;
  }
  const half = `<g>
    <rect x="15.5" y="22" width="39" height="28" rx="1.6" fill="#fffef9" stroke="url(#${gid}c)" stroke-width="1.1"/>
    <rect x="17" y="23.5" width="36" height="25" fill="none" stroke="${GOLD}" stroke-width=".45" opacity=".7"/>
    <path d="M23 50 Q23 39 35 38 Q47 39 47 50 Z" fill="${color}"/>
    <path d="M27 50 Q28 42 35 41 Q42 42 43 50 Z" fill="${color}" opacity=".7"/>
    <circle cx="35" cy="33" r="6.4" fill="${color}"/>
    <path d="M35 39.5 L31.5 44 L38.5 44 Z" fill="${GOLD_LIGHT}"/>
    <path d="M35 41 L34 44.5 L36 44.5 Z" fill="${GOLD}"/>
    ${crown}
    <path d="M19 38 L22 41 L19 44 L16 41 Z M51 38 L54 41 L51 44 L48 41 Z" fill="url(#${gid}c)"/>
    <text x="35" y="49.4" font-size="5.2" text-anchor="middle" fill="${GOLD_LIGHT}" font-family="serif" font-weight="700">${{ 11: 'J', 12: 'Q', 13: 'K' }[rank]}</text>
  </g>`;
  return `<g>${half}<g transform="rotate(180 35 50)">${half}</g>
    <circle cx="35" cy="50" r="3.2" fill="url(#${gid}c)"/>
    <path d="M35 48 L36.4 50 L35 52 L33.6 50 Z" fill="${color}"/>
    <circle cx="20" cy="50" r="1.6" fill="${color}" opacity=".65"/><circle cx="50" cy="50" r="1.6" fill="${color}" opacity=".65"/>
  </g>`;
}

/** 大小王：立体金冠 + 星芒 + 缎带 + JOKER 字样。 */
function jokerFigure(rank: number, color: string, gid: string): string {
  const big = rank === 17;
  return `<g>
    <circle cx="35" cy="48" r="18.5" fill="none" stroke="url(#${gid}c)" stroke-width="1.1"/>
    <circle cx="35" cy="48" r="15.8" fill="none" stroke="${GOLD}" stroke-width=".45" opacity=".7"/>
    <path d="M35 30 L36.6 35 L42 36 L37.6 39.4 L38.8 45 L35 42 L31.2 45 L32.4 39.4 L28 36 L33.4 35 Z" fill="${GOLD_LIGHT}" opacity=".9"/>
    <path d="M24 37 L27 28 L31 33 L35 24 L39 33 L43 28 L46 37 Z" fill="url(#${gid}c)"/>
    <path d="M35 24 L39 33 L43 28 L46 37 H35 Z" fill="#8a5d16" opacity=".25"/>
    <circle cx="27" cy="27.5" r="1.4" fill="${GOLD_LIGHT}"/><circle cx="35" cy="23.2" r="1.6" fill="${GOLD_LIGHT}"/><circle cx="43" cy="27.5" r="1.4" fill="${GOLD_LIGHT}"/>
    <rect x="22" y="50" width="26" height="11" rx="1.5" fill="${color}" opacity=".92"/>
    <rect x="23" y="51" width="24" height="9" rx="1" fill="none" stroke="${GOLD_LIGHT}" stroke-width=".5"/>
    <text x="35" y="58" font-size="8" text-anchor="middle" fill="#fffdf4" font-family="serif" font-weight="700" letter-spacing=".4">JOKER</text>
    <text x="35" y="70" font-size="8" text-anchor="middle" fill="${color}" font-family="'DottedSongti',serif" font-weight="700">${big ? '大王' : '小王'}</text>
    <path d="M35 74 L37 78 L35 82 L33 78 Z" fill="url(#${gid}c)"/>
  </g>`;
}

/** 字母牌面：J/Q/K 用大字母 + 花色替代宫廷人像，big 时整体再放大。 */
function letterCenter(rank: number, suit: number, color: string, big: boolean): string {
  const fs = big ? 34 : 30;
  const ps = big ? 16 : 14;
  const ty = big ? 60 : 56;
  const py = big ? 74 : 68;
  return `<text x="35" y="${ty}" font-size="${fs}" font-weight="700" text-anchor="middle" fill="${color}" font-family="serif">${LABEL[rank]}</text>${pip(35, py, ps, suit, false, color)}`;
}

/** 生成完整牌面 HTML。 */
export function pokerFace(o: PokerFaceOpts): string {
  const { rank, suit } = o;
  const joker = rank >= 16;
  const red = joker ? rank === 17 : (suit === 1 || suit === 3);
  const gold = !!o.gold;
  const theme = getTheme();
  const face = theme.face;
  const gid = `pfg${++seq}`;
  // 四色花色：普通牌按花色取色；王与金桃保持原有配色。
  const color = gold ? `url(#${gid})`
    : joker ? (red ? RED : BLACK)
    : theme.suit === 'four' ? FOUR_COLOR[suit] ?? (red ? RED : BLACK)
    : (red ? RED : BLACK);
  const label = joker ? (rank === 17 ? '大' : '小') : (LABEL[rank] ?? String(rank));
  const cornerSuit = joker ? 1 : suit;

  const defs = `<defs>
    <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff5cf"/><stop offset=".5" stop-color="#f3c84a"/>
      <stop offset="1" stop-color="#b8860b"/>
    </linearGradient>
    <linearGradient id="${gid}c" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff3c8"/><stop offset=".42" stop-color="#d9b35f"/>
      <stop offset=".78" stop-color="#a97a2a"/><stop offset="1" stop-color="#f2d994"/>
    </linearGradient>
    <radialGradient id="${gid}p" cx="34%" cy="26%" r="82%">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".34"/>
      <stop offset=".55" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity=".10"/>
    </radialGradient>
    <filter id="${gid}g" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="1.1" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>`;

  // 立体烫金压纹边框（仅非 mini 牌，避免小牌细节糊成一片）
  const frame = o.mini ? '' : `<g pointer-events="none">
    <rect x="1.4" y="1.4" width="67.2" height="97.2" rx="5" fill="none" stroke="url(#${gid}c)" stroke-width="1.1" opacity=".78"/>
    <rect x="2.8" y="2.8" width="64.4" height="94.4" rx="4" fill="none" stroke="${GOLD}" stroke-width=".4" opacity=".6"/>
    <rect x="2" y="2" width="66" height="96" rx="4.5" fill="url(#${gid}p)"/>
    <path d="M6 10 L6 6 L10 6 M60 6 L64 6 L64 10 M6 90 L6 94 L10 94 M60 94 L64 94 L64 90" fill="none" stroke="url(#${gid}c)" stroke-width=".9" opacity=".8"/>
  </g>`;

  // 角标：标准扑克在「对角两角」显示点数+花色（左上正立 + 右下旋转 180°）。
  // 注意旋转中心必须是 viewBox 中心 (35,50)：若误用 (70,100) 会把右下角标转到画板外，
  // 看起来就只剩左上角一个角标。
  const big = face === 'big' && !o.mini;
  const cornerLabelSize = (joker ? (o.mini ? 12 : 11)
    : (label.length > 1 ? (o.mini ? 12 : 11) : (o.mini ? 15 : 14))) + (big ? 3 : 0);
  const cornerPipSize = (o.mini ? 9 : 8) + (big ? 2 : 0);
  const cornerLeft = joker
    ? `<text x="5" y="13" font-size="${cornerLabelSize}" font-weight="700" fill="${color}" font-family="'DottedSongti',serif">${label}</text>`
    : `<text x="4" y="13" font-size="${cornerLabelSize}" font-weight="700" text-anchor="start" fill="${color}" font-family="'DottedSongti',serif">${label}</text>${pip(8, 19, cornerPipSize, cornerSuit, false, color)}`;
  const corner = `<g>${cornerLeft}</g><g transform="rotate(180 35 50)">${cornerLeft}</g>`;

  // 中央
  let center: string;
  if (joker) {
    center = o.mini
      ? `<text x="35" y="56" font-size="22" font-weight="700" text-anchor="middle" fill="${color}" font-family="serif">${rank === 17 ? '大' : '小'}</text>`
      : jokerFigure(rank, color, gid);
  } else if (o.mini) {
    // 小牌同样按点数画出对应数量的花色（如 8 就画 8 个），不再只画一个大花色；
    // J/Q/K 用小字母（宫廷人像在 32×45 下看不清），A 一个大花色。
    if (rank >= 11 && rank <= 13) {
      center = `<text x="35" y="58" font-size="26" font-weight="700" text-anchor="middle" fill="${color}" font-family="serif">${LABEL[rank]}</text>`;
    } else if (rank === 14) {
      center = pip(35, 50, 30, suit, false, color);
    } else {
      const points = PIPS[rank === 15 ? 2 : rank] ?? [];
      center = points.map(([x, y]) => pip(x, y, 10, suit, y > B, color)).join('');
    }
  } else if (rank === 14) {
    center = pip(35, 50, big ? 44 : 36, suit, false, color);
  } else if (rank >= 11 && rank <= 13) {
    // 经典牌面：立体宫廷人像；字母/大字牌面：大字母 + 花色。
    center = face === 'classic' ? courtFigure(rank, color, gid) : letterCenter(rank, suit, color, big);
  } else {
    // 内部编码 15 = 牌「2」，摆位表按显示点数 2..10 索引
    const points = PIPS[rank === 15 ? 2 : rank] ?? [];
    const ps = big ? 13 : 11;
    center = points.map(([x, y]) => pip(x, y, ps, suit, y > B, color)).join('');
  }

  const glow = gold ? ` filter="url(#${gid}g)"` : '';

  // 只看花色的牌（双面酒馆：点数无意义）：角标、中央都只画花色，一点数字也不出现。
  // 四角对角小花色 + 中央大花色，红黑/四色/代码花色照常跟随主题；金桃（万能）仍是金色发光。
  if (o.suitOnly && !joker) {
    const bigSuit = face === 'big' && !o.mini;
    const cornerSize = o.mini ? 10 : 11 + (bigSuit ? 2 : 0);
    const centerSize = o.mini ? 26 : bigSuit ? 34 : 30;
    const cornerPip = pip(12, 14, cornerSize, suit, false, color);
    return `<div class="dd-card face ${red ? 'red' : 'black'}${gold ? ' gold' : ''} pf-card pf-suit-only${o.mini ? ' mini' : ''}">
    <svg viewBox="0 0 70 100" preserveAspectRatio="xMidYMid meet">${defs}<g${glow}>${frame}
      <g>${cornerPip}</g><g transform="rotate(180 35 50)">${cornerPip}</g>
      ${pip(35, 50, centerSize, suit, false, color)}
    </g></svg>
    ${o.wildMark ? '<span class="gd-wild">百搭</span>' : ''}
    ${o.levelMark ? '<span class="gd-level">级</span>' : ''}
  </div>`;
  }

  return `<div class="dd-card face ${red ? 'red' : 'black'}${gold ? ' gold' : ''} pf-card${o.mini ? ' mini' : ''}">
    <svg viewBox="0 0 70 100" preserveAspectRatio="xMidYMid meet">${defs}<g${glow}>${frame}${corner}${center}</g></svg>
    ${o.wildMark ? '<span class="gd-wild">百搭</span>' : ''}
    ${o.levelMark ? '<span class="gd-level">级</span>' : ''}
  </div>`;
}
