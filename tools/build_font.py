#!/usr/bin/env python3
"""Builds site/fonts/noto.woff2, the characters that the page itself uses. Run it again after changing words on the page.

usage: python3 tools/build_font.py NotoSansCJKjp-VF.otf      (requires fontTools with woff support)
"""
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parent.parent
used = {chr(c) for c in range(0x20, 0x7F)} | {chr(c) for c in range(0x3041, 0x30FF)}  # names often use kana
for name in ("site/index.html", "site/app.js"):
    used |= set((root / name).read_text())
used |= set("0123456789年月日位")

font = TTFont(sys.argv[1])
options = subset.Options(layout_features=["kern", "ccmp", "locl"], flavor="woff2", notdef_outline=True, name_IDs=[0, 1, 2, 13, 14])
cut = subset.Subsetter(options)
cut.populate(unicodes=[ord(c) for c in used if c.isprintable()])
cut.subset(font)
font.flavor = "woff2"
font.save(root / "site/fonts/noto.woff2")
print((root / "site/fonts/noto.woff2").stat().st_size, "bytes")
