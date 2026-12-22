"""生成 18 款游戏 AI 角色的 SVG 头像（羽田秀吉用现有精细素材，不覆盖）。

用法：python tools/build-ai-avatars.py
每个角色由配色、脸型、发型、配饰、表情、角标字组合而成，风格统一但各不相同。
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "ai"
OUT.mkdir(parents=True, exist_ok=True)

# id, 背景渐变双色, 肤色, 发色, 衣服色, 强调色, 角标字, 发型, 配饰, 表情, 脸宽, 脸高
CHARS = [
    dict(id="xiangqi", bg=("#7b2d26", "#4a1512"), skin="#e8c8a0", hair="#e8e4dc", coat="#6b2320", accent="#d4a24c", mark="棋", hair_style="long", acc="beard", face="stern", fw=35, fh=37),
    dict(id="chess", bg=("#2c3e63", "#141d33"), skin="#f0d4b8", hair="#3a3530", coat="#1f2a44", accent="#c9a227", mark="后", hair_style="short", acc="tie", face="sharp", fw=32, fh=37),
    dict(id="gomoku", bg=("#1d5f8b", "#0d3350"), skin="#f2d3ab", hair="#24292e", coat="#14466b", accent="#f2c14e", mark="五", hair_style="spiky", acc="none", face="happy", fw=33, fh=35),
    dict(id="weiqi", bg=("#3f4a44", "#202823"), skin="#e6c9a8", hair="#d8d4ca", coat="#454f47", accent="#c9b48a", mark="围", hair_style="bald", acc="none", face="calm", fw=33, fh=37),
    dict(id="checkers", bg=("#b6497a", "#6d1f48"), skin="#f6d6b8", hair="#5b3a2e", coat="#a13a68", accent="#ffd166", mark="跳", hair_style="pigtails", acc="none", face="happy", fw=32, fh=35),
    dict(id="animal", bg=("#8a5a1f", "#4a2d0c"), skin="#deb98c", hair="#2e2a26", coat="#6d451a", accent="#e0a83c", mark="兽", hair_style="spiky", acc="headband", face="stern", fw=35, fh=35),
    dict(id="flight", bg=("#2a72a6", "#123f63"), skin="#efcfae", hair="#33383e", coat="#1b4d73", accent="#f4d35e", mark="飞", hair_style="short", acc="pilot", face="happy", fw=33, fh=36),
    dict(id="reversi", bg=("#2b2b32", "#101014"), skin="#efd7c4", hair="#1a1a1f", coat="#232329", accent="#e8e8ee", mark="墨", hair_style="long", acc="none", face="calm", fw=32, fh=37),
    dict(id="connect4", bg=("#b3512a", "#6d2a10"), skin="#e9cba7", hair="#4a4038", coat="#94401f", accent="#f0b429", mark="四", hair_style="short", acc="glasses", face="sharp", fw=34, fh=35),
    dict(id="connect6", bg=("#3c6e47", "#1b3d24"), skin="#f0d2ae", hair="#2f2a24", coat="#2d5a38", accent="#a8e06a", mark="六", hair_style="short", acc="none", face="sharp", fw=32, fh=36),
    dict(id="minesweeper", bg=("#4a5260", "#232830"), skin="#e6c5a2", hair="#3a322b", coat="#333a45", accent="#f25f5c", mark="雷", hair_style="short", acc="cap", face="sharp", fw=34, fh=36),
    dict(id="sudoku", bg=("#3b4a7a", "#1c2547"), skin="#ecd0b2", hair="#d8d4cc", coat="#2d3a63", accent="#8ecae6", mark="数", hair_style="short", acc="glasses", face="calm", fw=34, fh=36),
    dict(id="klotski", bg=("#a8672a", "#63380f"), skin="#f0d1ad", hair="#2b2622", coat="#8a5220", accent="#ffcf6b", mark="华", hair_style="short", acc="none", face="happy", fw=32, fh=35),
    dict(id="doudizhu", bg=("#9c2f35", "#5a1218"), skin="#eac7a0", hair="#2c2825", coat="#7d2127", accent="#f3c969", mark="王", hair_style="bald", acc="cap", face="happy", fw=36, fh=36),
    dict(id="uno", bg=("#e07a1f", "#8c3a08"), skin="#f5d7bb", hair="#e94f4f", coat="#c25c12", accent="#4ecdc4", mark="彩", hair_style="spiky", acc="none", face="happy", fw=32, fh=35),
    dict(id="junqi", bg=("#3f5138", "#1e2a19"), skin="#e4c19a", hair="#262a22", coat="#31402b", accent="#e0b64a", mark="军", hair_style="short", acc="military", face="stern", fw=35, fh=36),
    dict(id="guandan", bg=("#2a6673", "#123640"), skin="#eccaa6", hair="#332d28", coat="#1d505c", accent="#f0c75e", mark="掼", hair_style="short", acc="none", face="happy", fw=35, fh=36),
]


def hair_svg(c):
    h = c["hair"]
    style, fw = c["hair_style"], c["fw"]
    cy = 88
    if style == "bald":
        return ""
    if style == "long":
        return (f'<path d="M{80-fw-6} {cy+6} Q{80-fw-10} {cy-42} 80 {cy-42} '
                f'Q{80+fw+10} {cy-42} {80+fw+6} {cy+6} L{80+fw+8} {cy+34} '
                f'Q{80+fw-6} {cy+26} {80+fw-4} {cy-4} Q80 {cy-30} {80-fw+4} {cy-4} '
                f'Q{80-fw+6} {cy+26} {80-fw-8} {cy+34} Z" fill="{h}"/>')
    if style == "pigtails":
        return (f'<circle cx="{80-fw-12}" cy="{cy-6}" r="13" fill="{h}"/>'
                f'<circle cx="{80+fw+12}" cy="{cy-6}" r="13" fill="{h}"/>'
                f'<path d="M{80-fw-4} {cy-8} Q{80-fw} {cy-40} 80 {cy-40} '
                f'Q{80+fw} {cy-40} {80+fw+4} {cy-8} Q80 {cy-26} {80-fw-4} {cy-8} Z" fill="{h}"/>')
    if style == "spiky":
        return (f'<path d="M{80-fw-4} {cy-10} L{80-fw-12} {cy-34} L{80-fw+4} {cy-24} '
                f'L{80-fw+8} {cy-42} L{80-8} {cy-28} L80 {cy-46} L{80+8} {cy-28} '
                f'L{80+fw-8} {cy-42} L{80+fw-4} {cy-24} L{80+fw+12} {cy-34} '
                f'L{80+fw+4} {cy-10} Q80 {cy-24} {80-fw-4} {cy-10} Z" fill="{h}"/>')
    # short
    return (f'<path d="M{80-fw-4} {cy-6} Q{80-fw-6} {cy-40} 80 {cy-40} '
            f'Q{80+fw+6} {cy-40} {80+fw+4} {cy-6} Q80 {cy-22} {80-fw-4} {cy-6} Z" fill="{h}"/>')


def acc_svg(c):
    a, accent, skin = c["acc"], c["accent"], c["skin"]
    fw, cy = c["fw"], 88
    if a == "glasses":
        return (f'<g stroke="#333" stroke-width="2.2" fill="none">'
                f'<circle cx="{80-14}" cy="{cy}" r="11"/><circle cx="{80+14}" cy="{cy}" r="11"/>'
                f'<path d="M{80-3} {cy} h6"/></g>')
    if a == "tie":
        return (f'<path d="M80 128 l-7 9 7 22 7-22 Z" fill="{accent}"/>'
                f'<path d="M74 128 l6 5 6-5 -6-6 Z" fill="#f2efe9"/>')
    if a == "beard":
        return (f'<path d="M{80-16} {cy+18} Q80 {cy+40} {80+16} {cy+18} '
                f'Q80 {cy+30} {80-16} {cy+18} Z" fill="{c["hair"]}"/>'
                f'<ellipse cx="{80-11}" cy="{cy+8}" rx="7" ry="3.4" fill="{c["hair"]}"/>'
                f'<ellipse cx="{80+11}" cy="{cy+8}" rx="7" ry="3.4" fill="{c["hair"]}"/>')
    if a == "headband":
        return f'<path d="M{80-fw-2} {cy-16} Q80 {cy-30} {80+fw+2} {cy-16} l0 7 Q80 {cy-23} {80-fw-2} {cy-9} Z" fill="{accent}"/>'
    if a == "pilot":
        return (f'<path d="M{80-fw-6} {cy-20} Q80 {cy-46} {80+fw+6} {cy-20} '
                f'Q80 {cy-30} {80-fw-6} {cy-20} Z" fill="{c["coat"]}" stroke="{accent}" stroke-width="2"/>'
                f'<rect x="{80-13}" y="{cy-32}" width="26" height="9" rx="3" fill="{accent}"/>')
    if a == "cap":
        return (f'<path d="M{80-fw-4} {cy-18} Q80 {cy-42} {80+fw+4} {cy-18} Z" fill="{c["coat"]}"/>'
                f'<path d="M{80-fw-10} {cy-18} h{2*fw+14} q6 0 6 5 h-{2*fw+26} q-6 0 -6 -5 Z" fill="{c["coat"]}" stroke="{accent}" stroke-width="1.5"/>')
    if a == "military":
        return (f'<path d="M{80-fw-4} {cy-18} Q80 {cy-42} {80+fw+4} {cy-18} Z" fill="{c["coat"]}" stroke="{accent}" stroke-width="1.5"/>'
                f'<circle cx="80" cy="{cy-30}" r="4.5" fill="{accent}"/>'
                f'<path d="M{80-fw-10} {cy-17} h{2*fw+20} q4 0 4 4 h-{2*fw+28} q-4 0 -4 -4 Z" fill="#1b2318"/>')
    return ""


def eyes_svg(c):
    cy = 88
    if c["face"] == "happy":
        return (f'<path d="M{80-17} {cy} q6 -7 12 0" stroke="#222" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
                f'<path d="M{80+5} {cy} q6 -7 12 0" stroke="#222" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
                f'<path d="M{80-7} {cy+11} q7 7 14 0" stroke="#8a4b3c" stroke-width="2" fill="none" stroke-linecap="round"/>')
    if c["face"] == "sharp":
        return (f'<path d="M{80-19} {cy-3} l12 3 -12 3 Z" fill="#222"/>'
                f'<path d="M{80+19} {cy-3} l-12 3 12 3 Z" fill="#222"/>'
                f'<path d="M{80-5} {cy+12} h10" stroke="#8a4b3c" stroke-width="2" stroke-linecap="round"/>')
    if c["face"] == "stern":
        return (f'<path d="M{80-18} {cy-2} h12" stroke="#222" stroke-width="2.6" stroke-linecap="round"/>'
                f'<path d="M{80+6} {cy-2} h12" stroke="#222" stroke-width="2.6" stroke-linecap="round"/>'
                f'<circle cx="{80-12}" cy="{cy+2}" r="2.4" fill="#222"/>'
                f'<circle cx="{80+12}" cy="{cy+2}" r="2.4" fill="#222"/>'
                f'<path d="M{80-7} {cy+13} q7 -4 14 0" stroke="#8a4b3c" stroke-width="2" fill="none" stroke-linecap="round"/>')
    # calm
    return (f'<path d="M{80-18} {cy} q6 -3 12 0" stroke="#222" stroke-width="2.2" fill="none" stroke-linecap="round"/>'
            f'<path d="M{80+6} {cy} q6 -3 12 0" stroke="#222" stroke-width="2.2" fill="none" stroke-linecap="round"/>'
            f'<path d="M{80-5} {cy+12} q5 3 10 0" stroke="#8a4b3c" stroke-width="1.8" fill="none" stroke-linecap="round"/>')


def avatar(c):
    b1, b2 = c["bg"]
    fw, fh, cy = c["fw"], c["fh"], 88
    skin, coat, accent, mark = c["skin"], c["coat"], c["accent"], c["mark"]
    defs = (
        f'<defs><linearGradient id="bg" x1="0" y1="0" x2="0.3" y2="1">'
        f'<stop offset="0" stop-color="{b1}"/><stop offset="1" stop-color="{b2}"/></linearGradient>'
        f'<linearGradient id="coat" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="{coat}"/><stop offset="1" stop-color="{b2}"/></linearGradient></defs>'
    )
    parts = [
        defs,
        '<circle cx="80" cy="80" r="78" fill="url(#bg)" stroke="#0002" stroke-width="2"/>',
        '<circle cx="80" cy="80" r="71" fill="none" stroke="#fff3" stroke-width="1.5"/>',
        # 肩 / 衣服
        f'<path d="M18 160 Q24 124 56 118 L104 118 Q136 124 142 160 Z" fill="url(#coat)"/>',
        # 脖子
        f'<rect x="{80-10}" y="{cy+fh-8}" width="20" height="18" rx="6" fill="{skin}"/>',
        # 耳
        f'<ellipse cx="{80-fw-1}" cy="{cy+4}" rx="5" ry="7" fill="{skin}"/>',
        f'<ellipse cx="{80+fw+1}" cy="{cy+4}" rx="5" ry="7" fill="{skin}"/>',
        # 脸
        f'<ellipse cx="80" cy="{cy}" rx="{fw}" ry="{fh}" fill="{skin}" stroke="#0001" stroke-width="1"/>',
        # 眉
        f'<path d="M{80-17} {cy-13} q5 -3 11 0" stroke="{c["hair"]}" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
        f'<path d="M{80+6} {cy-13} q5 -3 11 0" stroke="{c["hair"]}" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
        eyes_svg(c),
        hair_svg(c),
        acc_svg(c),
        # 角标
        f'<circle cx="132" cy="132" r="19" fill="{accent}" stroke="#fff8" stroke-width="2"/>',
        f'<text x="132" y="139" text-anchor="middle" font-size="22" font-family="Microsoft YaHei, sans-serif" '
        f'font-weight="700" fill="#1a1a1a">{mark}</text>',
    ]
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" '
            'width="160" height="160">' + "".join(parts) + '</svg>')


for c in CHARS:
    (OUT / f"{c['id']}.svg").write_text(avatar(c), encoding="utf-8")

print(f"generated {len(CHARS)} avatars into {OUT}")
