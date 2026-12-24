# -*- coding: utf-8 -*-
"""弈界 YIJIE · 立体棋牌全套素材生成器 v2（为 3D / 2.5D / 2D 可切换桌游打底）。

设计要点：
1. 国际象棋 12 枚：车削圆柱体六段光泽（高光带+主色+暗部+右缘反光），金环与高光全部放进
   所属身体段的 <clipPath> 内裁剪 —— 数学上零穿模、零凸出。马采用带下颚凹口、双立耳、
   鼻梁鼻吻与弧形鬃毛的真实 Staunton 侧面像。十字严格对称居中。
2. 中国象棋：黄杨木色圆饼（顶面浅木色 + 纯木色侧壁，不是红底），红方红字红圈、黑方黑字黑圈。
3. 斗兽棋：浅木/象牙色饼体（不红底不蓝底），红方红字红圈、蓝方蓝字蓝圈。
4. 将棋：真实屋形五角（尖顶 + 近似竖直两侧 + 平底），木楔只向下/右下方延伸厚度侧壁；
   所有棋子（含双方王/玉将）字形一律正立，不写死 rotate(180)。
5. 五子棋/围棋/黑白棋/六子棋：白子纯白高光釉面，黑子墨黑漆光；飞行棋高饱和大色块立体飞机。
6. 13 款牌背全部重新绘制：严格中心 (60,84) 与 180° 旋转对称，花纹满版裁进内框，双金线边框对齐。

运行：PYTHONDONTWRITEBYTECODE=1 python tools/gen-art-3d.py
"""
from __future__ import annotations

from pathlib import Path
import xml.etree.ElementTree as ET

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
CJK_FONT = TTFont(ASSETS / "FZKTK.TTF")


def glyph(font: TTFont, char: str, height: float, ink: str, cx: float = 256, cy: float = 256) -> str:
    cmap = font.getBestCmap()
    name = cmap.get(ord(char))
    if name is None:
        raise ValueError(f"字体缺少字符：{char}")
    gs = font.getGlyphSet()
    pen = SVGPathPen(gs)
    gs[name].draw(pen)
    bounds = BoundsPen(gs)
    gs[name].draw(bounds)
    xmin, ymin, xmax, ymax = bounds.bounds
    scale = height / (ymax - ymin)
    tx = cx - (xmin + xmax) / 2 * scale
    ty = cy + (ymin + ymax) / 2 * scale
    return (
        f'<g transform="translate({tx:.2f} {ty:.2f}) scale({scale:.6f} {-scale:.6f})" '
        f'fill="{ink}"><path d="{pen.getCommands()}"/></g>'
    )


def save(folder: str, name: str, svg: str) -> Path:
    out = ASSETS / folder
    out.mkdir(parents=True, exist_ok=True)
    ET.fromstring(svg)
    p = out / f"{name}.svg"
    p.write_text(svg, encoding="utf-8")
    return p


# ===========================================================================
# 一、国际象棋：全 clipPath 防穿模 + 强车削立体感
# ===========================================================================
PAL = {
    "white": dict(
        side_grad="0:#fffdf7,0.18:#f9f0dc,0.42:#e8d6b4,0.68:#c7af86,0.86:#a88e63,1:#d9c49c",
        top_grad="0:#fffefa,0.55:#f7ecd4,1:#d8c19b",
        orb_grad="0:#ffffff,0.32:#fcf5e6,0.68:#e4d0aa,1:#b59b72",
        rim="#8f774f", hi="#ffffff", dark="#6e5839",
    ),
    "black": dict(
        side_grad="0:#c8d2e0,0.18:#6e7a8d,0.42:#353e4e,0.68:#1b212c,0.86:#0d1118,1:#313d4f",
        top_grad="0:#a8b6ca,0.5:#556274,1:#252e3c",
        orb_grad="0:#d6e0ef,0.28:#6b788e,0.62:#293240,1:#0f141d",
        rim="#0b1019", hi="#dce8f7", dark="#090d14",
    ),
}

GOLD_STOPS = "0:#fff7d6,0.22:#f2d27c,0.45:#c99636,0.66:#94661d,0.84:#f5d992,1:#c59438"


def stops(spec: str, horizontal: bool = True) -> str:
    s = "".join(f'<stop offset="{p}" stop-color="{c}"/>' for p, c in (x.split(":") for x in spec.split(",")))
    attrs = 'x1="0" y1="0" x2="1" y2="0"' if horizontal else 'x1="0" y1="0" x2="0" y2="1"'
    return f"<linearGradient {attrs}>{s}</linearGradient>"


def r_grad(spec: str) -> str:
    s = "".join(f'<stop offset="{p}" stop-color="{c}"/>' for p, c in (x.split(":") for x in spec.split(",")))
    return f'<radialGradient cx="32%" cy="26%" r="80%">{s}</radialGradient>'


