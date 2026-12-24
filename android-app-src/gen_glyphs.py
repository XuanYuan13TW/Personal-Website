#!/usr/bin/env python3
"""把 Fusion Pixel 12px 字型轉成點陣檔 assets/zzpixel.bin，給 Px.java 畫小工具的字。
用法：gen_glyphs.py 字型檔（需要 Pillow、fonttools）。改用點陣檔是因為每台手機的字型平滑方式不同，筆畫會糊在一起。
格式（大端序）：字數 u16，接著每個字 28 位元組：字碼 u16、字寬 u8、保留 u8、12 列各 u16（最高位在左）。依字碼排序。"""
import struct, sys
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

src = sys.argv[1]
f = TTFont(src); cm = f.getBestCmap(); hm = f["hmtx"]
want = set(range(0x20, 0x250)) | set(range(0x2000, 0x2C00)) | set(range(0x3000, 0x3130)) | set(range(0xFF00, 0xFFF0))
for a in range(0x81, 0xFF):
    for b in list(range(0x40, 0x7F)) + list(range(0xA1, 0xFF)):
        for enc in ("big5hkscs", "gb2312"):
            try: want |= {ord(c) for c in bytes([a, b]).decode(enc)}
            except (UnicodeDecodeError, TypeError): pass
S = 10; font = ImageFont.truetype(src, 12 * S)
out = []
for cp in sorted(c for c in want if c in cm and c < 65536):
    adv = round(hm[cm[cp]][0] / 100)
    im = Image.new("L", (16 * S, 12 * S), 0)
    ImageDraw.Draw(im).text((0, 10 * S), chr(cp), fill=255, font=font, anchor="ls")
    px = im.load()
    rows = [sum(1 << (15 - x) for x in range(16) if px[x * S + S // 2, y * S + S // 2] > 127) for y in range(12)]
    out.append(struct.pack(">HBB12H", cp, min(adv, 16), 0, *rows))
open("assets/zzpixel.bin", "wb").write(struct.pack(">H", len(out)) + b"".join(out))
print(len(out), "個字")
