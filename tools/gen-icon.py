"""从矢量源 assets/icon.png（由 assets/icon.svg 导出）生成 build/icon.png 与 build/icon.ico。

源文件为 Ardot 绘制的立体国际象棋王：绿色桌布圆角底 + 金边 + 单一 3D 棋子，
不要再回到旧版「画两遍棋子做投影」的做法（那会看起来像复制了两个王）。
"""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
src = Image.open(root / "assets" / "icon.png").convert("RGBA")
icon = src.resize((512, 512), Image.LANCZOS)
icon.save(root / "build" / "icon.png", "PNG", optimize=True)
# 只保留必要尺寸，控制 .rsrc 体积，避免资源段挤到后面的重定位段
icon.save(root / "build" / "icon.ico", format="ICO", sizes=[(256, 256), (48, 48), (32, 32), (16, 16)])
print("build/icon.png, build/icon.ico generated from assets/icon.png")
