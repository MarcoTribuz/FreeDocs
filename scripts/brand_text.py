"""Turn a line of text into one SVG path, for the brand sources.

The brand's letters must be outlines, not live text, in every file under
`assets/brand/`. `npx tauri icon` renders with resvg, which loads no system
fonts, so live text in `app-icon.svg` came out of it with no letters at all;
and GitHub shows the README's wordmark with whatever font the reader has,
which is never IBM Plex. Outlines are the only form both renderers draw the
same.

Shaping goes through HarfBuzz, not a loop over advance widths, because Plex
kerns: `Do` and `cs` sit tighter than their advances say, and a wordmark set
without kerning is visibly not the one the window draws in IBM Plex Sans.

The font is an input, never part of the repository: it is OFL and fetched once
(`assets/brand/README.md` says from where), and only the outlines it produces
are committed.

    uv run --with fonttools --with uharfbuzz python scripts/brand_text.py \\
        Plex-Bold.ttf fd --size 280 --tracking -8 --x 512 --y 611 --anchor middle
"""

from __future__ import annotations

import argparse
import sys

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont


def shape(font_path: str, text: str) -> list[tuple[str, int, int]]:
    """(glyph name, x offset, x advance) per glyph, in font units, kerned."""
    import uharfbuzz as hb

    with open(font_path, "rb") as handle:
        blob = hb.Blob(handle.read())
    face = hb.Face(blob)
    font = hb.Font(face)
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(font, buf, {"kern": True, "liga": False})
    names = TTFont(font_path).getGlyphOrder()
    return [
        (names[info.codepoint], pos.x_offset, pos.x_advance)
        for info, pos in zip(buf.glyph_infos, buf.glyph_positions, strict=True)
    ]


def outline(
    font_path: str,
    text: str,
    size: float,
    tracking: float,
    x: float,
    y: float,
    anchor: str,
) -> tuple[str, float]:
    """The path data and its advance width, both in output units.

    `tracking` is added after every glyph but the last, which is what CSS
    `letter-spacing` does visually and what the canvas mock-ups used, so a
    value copied from one lands the same in the other.
    """
    font = TTFont(font_path)
    scale = size / font["head"].unitsPerEm
    glyphs = shape(font_path, text)
    width = sum(advance for _, _, advance in glyphs) * scale + tracking * (len(glyphs) - 1)
    start = {"start": x, "middle": x - width / 2, "end": x - width}[anchor]

    glyph_set = font.getGlyphSet()
    pen = SVGPathPen(glyph_set, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
    cursor = start
    for name, offset, advance in glyphs:
        # Font units point up and SVG points down: flip y, then place.
        transform = (scale, 0, 0, -scale, cursor + offset * scale, y)
        glyph_set[name].draw(TransformPen(pen, transform))
        cursor += advance * scale + tracking
    return pen.getCommands(), width


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("font")
    parser.add_argument("text")
    parser.add_argument("--size", type=float, required=True)
    parser.add_argument("--tracking", type=float, default=0.0)
    parser.add_argument("--x", type=float, default=0.0)
    parser.add_argument("--y", type=float, default=0.0)
    parser.add_argument("--anchor", choices=("start", "middle", "end"), default="start")
    parser.add_argument("--width", action="store_true", help="also print the advance width")
    args = parser.parse_args(argv)
    path, width = outline(
        args.font, args.text, args.size, args.tracking, args.x, args.y, args.anchor
    )
    print(path)
    if args.width:
        print(f"{width:.1f}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