class ChessBuilder:
    """车削棋子拼装器：每个圆柱段自带侧壁路径与 clipPath，金环/高光只在段内绘制。"""

    def __init__(self, side: str, kind: str):
        self.side = side
        self.kind = kind
        self.p = PAL[side]
        self.uid = f"c{side[0]}{kind}"
        self.defs: list[str] = []
        self.body: list[str] = []
        self.seg = 0

        self.defs.append(stops(self.p["side_grad"]).replace("<linearGradient ", f'<linearGradient id="{self.uid}-body" ', 1))
        self.defs.append(stops("0:#fff8dc,0.22:#e9c766,0.48:#c28f2c,0.72:#8f601b,1:#f2d489").replace("<linearGradient ", f'<linearGradient id="{self.uid}-gold" ', 1))
        # 垂直方向的暗部/反光叠加（叠在 body 上制造顶暗底亮或顶亮底暗）
        self.defs.append(stops("0:#000000,0.25:#000000,1:#ffffff", horizontal=False).replace("<linearGradient ", f'<linearGradient id="{self.uid}-ao" ', 1))
        self.defs.append(r_grad(self.p["top_grad"]).replace("<radialGradient ", f'<radialGradient id="{self.uid}-top" ', 1))
        self.defs.append(r_grad(self.p["orb_grad"]).replace("<radialGradient ", f'<radialGradient id="{self.uid}-orb" ', 1))
        self.defs.append(
            f'<linearGradient id="{self.uid}-gside" x1="0" y1="0" x2="1" y2="0">'
            '<stop offset="0" stop-color="#fff6cf"/><stop offset=".35" stop-color="#e4bc58"/>'
            '<stop offset=".68" stop-color="#9a6a20"/><stop offset="1" stop-color="#f1d07b"/></linearGradient>'
        )
        self.defs.append(
            f'<radialGradient id="{self.uid}-floor" cx="50%" cy="50%" r="50%">'
            '<stop offset="0" stop-color="#07120d" stop-opacity=".48"/>'
            '<stop offset=".62" stop-color="#07120d" stop-opacity=".2"/>'
            '<stop offset="1" stop-color="#07120d" stop-opacity="0"/></radialGradient>'
        )

    @staticmethod
    def ry(r: float) -> float:
        return round(r * 0.24, 2)

    def side_path(self, yT: float, yB: float, rT: float, rB: float) -> str:
        ryB = self.ry(rB)
        ryT = self.ry(rT)
        # 完整闭合圆台侧壁：左上 → 左下 → 下前弧 → 右下 → 右上 → 上前弧回左上
        return (
            f"M{256-rT:.1f} {yT:.1f} L{256-rB:.1f} {yB:.1f} "
            f"C{256-rB:.1f} {yB+1.32*ryB:.1f} {256+rB:.1f} {yB+1.32*ryB:.1f} {256+rB:.1f} {yB:.1f} "
            f"L{256+rT:.1f} {yT:.1f} "
            f"C{256+rT:.1f} {yT+1.32*ryT:.1f} {256-rT:.1f} {yT+1.32*ryT:.1f} {256-rT:.1f} {yT:.1f} Z"
        )

    def slab(self, yT: float, yB: float, rT: float, rB: float,
             bands: list[tuple[float, float]] | None = None,
             flutes: bool = False, gold_side: bool = False, top_ellipse: bool = True) -> str:
        """绘制一个圆柱/圆台段：先画自己，后画的更高段自然叠在顶面椭圆中央，形成真实车削台阶。"""
        self.seg += 1
        sid = f"{self.uid}s{self.seg}"
        d = self.side_path(yT, yB, rT, rB)
        self.defs.append(f'<clipPath id="{sid}"><path d="{d}"/></clipPath>')
        parts: list[str] = []
        fill_ref = f"{self.uid}-gside" if gold_side else f"{self.uid}-body"
        parts.append(f'<path d="{d}" fill="url(#{fill_ref})"/>')
        # 段内左侧柱面高光条 + 右侧环境遮蔽阴影（均在 clipPath 内）
        parts.append(f'<g clip-path="url(#{sid})">')
        lw = max(6, rT * 0.22)
        lx = 256 - rT * 0.58
        parts.append(
            f'<rect x="{lx:.1f}" y="{yT-4:.1f}" width="{lw:.1f}" height="{yB-yT+30:.1f}" '
            f'fill="{self.p["hi"]}" opacity="{".26" if self.side == "white" else ".2"}"/>'
        )
        parts.append(
            f'<rect x="{256 + rT*0.48:.1f}" y="{yT-4:.1f}" width="{rT*0.9:.1f}" height="{yB-yT+40:.1f}" '
            f'fill="{self.p["dark"]}" opacity=".18"/>'
        )
        if flutes:
            for fx in (-0.42, -0.14, 0.14, 0.42):
                x = 256 + rT * fx
                parts.append(f'<path d="M{x:.1f} {yT} L{256+(x-256)*(rB/rT):.1f} {yB+6}" stroke="{self.p["dark"]}" stroke-width="2.2" opacity=".24"/>')
                parts.append(f'<path d="M{x+2.6:.1f} {yT} L{256+(x+2.6-256)*(rB/rT):.1f} {yB+6}" stroke="{self.p["hi"]}" stroke-width="1.2" opacity=".22"/>')
        for by, bh in (bands or []):
            # 按圆台线性插值求该高度的半径，使弧带凸度精确贴合曲面；x 超宽后由 clipPath 裁平
            t = (yB - by) / max(1e-6, (yB - yT))
            rr = rB + (rT - rB) * t
            sag = self.ry(rr) * 1.32
            parts.append(
                f'<path d="M{256-rr*1.4:.1f} {by:.1f} C{256-rr*1.4:.1f} {by+2*sag:.1f} {256+rr*1.4:.1f} {by+2*sag:.1f} {256+rr*1.4:.1f} {by:.1f} '
                f'L{256+rr*1.4:.1f} {by+bh:.1f} C{256+rr*1.4:.1f} {by+bh+2*sag:.1f} {256-rr*1.4:.1f} {by+bh+2*sag:.1f} {256-rr*1.4:.1f} {by+bh:.1f} Z" '
                f'fill="url(#{self.uid}-gold)"/>'
            )
            # 上沿亮线与下沿暗线（贴合同一凸度）
            parts.append(
                f'<path d="M{256-rr*1.4:.1f} {by:.1f} C{256-rr*1.4:.1f} {by+2*sag:.1f} {256+rr*1.4:.1f} {by+2*sag:.1f} {256+rr*1.4:.1f} {by:.1f}" '
                f'fill="none" stroke="#fff7d6" stroke-width="2.2" opacity=".92"/>'
                f'<path d="M{256-rr*1.4:.1f} {by+bh:.1f} C{256-rr*1.4:.1f} {by+bh+2*sag:.1f} {256+rr*1.4:.1f} {by+bh+2*sag:.1f} {256+rr*1.4:.1f} {by+bh:.1f}" '
                f'fill="none" stroke="#5e3d10" stroke-width="2" opacity=".5"/>'
            )
        parts.append("</g>")
        # 侧壁底部与上一段的接触暗线
        parts.append(
            f'<path d="M{256-rB:.1f} {yB:.1f} C{256-rB:.1f} {yB+1.32*self.ry(rB):.1f} {256+rB:.1f} {yB+1.32*self.ry(rB):.1f} {256+rB:.1f} {yB:.1f}" '
            f'fill="none" stroke="{self.p["dark"]}" stroke-width="2" opacity=".38"/>'
        )
        # 顶面椭圆（更高段会盖住中间，留下一圈干净台阶）
        if top_ellipse:
            parts.append(f'<ellipse cx="256" cy="{yT:.1f}" rx="{rT:.1f}" ry="{self.ry(rT):.1f}" fill="url(#{self.uid}-top)" stroke="{self.p["rim"]}" stroke-opacity=".28" stroke-width="1"/>')
        return "".join(parts)

    def top_ellipse(self, yT: float, rT: float) -> str:
        return f'<ellipse cx="256" cy="{yT:.1f}" rx="{rT:.1f}" ry="{self.ry(rT):.1f}" fill="url(#{self.uid}-top)" stroke="{self.p["rim"]}" stroke-opacity=".28" stroke-width="1"/>'

    def orb(self, cy: float, r: float) -> str:
        return (
            f'<circle cx="256" cy="{cy}" r="{r}" fill="url(#{self.uid}-orb)" stroke="{self.p["rim"]}" stroke-opacity=".3" stroke-width="1.2"/>'
            f'<ellipse cx="{256-r*0.34:.1f}" cy="{cy-r*0.42:.1f}" rx="{r*0.32:.1f}" ry="{r*0.19:.1f}" fill="#ffffff" opacity="{".58" if self.side == "white" else ".48"}" transform="rotate(-28 {256-r*0.34:.1f} {cy-r*0.42:.1f})"/>'
        )

    def base(self) -> str:
        return (
            f'<ellipse cx="266" cy="468" rx="144" ry="26" fill="url(#{self.uid}-floor)"/>'
            + self.slab(434, 460, 116, 126, gold_side=False)
            + self.slab(408, 436, 102, 112)
            + self.slab(384, 410, 86, 100, bands=[(391, 8)])
        )

    def build(self) -> str:
        k = self.kind
        b = self.base()
        if k == "P":
            b += self.slab(290, 386, 36, 66, bands=[(338, 14)])
            b += self.slab(270, 292, 46, 50)
            b += self.orb(206, 62)
        elif k == "R":
            b += self.slab(232, 386, 62, 76, bands=[(332, 16)], flutes=True)
            b += self.slab(210, 234, 86, 88)
            b += self.slab(124, 212, 92, 74, bands=[(190, 14)], top_ellipse=False)
            # 城垛先画，顶面椭圆后画：城垛平底被椭圆顶面自然盖住，严丝合缝坐在城墙上
            for mx, mw in [(164, 30), (207, 32), (273, 32), (318, 30)]:
                cxm = mx + mw / 2
                surf_y = 124 - self.ry(92) * max(0.0, 1 - ((cxm - 256) / 92) ** 2) ** 0.5
                my = surf_y - 26
                bottom = surf_y + 12
                b += (
                    f'<path d="M{mx} {my:.1f} L{mx+mw} {my:.1f} L{mx+mw} {bottom:.1f} L{mx} {bottom:.1f} Z" fill="url(#{self.uid}-body)" stroke="{self.p["rim"]}" stroke-opacity=".3" stroke-width="1"/>'
                    f'<path d="M{mx+mw*0.62:.1f} {my:.1f} L{mx+mw} {my:.1f} L{mx+mw} {bottom:.1f} L{mx+mw*0.62:.1f} {bottom:.1f} Z" fill="{self.p["dark"]}" opacity=".2"/>'
                    f'<rect x="{mx}" y="{my:.1f}" width="{mw}" height="4.5" fill="{self.p["hi"]}" opacity=".45"/>'
                )
            b += self.top_ellipse(124, 92)
        elif k == "B":
            b += self.slab(266, 386, 44, 68, bands=[(336, 15)])
            b += self.slab(246, 268, 58, 62)
            # 主教帽水滴尖顶（精确对称）
            mitre_d = (
                "M206 246 C190 212 196 168 226 128 C240 110 251 98 256 94 "
                "C261 98 272 110 286 128 C316 168 322 212 306 246 "
                "C306 262 206 262 206 246 Z"
            )
            mid = f"{self.uid}-mitre"
            self.defs.append(f'<clipPath id="{mid}"><path d="{mitre_d}"/></clipPath>')
            sag_m = 14
            b += (
                f'<path d="{mitre_d}" fill="url(#{self.uid}-body)" stroke="{self.p["rim"]}" stroke-opacity=".3" stroke-width="1.2"/>'
                f'<g clip-path="url(#{mid})">'
                f'<path d="M214 246 C206 210 214 168 244 116" fill="none" stroke="#ffffff" stroke-width="12" opacity="{".26" if self.side == "white" else ".18"}" stroke-linecap="round"/>'
                # 斜切口：宽暗槽 + 金线内沿，裁剪在帽体内绝不外溢
                f'<path d="M218 198 L292 144" stroke="{self.p["dark"]}" stroke-width="11" opacity=".38" stroke-linecap="round"/>'
                f'<path d="M219 194 L291 140" stroke="url(#{self.uid}-gold)" stroke-width="4" stroke-linecap="round"/>'
                f'<path d="M200 238 C200 252 312 252 312 238 L312 254 C312 268 200 268 200 254 Z" fill="url(#{self.uid}-gold)"/>'
                f"</g>"
            )
            b += self.orb(76, 16)
        elif k == "Q":
            b += self.slab(260, 386, 48, 72, bands=[(330, 16), (308, 7)])
            b += self.slab(238, 262, 66, 70)
            # 杯形冠托
            cup_d = "M160 168 Q168 206 196 240 L316 240 Q344 206 352 168 Z"
            cid = f"{self.uid}-cup"
            self.defs.append(f'<clipPath id="{cid}"><path d="{cup_d}"/></clipPath>')
            b += (
                f'<path d="{cup_d}" fill="url(#{self.uid}-body)"/>'
                f'<g clip-path="url(#{cid})">'
                f'<path d="M172 170 Q180 206 202 238" fill="none" stroke="#ffffff" stroke-width="12" opacity=".24"/>'
                f'<path d="M154 214 C154 228 358 228 358 214 L358 232 C358 246 154 246 154 232 Z" fill="url(#{self.uid}-gold)"/>'
                "</g>"
                f'<ellipse cx="256" cy="240" rx="62" ry="14" fill="none" stroke="{self.p["dark"]}" stroke-width="1.6" opacity=".3"/>'
            )
            # 五点对称王冠：尖顶在 x=164,210,256,302,348，中心最高
            crown_d = (
                "M158 172 L162 108 L185.5 150 L210 104 L233 152 L256 92 "
                "L279 152 L302 104 L326.5 150 L350 108 L354 172 "
                "C354 188 158 188 158 172 Z"
            )
            qid = f"{self.uid}-crown"
            self.defs.append(f'<clipPath id="{qid}"><path d="{crown_d}"/></clipPath>')
            b += (
                f'<path d="{crown_d}" fill="url(#{self.uid}-body)" stroke="{self.p["rim"]}" stroke-opacity=".32" stroke-width="1.2"/>'
                f'<g clip-path="url(#{qid})">'
                f'<path d="M256 92 L279 152 L302 104 L326.5 150 L350 108 L354 172 L256 172 Z" fill="{self.p["dark"]}" opacity=".14"/>'
                f'<rect x="152" y="162" width="208" height="22" fill="url(#{self.uid}-gold)"/>'
                f'<path d="M152 162 H360" stroke="#fff6d0" stroke-width="2.4"/>'
                "</g>"
            )
            for px, py, pr in [(162, 105, 8), (210, 101, 8.5), (256, 88, 10.5), (302, 101, 8.5), (350, 105, 8)]:
                b += f'<circle cx="{px}" cy="{py}" r="{pr}" fill="url(#{self.uid}-gold)" stroke="#7c5516" stroke-opacity=".4" stroke-width="1"/>'
        elif k == "K":
            b += self.slab(254, 386, 52, 76, bands=[(328, 16), (306, 7)])
            b += self.slab(232, 256, 68, 72)
            b += self.slab(180, 234, 84, 66, bands=[(212, 12)])
            b += self.slab(166, 182, 56, 70)
            # 严格居中十字：竖柱底部嵌在顶环椭圆内，对称轴 x=256
            cross_d = "M246 72 L266 72 L266 96 L292 96 L292 116 L266 116 L266 172 L246 172 L246 116 L220 116 L220 96 L246 96 Z"
            kid = f"{self.uid}-cross"
            self.defs.append(f'<clipPath id="{kid}"><path d="{cross_d}"/></clipPath>')
            b += (
                f'<path d="{cross_d}" fill="url(#{self.uid}-body)" stroke="{self.p["rim"]}" stroke-opacity=".4" stroke-width="1.2" stroke-linejoin="round"/>'
                f'<g clip-path="url(#{kid})">'
                f'<rect x="246" y="68" width="7" height="86" fill="#ffffff" opacity=".42"/>'
                f'<rect x="220" y="94" width="72" height="6" fill="#ffffff" opacity=".38"/>'
                f'<rect x="260" y="68" width="34" height="86" fill="{self.p["dark"]}" opacity=".16"/>'
                "</g>"
            )
        elif k == "N":
            b += self.slab(290, 386, 64, 76, bands=[(334, 16)])
            b += self.slab(268, 292, 78, 82)
            b += self.knight_head()
        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="96" height="96">'
            f'<defs>{"".join(self.defs)}</defs>{b}{self.body}</svg>'
        )
        return svg

    def knight_head(self) -> str:
        """面朝左的 Staunton 马首：双立耳、鼻梁、鼻吻、下颚凹口、弧形鬃毛，金络辔点缀。"""
        head_d = (
            "M186 274 "
            "C196 260 206 246 208 232 "
            "C210 218 202 214 192 222 "   # 下颚凹口（喉部收进）
            "C180 232 164 238 150 236 "
            "C134 234 126 222 134 210 "   # 圆润鼻吻
            "C148 192 164 172 180 146 "   # 挺直鼻梁
            "C192 124 206 104 224 88 "    # 额头
            "L236 50 L252 78 "            # 前立耳
            "L274 56 L280 92 "            # 后立耳
            "C304 114 322 150 326 190 "   # 后颈颅线
            "C330 224 326 250 318 272 "
            "C276 282 222 282 186 274 Z"
        )
        nid = f"{self.uid}-horse"
        self.defs.append(f'<clipPath id="{nid}"><path d="{head_d}"/></clipPath>')
        # 鬃毛波浪（沿后颈线内侧）
        mane = ""
        for i, (mx, my) in enumerate([(286, 96), (300, 122), (308, 150), (313, 178), (316, 206), (314, 234), (308, 256)]):
            mane += (
                f'<path d="M{mx-16} {my-8} Q{mx+8} {my-2} {mx-10} {my+20}" '
                f'fill="none" stroke="{self.p["dark"]}" stroke-width="7" opacity=".24" stroke-linecap="round"/>'
                f'<path d="M{mx-18} {my-10} Q{mx+4} {my-4} {mx-12} {my+18}" '
                f'fill="none" stroke="{self.p["hi"]}" stroke-width="2.4" opacity=".38" stroke-linecap="round"/>'
            )
        return (
            # 马首厚度投影（向右微偏移增强 3D 体积，完全在身体底座上方）
            f'<path d="{head_d}" fill="{self.p["dark"]}" opacity=".22" transform="translate(7 4)"/>'
            f'<path d="{head_d}" fill="url(#{self.uid}-body)" stroke="{self.p["rim"]}" stroke-opacity=".38" stroke-width="1.6" stroke-linejoin="round"/>'
            f'<g clip-path="url(#{nid})">'
            # 右后侧整体暗面（头部圆柱体积感）
            f'<rect x="262" y="40" width="90" height="250" fill="{self.p["dark"]}" opacity=".2"/>'
            # 额鼻梁高光长带
            f'<path d="M232 88 C214 110 196 136 180 162 C166 184 152 198 140 210" fill="none" stroke="#ffffff" stroke-width="10" opacity="{".34" if self.side == "white" else ".22"}" stroke-linecap="round"/>'
            # 面颊鼓起的高光
            f'<ellipse cx="236" cy="190" rx="26" ry="18" fill="#ffffff" opacity=".14" transform="rotate(-18 236 190)"/>'
            + mane +
            # 金色络辔（额带 + 鼻革 + 颊带），复古又立体
            f'<path d="M198 132 C220 142 250 144 278 134" fill="none" stroke="url(#{self.uid}-gold)" stroke-width="6" stroke-linecap="round"/>'
            f'<path d="M158 184 C184 194 210 200 232 204" fill="none" stroke="url(#{self.uid}-gold)" stroke-width="5" stroke-linecap="round"/>'
            f'<path d="M228 138 C224 164 222 186 226 204" fill="none" stroke="url(#{self.uid}-gold)" stroke-width="4.5" stroke-linecap="round"/>'
            # 颈根金环托（与底座台阶吻合）
            f'<path d="M170 262 C210 276 296 276 336 260 L336 276 C296 292 210 292 170 278 Z" fill="url(#{self.uid}-gold)"/>'
            "</g>"
            # 耳窝阴影
            f'<path d="M238 60 L244 78 L250 72 Z" fill="{self.p["dark"]}" opacity=".42"/>'
            # 雕刻感眼睛（小而聚神，不卡通）
            f'<ellipse cx="222" cy="142" rx="6.2" ry="4.6" fill="{self.p["dark"]}" opacity=".82" transform="rotate(-14 222 142)"/>'
            f'<circle cx="220" cy="140.6" r="1.6" fill="#ffffff" opacity=".85"/>'
            # 鼻孔雕刻凹点（深棕小弧而非大黑洞）
            f'<path d="M146 214 Q154 210 158 218" fill="none" stroke="{self.p["dark"]}" stroke-width="3.4" stroke-linecap="round" opacity=".62"/>'
            # 嘴线
            f'<path d="M134 224 Q150 228 166 224" fill="none" stroke="{self.p["dark"]}" stroke-width="2" stroke-linecap="round" opacity=".4"/>'
        )


