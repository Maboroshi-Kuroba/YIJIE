"""把字体轮廓烘焙成棋子 SVG，输出到 assets/<game-id>/。

依赖：fontTools（python -m pip install fonttools）
运行：python tools/build-pieces.py
"""

from pathlib import Path
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
CJK_FONT = TTFont(ASSETS / "DOTTEDSONGTICIRCLEREGULAR.TTF")
SHOGI_FONT = TTFont(ASSETS / "FZKTK.TTF")   # 方正楷体：将棋棋子专用字形


def glyph(font, char: str, height: float, ink: str,
          outline: str | None = None, outline_px: float = 1.4) -> str:
    cmap = font.getBestCmap()
    name = cmap.get(ord(char))
    if name is None:
        raise ValueError(f"字体缺少字符：{char}")
    gs = font.getGlyphSet()
    path_pen = SVGPathPen(gs)
    gs[name].draw(path_pen)
    bounds_pen = BoundsPen(gs)
    gs[name].draw(bounds_pen)
    xmin, ymin, xmax, ymax = bounds_pen.bounds
    scale = height / (ymax - ymin)
    tx = 24 - (xmin + xmax) / 2 * scale
    ty = 24 + (ymin + ymax) / 2 * scale
    stroke_attrs = (
        f' stroke="{outline}" stroke-width="{outline_px / scale:.2f}"' if outline else ""
    )
    return (
        f'<g transform="translate({tx:.2f} {ty:.2f}) scale({scale:.6f} {-scale:.6f})" '
        f'fill="{ink}"{stroke_attrs}><path d="{path_pen.getCommands()}"/></g>'
    )


def save(game: str, name: str, body: str, defs: str = "") -> None:
    folder = ASSETS / game
    folder.mkdir(parents=True, exist_ok=True)
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" '
        f'width="48" height="48">{defs}{body}</svg>'
    )
    (folder / f"{name}.svg").write_text(svg, encoding="utf-8")


# 中国象棋：红黑各七种
XIANGQI = {
    0: {"K": "帅", "A": "仕", "B": "相", "N": "马", "R": "车", "C": "炮", "P": "兵"},
    1: {"K": "将", "A": "士", "B": "象", "N": "马", "R": "车", "C": "炮", "P": "卒"},
}
for owner, prefix in ((0, "red"), (1, "black")):
    stroke, ink = ("#bb3c32", "#a52e26") if owner == 0 else ("#333944", "#242932")
    for kind, char in XIANGQI[owner].items():
        body = (
            f'<circle cx="24" cy="24" r="21" fill="#f5e8c8" stroke="{stroke}" stroke-width="2"/>'
            f'<circle cx="24" cy="24" r="17.5" fill="none" stroke="{stroke}" '
            f'stroke-width="0.8" opacity="0.75"/>'
            + glyph(CJK_FONT, char, 26, ink)
        )
        save("xiangqi", f"{prefix}-{kind}", body)

# 将棋：八方 + 六种升级棋。将棋棋子不分阵营颜色，一律黑字；
# 只有升变棋用红字。后手仍旋转 180° 来表示朝向。
SHOGI_BASE = {"R": "飛", "B": "角", "G": "金", "S": "銀", "N": "桂", "L": "香", "P": "歩"}
SHOGI_PROMO = {"R": "龍", "B": "馬", "S": "全", "N": "圭", "L": "杏", "P": "と"}
PENTAGON = "24,5 41.1,17.35 36.35,41.1 11.65,41.1 6.9,17.35"


def shogi_ink(char, ink):
    if isinstance(char, tuple):
        top, bottom = char
        return (
            f'<g transform="translate(0 -6)">{glyph(SHOGI_FONT, top, 12.5, ink)}</g>'
            f'<g transform="translate(0 7)">{glyph(SHOGI_FONT, bottom, 12.5, ink)}</g>'
        )
    return glyph(SHOGI_FONT, char, 27, ink)


for owner in (0, 1):
    wood = "#f5e7cf"          # 双方同色木纹，不按阵营分颜色
    stroke = "#3a3f46"        # 边框一律近黑
    king = "玉" if owner == 0 else "王"
    entries = [("K", king)] + list(SHOGI_BASE.items())
    for group in (entries, list(SHOGI_PROMO.items())):
        ink = "#c7332c" if group is not entries else "#1e2228"   # 升变红字，其余黑字
        for kind, char in group:
            content = (
                f'<polygon points="{PENTAGON}" fill="{wood}" stroke="{stroke}" '
                f'stroke-width="1.8" stroke-linejoin="round"/>'
                + shogi_ink(char, ink)
            )
            if owner == 1:
                content = f'<g transform="rotate(180 24 24)">{content}</g>'
            name = f"{owner}-{kind}p" if group is not entries else f"{owner}-{kind}"
            save("shogi", name, content)

