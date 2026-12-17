# Rules, v1

Fit the 46 hiragana from あ to ん into the smallest square.

1. Use each letter once.
2. Move letters by whole pixels and turn them by whole degrees. No scaling, flipping or reshaping.
3. Letters may touch, but they may not overlap: no two letters may cover the same pixel.
4. The score is the side of the smallest upright square that holds all letters, in pixels. Smaller is better. On a tie, the earlier entry is ahead.

Rules 2 and 3 are the [regulation](https://x.com/suzakus/status/2133200182892507373) that @suzakus, the author of the puzzle, set on 16 December 2026. It also asks for letters that are turned first and then cut to black and white at 128 of 255. It notes that letters may differ a little between environments, so this site pins them to one file.

[`metric.py`](site/kit/metric.py) and [`shapes.png`](site/kit/shapes.png) are the exact form of these rules. The page gives the same verdicts.

## The letters

`shapes.png` holds Noto Sans CJK JP Bold at 64 px, already turned and cut to black and white. Do not draw the letters from the font yourself: another renderer, or another version, moves some pixels.

- The file has one cell of 72 x 72 pixels for each letter (down, in the order of `LETTERS` in `metric.py`) and each degree from 0 to 89 (across). White pixels are the letter. It starts in the top left corner of its cell.
- For 90 to 359 degrees, turn the cell for `deg % 90` by quarter turns. Turning a whole layout by a quarter turn therefore never changes its score.
- Angles are counterclockwise.
- SHA-256 of the file: `b6721684d1af25ac2df8f2b9fe73cf6b9457ba4d10f608bd7020a75f8e04ca22`

```python
import numpy as np
from PIL import Image

sheet = np.array(Image.open("shapes.png"))

def shape(i, deg):  # i is the position of the letter in LETTERS
    cell = sheet[72 * i:72 * (i + 1), 72 * (deg % 90):72 * (deg % 90 + 1)]
    cell = np.rot90(cell, deg // 90)
    ys, xs = np.where(cell)
    return cell[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
```

The letters are those of FreeType with its default hinting, turned about the point (45, 15) from the left end of the baseline. Of the ways to draw them that were tried, this one is closest to the picture in the [original post](https://x.com/suzakus/status/2132791911362764945): about 4 pixels per letter are different. [`generate_shapes.py`](site/kit/generate_shapes.py) shows the details.

## Submission file

The format follows Kaggle's [Santa 2025](https://www.kaggle.com/competitions/santa-2025/overview/evaluation): a CSV file with one row per letter.

```
id,x,y,deg
あ,0,212,180
い,57,94,0
```

- `id` is the letter.
- `x` and `y` are the left and top of the letter's ink after the turn, in whole pixels, with y pointing down. They may be anything from -10000 to 10000: only the size of the layout counts.
- `deg` is a whole number of degrees.
- Numbers may start with an `s`, and may end in `.0`.

## Layout code

A layout also fits into 233 characters, for links: `HP1`, then 5 characters of base64url for each letter in the order of `LETTERS`. They hold the number `deg * 2^20 + x * 2^10 + y`, highest bits first, with x and y counted from the top left corner of the layout. A layout has exactly one code, wherever it sits.
