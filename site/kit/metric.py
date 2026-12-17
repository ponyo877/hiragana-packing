#!/usr/bin/env python3
"""Hiragana Packing metric, v1. This file and shapes.png are the rules. Plain Python 3.8+, works offline.

usage: python3 metric.py SUBMISSION [--png out.png] [--csv out.csv]

SUBMISSION is a CSV file, a layout code (HP1...) or a link that contains one.
  csv   header "id,x,y,deg", then one row per letter. id is the letter. x and y are the left and top of its ink
        in whole pixels, y pointing down. deg is a whole number of degrees, counterclockwise.
  code  "HP1", then 5 base64url characters per letter in the order of LETTERS: deg * 2^20 + x * 2^10 + y
Keep shapes.png next to this file.
"""
import argparse, csv, hashlib, os, re, struct, sys, zlib

LETTERS = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん"
SHAPES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shapes.png")
SHAPES_SHA256 = "b6721684d1af25ac2df8f2b9fe73cf6b9457ba4d10f608bd7020a75f8e04ca22"
CELL = 72      # shapes.png has one 72 x 72 cell per letter (down) and degree from 0 to 89 (across)
LIMIT = 10000  # for x and y in a CSV file
SPAN = 1024    # for x and y in a code
B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"


class ParticipantVisibleError(Exception):
    pass


