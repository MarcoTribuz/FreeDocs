# The FreeDocs mark

`[fd]`: the product's initials inside the brackets of a placeholder, the
`[PERSON_1]` the tool writes where a value used to be. The name is written the
same way, `Free[Docs]`. That is the product in two glyphs: a value is taken out
and something you can read stands in its place.

Chosen in December 2026 over four directions and six wordmarks, which replaced
the earlier green sheet-of-paper mark (in the history before that date). The
sheet was the most common icon there is, and at 16 px its brackets, the one
distinctive part, disappeared.

**The brand's source of truth is now
[MarcoTribuz/freedocs-brand](https://github.com/MarcoTribuz/freedocs-brand)**:
tokens, these SVGs, the guidelines and a Claude Code skill. The files here are
the copy this repository builds from, kept because the build must work offline
and must not depend on another repository being reachable. Change the brand
there first, then carry the change here in the same session; a check in the gate
that compares the two is still to be written.

Within this repository, these SVGs are the source: anything raster elsewhere is
generated from one of them, so change the SVG and regenerate rather than
editing a PNG.

## Files

| File | Use |
|---|---|
| `app-icon.svg` | The application icon: the mark on its tile. Source of every file in `app/src-tauri/icons/` except the two smallest, and of `app/static/favicon.png`. |
| `app-icon-small.svg` | The same icon cut for 32 px and below: thicker brackets, larger letters. Source of `32x32.png` and `Square30x30Logo.png`. |
| `mark.svg` | The mark without its tile, for light backgrounds: petrol brackets, ink letters. |
| `mark-dark.svg` | The same for dark backgrounds: lime brackets, pale letters. |
| `mark-mono.svg` | One colour, inherited from `color`. Print, embossing, a monochrome tray icon. |
| `wordmark-light.svg` | Icon and name, for light backgrounds. The README hero. |
| `wordmark-dark.svg` | The same, for dark backgrounds. |
| `social-preview.svg` / `.png` | GitHub's social preview, 1280×640. Upload the PNG under *Settings → Social preview*. |

Inside the window the mark is `app/src/lib/components/Logo.svelte`, inline so it
follows the theme, with both cuts. Its geometry is `mark.svg`'s and
`app-icon-small.svg`'s; change them together.

## Colour

The brand colours **are** the window's tokens in `app/src/app.css`. There is no
second palette, so the repository and the app cannot disagree about the colour.

| Colour | Hex | Token | Where |
|---|---|---|---|
| Petrol night | `#0e2a33` | `--bar-bg` | the top bar, the icon's tile, the dark theme's ground |
| Petrol | `#1d6b7a` | `--accent` (light) | brackets and accent on light grounds; white label 6.1:1 |
| Lime | `#c6f05a` | `--bar-accent`, `--accent` (dark) | brackets and accent on dark grounds; 11.5:1 on petrol night |
| Tint | `#e3f1f2` | `--bar-text`, `--text` (dark) | letters on dark grounds |
| Ink | `#0c2229` | `--text` (light) | letters on light grounds |
| Raised | `#163a45` | `--bar-raised` | the tile when it sits on petrol night |

The contrast of each token is measured and written beside it in `app.css`. Pick
from there rather than eyeballing a new shade.

## Rules

- **The lime goes on dark grounds only.** It measures 1.2:1 on white, and none
  of the signal colours tried with it did better than 2.4:1. On a light ground
  the petrol does the lime's job: brackets, accent, focus.
- **The icon always sits on its tile.** On a dark page use the raised tile
  (`#163a45`) so the edge stays visible.
- **Clear space**: at least the width of one bracket on every side.
- **Smallest size**: 16 px tall for the mark, using the small cut; 24 px tall
  for the wordmark.
- **The brackets are a placeholder, never a censor's stroke.** Do not pair the
  mark with black bars over text: that is the overlay-rectangle redaction this
  tool exists to replace (`formats/pdf_text.py` says why).
- **Letters are outlines, not text.** `npx tauri icon` renders with resvg,
  which loads no fonts, and GitHub shows a README's SVG with whatever fonts the
  reader has, so live text either vanished or came out in the wrong face. The
  name is IBM Plex Sans SemiBold, the icon's `fd` IBM Plex Sans Bold, both
  converted by `scripts/brand_text.py` (below).
- **No `<style>` blocks** in any of these SVGs: GitHub sanitises embedded CSS out
  of an SVG shown in a README, so presentation attributes only.

## Regenerating

**Letters.** The font is not in the repository: fetch IBM Plex Sans (OFL) once,
for example from Google Fonts, and outline the text with it. The tracking is
CSS's `letter-spacing`, so a value read off a mock-up lands the same:

```bash
uv run --no-project --with fonttools --with uharfbuzz python scripts/brand_text.py \
  IBMPlexSans-Bold.ttf fd --size 34 --tracking -1 --x 50 --y 62 --anchor middle
```

The icon's `fd` is set at 34 on a 100-unit square (40, tracking −2, baseline 64
in the small cut); the name at −0.025 em tracking.

**Icons.**

```bash
cd app
npx tauri icon ../assets/brand/app-icon.svg -o /tmp/icons
npx tauri icon ../assets/brand/app-icon-small.svg -o /tmp/icons-small
# copy over only the files already in src-tauri/icons/ from /tmp/icons, then
# 32x32.png and Square30x30Logo.png from /tmp/icons-small. The command also
# writes android/, ios/ and 64x64.png, which this project does not ship.
```

`favicon.png` (64 px) is the `64x64.png` from the large cut, so it is the same
resvg render as every other icon. `social-preview.png` has no live text any
more, so any renderer gives the same picture; the current one was made with
headless Chrome from the SVG in a page:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
  --hide-scrollbars --window-size=1280,640 --screenshot=social-preview.png page.html
```