# 斗兽棋：八种动物
ANIMAL = {
    "象": "elephant", "狮": "lion", "虎": "tiger", "豹": "leopard",
    "狼": "wolf", "狗": "dog", "猫": "cat", "鼠": "mouse",
}
for owner, prefix in ((0, "red"), (1, "blue")):
    bg, stroke, ink = (
        ("#fdf4e6", "#c3453f", "#a52e2a") if owner == 0
        else ("#e7edfa", "#3a5fae", "#2b4a8f")
    )
    for char, name in ANIMAL.items():
        body = (
            f'<circle cx="24" cy="24" r="21" fill="{bg}" stroke="{stroke}" stroke-width="2.2"/>'
            f'<circle cx="24" cy="24" r="17" fill="none" stroke="{stroke}" '
            f'stroke-width="0.8" opacity="0.7"/>'
            + glyph(CJK_FONT, char, 26, ink)
        )
        save("animal", f"{prefix}-{name}", body)

# 国际象棋：自绘立体棋子，不用符号字体（避免图标/emoji 感）
CHESS_SHAPES = {
    "P": (
        '<circle cx="24" cy="12" r="5.2" fill="url(#g)" stroke="{s}" stroke-width="1"/>'
        '<path d="M20.6 16.4 C18.2 20.4 17.5 24 17.2 30 L16.8 36 H31.2 L30.8 30 '
        'C30.5 24 29.8 20.4 27.4 16.4 Z" fill="url(#g)" stroke="{s}" stroke-width="1"/>'
    ),
    "R": (
        '<path d="M14 12 H18 V15.5 H21 V12 H27 V15.5 H30 V12 H34 V23 H14 Z" '
        'fill="url(#g)" stroke="{s}" stroke-width="1" stroke-linejoin="round"/>'
        '<path d="M16 23 H32 L34 36 H14 Z" fill="url(#g)" stroke="{s}" stroke-width="1"/>'
    ),
    "B": (
        '<circle cx="24" cy="9.5" r="2.6" fill="url(#g)" stroke="{s}" stroke-width="1"/>'
        '<path d="M24 12 C19 16 17.5 21 18 26 L16 36 H32 L30 26 '
        'C30.5 21 29 16 24 12 Z" fill="url(#g)" stroke="{s}" stroke-width="1"/>'
        '<path d="M21.5 19.5 L26.5 24.5" stroke="{a}" stroke-width="1.6" stroke-linecap="round"/>'
    ),
    "N": (
        '<path d="M17 36 L19 27 C16.8 21.5 19 16.5 23.5 12.5 L27 9 L28 14.5 '
        'C31 15.5 33 18.5 33.8 22.5 L29.6 24.4 C30.8 28.8 30 32.6 29 36 Z" '
        'fill="url(#g)" stroke="{s}" stroke-width="1" stroke-linejoin="round"/>'
        '<path d="M23.6 12.6 L22 8.4 L26.4 10.8 Z" fill="url(#g)" stroke="{s}" stroke-width="0.9"/>'
        '<circle cx="27" cy="17.8" r="1.2" fill="{a}"/>'
    ),
    "Q": (
        '<path d="M12.5 24 L15 12 L19.5 18 L24 9 L28.5 18 L33 12 L35.5 24 Z" '
        'fill="url(#g)" stroke="{s}" stroke-width="1" stroke-linejoin="round"/>'
        '<circle cx="15" cy="11" r="1.9" fill="{a}"/>'
        '<circle cx="24" cy="8" r="1.9" fill="{a}"/>'
        '<circle cx="33" cy="11" r="1.9" fill="{a}"/>'
        '<path d="M16 24 H32 L34 36 H14 Z" fill="url(#g)" stroke="{s}" stroke-width="1"/>'
    ),
    "K": (
        '<path d="M22.7 5.5 H25.3 V9 H28.8 V11.6 H25.3 V15 H22.7 V11.6 H19.2 V9 H22.7 Z" '
        'fill="url(#g)" stroke="{s}" stroke-width="0.9" stroke-linejoin="round"/>'
        '<path d="M14 24 L16.5 15 H31.5 L34 24 Z" fill="url(#g)" stroke="{s}" stroke-width="1"/>'
        '<path d="M16 24 H32 L34 36 H14 Z" fill="url(#g)" stroke="{s}" stroke-width="1"/>'
    ),
}
for owner, prefix in ((0, "white"), (1, "black")):
    fill, shade, stroke, accent = (
        ("#faf6ec", "#c9c0ad", "#615c52", "#8d8574") if owner == 0
        else ("#454c56", "#1b2028", "#0d1116", "#98a3b3")
    )
    defs = (
        '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0">'
        f'<stop offset="0" stop-color="{shade}"/><stop offset="0.35" stop-color="{fill}"/>'
        f'<stop offset="0.65" stop-color="{fill}"/><stop offset="1" stop-color="{shade}"/>'
        '</linearGradient></defs>'
    )
    shadow = '<ellipse cx="24" cy="42" rx="14" ry="2.4" fill="#000" opacity="0.18"/>'
    base = (
        f'<path d="M12 39.5 Q24 35.5 36 39.5 L37 42.5 Q24 39 11 42.5 Z" '
        f'fill="url(#g)" stroke="{stroke}" stroke-width="1"/>'
    )
    for kind, shape in CHESS_SHAPES.items():
        save("chess", f"{prefix}-{kind}", defs + shadow + base + shape.format(s=stroke, a=accent))