def gen_chess() -> int:
    n = 0
    for side in ("white", "black"):
        for kind in ("K", "Q", "R", "B", "N", "P"):
            save("chess-v3", f"{side}-{kind}", ChessBuilder(side, kind).build())
            n += 1
    return n


# ===========================================================================
# 二、中国象棋 / 斗兽棋：木色饼体（非红底），厚木侧壁 + 细色环 + 烘焙字形
# ===========================================================================
WOOD_DEFS = (
    '<linearGradient id="woodWall" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#d8b67c"/><stop offset=".25" stop-color="#f0d7a6"/>'
    '<stop offset=".55" stop-color="#cfa86c"/><stop offset=".85" stop-color="#9e783f"/>'
    '<stop offset="1" stop-color="#c49c60"/></linearGradient>'
    '<radialGradient id="woodFace" cx="38%" cy="30%" r="76%">'
    '<stop offset="0" stop-color="#fff7e2"/><stop offset=".52" stop-color="#f6e4bd"/>'
    '<stop offset="1" stop-color="#e5c78f"/></radialGradient>'
    '<linearGradient id="woodGold" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#fff3cf"/><stop offset=".5" stop-color="#d9b35f"/>'
    '<stop offset="1" stop-color="#9f7731"/></linearGradient>'
    '<radialGradient id="woodFloor" cx="50%" cy="50%" r="50%">'
    '<stop offset="0" stop-color="#000" stop-opacity=".34"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>'
)


