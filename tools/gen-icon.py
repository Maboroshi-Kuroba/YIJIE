"""生成应用图标 build/icon.ico 与 build/icon.png（绿色桌布 + 米色国际象棋王棋子）。"""
from PIL import Image, ImageDraw

S = 1024  # 先画大图再缩小，边缘更平滑


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def rounded_mask(size, radius):
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return m


def draw_icon():
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    top, bottom = (47, 138, 107), (14, 54, 44)
    grad = Image.new("RGB", (1, S))
    gd = ImageDraw.Draw(grad)
    for y in range(S):
        gd.point((0, y), fill=lerp(top, bottom, y / (S - 1)))
    grad = grad.resize((S, S))
    img.paste(grad, (0, 0), rounded_mask(S, 190))

    d = ImageDraw.Draw(img)
    # 内圈米色描边
    d.rounded_rectangle((54, 54, S - 55, S - 55), radius=146, outline=(233, 211, 154, 235), width=14)
    # 桌面高光弧
    hi = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hi)
    hd.ellipse((110, -180, S - 110, 420), fill=(255, 255, 255, 22))
    hi.putalpha(Image.composite(hi.getchannel("A"), Image.new("L", (S, S), 0), rounded_mask(S, 190)))
    img.alpha_composite(hi)

    cream = (250, 244, 230, 255)
    edge = (34, 46, 44, 255)
    gold = (214, 176, 86, 255)
    shadow = (0, 0, 0, 80)

    def shape(draw, ox=0, oy=0):
        # 底座
        draw.rounded_rectangle((344 + ox, 758 + oy, 680 + ox, 826 + oy), radius=34, fill=cream, outline=edge, width=16)
        # 下身
        draw.polygon([(404 + ox, 764 + oy), (620 + ox, 764 + oy), (574 + ox, 566 + oy), (450 + ox, 566 + oy)], fill=cream, outline=edge)
        # 中段领口
        draw.rounded_rectangle((430 + ox, 528 + oy, 594 + ox, 596 + oy), radius=26, fill=cream, outline=edge, width=16)
        # 王冠
        draw.polygon([(452 + ox, 540 + oy), (572 + ox, 540 + oy), (604 + ox, 438 + oy), (420 + ox, 438 + oy)], fill=cream, outline=edge)
        # 冠顶横环
        draw.rounded_rectangle((400 + ox, 412 + oy, 624 + ox, 464 + oy), radius=22, fill=cream, outline=edge, width=16)
        # 十字
        draw.rounded_rectangle((482 + ox, 252 + oy, 542 + ox, 432 + oy), radius=18, fill=cream, outline=edge, width=16)
        draw.rounded_rectangle((432 + ox, 302 + oy, 592 + ox, 360 + oy), radius=18, fill=cream, outline=edge, width=16)
        # 金饰线
        draw.line((480 + ox, 600 + oy, 544 + ox, 600 + oy), fill=gold, width=12)
        draw.arc((528 + ox, 652 + oy, 620 + ox, 742 + oy), 290, 80, fill=(255, 255, 255, 190), width=14)

    shape(d, 18, 26)   # 投影
    shape(d)

    return img.resize((512, 512), Image.LANCZOS)


icon = draw_icon()
icon.save("build/icon.png")
# 只保留必要尺寸，控制 .rsrc 体积，避免资源段挤到后面的重定位段
sizes = [256, 48, 32, 16]
icon.save("build/icon.ico", format="ICO", sizes=[(s, s) for s in sizes])
print("build/icon.png, build/icon.ico generated")