# 五子棋 / 围棋：立体感棋子
STONES = {
    "black": (
        '<radialGradient id="s" cx="34%" cy="28%" r="78%">'
        '<stop offset="0" stop-color="#6a7280"/><stop offset="0.55" stop-color="#343a45"/>'
        '<stop offset="1" stop-color="#14181e"/></radialGradient>',
        "#0c0f13", "0.22",
    ),
    "white": (
        '<radialGradient id="s" cx="34%" cy="28%" r="78%">'
        '<stop offset="0" stop-color="#ffffff"/><stop offset="0.6" stop-color="#f1f3f6"/>'
        '<stop offset="1" stop-color="#cdd3dc"/></radialGradient>',
        "#9aa2ae", "0.65",
    ),
}
for game in ("gomoku", "weiqi"):
    for name, (gradient, edge, shine) in STONES.items():
        body = (
            '<circle cx="24" cy="24" r="21" fill="url(#s)" '
            f'stroke="{edge}" stroke-width="0.9"/>'
            f'<ellipse cx="19" cy="16.5" rx="6.5" ry="3.8" fill="#fff" opacity="{shine}"/>'
        )
        save(game, name, body, f"<defs>{gradient}</defs>")

# 跳棋：玻璃弹珠
MARBLES = {
    "red": ("#f08d86", "#b83931", "#ffe0dc"),
    "blue": ("#8bb4ec", "#3f6bb3", "#e2eeff"),
}
for name, (light, dark, shine) in MARBLES.items():
    body = (
        f'<circle cx="24" cy="24" r="20" fill="{light}" stroke="{dark}" stroke-width="1.6"/>'
        f'<circle cx="24" cy="24" r="14" fill="none" stroke="{dark}" stroke-width="0.8" opacity="0.45"/>'
        f'<ellipse cx="18" cy="16" rx="6" ry="4" fill="{shine}" opacity="0.85"/>'
    )
    save("checkers", name, body)

# 飞行棋：红蓝小飞机（俯视，机身+机翼+尾翼）
FLIGHT = {
    "red":  ("#e25045", "#9e2c25", "#ffe2dc"),
    "blue": ("#4b7fd4", "#2e5595", "#dceaff"),
}
PLANE_PATH = (
    "M24 5 C26 5 27 9 27 13 L28 20 L42 27 L42 31 L28 27 L28 34 "
    "L33 38 L33 41 L24 38 L15 41 L15 38 L20 34 L20 27 L6 31 L6 27 "
    "L20 20 L21 13 C21 9 22 5 24 5 Z"
)
for name, (fill, stroke, accent) in FLIGHT.items():
    body = (
        '<ellipse cx="24" cy="43" rx="12" ry="2" fill="#000" opacity="0.16"/>'
        f'<path d="{PLANE_PATH}" fill="{fill}" stroke="{stroke}" stroke-width="1.6" '
        'stroke-linejoin="round"/>'
        f'<circle cx="24" cy="16" r="3" fill="{accent}" stroke="{stroke}" stroke-width="0.8"/>'
        f'<path d="M24 22 L24 36" stroke="{accent}" stroke-width="1.2" opacity="0.6"/>'
    )
    save("flight", name, body)

# 黑白棋 / 六子棋：复用立体棋子
for game in ("reversi", "connect6"):
    for name, (gradient, edge, shine) in STONES.items():
        body = (
            '<circle cx="24" cy="24" r="20" fill="url(#s)" '
            f'stroke="{edge}" stroke-width="0.9"/>'
            f'<ellipse cx="19" cy="16.5" rx="6" ry="3.6" fill="#fff" opacity="{shine}"/>'
        )
        save(game, name, body, f"<defs>{gradient}</defs>")

# 四子棋：红 / 黄塑料棋子（俯视圆盘 + 高光）
CONNECT4 = {
    "red":    ("#e8503f", "#9e2a20", "#ffb3a8"),
    "yellow": ("#f0c134", "#a07c14", "#fff0ad"),
}
for name, (fill, stroke, shine) in CONNECT4.items():
    body = (
        '<circle cx="24" cy="24" r="20" fill="url(#g4)" '
        f'stroke="{stroke}" stroke-width="1.6"/>'
        '<circle cx="24" cy="24" r="15" fill="none" '
        f'stroke="{stroke}" stroke-width="0.8" opacity="0.45"/>'
        f'<ellipse cx="18" cy="16" rx="6.5" ry="3.8" fill="{shine}" opacity="0.8"/>'
    )
    defs = (
        '<defs><radialGradient id="g4" cx="36%" cy="30%" r="75%">'
        f'<stop offset="0" stop-color="{shine}"/><stop offset="0.5" stop-color="{fill}"/>'
        f'<stop offset="1" stop-color="{stroke}"/></radialGradient></defs>'
    )
    save("connect4", name, body, defs)

count = sum(len(list((ASSETS / g).glob("*.svg"))) for g in
            ("xiangqi", "chess", "shogi", "gomoku", "weiqi", "checkers", "animal",
             "flight", "reversi", "connect4", "connect6"))
print(f"生成完成：{count} 个棋子 SVG")