def load_shapes(path=SHAPES):
    """Returns shape(letter, deg): rows of 0 and 1, cropped to the ink."""
    with open(path, "rb") as f:
        data = f.read()
    if hashlib.sha256(data).hexdigest() != SHAPES_SHA256:
        raise ParticipantVisibleError("shapes.png is not the official file")
    packed, at = b"", 8
    while at < len(data):
        size, kind = struct.unpack(">I4s", data[at:at + 8])
        if kind == b"IDAT":
            packed += data[at + 8:at + 8 + size]
        at += size + 12
    bits, row = zlib.decompress(packed), 90 * CELL // 8 + 1  # the first byte of a row is its filter, always 0

    def shape(ch, deg):
        turns, deg = divmod(deg, 90)
        first = LETTERS.index(ch) * CELL
        cell = [bits[(first + j) * row + 1 + deg * CELL // 8:][:CELL // 8] for j in range(CELL)]
        cell = [[b >> (7 - k) & 1 for b in line for k in range(8)] for line in cell]
        for _ in range(turns):  # a quarter turn, counterclockwise
            cell = [list(line) for line in zip(*cell)][::-1]
        ys = [j for j in range(CELL) if any(cell[j])]
        xs = [i for i in range(CELL) if any(line[i] for line in cell)]
        return [line[xs[0]:xs[-1] + 1] for line in cell[ys[0]:ys[-1] + 1]]

    return shape


def score(submission, shape):
    """submission: a list of (letter, x, y, deg). Returns (side, filled pixels, grid), or raises ParticipantVisibleError."""
    ids = [r[0] for r in submission]
    missing = [ch for ch in LETTERS if ch not in ids]
    repeated = sorted({ch for ch in ids if ids.count(ch) > 1})
    if missing:
        raise ParticipantVisibleError("Missing letters: " + " ".join(missing))
    if repeated:
        raise ParticipantVisibleError("Repeated letters: " + " ".join(repeated))

    owner, clashes = {}, set()
    for ch, x, y, deg in submission:
        for j, line in enumerate(shape(ch, deg), y):
            for i, ink in enumerate(line, x):
                if ink:
                    here = owner.setdefault((i, j), [])
                    clashes.update("".join(sorted((ch, other))) for other in here)
                    here.append(ch)
    if clashes:
        raise ParticipantVisibleError("Overlapping letters: " + ", ".join(sorted(clashes)))

    x0, y0 = min(i for i, _ in owner), min(j for _, j in owner)
    side = max(max(i for i, _ in owner) - x0, max(j for _, j in owner) - y0) + 1
    return side, len(owner), {(i - x0, j - y0): who[0] for (i, j), who in owner.items()}


def read_csv(path):
    with open(path, newline="", encoding="utf-8-sig") as f:
        table = [[c.strip() for c in r] for r in csv.reader(ln for ln in f if ln.strip())]
    if not table or table[0] != ["id", "x", "y", "deg"]:
        raise ParticipantVisibleError('The first line must be "id,x,y,deg"')
    out = []
    for r in table[1:]:
        line = ",".join(r)
        if len(r) != 4 or r[0] not in LETTERS or len(r[0]) != 1:
            raise ParticipantVisibleError(f'"{line}" must be one of the 46 letters, then x, y and deg')
        if not all(re.fullmatch(r"s?-?[0-9]{1,9}(\.0+)?", v) for v in r[1:]):
            raise ParticipantVisibleError(f'"{line}" must use whole numbers')
        x, y, deg = (int(float(v.lstrip("s"))) for v in r[1:])
        if max(abs(x), abs(y)) > LIMIT:
            raise ParticipantVisibleError(f'"{line}" is outside the bounds of -{LIMIT} to {LIMIT}')
        out.append((r[0], x, y, deg % 360))
    return out


def read_code(text):
    m = re.search(r"(?<![A-Za-z0-9_-])HP1([A-Za-z0-9_-]{%d})(?![A-Za-z0-9_-])" % (5 * len(LETTERS)), text)
    if not m:
        raise ParticipantVisibleError("Not a CSV file, a layout code or a link with a code")
    out = []
    for k, ch in enumerate(LETTERS):
        v = 0
        for c in m[1][5 * k:5 * k + 5]:
            v = v * 64 + B64.index(c)
        if v >> 20 >= 360:
            raise ParticipantVisibleError(f"{ch}: deg must be 0 to 359")
        out.append((ch, v >> 10 & 1023, v & 1023, v >> 20))
    return out


def write_code(submission):
    x0, y0 = min(r[1] for r in submission), min(r[2] for r in submission)
    out = "HP1"
    for ch, x, y, deg in sorted(submission):
        if max(x - x0, y - y0) >= SPAN:
            return f"too spread out for a code ({SPAN} px at most)"
        v = deg << 20 | x - x0 << 10 | y - y0
        out += "".join(B64[v >> k & 63] for k in (24, 18, 12, 6, 0))
    return out


def write_png(path, side, grid):
    """One pixel of the layout becomes 4 x 4 pixels."""
    palette = [(29, 53, 102), (255, 255, 255), (255, 210, 63), (255, 147, 168), (143, 211, 255), (255, 157, 77), (200, 182, 255), (205, 235, 107)]
    rows = b""
    for j in range(side):
        line = b"".join(bytes([LETTERS.index(grid[i, j]) % 7 + 1 if (i, j) in grid else 0]) * 4 for i in range(side))
        rows += (b"\0" + line) * 4
    chunk = lambda kind, body: struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 4 * side, 4 * side, 8, 3, 0, 0, 0))
                + chunk(b"PLTE", bytes(v for c in palette for v in c)) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


def main():
    ap = argparse.ArgumentParser(description="Score a Hiragana Packing submission.")
    ap.add_argument("submission", help="a CSV file, a layout code or a link that contains one")
    ap.add_argument("--png", help="also draw the layout")
    ap.add_argument("--csv", help="also write the layout as CSV")
    args = ap.parse_args()
    try:
        rows = read_csv(args.submission) if os.path.isfile(args.submission) else read_code(args.submission)
        side, filled, grid = score(rows, load_shapes())
    except ParticipantVisibleError as e:
        print(f"INVALID: {e}")
        sys.exit(1)
    print("VALID")
    print(f"score: {side} px")
    print(f"fill : {100 * filled / side ** 2:.2f}%")
    print(f"code : {write_code(rows)}")
    if args.csv:
        x0, y0 = min(r[1] for r in rows), min(r[2] for r in rows)
        with open(args.csv, "w", encoding="utf-8") as f:
            f.write("id,x,y,deg\n" + "".join(f"{ch},{x - x0},{y - y0},{deg}\n" for ch, x, y, deg in sorted(rows)))
    if args.png:
        write_png(args.png, side, grid)


if __name__ == "__main__":
    main()
