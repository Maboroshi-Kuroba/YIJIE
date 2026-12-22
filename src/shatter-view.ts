import type { ShatterPlan, Shard } from './shatter';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

interface Built {
  shardEls: SVGGElement[];
  sparkEls: SVGCircleElement[];
  rings: { node: SVGCircleElement; delay: number }[];
  flash: SVGCircleElement;
  scorch: SVGCircleElement;
  plan: ShatterPlan;
}

let uid = 0;
let animToken = 0;

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const clamp01 = (t: number) => t < 0 ? 0 : t > 1 ? 1 : t;
/** 单块碎片在总进度 t 下的自身进度（含起飞延迟）。 */
const local = (t: number, delay: number) => clamp01((t - delay) / (1 - delay));
const num = (v: number) => Number(v.toFixed(2));

/** 把一枚棋子按 plan 切成碎片、铺上冲击波与火星，返回可逐帧刷新的元素集合。 */
function build(fxLayer: SVGGElement, plan: ShatterPlan): Built {
  const { x, y, r, sprite } = plan;
  const size = r * 2 + 2;
  const id = `sh${++uid}`;
  const defs = el('defs');

  const flashGrad = el('radialGradient', { id: `${id}-flash` });
  flashGrad.append(
    el('stop', { offset: '0', 'stop-color': '#fffdf2', 'stop-opacity': '1' }),
    el('stop', { offset: '.45', 'stop-color': '#ffd166', 'stop-opacity': '.8' }),
    el('stop', { offset: '1', 'stop-color': '#ff9f43', 'stop-opacity': '0' }),
  );
  const scorchGrad = el('radialGradient', { id: `${id}-scorch` });
  scorchGrad.append(
    el('stop', { offset: '0', 'stop-color': '#3a2513', 'stop-opacity': '.55' }),
    el('stop', { offset: '.55', 'stop-color': '#3a2513', 'stop-opacity': '.18' }),
    el('stop', { offset: '1', 'stop-color': '#3a2513', 'stop-opacity': '0' }),
  );
  defs.append(flashGrad, scorchGrad);

  plan.shards.forEach((s, i) => {
    const clip = el('clipPath', { id: `${id}-c${i}`, clipPathUnits: 'userSpaceOnUse' });
    clip.appendChild(el('polygon', {
      points: s.poly.map(([px, py]) => `${num(x + px)},${num(y + py)}`).join(' '),
    }));
    defs.appendChild(clip);
  });
  fxLayer.appendChild(defs);

  // 焦痕：常驻，碎片飞走后棋盘上仍留一块灼烧的暗印。
  const scorch = el('circle', {
    cx: String(x), cy: String(y), r: num(r * 1.4), fill: `url(#${id}-scorch)`, opacity: '0',
  });
  fxLayer.appendChild(scorch);

  // 冲击波：两圈一前一后扩散，不残留。
  const rings = [0, 0.13].map(delay => ({
    node: el('circle', {
      cx: String(x), cy: String(y), r: '1', fill: 'none',
      stroke: delay ? '#ffe9a8' : '#ffffff', 'stroke-width': '4', opacity: '0',
    }),
    delay,
  }));
  rings.forEach(o => fxLayer.appendChild(o.node));

  const flash = el('circle', { cx: String(x), cy: String(y), r: '1', fill: `url(#${id}-flash)`, opacity: '0' });
  fxLayer.appendChild(flash);

  const sparkEls = plan.sparks.map(s => {
    const c = el('circle', { cx: String(x), cy: String(y), r: num(s.size), fill: s.color, opacity: '0' });
    fxLayer.appendChild(c);
    return c;
  });

  // 每块碎片：外层 g 负责飞散，内层 g 负责裁剪，最里面是完整的棋子图案。
  // 裁剪与图案处于同一坐标系，会随外层 transform 一起移动/旋转。
  const shardEls = plan.shards.map((s, i) => {
    const outerG = el('g', { class: 'shatter-shard' });
    const innerG = el('g', { 'clip-path': `url(#${id}-c${i})` });
    // 底色和描边都放进裁剪层、用圆形而不是多边形：
    // 早先给每块碎片补矩形瓷片底 + 多边形描边，飞散后留下了明显的「方形边缘」。
    // 现在只保留棋子本身的圆形轮廓被切开的碎片，白棋在浅格上仍有实体感但不再有方框。
    innerG.append(
      el('circle', { cx: String(x), cy: String(y), r: num(r * 0.98), fill: 'rgba(255,251,240,.55)' }),
      el('image', {
        href: sprite, x: num(x - size / 2), y: num(y - size / 2),
        width: num(size), height: num(size),
      }),
      el('circle', {
        cx: String(x), cy: String(y), r: num(r * 0.98), fill: 'none',
        stroke: 'rgba(74,54,32,.55)', 'stroke-width': '.8',
      }),
    );
    outerG.appendChild(innerG);
    fxLayer.appendChild(outerG);
    return outerG;
  });

  return { shardEls, sparkEls, rings, flash, scorch, plan };
}

