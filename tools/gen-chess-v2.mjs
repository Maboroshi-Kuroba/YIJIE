/**
 * 生成第二套国际象棋棋子：assets/chess-v2/*.svg
 * 与旧的 assets/chess 完全分开——旧版每颗棋子都画了眼睛和笑嘴，保留作鬼畜素材。
 * 这一套是无表情的标准卡通平面棋子：清晰的棋子轮廓 + 统一底座 + 描边高光。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'assets', 'chess-v2');
fs.mkdirSync(OUT, { recursive: true });

const PAL = {
  white: { body: '#faf4e6', edge: '#4a4038', hi: '#ffffff', lo: '#d6c8ac', trim: '#c9a227' },
  black: { body: '#3b4a63', edge: '#1b2331', hi: '#8496b3', lo: '#243049', trim: '#d9b44a' },
};

const g = (c, inner) => `<g stroke="${c.edge}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${inner}</g>`;

/** 统一底座：椭圆投影 + 有厚度的梯形座 + 上沿高光。 */
function base(c) {
  return `<ellipse cx="24" cy="43.6" rx="14.6" ry="2.1" fill="#000" opacity=".14" stroke="none"/>`
    + `<path d="M9.5 39 Q24 36.3 38.5 39 L38.5 43 Q24 40.3 9.5 43 Z" fill="${c.body}"/>`
    + `<path d="M12 40.3 Q24 38.2 36 40.3" fill="none" stroke="${c.hi}" stroke-width="1.2" opacity=".85"/>`
    + `<path d="M9.5 39 Q24 36.3 38.5 39" fill="none" stroke="${c.edge}" stroke-width="1.8"/>`;
}

/** 每颗棋子主体的轮廓（不含底座），全部不画五官。 */
function body(kind, c) {
  const fill = `fill="${c.body}"`;
  const line = (d, w = 1.2, col = c.hi) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" opacity=".85"/>`;
  switch (kind) {
    case 'P': return `
      <path d="M18.5 38.8 Q19.2 28.5 24 25.8 Q28.8 28.5 29.5 38.8 Z" ${fill}/>
      <circle cx="24" cy="15.5" r="6.1" ${fill}/>
      ${line('M20.4 12.6 Q22.4 10.8 25.6 11.6', 1.5)}
      <path d="M18.3 22.8 Q24 25.5 29.7 22.8 L28.2 26.4 Q24 28 19.8 26.4 Z" ${fill}/>
      ${line('M20.2 34 Q20.8 28.8 22.8 26.6', 1.3)}`;
    case 'R': return `
      <path d="M15.5 20.5 H32.5 L30.4 39 H17.6 Z" ${fill}/>
      <path d="M13 13 H17.2 V9 H21.6 V13 H26.4 V9 H30.8 V13 H35 V21 H13 Z" ${fill}/>
      ${line('M14.2 14.3 H33.8', 1.2)}
      ${line('M16.8 25 H31.2', 1.2)}
      <path d="M17.4 31.5 H30.6" fill="none" stroke="${c.lo}" stroke-width="1.2"/>
      ${line('M19 36 L19.6 26', 1.3)}`;
    case 'N': return `
      <path d="M14.2 38.8 C11.8 30.5 13.8 20.2 21.4 14 L26 6.4 L30 9.2 L33.4 7.2 L35 13.8 C38.4 20.4 35.8 30.8 32.6 38.8 Z" ${fill}/>
      <path d="M22 13.8 Q27 16.6 29 21.4" fill="none" stroke="${c.lo}" stroke-width="1.5"/>
      <path d="M19 18.8 Q23 21 25 24.6" fill="none" stroke="${c.lo}" stroke-width="1.4"/>
      ${line('M33 24.4 L36 26.6', 1.5)}
      ${line('M18 33 Q18.6 27.6 21 23.6', 1.3)}`;
    case 'B': return `
      <path d="M17 38.8 Q18 30.2 24 27.8 Q30 30.2 31 38.8 Z" ${fill}/>
      <path d="M24 6.6 C17 9.6 15.6 19.6 24 23.6 C32.4 19.6 31 9.6 24 6.6 Z" ${fill}/>
      <circle cx="24" cy="5.4" r="2.1" ${fill}/>
      <path d="M18.6 14.6 L28.8 9.4" fill="none" stroke="${c.edge}" stroke-width="1.6"/>
      <path d="M18.2 26.2 Q24 28.8 29.8 26.2 L28.8 29.2 Q24 31 19.2 29.2 Z" ${fill}/>
      ${line('M20.4 16.4 Q21.4 12 24 9.6', 1.3)}`;
    case 'Q': return `
      <path d="M16 38.8 Q17 28.2 24 24.2 Q31 28.2 32 38.8 Z" ${fill}/>
      <path d="M12 18.6 L15 8 L19.5 14 L24 5.4 L28.5 14 L33 8 L36 18.6 Z" ${fill}/>
      <path d="M13 19.2 H35 L33.2 23 H14.8 Z" ${fill}/>
      <circle cx="15" cy="7.4" r="1.7" fill="${c.trim}" stroke="${c.edge}" stroke-width="1"/>
      <circle cx="19.5" cy="13.4" r="1.7" fill="${c.trim}" stroke="${c.edge}" stroke-width="1"/>
      <circle cx="24" cy="4.8" r="1.9" fill="${c.trim}" stroke="${c.edge}" stroke-width="1"/>
      <circle cx="28.5" cy="13.4" r="1.7" fill="${c.trim}" stroke="${c.edge}" stroke-width="1"/>
      <circle cx="33" cy="7.4" r="1.7" fill="${c.trim}" stroke="${c.edge}" stroke-width="1"/>
      ${line('M18.6 34.6 Q19.2 28.6 22 25.6', 1.3)}`;
    case 'K': return `
      <path d="M16 38.8 Q17 26.4 24 21.6 Q31 26.4 32 38.8 Z" ${fill}/>
      <path d="M15 13 Q24 9.4 33 13 L31.4 20.2 Q24 17.8 16.6 20.2 Z" ${fill}/>
      <path d="M24 2.6 V10.6 M20 6.6 H28" fill="none" stroke="${c.edge}" stroke-width="2.9"/>
      <path d="M24 3.4 V9.8 M20.6 6.6 H27.4" fill="none" stroke="${c.trim}" stroke-width="1.2"/>
      <path d="M18.6 31 Q24 33.2 29.4 31" fill="none" stroke="${c.hi}" stroke-width="1.2" opacity=".8"/>
      ${line('M18.8 35 Q19.4 27.6 22 24', 1.3)}`;
    default: throw new Error('unknown kind ' + kind);
  }
}

let count = 0;
for (const side of ['white', 'black']) {
  const c = PAL[side];
  for (const kind of ['K', 'Q', 'R', 'B', 'N', 'P']) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">`
      + g(c, body(kind, c) + base(c)) + `</svg>`;
    fs.writeFileSync(path.join(OUT, `${side}-${kind}.svg`), svg, 'utf8');
    count++;
  }
}
console.log(`generated ${count} svgs -> ${OUT}`);