def wood_disc(rim: str, ink: str, char: str, ring_color: str) -> str:
    """黄杨木圆饼：顶面永远是浅木色，侧壁是木色渐变，只有细圈与字用红/黑/蓝。"""
    g = (
        f'<g transform="translate(0 5)" opacity=".42">{glyph(CJK_FONT, char, 232, "#fffdf5")}</g>'
        + glyph(CJK_FONT, char, 232, ink)
    )
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="96" height="96">'
        f"<defs>{WOOD_DEFS}</defs>"
        '<ellipse cx="268" cy="464" rx="204" ry="34" fill="url(#woodFloor)"/>'
        # 木圆柱侧壁（顶 256,254 r=204，底 256,306 r=204）
        '<path d="M52 256 L52 310 C52 422 460 422 460 310 L460 256 Z" fill="url(#woodWall)"/>'
        '<path d="M52 310 C52 422 460 422 460 310" fill="none" stroke="#7c5a2c" stroke-width="4" opacity=".55"/>'
        # 顶面纯木色（不掺 rim 色！）
        f'<ellipse cx="256" cy="256" rx="204" ry="204" fill="url(#woodFace)" stroke="{rim}" stroke-opacity=".3" stroke-width="2"/>'
        f'<ellipse cx="256" cy="256" rx="188" ry="188" fill="none" stroke="{ring_color}" stroke-width="9"/>'
        f'<ellipse cx="256" cy="256" rx="172" ry="172" fill="none" stroke="{ring_color}" stroke-width="2" opacity=".65"/>'
        # 左上柔光弧
        '<path d="M90 214 C112 134 172 86 248 78" fill="none" stroke="#ffffff" stroke-width="12" opacity=".48" stroke-linecap="round"/>'
        + g + "</svg>"
    )


XIANGQI = {
    0: {"K": "帅", "A": "仕", "B": "相", "N": "马", "R": "车", "C": "炮", "P": "兵"},
    1: {"K": "将", "A": "士", "B": "象", "N": "马", "R": "车", "C": "炮", "P": "卒"},
}


def gen_xiangqi() -> int:
    n = 0
    for owner in (0, 1):
        prefix = "red" if owner == 0 else "black"
        rim = "#b93a30" if owner == 0 else "#2d333c"
        ink = "#c3241d" if owner == 0 else "#20252d"
        ring = "#c93028" if owner == 0 else "#2b313a"
        for kind, char in XIANGQI[owner].items():
            save("xiangqi-v2", f"{prefix}-{kind}", wood_disc(rim, ink, char, ring))
            n += 1
    return n


ANIMAL = {
    "象": "elephant", "狮": "lion", "虎": "tiger", "豹": "leopard",
    "狼": "wolf", "狗": "dog", "猫": "cat", "鼠": "mouse",
}


def gen_animal() -> int:
    n = 0
    for owner, prefix in ((0, "red"), (1, "blue")):
        rim = "#c42d25" if owner == 0 else "#1d5cc4"
        ink = "#c4231c" if owner == 0 else "#1955bd"
        ring = rim
        for char, name in ANIMAL.items():
            save("animal-v2", f"{prefix}-{name}", wood_disc(rim, ink, char, ring))
            n += 1
    return n