function paint(b: Built, t: number) {
  const { x, y, r, shards, sparks } = b.plan;

  shards.forEach((s: Shard, i) => {
    const u = local(t, s.delay);
    const e = easeOut(u);
    const cx = x + s.cx, cy = y + s.cy;
    const lift = s.lift * Math.sin(Math.PI * u);   // 飞起再落下，终态归零
    const scale = 1 + (s.scale - 1) * e;
    b.shardEls[i].setAttribute('transform',
      `translate(${num(cx + s.dx * e)} ${num(cy + s.dy * e - lift)}) rotate(${num(s.rot * e)}) scale(${num(scale)}) translate(${num(-cx)} ${num(-cy)})`);
    b.shardEls[i].setAttribute('opacity', String(1 + (s.alpha - 1) * e));
  });

  sparks.forEach((s, i) => {
    const u = local(t, s.delay);
    const e = easeOut(u);
    b.sparkEls[i].setAttribute('cx', String(num(x + s.dx * e)));
    b.sparkEls[i].setAttribute('cy', String(num(y + s.dy * e - s.lift * Math.sin(Math.PI * u))));
    b.sparkEls[i].setAttribute('r', String(num(s.size * (1 - 0.65 * e))));
    b.sparkEls[i].setAttribute('opacity', String(num(Math.pow(1 - u, 1.5) * 0.95)));
  });

  b.rings.forEach(({ node, delay }) => {
    const u = local(t, delay);
    const e = easeOut(u);
    node.setAttribute('r', String(num(r * (0.25 + 3.1 * e))));
    node.setAttribute('stroke-width', String(num(4 * (1 - e) + 0.5)));
    node.setAttribute('opacity', String(num((1 - u) * 0.9)));
  });

  const f = easeOut(clamp01(t / 0.45));
  b.flash.setAttribute('r', String(num(r * (0.45 + 2.0 * f))));
  b.flash.setAttribute('opacity', String(num((1 - clamp01(t / 0.45)) * 0.95)));
  b.scorch.setAttribute('opacity', String(num(Math.min(1, t / 0.35) * 0.16)));
}

/** 停止上一局残留的碎裂动画（DOM 重绘前调用）。 */
export function cancelShatter() { animToken++; }

/**
 * 绘制将死碎裂。
 * animate=false 时直接落到终态（复盘、重复重绘、减少动效），碎片永久留在棋盘上。
 */
export function drawShatter(fxLayer: SVGGElement, plan: ShatterPlan, animate: boolean) {
  const b = build(fxLayer, plan);
  if (!animate) { paint(b, 1); return; }
  const token = ++animToken;
  const duration = 760;
  const start = performance.now();
  const frame = (now: number) => {
    if (token !== animToken) return;
    const t = Math.min(1, (now - start) / duration);
    paint(b, t);
    if (t < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
