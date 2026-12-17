# Hiragana Packing

Fit the 46 hiragana into the smallest square: **<https://hiragana-packing.ponyo877.com>** (the page is in Japanese)

[![The 46 hiragana packed into a square of 296 px](docs/296.png)](https://hiragana-packing.ponyo877.com)

A puzzle by [@suzakus](https://x.com/suzakus/status/2132791911362764945) for people and programs. Move the letters by whole pixels, turn them by whole degrees, and do not let them overlap. The side of the square is your score.

- [Rules](RULES.md), in four lines. They are the [regulation](https://x.com/suzakus/status/2133200182892507373) by @suzakus, with the letters pinned to one file
- The page checks a layout, draws it, lets you move letters by hand, posts it on X and keeps the ranking
- The submission file, the metric and the starter code are modeled on Kaggle's [Santa 2025](https://www.kaggle.com/competitions/santa-2025)
- The same puzzle with A to Z: [Alphabet Packing](https://github.com/ponyo877/alphabet-packing)

## Make a layout code on your machine

```console
$ curl -O "https://hiragana-packing.ponyo877.com/kit/{metric.py,starter.py,shapes.png}"
$ python3 starter.py                       # a simple solver, writes submission.csv
submission.csv: 353 px, 43.31% full
$ python3 metric.py submission.csv         # checks it and prints its layout code
VALID
score: 353 px
fill : 43.31%
code : HP1...
```

**Paste the line that starts with `HP1` on the page**, or drop the CSV file there. Python 3.8 or later is all you need.

Then write your own solver. It can

- write a CSV file with the header `id,x,y,deg` and one row per letter, and let `metric.py` turn it into a code
- call `metric.write_code([("あ", x, y, deg), ...])` in Python
- build the code itself in any language. [RULES.md](RULES.md#layout-code) has the format

Add `--png layout.png` to `metric.py` to draw the layout. The files are in [`site/kit`](site/kit):

| | |
| --- | --- |
| [`shapes.png`](site/kit/shapes.png) | The letters at every angle, as pixels. [RULES.md](RULES.md#the-letters) shows how to read it in five lines |
| [`metric.py`](site/kit/metric.py) | Scores a submission. Plain Python 3.8 or later, works offline |
| [`starter.py`](site/kit/starter.py) | A simple greedy solver to begin with |
| [`sample_submission.csv`](site/kit/sample_submission.csv) | Its result, 353 px |

A layout that is valid with your own rendering of the font may overlap here, because other renderers move some pixels. Use `shapes.png` from the start.

## Move letters by hand

Letters are solid. Drag a letter into its neighbors and let go: it slides to the nearest free place. Scroll on a selected letter to turn it. If it then has no room nearby, it turns back. Esc puts a letter back while you hold it. With the keyboard, the arrow keys move a letter by one pixel, Shift and an arrow key push it until it touches, and Q and E turn it. Hold them, or the turn buttons, to keep turning.

## API

| | |
| --- | --- |
| `GET /api/layouts/<code>` | Verdict, score and overlaps as JSON. `score` and `fill` are `null` for a layout that breaks a rule |
| `GET /api/layouts/<code>.png` | Picture of the layout, 1200 x 630. One that breaks a rule has a cross instead of a score |
| `GET /api/layouts/<code>.png?square` | Only the layout and its side, 1200 x 1200. Link previews use it, except on X, which cuts large pictures to the wide shape |
| `GET /api/ranking` | The ranking (best layout per name) and every layout that set a record |
| `POST /api/entries` | Enter the ranking with `{"code": "HP1...", "name": "...", "post": "https://x.com/..."}`. `post` is optional |
| `POST /api/links` | `{"code": "HP1..."}` gives `{"id": "..."}`, 8 characters for a short link. The same layout always gets the same one |
| `GET /<code>`, `GET /<id>` | The page with that layout. Shared links show its picture |

Problems come as `{"error": "..."}` with a short id, such as `rules`, `name` or `taken`.

## Develop

The page is plain HTML and JavaScript in `site/`. The API is a Cloudflare Worker in `worker/`, which keeps the ranking in a Durable Object. Both run on [`cf`](https://developers.cloudflare.com/cf/), the Cloudflare CLI. Node.js 22.18 or later.

```
npm install
npm run dev       # the page and the API on http://localhost:8788
npm test          # needs python3, and npm run dev must not be running; also compares the page with metric.py
npm run deploy
```

Without a server, `python3 -m http.server --directory site` shows the page with everything except the ranking.

To run your own copy online, remove the `domains` line from `cloudflare.config.ts` and sign in with `npx cf auth login` before you deploy.

To remove an entry, open the `Ranking` object named `main` in Data Studio on the Cloudflare dashboard and run `DELETE FROM entries WHERE name = '...'`.

These files are built from [Noto Sans CJK JP](https://github.com/notofonts/noto-cjk) and committed:

| | |
| --- | --- |
| `site/kit/generate_shapes.py` | `shapes.png`, from the pinned font |
| `tools/build_text.py` | The logo, the digits on the picture cards and the icons |
| `tools/build_font.py` | The font of the page. Run it again after changing words on the page |

## License

The code is under the [MIT License](LICENSE). The letters in `shapes.png`, the logo and the font file come from Noto Sans CJK JP, under the [SIL Open Font License 1.1](site/fonts/OFL.txt).
