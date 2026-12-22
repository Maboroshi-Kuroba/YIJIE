# -*- coding: utf-8 -*-
"""生成八款矢量牌背。运行：python tools/build-card-backs.py"""
from pathlib import Path
import xml.etree.ElementTree as ET

OUT = Path(__file__).resolve().parent.parent / 'assets' / 'cards'
OUT.mkdir(parents=True, exist_ok=True)

TPL = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 168" width="120" height="168">
  <!-- {name}：{desc} -->
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{bg1}"/>
      <stop offset="0.5" stop-color="{bg2}"/>
      <stop offset="1" stop-color="{bg3}"/>
    </linearGradient>
    <linearGradient id="ln" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{line1}"/>
      <stop offset="1" stop-color="{line2}"/>
    </linearGradient>
    <pattern id="micro" width="8" height="8" patternUnits="userSpaceOnUse">
      <circle cx="4" cy="4" r="0.6" fill="{micro}" opacity="0.28"/>
    </pattern>
    <g id="corner">
      <path d="M0,0 L14,0 L14,2 L2,2 L2,14 L0,14 Z" fill="url(#ln)" opacity="0.82"/>
      <circle cx="5" cy="5" r="1.3" fill="{accent}" opacity="0.9"/>
    </g>
    {extra_defs}
  </defs>

  <rect x="1" y="1" width="118" height="166" rx="8" fill="url(#bg)"/>
  <rect x="1" y="1" width="118" height="166" rx="8" fill="url(#micro)"/>
  <rect x="5" y="5" width="110" height="158" rx="5" fill="none" stroke="url(#ln)" stroke-width="1.6"/>
  <rect x="9" y="9" width="102" height="150" rx="3" fill="none" stroke="{border2}" stroke-width="0.7" opacity="0.72"/>

  <use href="#corner" x="12" y="12"/>
  <use href="#corner" x="108" y="12" transform="translate(120,0) scale(-1,1)"/>
  <use href="#corner" x="12" y="156" transform="translate(0,168) scale(1,-1)"/>
  <use href="#corner" x="108" y="156" transform="translate(120,168) scale(-1,-1)"/>

  <g transform="translate(60,84)">
    {motif}
  </g>