# ===========================================================================
# 三、将棋：屋形五角（非正五边形）+ 木楔厚度 + 全部字形正立
# ===========================================================================
# 尖顶、两肩角，两侧边近似竖直微张，平底 —— 经典将棋驹的「屋根型五角形」
SHOGI_OUTER = [(256, 26), (448, 170), (438, 476), (74, 476), (64, 170)]
SHOGI_INNER = [(256, 52), (428, 182), (419, 450), (93, 450), (84, 182)]


def pts_str(pts: list[tuple[float, float]]) -> str:
    return " ".join(f"{x},{y}" for x, y in pts)


def shogi_ink(char, ink: str) -> str:
    if isinstance(char, tuple):
        top, bottom = char
        return (
            f'<g transform="translate(0 -60)">{glyph(CJK_FONT, top, 118, ink)}</g>'
            f'<g transform="translate(0 70)">{glyph(CJK_FONT, bottom, 118, ink)}</g>'
        )
    return glyph(CJK_FONT, char, 236, ink, cy=266)


SHOGI_BASE = {"R": "飛", "B": "角", "G": "金", "S": "銀", "N": "桂", "L": "香", "P": "歩"}
SHOGI_PROMO = {"R": "龍", "B": "馬", "S": "全", "N": "圭", "L": "杏", "P": "と"}


def gen_shogi() -> int:
    n = 0
    # 木楔侧壁：底部向下延伸 22px 形成真实的「厚木楔」侧面（左右两条斜边与底边构成侧面梯形）
    side_wedge = (
        '<polygon points="74,476 438,476 444,498 68,498" fill="url(#wsideB)"/>'
        '<polygon points="448,170 438,476 444,498 454,192" fill="url(#wsideR)"/>'
    )
    for owner in (0, 1):
        king = "玉" if owner == 0 else "王"
        groups = [(SHOGI_BASE | {"K": king}, False), (SHOGI_PROMO, True)]
        for mapping, is_promo in groups:
            ink = "#c6241d" if is_promo else "#1f2329"
            for kind, char in mapping.items():
                name = f"{owner}-{kind}p" if is_promo else f"{owner}-{kind}"
                svg = (
                    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="96" height="96">'
                    '<defs>'
                    '<linearGradient id="wood" x1="0" y1="0" x2="1" y2="1">'
                    '<stop offset="0" stop-color="#fff5de"/><stop offset=".45" stop-color="#f6e2bc"/><stop offset="1" stop-color="#e2c28a"/></linearGradient>'
                    '<linearGradient id="wsideB" x1="0" y1="0" x2="0" y2="1">'
                    '<stop offset="0" stop-color="#b8915b"/><stop offset="1" stop-color="#8a6638"/></linearGradient>'
                    '<linearGradient id="wsideR" x1="0" y1="0" x2="1" y2="1">'
                    '<stop offset="0" stop-color="#c49f6b"/><stop offset="1" stop-color="#8f6b3d"/></linearGradient>'
                    '<radialGradient id="floor" cx="50%" cy="50%" r="50%">'
                    '<stop offset="0" stop-color="#000" stop-opacity=".34"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>'
                    '</defs>'
                    '<ellipse cx="264" cy="498" rx="188" ry="24" fill="url(#floor)"/>'
                    + side_wedge +
                    f'<polygon points="{pts_str(SHOGI_OUTER)}" fill="url(#wood)" stroke="#5a4228" stroke-width="6" stroke-linejoin="round"/>'
                    # 顶面内侧高光棱线（增强倒角立体感）
                    f'<polygon points="{pts_str(SHOGI_INNER)}" fill="none" stroke="#fffaf0" stroke-width="4" opacity=".65" stroke-linejoin="round"/>'
                    '<path d="M104 232 Q256 210 408 232 M110 348 Q256 330 402 348" fill="none" stroke="#c9a472" stroke-width="2" opacity=".3"/>'
                    # 所有字形一律正立（不 rotate），由棋盘翻转坐标时仍保持正立
                    + shogi_ink(char, ink) +
                    "</svg>"
                )
                save("shogi-v2", name, svg)
                n += 1
    return n


# ===========================================================================
# 四、五子棋 / 围棋 / 黑白棋 / 六子棋 / 跳棋 / 四子棋 与 飞行棋
# ===========================================================================
STONE_DEFS = (
    '<radialGradient id="floor" cx="50%" cy="50%" r="50%">'
    '<stop offset="0" stop-color="#000" stop-opacity=".34"/>'
    '<stop offset=".7" stop-color="#000" stop-opacity=".14"/>'
    '<stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>'
)


def stone_svg(c1: str, c2: str, c3: str, edge: str, shine: float, mid_stop: str = "0.62") -> str:
    shine = float(shine)
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="96" height="96">'
        f"<defs>{STONE_DEFS}"
        f'<radialGradient id="s" cx="36%" cy="28%" r="74%">'
        f'<stop offset="0" stop-color="{c1}"/><stop offset="{mid_stop}" stop-color="{c2}"/>'
        f'<stop offset="1" stop-color="{c3}"/></radialGradient>'
        f'<linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="{c2}"/><stop offset="1" stop-color="{c3}"/></linearGradient>'
        "</defs>"
        '<ellipse cx="262" cy="450" rx="182" ry="28" fill="url(#floor)"/>'
        f'<circle cx="256" cy="262" r="204" fill="{edge}"/>'
        f'<circle cx="256" cy="254" r="198" fill="url(#rim)"/>'
        f'<circle cx="256" cy="248" r="190" fill="url(#s)"/>'
        f'<ellipse cx="188" cy="160" rx="66" ry="34" fill="#ffffff" opacity="{shine}" transform="rotate(-28 188 160)"/>'
        f'<circle cx="158" cy="138" r="13" fill="#ffffff" opacity="{min(0.95, shine + 0.15):.2f}"/>'
        '<path d="M106 328 A174 174 0 0 0 406 328" fill="none" stroke="#ffffff" stroke-width="8" opacity=".28" stroke-linecap="round"/>'
        "</svg>"
    )


def gen_stones() -> int:
    n = 0
    presets = {
        # 白子：0~62% 几乎纯白，边缘也只到 #e4ebf4（绝不变灰），配干净细灰边保证在白底上也清晰
        "black": ("#6e7c92", "#283242", "#0b1018", "#090d13", ".5", "0.5"),
        "white": ("#ffffff", "#fbfdff", "#e3eaf3", "#aeb9c8", ".88", "0.72"),
        "red": ("#ffb5ab", "#e83b2e", "#9c1d15", "#6d120c", ".62", "0.55"),
        "blue": ("#a8ceff", "#1f70e8", "#124296", "#0a2c68", ".62", "0.55"),
        "yellow": ("#fff2b0", "#f6c51f", "#a87f0b", "#785906", ".65", "0.55"),
    }
    for game, names in (
        ("gomoku", ("black", "white")), ("weiqi", ("black", "white")),
        ("reversi", ("black", "white")), ("connect6", ("black", "white")),
        ("checkers", ("red", "blue")), ("connect4", ("red", "yellow")),
    ):
        for name in names:
            save(game, name, stone_svg(*presets[name]))
            n += 1
    return n


