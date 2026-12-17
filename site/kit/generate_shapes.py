#!/usr/bin/env python3
"""Rebuilds shapes.png, the pictures of the 46 hiragana, from the pinned Noto Sans CJK JP Bold.

usage: python3 generate_shapes.py NotoSansCJKjp-Bold.otf shapes.png      (requires freetype-py, numpy)

Each letter is loaded at 64 px with FreeType's default hinting, its outline is turned about the
point (45, 15) from the left end of the baseline, and the smooth rendering is cut at 128 of 255.
These choices reproduce the picture in the original post best. shapes.png is the rule; this only shows its origin.
"""
import hashlib, math, struct, sys, zlib

import freetype as ft
import numpy as np

LETTERS = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん"
FONT_SHA256 = "e53dcb0dcb2922e45d01aae1ebd2f382bb81d4229b18b6b883bd170678af1f76"
CELL = 72
CENTER = 45, 15


def picture(face, ch, deg):
    """The letter turned counterclockwise by 0 to 89 degrees, cropped to its ink."""
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    u, v = CENTER
    move = ft.Vector(round((u - (c * u - s * v)) * 64), round((v - (s * u + c * v)) * 64))
    face.set_transform(ft.Matrix(*(round(k * 65536) for k in (c, -s, s, c))), move)
    face.load_char(ch, ft.FT_LOAD_DEFAULT | ft.FT_LOAD_NO_BITMAP | ft.FT_LOAD_RENDER)
    b = face.glyph.bitmap
    ink = np.array(b.buffer, np.uint8).reshape(b.rows, b.pitch)[:, :b.width] >= 128
    ys, xs = np.where(ink)
    return ink[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def main(font, path):
    if hashlib.sha256(open(font, "rb").read()).hexdigest() != FONT_SHA256:
        sys.exit("This is not the pinned font file")
    face = ft.Face(font)
    face.set_pixel_sizes(0, 64)
    sheet = np.zeros((len(LETTERS) * CELL, 90 * CELL), np.uint8)
    for i, ch in enumerate(LETTERS):
        for deg in range(90):
            m = picture(face, ch, deg)
            sheet[i * CELL:i * CELL + m.shape[0], deg * CELL:deg * CELL + m.shape[1]] = m
    rows = b"".join(b"\0" + r.tobytes() for r in np.packbits(sheet, axis=1))  # every row: filter 0, then 1 bit per pixel
    chunk = lambda kind, body: struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", *sheet.shape[::-1], 1, 0, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))
    print("SHA-256", hashlib.sha256(open(path, "rb").read()).hexdigest())


if __name__ == "__main__":
    main(*sys.argv[1:])
