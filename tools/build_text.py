#!/usr/bin/env python3
"""Builds worker/text.json, the digits and the logo on the picture cards, and site/logo.svg. Their output is committed.

usage: python3 tools/build_text.py NotoSansCJKjp-VF.otf      (requires fontTools, shapely)

{character: [advance, outline]} in 1/256 px at 64 px, with y pointing down
logo: {width, height, letters: [outline]}
"""
import json, sys
from pathlib import Path

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from shapely import affinity
from shapely.geometry import LineString, MultiPolygon, Polygon
from shapely.ops import polygonize, unary_union

root = Path(__file__).resolve().parent.parent
UNIT = 16.384  # one font unit is 64/1000 px
PIECES = 6
INK = "#14213d"
font = TTFont(sys.argv[1])
names, black = font.getBestCmap(), font.getGlyphSet(location={"wght": 900})


def rings(ch):
    """The outlines as drawn in the font, with curves cut into straight pieces."""
    pen, out = DecomposingRecordingPen(black), []
    black[names[ord(ch)]].draw(pen)
    for op, pts in pen.value:
        if op == "moveTo":
            out.append([pts[0]])
        elif op == "lineTo":
            out[-1].append(pts[0])
        elif op == "curveTo":
            p = (out[-1][-1], *pts)
            for i in range(1, PIECES + 1):
                t = i / PIECES
                k = ((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3)
                out[-1].append(tuple(sum(a * q[j] for a, q in zip(k, p)) for j in (0, 1)))
    return [[(x * UNIT, -y * UNIT) for x, y in r] for r in out if len(r) > 2]


def winding(p, outlines):
    n = 0
    for r in outlines:
        for a, b in zip(r, r[1:] + r[:1]):
            side = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
            n += (a[1] <= p[1] < b[1] and side > 0) - (b[1] <= p[1] < a[1] and side < 0)
    return n


def solid(ch):
    """The letter as one shape. Strokes that overlap in the font are merged."""
    drawn = rings(ch)
    faces = polygonize(unary_union([LineString(r + r[:1]) for r in drawn]))
    return unary_union([f for f in faces if winding(f.representative_point().coords[0], drawn)])


def outline(g, dx=0, dy=0):
    parts = g.geoms if isinstance(g, MultiPolygon) else [g]
    return [[(round(x - dx), round(y - dy)) for x, y in r.coords[:-1]] for p in parts for r in (p.exterior, *p.interiors)]


out = {ch: [round(black[names[ord(ch)]].width * UNIT), outline(solid(ch))] for ch in "0123456789px"}

# The logo: two rows of slightly turned letters, pushed together until GAP is left between them.
GAP, ROWS = 300, (("ひらがな", (6, -5, 4, -5)), ("パッキング", (-5, 8, -4, 6, -5)))


def near(shape, others, dx, dy, low, high):
    """Move the shape along (dx, dy) to the first place that leaves the gap."""
    while high - low > 1:
        k = (low + high) / 2
        free = affinity.translate(shape, dx * k, dy * k).distance(others) >= GAP
        low, high = (low, k) if free else (k, high)
    return dx * high, dy * high


rows = []
for word, turns in ROWS:
    row = []
    for ch, turn in zip(word, turns):
        g = affinity.rotate(solid(ch), turn, origin="centroid")
        if row:
            g = affinity.translate(g, row[-1].bounds[0] - g.bounds[0])
            g = affinity.translate(g, *near(g, unary_union(row[-2:]), 1, 0, 2000, 30000))
        row.append(g)
    left, _, right, _ = unary_union(row).bounds
    k = 60000 / (right - left)  # both rows are equally wide
    rows.append([affinity.translate(affinity.scale(g, k, k, origin=(0, 0)), -left * k) for g in row])
top, bottom = rows
drop = near(unary_union(bottom), unary_union(top), 0, 1, 0, 40000)
logo = top + [affinity.translate(g, *drop) for g in bottom]
x0, y0, x1, y1 = unary_union(logo).bounds
outlines = [outline(g, x0, y0) for g in logo]
width, height = round(x1 - x0), round(y1 - y0)

out["logo"] = {"width": width, "height": height, "letters": outlines}
(root / "worker/text.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
path = "".join("M" + "L".join(f"{x / 100:g} {y / 100:g}" for x, y in r) + "z" for g in outlines for r in g)
(root / "site/logo.svg").write_text(
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width / 100:g} {height / 100:g}"><path fill="{INK}" fill-rule="evenodd" d="{path}"/></svg>\n')
print(width, height)