def gen_flight() -> int:
    """饱满立体飞机棋子：机身机翼大面积高饱和纯色，座舱深色玻璃，机底同色光环，远观一眼分红蓝。"""
    n = 0
    specs = {
        "red": dict(main="#ef2b20", light="#ff8a80", dark="#9a120b", line="#6b0a05", glow="#ff3b30"),
        "blue": dict(main="#0f66f0", light="#7dc0ff", dark="#083c94", line="#052866", glow="#2b82ff"),
    }
    for name, c in specs.items():
        plane_d = (
            "M256 26 C286 26 302 86 304 152 L312 232 L454 300 "
            "C464 306 464 322 454 328 L446 332 L310 308 L308 388 "
            "L362 426 L362 458 L256 436 L150 458 L150 426 L204 388 "
            "L202 308 L66 332 L58 328 C48 322 48 306 58 300 "
            "L200 232 L208 152 C210 86 226 26 256 26 Z"
        )
        svg = (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="96" height="96">'
            f"<defs>{STONE_DEFS}"
            f'<linearGradient id="p" x1="0" y1="0" x2="1" y2="1">'
            f'<stop offset="0" stop-color="{c["light"]}"/><stop offset=".38" stop-color="{c["main"]}"/><stop offset="1" stop-color="{c["dark"]}"/></linearGradient>'
            f'<linearGradient id="pBody" x1="0" y1="0" x2="1" y2="0">'
            f'<stop offset="0" stop-color="{c["light"]}"/><stop offset=".35" stop-color="{c["main"]}"/><stop offset=".8" stop-color="{c["dark"]}"/><stop offset="1" stop-color="{c["main"]}"/></linearGradient>'
            "</defs>"
            '<ellipse cx="256" cy="462" rx="172" ry="26" fill="url(#floor)"/>'
            # 同色系底座光环，让飞机在任何格子上都「带色落地」
            f'<ellipse cx="256" cy="440" rx="132" ry="22" fill="{c["glow"]}" opacity=".42"/>'
            f'<ellipse cx="256" cy="438" rx="106" ry="16" fill="{c["main"]}" stroke="{c["dark"]}" stroke-width="4"/>'
            f'<path d="{plane_d}" fill="url(#p)" stroke="{c["line"]}" stroke-width="10" stroke-linejoin="round"/>'
            # 机身中段立体高光柱（窄长而非大圆斑）
            f'<path d="M256 36 C244 48 234 96 232 158 L230 398 L256 416 Z" fill="{c["light"]}" opacity=".55"/>'
            f'<path d="M256 36 C270 48 278 96 280 158 L282 398 L256 416 Z" fill="{c["dark"]}" opacity=".32"/>'
            # 深色玻璃座舱罩（清晰航空特征，不再用白圆点）
            f'<ellipse cx="256" cy="168" rx="22" ry="34" fill="#162c44" stroke="{c["line"]}" stroke-width="4"/>'
            '<ellipse cx="249" cy="156" rx="8" ry="14" fill="#bfe4ff" opacity=".78" transform="rotate(-16 249 156)"/>'
            # 机翼前缘高光
            f'<path d="M66 304 L202 244 M310 244 L446 304" stroke="{c["light"]}" stroke-width="6" opacity=".8" stroke-linecap="round"/>'
            "</svg>"
        )
        save("flight", name, svg)
        n += 1
    return n


# ===========================================================================
# 五、13 款牌背：全部重绘，严格中心对称 + 180° 旋转对称 + 内框裁剪 + 对齐双金框
# ===========================================================================
CARD_GOLD = (
    '<linearGradient id="cGold" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#fff4cc"/><stop offset=".42" stop-color="#ddb35c"/>'
    '<stop offset=".75" stop-color="#9f7328"/><stop offset="1" stop-color="#f3d78d"/></linearGradient>'
)

CARD_SPECS: dict[str, dict] = {
    # file: { bg, frame, motif, accent }
    "back": dict(bg=("0:#2f4f6e,0.5:#446d92,1:#274259"), frame="#b8d3e8", theme="yuci"),
    "back-yuci-red": dict(bg=("0:#7f2d38,0.5:#9d3a47,1:#6a222c"), frame="#f0c6ca", theme="yuci"),
    "back-yuci-floral": dict(bg=("0:#264f45,0.5:#34685b,1:#1d4038"), frame="#c8e6d4", theme="floral"),
    "back-kaito": dict(bg=("0:#fbf8f0,0.5:#f4efe2,1:#e6dec9"), frame="#b88a2e", theme="kaito", dark=True),
    "back-bicycle": dict(bg=("0:#1c3f7d,0.5:#28569e,1:#152f5f"), frame="#d9e6fa", theme="bicycle"),
    "back-liuqian": dict(bg=("0:#1d1f2c,0.5:#2c3044,1:#13141d"), frame="#d9b35f", theme="mirror"),
    "back-amuro-brown": dict(bg=("0:#5d3d26,0.5:#7a5134,1:#462c1b"), frame="#e8c88e", theme="bourbon"),
    "back-amuro-blue": dict(bg=("0:#1b3d73,0.5:#285697,1:#122b54"), frame="#f2cf5b", theme="amuroblue"),
    "back-gold": dict(bg=("0:#211c12,0.5:#15120c,1:#0d0b07"), frame="#e8c566", theme="gold"),
    "back-neon": dict(bg=("0:#0c1526,0.5:#101f38,1:#070d1a"), frame="#3ff0c8", theme="neon"),
    "back-cny": dict(bg=("0:#c92620,0.5:#b31d18,1:#8e1410"), frame="#f6cf62", theme="cny"),
    "back-xmas": dict(bg=("0:#155241,0.5:#1d6b53,1:#0f3c30"), frame="#f0cf6e", theme="xmas"),
    "back-nebula": dict(bg=("0:#3c2470,0.5:#25164a,1:#130b29"), frame="#b9a6f5", theme="nebula"),
}


