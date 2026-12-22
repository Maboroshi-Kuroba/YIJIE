"""把字体轮廓烘焙成军棋棋子 SVG，输出到 assets/junqi/。

依赖：fontTools（python -m pip install fonttools）
运行：python tools/build-junqi.py
"""
from pathlib import Path
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
FONT = TTFont(ASSETS / "DOTTEDSONGTICIRCLEREGULAR.TTF")


def glyph(char: str, height: float, ink: str) -> str:
    cmap = FONT.getBestCmap()
    name = cmap.get(ord(char))
    if name is None:
        raise ValueError(f"字体缺少字符：{char}")
    gs = FONT.getGlyphSet()
    pen = SVGPathPen(gs)
    gs[name].draw(pen)
    bp = BoundsPen(gs)
    gs[name].draw(bp)
    xmin, ymin, xmax, ymax = bp.bounds
    scale = height / (ymax - ymin)
    tx = 24 - (xmin + xmax) / 2 * scale
    ty = 24 + (ymin + ymax) / 2 * scale
    return (
        f'<g transform="translate({tx:.2f} {ty:.2f}) scale({scale:.6f} {-scale:.6f})" '
        f'fill="{ink}"><path d="{pen.getCommands()}"/></g>'
    )


def save(name: str, body: str, defs: str = "") -> None:
    folder = ASSETS / "junqi"
    folder.mkdir(parents=True, exist_ok=True)
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" '
        f'width="48" height="48">{defs}{body}</svg>'
    )
    (folder / f"{name}.svg").write_text(svg, encoding="utf-8")


# 军棋 12 种棋子（翻棋暗棋：双方共用棋子造型，靠阵营色区分归属）
PIECES = {
    "commander": "司",   # 司令
    "general": "军",    # 军长
    "division": "师",    # 师长
    "brigade": "旅",    # 旅长
    "regiment": "团",    # 团长
    "battalion": "营",    # 营长
    "company": "连",    # 连长
    "platoon": "排",    # 排长
    "engineer": "工",    # 工兵
    "bomb": "炸",       # 炸弹
    "mine": "雷",       # 地雷
    "flag": "旗",       # 军旗
}

for owner, prefix in ((0, "red"), (1, "black")):
    # 红方暖木底 + 红字；黑方冷灰底 + 深蓝字，翻开后一眼分敌我
    bg, stroke, ink = (
        ("#fdf1df", "#c0493d", "#b1352b") if owner == 0
        else ("#e8edf4", "#3d5378", "#283b60")
    )
    for kind, char in PIECES.items():
        body = (
            f'<rect x="3" y="3" width="42" height="42" rx="7" fill="{bg}" '
            f'stroke="{stroke}" stroke-width="2.2"/>'
            f'<rect x="6.5" y="6.5" width="35" height="35" rx="5" fill="none" '
            f'stroke="{stroke}" stroke-width="0.8" opacity="0.7"/>'
            + glyph(char, 27, ink)
        )
        save(f"{prefix}-{kind}", body)

# 暗子背面：深蓝军旅风棋背
back_defs = (
    '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#35507a"/><stop offset="1" stop-color="#1e2f4d"/>'
    '</linearGradient></defs>'
)
back_body = (
    '<rect x="3" y="3" width="42" height="42" rx="7" fill="url(#bg)" '
    'stroke="#c8a24a" stroke-width="2"/>'
    '<rect x="7" y="7" width="34" height="34" rx="5" fill="none" '
    'stroke="#c8a24a" stroke-width="0.8" opacity="0.85"/>'
    + glyph("军", 24, "#e8c877")
)
save("back", back_body, back_defs)

print(f"generated {len(PIECES) * 2 + 1} junqi SVGs in assets/junqi/")