</svg>
'''

PETAL = '''<g id="petal">
      <path d="M0,-26 C7,-18 7,-8 0,0 C-7,-8 -7,-18 0,-26Z" fill="none" stroke="url(#ln)" stroke-width="1.4"/>
      <path d="M0,-20 C4,-15 4,-9 0,-4 C-4,-9 -4,-15 0,-20Z" fill="{fill}" opacity="0.55"/>
    </g>'''

def rosette(p, extra=''):
    petals = ''.join(f'<use href="#petal" transform="rotate({a})"/>' for a in range(0, 360, 45))
    return (PETAL.format(fill=p['inner']) + '\n' + f'''
    <g opacity="0.92">{petals}</g>
    <circle r="34" fill="none" stroke="{p['border2']}" stroke-width="0.6" opacity="0.5"/>
    <g fill="{p['line2']}" opacity="0.7">
      <circle cx="0" cy="-38" r="1.4"/><circle cx="38" cy="0" r="1.4"/>
      <circle cx="0" cy="38" r="1.4"/><circle cx="-38" cy="0" r="1.4"/>
    </g>
    <circle r="9" fill="{p['bg3']}" stroke="url(#ln)" stroke-width="1.4"/>
    <circle r="5.5" fill="none" stroke="{p['line2']}" stroke-width="0.8" opacity="0.85"/>
    <path d="M0,-4 L4,0 L0,4 L-4,0 Z" fill="{p['accent']}" opacity="0.95"/>
    {extra}''')

BLUE = dict(bg1='#3b5b78', bg2='#4a6d8c', bg3='#2d4761', line1='#8fb0c9', line2='#c5d6e2',
            micro='#9fbcd2', inner='#7f9fb9', border2='#a9c4d8', accent='#d9e7f1')
RED = dict(bg1='#7d3340', bg2='#9d4650', bg3='#59232e', line1='#e0a2a8', line2='#f4d6d2',
           micro='#d99499', inner='#c96970', border2='#e8b9b6', accent='#fff0e6')
FLORAL = dict(bg1='#31564d', bg2='#417467', bg3='#1f3d37', line1='#a7cfae', line2='#e8f2d4',
              micro='#9cc4a4', inner='#8fbb8b', border2='#c2dcb5', accent='#f5e6a8')
GREEN_FLOWERS = ''.join(
    f'<g transform="translate({x},{y}) scale(.55)">'
    '<circle r="4" fill="#f5e6a8"/><circle cx="0" cy="-7" r="4" fill="#e8f2d4"/>'
    '<circle cx="7" cy="0" r="4" fill="#e8f2d4"/><circle cx="0" cy="7" r="4" fill="#e8f2d4"/>'
    '<circle cx="-7" cy="0" r="4" fill="#e8f2d4"/><circle r="2.5" fill="#9d6b2c"/></g>'
    for x, y in [(-44, -44), (44, -44), (-44, 44), (44, 44)]
)

KAITO = dict(bg1='#f4f2ea', bg2='#e9edf1', bg3='#d9e2ea', line1='#2f4c78', line2='#6f8cb4',
             micro='#9fb3cc', inner='#34517d', border2='#7d99bd', accent='#c9a227')
KAITO_MOTIF = '''
    <circle r="40" fill="none" stroke="#2f4c78" stroke-width="1" opacity="0.55"/>
    <circle r="34" fill="none" stroke="#c9a227" stroke-width="0.7" opacity="0.7"/>
    <path d="M-18,-6 L-14,-26 Q0,-31 14,-26 L18,-6 Z" fill="#1d2a44"/>
    <rect x="-25" y="-9" width="50" height="5.5" rx="2.5" fill="#1d2a44"/>
    <path d="M-15,-17 L15,-17 L16,-13 L-16,-13 Z" fill="#3f7bb5"/>
    <circle cx="13" cy="11" r="9" fill="none" stroke="#c9a227" stroke-width="1.8"/>
    <path d="M21,16 Q27,23 24,31" fill="none" stroke="#c9a227" stroke-width="0.9"/>
    <path d="M-30,-24 L-28,-18 L-22,-16 L-28,-14 L-30,-8 L-32,-14 L-38,-16 L-32,-18 Z" fill="#6f8cb4" opacity="0.8"/>
    <text x="0" y="37" font-size="9" text-anchor="middle" font-family="serif" fill="#2f4c78" letter-spacing="1">KAITO</text>'''

BICYCLE = dict(bg1='#a92f3c', bg2='#c44952', bg3='#7d1f2a', line1='#f6e6dc', line2='#fff8f0',
               micro='#e7a9a2', inner='#f6e6dc', border2='#f0c7be', accent='#ffffff')
BICYCLE_MOTIF = '''
    <circle r="37" fill="#fff8f0" opacity="0.94"/>
    <circle r="33" fill="none" stroke="#a92f3c" stroke-width="1" opacity="0.65"/>
    <g fill="none" stroke="#a92f3c" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="-14" cy="9" r="10"/><circle cx="15" cy="9" r="10"/>
      <path d="M-14,9 L-2,-9 L15,9 M-2,-9 L-10,9 M15,9 L6,-11 M6,-11 L12,-11"/>
      <path d="M-8,-11 L1,-11 M-2,-9 L-2,-12"/>
    </g>
    <text x="0" y="31" font-size="7" text-anchor="middle" font-family="serif" fill="#a92f3c" letter-spacing="1.4">BICYCLE</text>'''

LIUQIAN = dict(bg1='#20252d', bg2='#303743', bg3='#12161c', line1='#b99549', line2='#f2d99a',
               micro='#8c7546', inner='#caa75a', border2='#a8884a', accent='#ffe9ad')
LIUQIAN_MOTIF = '''
    <g stroke="#b99549" stroke-width="0.7" opacity="0.5">
      <path d="M0,-40 L0,-30 M0,30 L0,40 M-40,0 L-30,0 M30,0 L40,0"/>
      <path d="M-28,-28 L-21,-21 M21,21 L28,28 M28,-28 L21,-21 M-21,21 L-28,28"/>
    </g>
    <circle r="27" fill="none" stroke="#f2d99a" stroke-width="0.8" opacity="0.75"/>
    <g transform="rotate(-38)">
      <rect x="-1.8" y="-26" width="3.6" height="52" rx="1.8" fill="#1a1d23" stroke="#caa75a" stroke-width="1"/>
      <path d="M0,-30 L3,-23 L0,-16 L-3,-23 Z" fill="#ffe9ad"/>
    </g>
    <path d="M0,-13 L3,-4 L13,-1 L4,3 L0,13 L-4,3 L-13,-1 L-3,-4 Z" fill="#f2d99a" opacity="0.95"/>
    <text x="0" y="34" font-size="10" text-anchor="middle" font-family="serif" fill="#f2d99a" letter-spacing="2">LQ</text>'''

AMURO_BROWN = dict(bg1='#6b4a34', bg2='#8a6244', bg3='#4a3325', line1='#d7b37c', line2='#f3dcae',
                   micro='#c19a63', inner='#c69a5e', border2='#d9b986', accent='#ffe9b8')
AMURO_BROWN_MOTIF = '''
    <g stroke="#d7b37c" stroke-width="0.7" opacity="0.55">
      <path d="M-34,-34 L34,34 M-34,34 L34,-34 M0,-38 L0,38 M-38,0 L38,0"/>
    </g>
    <circle r="30" fill="#4a3325" stroke="url(#ln)" stroke-width="1.2" opacity="0.95"/>
    <circle r="25" fill="none" stroke="#f3dcae" stroke-width="0.6" opacity="0.75"/>
    <path d="M-13,-13 L13,-13 L2,2 L2,14 L-2,14 L-2,2 Z" fill="none" stroke="#f3dcae" stroke-width="1.6"/>
    <path d="M-13,-13 L13,-13" stroke="#ffe9b8" stroke-width="2"/>
    <circle cx="0" cy="19" r="2.4" fill="#ffe9b8"/>
    <text x="0" y="-20" font-size="8" text-anchor="middle" font-family="serif" fill="#f3dcae" letter-spacing="1">BOURBON</text>'''

AMURO_BLUE = dict(bg1='#1f4f8a', bg2='#2f6bab', bg3='#d8a832', line1='#ffe08a', line2='#9ad0f0',
                  micro='#bcd7ef', inner='#4b86c4', border2='#f4d98a', accent='#fff3b0')
AMURO_BLUE_MOTIF = '''
    <path d="M-40,-40 L40,40 L40,-40 Z" fill="#e8b93b" opacity="0.28"/>
    <g stroke="#ffe08a" stroke-width="0.8" opacity="0.6">
      <path d="M-36,12 L36,12 M-36,20 L36,20 M-36,-20 L36,-20"/>
    </g>
    <circle r="30" fill="#224f86" stroke="url(#ln)" stroke-width="1.3"/>
    <path d="M0,-23 L23,17 L-23,17 Z" fill="none" stroke="#ffe08a" stroke-width="1.3"/>
    <text x="0" y="13" font-size="25" text-anchor="middle" font-family="serif" font-weight="700" fill="#fff3b0">A</text>
    <path d="M0,-31 L2,-25 L8,-23 L2,-21 L0,-15 L-2,-21 L-8,-23 L-2,-25 Z" fill="#9ad0f0" opacity="0.9"/>'''

BACKS = [
    ('back-yuci-red.svg', 'Yuci 红背', '莫兰迪红渐变 + 对称几何花纹', RED, rosette(RED)),
    ('back-yuci-floral.svg', 'Yuci 花背', '墨绿底 + 碎花与花环', FLORAL, rosette(FLORAL, GREEN_FLOWERS)),
    ('back-kaito.svg', '黑羽快斗同款', '象牙白底 + 礼帽单片眼镜', KAITO, KAITO_MOTIF),
    ('back-bicycle.svg', '单车牌', '经典红白车手圆章', BICYCLE, BICYCLE_MOTIF),
    ('back-liuqian.svg', '刘谦同款', '黑金魔术星芒', LIUQIAN, LIUQIAN_MOTIF),
    ('back-amuro-brown.svg', '安室透同款（棕）', '棕金格纹 + 酒杯', AMURO_BROWN, AMURO_BROWN_MOTIF),
    ('back-amuro-blue.svg', '安室透同款（蓝黄）', '蓝黄撞色 + 金色三角', AMURO_BLUE, AMURO_BLUE_MOTIF),
]

for filename, name, desc, palette, motif in BACKS:
    svg = TPL.format(name=name, desc=desc, motif=motif, extra_defs='', **palette)
    path = OUT / filename
    path.write_text(svg, encoding='utf-8')
    ET.fromstring(svg)
    print(f'{filename}: {len(svg)} bytes ok')
print('card backs generated')
