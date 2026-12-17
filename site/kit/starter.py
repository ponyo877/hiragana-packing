#!/usr/bin/env python3
"""A starting point for your own solver, like the Getting Started notebook of Kaggle's Santa 2025.

usage: python3 starter.py [submission.csv]

Places the letters one by one, the largest first, at the free spot that keeps the square smallest,
then writes the submission and scores it. sample_submission.csv was made with it. Plain Python, about 20 seconds.
Keep metric.py and shapes.png next to this file.
"""
import sys

import metric

ANGLES = range(0, 360, 45)
SIZE = 400  # px, the board the letters are placed on

shape = metric.load_shapes()


def as_rows(ch, deg):
    """The letter as one integer per row, so that & finds shared pixels."""
    lines = shape(ch, deg)
    return [int("".join(map(str, line)), 2) for line in lines], len(lines[0]), len(lines)


def first_spot(board, rows, w, h, side):
    """The free spot nearest to the top left corner with the letter inside a square of this side."""
    best = None
    for y in range(side - h + 1):
        for x in range(side - w + 1):
            cost = max(x + w, y + h), x + y
            if best and cost >= best[0]:
                break
            if not any(board[y + j] & r << (SIZE - x - w) for j, r in enumerate(rows)):
                best = cost, x, y
                break
    return best


def greedy():
    board, side, out = [0] * SIZE, 1, []
    turned = {ch: [(deg, *as_rows(ch, deg)) for deg in ANGLES] for ch in metric.LETTERS}
    size = {ch: sum(bin(r).count("1") for r in turned[ch][0][1]) for ch in metric.LETTERS}
    for ch in sorted(metric.LETTERS, key=lambda ch: -size[ch]):
        best = None
        for deg, rows, w, h in turned[ch]:
            spot = first_spot(board, rows, w, h, min(SIZE, side + 72))
            if spot and (best is None or spot[0] < best[0][0]):
                best = spot, deg, rows, w
        (_, x, y), deg, rows, w = best
        for j, r in enumerate(rows):
            board[y + j] |= r << (SIZE - x - w)
        side = max(side, best[0][0][0])
        out.append((ch, x, y, deg))
        print(ch, "side", side, file=sys.stderr)
    return out


if __name__ == "__main__":
    layout = greedy()
    path = sys.argv[1] if len(sys.argv) > 1 else "submission.csv"
    with open(path, "w", encoding="utf-8") as f:
        f.write("id,x,y,deg\n" + "".join(f"{ch},{x},{y},{deg}\n" for ch, x, y, deg in sorted(layout)))
    side, filled, _ = metric.score(layout, shape)
    print(f"{path}: {side} px, {100 * filled / side ** 2:.2f}% full")