def card_back_svg(spec: dict) -> str:
    theme = spec["theme"]
    stops_bg = ",".join(spec["bg"].split(","))
    bg_def = (
        f'<radialGradient id="bg" cx="50%" cy="50%" r="76%">'
        + "".join(f'<stop offset="{p}" stop-color="{c}"/>' for p, c in (x.split(":") for x in stops_bg.split(",")))
        + "</radialGradient>"
    )
    fc = spec["frame"]
    gold_line = "url(#cGold)" if theme in ("gold", "cny", "kaito", "liuqian", "xmas") else fc
    parts: list[str] = []

    # 内框裁剪，所有满版花纹一律裁剪在圆角内框中，绝不越界跑偏
    pat: list[str] = []
    if theme == "yuci":
        # 经典对称几何八瓣花窗满版
        for x in (20, 44, 76, 100):
            for y in (22, 44, 66, 102, 124, 146):
                pat.append(f'<path d="M{x} {y-9} L{x+6} {y} L{x} {y+9} L{x-6} {y} Z" fill="none" stroke="{fc}" stroke-width=".8" opacity=".34"/>')
        pat.append(
            f'<circle cx="60" cy="84" r="33" fill="none" stroke="{fc}" stroke-width="1.4"/>'
            f'<circle cx="60" cy="84" r="28" fill="none" stroke="{fc}" stroke-width=".7" opacity=".8"/>'
            + "".join(f'<g transform="rotate({a} 60 84)"><ellipse cx="60" cy="66" rx="5.5" ry="14" fill="none" stroke="{fc}" stroke-width="1.2"/></g>' for a in range(0, 360, 45))
            + f'<circle cx="60" cy="84" r="6" fill="{fc}" opacity=".85"/>'
        )
    elif theme == "floral":
        for x in range(16, 115, 22):
            for y in range(16, 158, 24):
                ox = x + (11 if (y // 24) % 2 else 0)
                pat.append(f'<circle cx="{ox}" cy="{y}" r="4.5" fill="none" stroke="{fc}" stroke-width=".6" opacity=".3"/>')
        petals = "".join(f'<g transform="rotate({a} 60 84)"><ellipse cx="60" cy="63" rx="9" ry="17" fill="{fc}" opacity=".22" stroke="{fc}" stroke-width="1.2"/></g>' for a in range(0, 360, 45))
        pat.append(f'<circle cx="60" cy="84" r="35" fill="none" stroke="{fc}" stroke-width="1.6"/>' + petals + f'<circle cx="60" cy="84" r="10" fill="{fc}" opacity=".8"/>')
    elif theme == "kaito":
        # 黑羽快斗：怪盗扑克四花色菱格 + 中央礼帽剪影与星芒（对称居中）
        for x in range(-10, 135, 24):
            pat.append(f'<path d="M{x} 0 L{x+80} 168 M{x+80} 0 L{x} 168" stroke="#2b3446" stroke-width=".7" opacity=".18"/>')
        for x in (22, 98):
            for y in (26, 142):
                pat.append(f'<path d="M{x} {y-7} L{x+6} {y} L{x} {y+7} L{x-6} {y} Z" fill="#c92c38"/>')
        hat = (
            '<path d="M42 92 L45 64 L75 64 L78 92 Z" fill="#202736"/>'
            '<ellipse cx="60" cy="93" rx="25" ry="5.5" fill="#202736"/>'
            '<rect x="44" y="82" width="32" height="6" fill="#c92c38"/>'
            '<path d="M60 38 L62.6 45 L70 46.5 L64.4 51.4 L66 59 L60 55 L54 59 L55.6 51.4 L50 46.5 L57.4 45 Z" fill="#d9a838"/>'
        )
        pat.append(f'<circle cx="60" cy="82" r="36" fill="#ffffff" stroke="#d9a838" stroke-width="2"/>' + hat)
    elif theme == "bicycle":
        for x in range(-20, 150, 20):
            for y in range(0, 170, 20):
                pat.append(f'<circle cx="{x}" cy="{y}" r="7" fill="none" stroke="{fc}" stroke-width=".55" opacity=".28"/>')
        rings = "".join(f'<circle cx="60" cy="84" r="{r}" fill="none" stroke="{fc}" stroke-width="{w}" opacity="{o}"/>' for r, w, o in [(38, 1.4, .9), (32, .8, .8), (20, 1.2, .9)])
        star = '<path d="M60 62 L65 79 L82 84 L65 89 L60 106 L55 89 L38 84 L55 79 Z" fill="' + fc + '" opacity=".92"/>'
        pat.append(rings + star)
    elif theme == "mirror":
        for inset in range(14, 46, 8):
            pat.append(f'<rect x="{inset}" y="{inset + 10}" width="{120-2*inset}" height="{168-2*(inset+10)}" rx="6" fill="none" stroke="{fc}" stroke-width=".9" opacity=".32"/>')
        pat.append(
            f'<circle cx="60" cy="84" r="30" fill="none" stroke="url(#cGold)" stroke-width="2"/>'
            '<path d="M60 56 L66 78 L88 84 L66 90 L60 112 L54 90 L32 84 L54 78 Z" fill="url(#cGold)"/>'
        )
    elif theme == "bourbon":
        for x in range(0, 130, 16):
            for y in range(-10, 180, 16):
                pat.append(f'<path d="M{x} {y} L{x+8} {y+8} L{x} {y+16} L{x-8} {y+8} Z" fill="none" stroke="{fc}" stroke-width=".6" opacity=".3"/>')
        pat.append(
            f'<circle cx="60" cy="84" r="32" fill="#3a2313" opacity=".55" stroke="{fc}" stroke-width="1.6"/>'
            f'<path d="M60 62 C72 72 76 84 60 104 C44 84 48 72 60 62 Z" fill="{fc}"/>'
        )
    elif theme == "amuroblue":
        # 安室蓝黄：蓝白斜纹与金徽盾牌（上下严格对称）
        for y in range(-20, 190, 12):
            pat.append(f'<path d="M0 {y} L120 {y-36}" stroke="#f2cf5b" stroke-width="3" opacity=".22"/>')
        shield = "M40 62 L80 62 L80 86 C80 102 60 110 60 110 C60 110 40 102 40 86 Z"
        pat.append(f'<path d="{shield}" fill="#122b54" stroke="#f2cf5b" stroke-width="2.4"/><path d="M48 74 L72 98 M72 74 L48 98" stroke="#f2cf5b" stroke-width="2.4"/>')
    elif theme == "gold":
        # 鎏金黑：满版金卷草菱格 + 醒目大金徽（修复旧版图案太暗太小）
        for x in range(10, 120, 20):
            for y in range(14, 165, 20):
                pat.append(f'<path d="M{x} {y-8} Q{x+8} {y} {x} {y+8} Q{x-8} {y} {x} {y-8} Z" fill="none" stroke="url(#cGold)" stroke-width=".7" opacity=".34"/>')
        scrolls = "".join(
            f'<g transform="rotate({a} 60 84)"><path d="M60 46 C72 50 76 60 66 64 C60 66 58 60 62 58" fill="none" stroke="url(#cGold)" stroke-width="1.6"/></g>'
            for a in (0, 90, 180, 270)
        )
        pat.append(
            '<circle cx="60" cy="84" r="36" fill="none" stroke="url(#cGold)" stroke-width="2"/>'
            + scrolls +
            '<path d="M60 56 L66 77 L88 84 L66 91 L60 112 L54 91 L32 84 L54 77 Z" fill="url(#cGold)"/>'
            '<circle cx="60" cy="84" r="5" fill="#211a0e"/>'
        )
    elif theme == "neon":
        for x in range(0, 130, 15):
            pat.append(f'<path d="M{x} 0 V168" stroke="#2de2ff" stroke-width=".5" opacity=".22"/>')
        for y in range(0, 175, 15):
            pat.append(f'<path d="M0 {y} H120" stroke="#2de2ff" stroke-width=".5" opacity=".22"/>')
        hexpts = " ".join(f"{60+28*__import__('math').cos(a):.1f},{84+28*__import__('math').sin(a):.1f}" for a in [__import__('math').radians(60*i-90) for i in range(6)])
        pat.append(
            f'<polygon points="{hexpts}" fill="none" stroke="#3ff0c8" stroke-width="2.4"/>'
            '<circle cx="60" cy="84" r="34" fill="none" stroke="#ff4fd8" stroke-width="1.2"/>'
            '<path d="M60 62 L74 94 H46 Z" fill="none" stroke="#2de2ff" stroke-width="2"/><path d="M60 106 L46 74 H74 Z" fill="none" stroke="#ff4fd8" stroke-width="2"/>'
        )
    elif theme == "cny":
        # 春节红金：金色祥云回纹满版 + 大红灯笼金穗纹章（无「福」字重字体依赖，用对称灯笼纹）
        for x in (20, 44, 76, 100):
            for y in (26, 50, 118, 142):
                pat.append(f'<path d="M{x-8} {y} H{x+8} M{x-4} {y-4} H{x+4}" stroke="url(#cGold)" stroke-width="1.4" opacity=".4" stroke-linecap="round"/>')
        lantern = (
            '<rect x="50" y="54" width="20" height="5" rx="1.5" fill="url(#cGold)"/>'
            '<ellipse cx="60" cy="82" rx="24" ry="22" fill="url(#cGold)"/>'
            '<ellipse cx="60" cy="82" rx="17" ry="22" fill="none" stroke="#b31d18" stroke-width="1.6"/>'
            '<ellipse cx="60" cy="82" rx="8" ry="22" fill="none" stroke="#b31d18" stroke-width="1.4"/>'
            '<rect x="50" y="105" width="20" height="5" rx="1.5" fill="url(#cGold)"/>'
            '<path d="M60 110 V122 M55 112 V120 M65 112 V120" stroke="url(#cGold)" stroke-width="2" stroke-linecap="round"/>'
        )
        pat.append('<circle cx="60" cy="84" r="35" fill="none" stroke="url(#cGold)" stroke-width="1.8" stroke-dasharray="4 3"/>' + lantern)
    elif theme == "xmas":
        # 圣诞礼物：红绿冬青格纹（对称）+ 金色六瓣雪花与圣诞星环（绝不是绿色医疗十字）
        pat.append('<path d="M0 30 H120 M0 138 H120 M22 0 V168 M98 0 V168" stroke="#c92c38" stroke-width="7" opacity=".7"/>')
        pat.append('<path d="M0 38 H120 M0 130 H120 M30 0 V168 M90 0 V168" stroke="#f0cf6e" stroke-width="1.4" opacity=".75"/>')
        snow = "".join(
            f'<g transform="rotate({a} 60 84)"><path d="M60 52 V78 M60 58 L54 62 M60 58 L66 62 M60 66 L56 69 M60 66 L64 69" stroke="url(#cGold)" stroke-width="2.2" stroke-linecap="round"/></g>'
            for a in range(0, 360, 60)
        )
        pat.append('<circle cx="60" cy="84" r="35" fill="#0f3c30" opacity=".65" stroke="url(#cGold)" stroke-width="2"/>' + snow + '<circle cx="60" cy="84" r="4.5" fill="url(#cGold)"/>')
    elif theme == "nebula":
        for r, o in [(46, .18), (40, .26), (34, .35)]:
            pat.append(f'<circle cx="60" cy="84" r="{r}" fill="none" stroke="#c4b0ff" stroke-width="1" opacity="{o}"/>')
        rays = "".join(f'<g transform="rotate({a} 60 84)"><path d="M60 50 L62 76 L60 82 L58 76 Z" fill="#d8cbff" opacity=".7"/></g>' for a in range(0, 360, 30))
        pat.append(
            rays +
            '<circle cx="60" cy="84" r="22" fill="#170c32" stroke="#b9a6f5" stroke-width="1.6"/>'
            '<ellipse cx="60" cy="84" rx="30" ry="9" fill="none" stroke="url(#cGold)" stroke-width="2" transform="rotate(-24 60 84)"/>'
            '<circle cx="60" cy="84" r="6" fill="#f5d78d"/>'
        )

    body = (
        f'<defs>{bg_def}{CARD_GOLD}'
        '<clipPath id="inner"><rect x="9" y="9" width="102" height="150" rx="3.5"/></clipPath>'
        f'<linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0" stop-color="#ffffff" stop-opacity=".14"/><stop offset=".45" stop-color="#ffffff" stop-opacity="0"/>'
        '<stop offset="1" stop-color="#000000" stop-opacity=".12"/></linearGradient></defs>'
        f'<rect x="0.5" y="0.5" width="119" height="167" rx="8.5" fill="{spec["bg"].split(",")[0].split(":")[1]}" opacity="0"/>'
        '<rect x="0.5" y="0.5" width="119" height="167" rx="8.5" fill="url(#bg)"/>'
        f'<g clip-path="url(#inner)">{"".join(pat)}</g>'
        '<rect x="0.5" y="0.5" width="119" height="167" rx="8.5" fill="url(#sheen)"/>'
        f'<rect x="3.5" y="3.5" width="113" height="161" rx="6.5" fill="none" stroke="{gold_line}" stroke-width="1.6"/>'
        f'<rect x="7.5" y="7.5" width="105" height="153" rx="4" fill="none" stroke="{gold_line}" stroke-width=".8" opacity=".85"/>'
    )
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 168" width="120" height="168">{body}</svg>'


def gen_card_backs() -> int:
    n = 0
    for fname, spec in CARD_SPECS.items():
        save("cards", fname, card_back_svg(spec))
        n += 1
    return n


# ===========================================================================
# 六、生成 Ardot / 预览主图
# ===========================================================================
def gen_ardot_html() -> Path:
    chess_items = []
    for kind, label in (("K", "王"), ("Q", "后"), ("R", "车"), ("B", "象"), ("N", "马"), ("P", "兵")):
        for side, slabel in (("white", "白"), ("black", "黑")):
            svg = (ASSETS / "chess-v3" / f"{side}-{kind}.svg").read_text(encoding="utf-8").replace('width="96" height="96"', 'width="128" height="128"')
            chess_items.append(f'<div class="tile"><div class="art light">{svg}</div><div class="cap">{slabel}{label}</div></div>')
    other_items = []
    for folder, names, label in (
        ("xiangqi-v2", ["red-K", "black-K", "red-N", "black-R", "red-C", "black-P"], "中国象棋"),
        ("shogi-v2", ["0-K", "1-K", "0-R", "0-P", "0-Rp", "0-Bp"], "将棋"),
        ("animal-v2", ["red-lion", "blue-tiger", "red-elephant", "blue-mouse"], "斗兽棋"),
        ("gomoku", ["black", "white"], "五子棋"),
        ("flight", ["red", "blue"], "飞行棋"),
        ("connect4", ["red", "yellow"], "四子棋"),
    ):
        for name in names:
            svg = (ASSETS / folder / f"{name}.svg").read_text(encoding="utf-8").replace('width="96" height="96"', 'width="112" height="112"')
            other_items.append(f'<div class="tile"><div class="art">{svg}</div><div class="cap">{label} {name}</div></div>')
    cards = []
    for fname in CARD_SPECS:
        p = ASSETS / "cards" / f"{fname}.svg"
        svg = p.read_text(encoding="utf-8").replace('width="120" height="168"', 'width="84" height="118"')
        cards.append(f'<div class="tile card"><div class="art">{svg}</div><div class="cap">{fname}</div></div>')

    html = f"""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>弈界 · 立体棋子与牌面重设计</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;background:#0d1a17;color:#f4ead7;font-family:"Microsoft YaHei",sans-serif;padding:40px}}
h1{{font-size:36px;margin:0 0 8px;color:#f0d28c}}h2{{font-size:22px;margin:36px 0 16px;color:#8ce8c0;border-left:4px solid #d9b35f;padding-left:12px}}
p.sub{{color:#a8bfb6;margin:0 0 24px;font-size:14px}}
.grid{{display:flex;flex-wrap:wrap;gap:16px}}
.tile{{width:160px;background:linear-gradient(160deg,#183029,#0f221d);border:1px solid #2e5549;border-radius:14px;padding:12px;text-align:center}}
.tile.card{{width:116px}}
.art{{height:136px;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 40%,#24493d,#0f241e);border-radius:10px}}
.art.light{{background:radial-gradient(circle at 50% 40%,#e8d6b2,#cbb07d)}}
.tile.card .art{{height:130px}}
.cap{{margin-top:8px;font-size:13px;color:#d9c9a8}}
</style></head><body>
<h1>弈界 YIJIE · 立体棋子与牌面重设计 v2</h1>
<p class="sub">无穿模车削立体 · 屋形五角正立将棋 · 黄杨木底象棋与斗兽棋 · 纯白釉面五子棋 · 高饱和飞行棋 · 13 款中心对称满版牌背</p>
<h2>国际象棋 · 十二枚立体棋子</h2><div class="grid">{''.join(chess_items)}</div>
<h2>其他棋类 · 立体棋子</h2><div class="grid">{''.join(other_items)}</div>
<h2>十三款中心对称满版牌背</h2><div class="grid">{''.join(cards)}</div>
</body></html>"""
    out = ROOT / "tools" / "ardot-master.html"
    out.write_text(html, encoding="utf-8")
    return out


def main() -> None:
    counts = {
        "chess-v3": gen_chess(),
        "xiangqi-v2": gen_xiangqi(),
        "animal-v2": gen_animal(),
        "shogi-v2": gen_shogi(),
        "stones": gen_stones(),
        "flight": gen_flight(),
        "card-backs": gen_card_backs(),
    }
    html = gen_ardot_html()
    print("生成完成：", counts)
    print("Ardot 导入主图：", html)


if __name__ == "__main__":
    main()
