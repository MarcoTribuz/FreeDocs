"""Text inside the pictures of an Office document: read, redacted in the pixels.

A table pasted into a Word report as a screenshot is part of the document. Before
this module the three Office handlers read every XML part and copied
``word/media/``, ``xl/media/`` and ``ppt/media/`` through as bytes, so the IBAN in
that screenshot reached the output untouched - and stage 6, which searches what a
handler extracts, had nothing to search and reported the file clean. Silence in
the one direction this tool must never be silent in. Dropping the picture was
considered and rejected: the table is content, and a scrub that removes content to
be safe has stopped doing its job.

**The PDF path is reused rather than rebuilt.** A picture is opened as a one-page
PDF, which is the shape ``formats/pdf.py`` already OCRs and redacts: PyMuPDF drives
Tesseract and hands back a box per character, an edit becomes a rectangle, and
``apply_redactions()`` blanks the pixels inside it and writes the placeholder.
The page is then rendered back at the picture's own size and stored in place of
the original. Nothing here talks to Tesseract or decides what OCR is available;
``pdf.ocr_unavailable_reason`` is the single authority, as it is for a scan.

Four things are deliberate:

* **Every picture is read during extraction**, not only on suspicion. There is no
  cheap signal for "this picture holds text" - a screenshot and a photograph are
  both just pixels - so verification needs no ``harden_for_verification`` either:
  the reading it would force is already the reading.
* **No OCR means a warning, not a refusal.** The same decision the PDF handler
  takes for a born-digital page with a picture on it: refusing would make every
  Office file with a logo unprocessable on a machine without Tesseract. The
  warning names the pictures and says their text was not redacted.
* **A picture with no edit is never re-encoded.** Only a redacted picture goes
  through the renderer, so a JPEG nobody's data was in loses no quality.
* **A redacted picture keeps its pixel size and its orientation.** Office sizes
  the shape around a picture in the document XML, so the replacement has to fill
  the same box; a phone photograph stored sideways is redrawn sideways, with its
  orientation tag, because MuPDF reads it upright and the shape expects the
  stored one turned.

What it does not do: read EMF, WMF or SVG pictures (reported as unread), or read
past the first frame of an animated GIF (reported).

**The reverse path keeps the original pixels, not the value.** A placeholder drawn
into a picture is not text a literal match can find, and writing the value over
an OCR'd placeholder would draw it in a substitute font. So ``write_back`` cuts
the original pixels under each redacted rectangle into a
:class:`~freedocs.core.pictures.PicturePatch`, a key file carries them encrypted,
and :meth:`MediaText.restore` pastes them back into a picture whose bytes are
exactly the ones written here - the SHA-256 is the whole test. A picture the
model re-encoded is a different picture, and it is reported, not guessed at.
"""

from __future__ import annotations

import hashlib
import importlib.util
import math
import posixpath
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from ...core.errors import InputTooLarge
from ...core.limits import refuse_oversized_image
from ...core.stream import AnchorEdit, TextStreamBuilder
from ..base import HiddenItem, PicturePatch, RedactedPicture
from .images import (
    CONTENT_TYPES,
    JPEG,
    PNG,
    TIFF,
    VECTOR_EXTENSIONS,
    Header,
    detect_format,
    read_header,
    strip_metadata,
    with_orientation,
)
from .zip_part import OoxmlPackage

#: How much larger than its own pixels a picture is rasterised for Tesseract. A
#: screenshot is drawn at screen resolution, where body text is ten or twelve
#: pixels high; Tesseract reads best at roughly twice that. Measured on a
#: screenshot of a three-row table at 96 dpi: scales 1 to 4 all read every cell,
#: in 0.20 to 0.27 s, so 2 buys margin for smaller type at no measurable cost.
OCR_UPSCALE = 2.0

#: The most pixels one OCR raster may have. A phone photograph is already larger
#: than anything Tesseract needs, and upscaling a 48-megapixel picture by two
#: would be a 192-megapixel raster for no gain. Twenty-five megapixels is about
#: an A4 page at 600 dpi, which is past the point where more pixels read more.
OCR_PIXEL_BUDGET = 25_000_000

#: A side shorter than this cannot hold a legible character, so there is nothing
#: for OCR to find. Icons and bullets in a deck run to dozens, and each would cost
#: a Tesseract process for a certain empty answer.
MIN_SIDE = 10

#: Quality of a re-encoded JPEG. The redacted picture is encoded once more than the
#: original was; 92 keeps the loss below what a reader notices at document size.
JPEG_QUALITY = 92

#: Pixels added around each redacted rectangle when its original is kept for a
#: restore. MuPDF blanks every pixel the rectangle touches, so the blanked area
#: can reach one pixel past the rectangle's own rounded edge.
PATCH_MARGIN = 2

#: The inverse of each EXIF orientation, as a matrix's ``a, b, c, d``. MuPDF opens
#: a JPEG already turned upright; rendering through the inverse puts the redacted
#: pixels back in the orientation the file stores, which is what the kept tag
#: describes. Checked against Pillow's ``exif_transpose`` for all eight values in
#: ``tests/test_office_images.py``.
_INVERSE_ORIENTATION: dict[int, tuple[float, float, float, float]] = {
    1: (1, 0, 0, 1),
    2: (-1, 0, 0, 1),
    3: (-1, 0, 0, -1),
    4: (1, 0, 0, -1),
    5: (0, 1, 1, 0),
    6: (0, -1, 1, 0),
    7: (0, -1, -1, 0),
    8: (0, 1, -1, 0),
}


@dataclass(frozen=True)
class ImageLocator:
    """Where a span's characters sit in one picture, one box per character.

    Coordinates are the points of the one-page PDF the picture was opened as, so
    any sub-range of the span becomes a rectangle exactly as on a scanned page.
    ``part`` is repeated here because write-back groups by picture and the
    anchor's own part is not available to a locator.
    """

    part: str
    char_boxes: tuple[tuple[float, float, float, float], ...]
    font_size: float


def media_parts(package: OoxmlPackage) -> list[str]:
    """Every part in a ``media/`` directory, sorted for a stable stream."""
    return sorted(name for name in package.names() if "/media/" in f"/{name}")


def _pymupdf() -> Any:
    from ..pdf import _pymupdf as load

    return load()


def ocr_unavailable() -> str | None:
    """Why pictures cannot be read on this machine, or None when they can.

    PyMuPDF first: Office support is the ``ooxml`` extra and PyMuPDF the ``pdf``
    one, so a build can have the first without the second. After that it is the
    PDF handler's answer, word for word, so the window and both formats agree.
    """
    if importlib.util.find_spec("pymupdf") is None:
        return "PyMuPDF is not installed (the 'pdf' extra)"
    from ..pdf import ocr_unavailable_reason

    return ocr_unavailable_reason()


def _png_name(package: OoxmlPackage, part: str) -> str:
    base = posixpath.splitext(part)[0]
    candidate = f"{base}.png"
    counter = 1
    while package.has(candidate):
        candidate = f"{base}-{counter}.png"
        counter += 1
    return candidate


def scrub_image_metadata(package: OoxmlPackage, warn: Callable[..., None]) -> list[HiddenItem]:
    """Remove what each picture carries about itself, and say which ones did.

    Runs in ``scrub_hidden``, before extraction, so OCR reads the picture as it
    will ship. A TIFF is rewritten as a PNG instead: its metadata shares
    directories with its pixel layout, so there is no byte-wise cut, and a PNG of
    the same pixels is lossless.
    """
    removed: list[HiddenItem] = []
    tiffs_kept = 0
    for part in media_parts(package):
        data = package.raw(part)
        kind = detect_format(data)
        if kind == TIFF:
            converted = _tiff_as_png(data)
            if converted is None:
                tiffs_kept += 1
                continue
            package.rename(part, _png_name(package, part), converted, CONTENT_TYPES[PNG])
            removed.append(
                HiddenItem(
                    part=part,
                    kind="image-metadata",
                    detail="TIFF picture rewritten as PNG, which carries none of its tags",
                )
            )
            continue
        if kind is None:
            continue
        stripped = strip_metadata(data, kind)
        if stripped is None:
            continue
        package.replace(part, stripped)
        removed.append(
            HiddenItem(
                part=part,
                kind="image-metadata",
                detail="camera, author, date and location data removed; pixels unchanged",
            )
        )
    if tiffs_kept:
        warn(
            f"{tiffs_kept} TIFF picture(s) could not be rewritten without PyMuPDF, so "
            "the data they carry about themselves (camera, author, date, location) "
            "is still in them"
        )
    return removed


def _tiff_as_png(data: bytes) -> bytes | None:
    if importlib.util.find_spec("pymupdf") is None:
        return None
    fitz = _pymupdf()
    try:
        pixmap = fitz.Pixmap(data)
        if pixmap.colorspace is None or pixmap.colorspace.n not in (1, 3):
            pixmap = fitz.Pixmap(fitz.csRGB, pixmap)
        return pixmap.tobytes("png")
    except Exception:
        # Left as it is, and counted with the others that could not be: a
        # damaged TIFF is MuPDF's to refuse when it is read next.
        return None


@dataclass
class _Picture:
    """One picture opened for OCR, kept until write-back needs its page."""

    kind: str
    data: bytes
    header: Header
    document: Any
    page: Any


class MediaText:
    """Reads the pictures of one package into the stream and writes edits back.

    One per handler, built by ``extract``. The opened pages are kept, because the
    edits that come back refer to boxes on those pages and reopening the picture
    would mean trusting that MuPDF lays it out identically twice.
    """

    def __init__(self, package: OoxmlPackage, name: str, warn: Callable[..., None]) -> None:
        self.package = package
        self.name = name
        self.warn = warn
        self._pictures: dict[str, _Picture] = {}
        #: Filled by ``write_back``: one entry per picture whose pixels changed.
        self.redacted: list[RedactedPicture] = []

    # -- extraction ------------------------------------------------------------

    def add_to(self, builder: TextStreamBuilder) -> None:
        parts = media_parts(self.package)
        if not parts:
            return
        reason = ocr_unavailable()
        read: list[str] = []
        unread: list[str] = []
        drawings: list[str] = []
        animated: list[str] = []

        for part in parts:
            if part.lower().endswith(VECTOR_EXTENSIONS):
                drawings.append(part)
                continue
            data = self.package.raw(part)
            kind = detect_format(data)
            if kind is None or kind == TIFF:
                # A TIFF reaching here is one `scrub_image_metadata` could not
                # rewrite, which means PyMuPDF is missing and `reason` says so.
                if kind == TIFF:
                    unread.append(part)
                elif not _looks_like_media_noise(data):
                    drawings.append(part)
                continue
            header = read_header(data, kind)
            if header is not None:
                refuse_oversized_image(self.name, part, header.width, header.height)
                if header.width < MIN_SIDE or header.height < MIN_SIDE:
                    continue
            if reason is not None:
                unread.append(part)
                continue
            picture = self._open(part, data, kind, header)
            if picture is None:
                unread.append(part)
                continue
            if picture.header.animated:
                animated.append(part)
            if self._add_picture(builder, part, picture):
                read.append(part)

        if read:
            self._warn_listing(
                read,
                "text inside {} was read by OCR. A value OCR misreads cannot be "
                "detected, so check those pictures by eye before sending the file",
            )
        if unread and reason is not None:
            self._warn_listing(
                unread,
                "{} were not read, because OCR is not available: "
                + reason.replace("{", "{{").replace("}", "}}")
                + ". Text inside them was not redacted",
            )
        if drawings:
            self._warn_listing(
                drawings,
                "{} are in a format this build cannot read (EMF, WMF, SVG, WebP or "
                "similar). Text inside them was not redacted",
            )
        if animated:
            self._warn_listing(
                animated,
                "{} are animated and only the first frame was read. Text in later "
                "frames was not redacted",
            )

    def _warn_listing(self, parts: list[str], sentence: str) -> None:
        """One warning naming ``parts``, with a brief form that does not.

        ``sentence`` has one ``{}`` where the pictures are named. The full form
        reads "3 pictures (a.png, b.png, c.png) ..." for the report and the
        console; the brief one "3 pictures ..." for the preview, which lists
        the parts behind a toggle instead of in the sentence.
        """
        counted = _count(parts)
        self.warn(
            sentence.format(f"{counted} ({', '.join(parts)})"),
            brief=sentence.format(counted),
            parts=parts,
        )

    def _open(self, part: str, data: bytes, kind: str, header: Header | None) -> _Picture | None:
        fitz = _pymupdf()
        try:
            image = fitz.open(stream=data, filetype=kind)
            document = fitz.open("pdf", image.convert_to_pdf())
            page = document[0]
            if header is None:
                pixmap = fitz.Pixmap(data)
                header = Header(pixmap.width, pixmap.height)
                refuse_oversized_image(self.name, part, header.width, header.height)
        except InputTooLarge:
            raise
        except Exception as exc:
            self.warn(
                f"the picture {part} could not be decoded ({exc}); text inside it was not redacted"
            )
            return None
        picture = _Picture(kind=kind, data=data, header=header, document=document, page=page)
        self._pictures[part] = picture
        return picture

    def _add_picture(self, builder: TextStreamBuilder, part: str, picture: _Picture) -> bool:
        from ..pdf import DEFAULT_OCR_LANGUAGE, _working_directory, tessdata_path

        page = picture.page
        header = picture.header
        turned = header.orientation >= 5
        shown_width = header.height if turned else header.width
        native = 72.0 * shown_width / page.rect.width if page.rect.width else 72.0
        scale = min(OCR_UPSCALE, math.sqrt(OCR_PIXEL_BUDGET / max(1, header.width * header.height)))
        tessdata = tessdata_path()
        try:
            with _working_directory(tessdata):  # type: ignore[arg-type]
                ocr = page.get_textpage_ocr(
                    flags=0,
                    language=DEFAULT_OCR_LANGUAGE,
                    dpi=max(1, round(native * scale)),
                    full=True,
                    tessdata=".",
                )
            raw = page.get_text("rawdict", sort=True, textpage=ocr)
        except Exception as exc:
            self.warn(f"OCR failed on the picture {part} ({exc}); text inside it was not redacted")
            return False

        found = False
        for block in raw.get("blocks", ()):
            for line in block.get("lines", ()):
                for span in line.get("spans", ()):
                    chars = span.get("chars", ())
                    text = "".join(char["c"] for char in chars)
                    if not text.strip():
                        continue
                    builder.add(
                        text,
                        part=part,
                        locator=ImageLocator(
                            part=part,
                            char_boxes=tuple(tuple(char["bbox"]) for char in chars),
                            font_size=float(span.get("size", 11.0)),
                        ),
                    )
                    found = True
                # A line per line, so cells of a screenshotted table stay apart.
                builder.add_filler("\n")
            builder.add_filler("\n")
        # A picture is its own block of text: nothing in it continues the
        # sentence before it, and an address must not be assembled across two.
        builder.add_filler("\n")
        return found

    # -- write-back ------------------------------------------------------------

    def write_back(self, edits: list[AnchorEdit]) -> list[AnchorEdit]:
        """Apply the edits that land in pictures; return the rest untouched."""
        mine: dict[str, list[AnchorEdit]] = {}
        rest: list[AnchorEdit] = []
        for edit in edits:
            locator = edit.anchor.locator
            if isinstance(locator, ImageLocator):
                mine.setdefault(locator.part, []).append(edit)
            else:
                rest.append(edit)
        for part, picture_edits in mine.items():
            self._redact(part, picture_edits)
        return rest

    def _redact(self, part: str, edits: list[AnchorEdit]) -> None:
        from ..pdf import add_placeholder_redaction

        fitz = _pymupdf()
        picture = self._pictures[part]
        page = picture.page

        # One rectangle per edit, but a value OCR split into words arrives as one
        # edit per word with the placeholder in the first. Joined back into one
        # rectangle per line, so the placeholder is fitted to the whole name and
        # not to its first word, where it would be shrunk to illegibility.
        boxes: list[list[Any]] = []
        for edit in sorted(edits, key=lambda e: (e.anchor.start, e.local_start)):
            locator: ImageLocator = edit.anchor.locator
            chars = locator.char_boxes[edit.local_start : edit.local_end]
            if not chars:
                continue
            rect = fitz.Rect(chars[0])
            for box in chars[1:]:
                rect.include_rect(box)
            if not edit.replacement and boxes and _same_line(boxes[-1][0], rect):
                boxes[-1][0].include_rect(rect)
                continue
            boxes.append([rect, edit.replacement, locator.font_size])
        if not boxes:
            return
        for rect, replacement, size in boxes:
            add_placeholder_redaction(page, rect, replacement, size, self.warn)
        page.apply_redactions()

        pixmap, matrix = self._render_pixmap(fitz, picture)
        rendered = self._encode(picture, pixmap)
        self.redacted.append(
            RedactedPicture(
                part=part,
                sha256=hashlib.sha256(rendered).hexdigest(),
                placeholders=tuple(dict.fromkeys(r for _, r, _ in boxes if r)),
                patches=self._patches(fitz, picture, pixmap, matrix, [r for r, _, _ in boxes]),
            )
        )
        if picture.kind in (PNG, JPEG):
            self.package.replace(part, rendered)
        else:
            # GIF and BMP cannot be written by MuPDF. The picture becomes a PNG
            # and the package is repointed at it.
            self.package.rename(part, _png_name(self.package, part), rendered, CONTENT_TYPES[PNG])
            if picture.header.animated:
                self.warn(
                    f"the animated picture {part} was redacted and is now a still PNG "
                    "of its first frame"
                )

    def _render(self, fitz: Any, picture: _Picture) -> bytes:
        return self._encode(picture, self._render_pixmap(fitz, picture)[0])

    def _render_pixmap(self, fitz: Any, picture: _Picture) -> tuple[Any, Any]:
        """The page drawn back onto the picture's stored pixel grid, and the matrix."""
        page = picture.page
        header = picture.header
        original = fitz.Pixmap(picture.data)
        inverse = fitz.Matrix(*_INVERSE_ORIENTATION.get(header.orientation, (1, 0, 0, 1)), 0, 0)
        turned = page.rect * inverse
        matrix = inverse * fitz.Matrix(header.width / turned.width, header.height / turned.height)
        colorspace = original.colorspace
        if colorspace is None or colorspace.n not in (1, 3):
            colorspace = fitz.csRGB
        pixmap = page.get_pixmap(matrix=matrix, alpha=bool(original.alpha), colorspace=colorspace)
        if original.xres and original.yres:
            pixmap.set_dpi(original.xres, original.yres)
        return pixmap, matrix

    def _encode(self, picture: _Picture, pixmap: Any) -> bytes:
        if picture.kind == JPEG:
            return with_orientation(
                pixmap.tobytes("jpeg", jpg_quality=JPEG_QUALITY), picture.header.orientation
            )
        return pixmap.tobytes("png")

    def _patches(
        self, fitz: Any, picture: _Picture, rendered: Any, matrix: Any, rects: list[Any]
    ) -> tuple[PicturePatch, ...]:
        """The original pixels under each redacted rectangle, cut for a key file.

        Cut from the original picture, converted to the rendered picture's
        colour space so a restore can copy them straight back. The margin covers
        the pixel MuPDF's blanking rounds outward onto, which a patch cut to the
        exact rectangle would leave white.
        """
        original = fitz.Pixmap(picture.data)
        if original.colorspace is None or original.colorspace.n != rendered.colorspace.n:
            original = fitz.Pixmap(rendered.colorspace, original)
        if bool(original.alpha) != bool(rendered.alpha):
            return ()
        bounds = fitz.IRect(0, 0, rendered.width, rendered.height)
        patches: list[PicturePatch] = []
        for rect in rects:
            area = (fitz.Rect(rect) * matrix).irect
            area = (
                fitz.IRect(
                    area.x0 - rendered.x - PATCH_MARGIN,
                    area.y0 - rendered.y - PATCH_MARGIN,
                    area.x1 - rendered.x + PATCH_MARGIN,
                    area.y1 - rendered.y + PATCH_MARGIN,
                )
                & bounds
            )
            if area.is_empty:
                continue
            patch = fitz.Pixmap(original.colorspace, area, bool(original.alpha))
            patch.copy(original, area)
            patches.append(
                PicturePatch(box=(area.x0, area.y0, area.x1, area.y1), png=patch.tobytes("png"))
            )
        return tuple(patches)

    # -- restore ---------------------------------------------------------------

    def ranges(self, stream: Any) -> list[tuple[int, int]]:
        """Where in ``stream`` the text read from pictures sits."""
        return [
            (anchor.start, anchor.end)
            for anchor in stream.anchors
            if isinstance(anchor.locator, ImageLocator)
        ]

    def restore(self, pictures: list[RedactedPicture]) -> set[str]:
        """Paste the original pixels back into every picture that is byte-identical.

        Matched on the hash of the whole part, not its name: a returned document
        may have renumbered its media, and a part whose bytes moved by one is a
        different picture. Every other picture is left as it is and the caller,
        which knows which ones it expected, says so.
        """
        wanted = {picture.sha256: picture for picture in pictures}
        if not wanted or importlib.util.find_spec("pymupdf") is None:
            return set()
        fitz = _pymupdf()
        restored: set[str] = set()
        for part in media_parts(self.package):
            data = self.package.raw(part)
            digest = hashlib.sha256(data).hexdigest()
            picture = wanted.get(digest)
            kind = detect_format(data)
            if picture is None or kind not in (PNG, JPEG):
                continue
            target = fitz.Pixmap(data)
            for patch in picture.patches:
                pixels = fitz.Pixmap(patch.png)
                if pixels.colorspace.n != target.colorspace.n:
                    pixels = fitz.Pixmap(target.colorspace, pixels)
                pixels.set_origin(patch.box[0], patch.box[1])
                target.copy(pixels, fitz.IRect(*patch.box))
            header = read_header(data, kind) or Header(target.width, target.height)
            holder = _Picture(kind=kind, data=data, header=header, document=None, page=None)
            self.package.replace(part, self._encode(holder, target))
            restored.add(digest)
        return restored


def picture_ranges(stream: Any) -> list[tuple[int, int]]:
    """Where in ``stream`` the text read from pictures sits, nested ones included.

    By locator type rather than by owner, so a picture inside an embedded
    workbook - whose anchors keep their own locators when folded into the parent
    stream - is found without asking which package it came from.
    """
    return [
        (anchor.start, anchor.end)
        for anchor in stream.anchors
        if isinstance(anchor.locator, ImageLocator)
    ]


def _same_line(first: Any, second: Any) -> bool:
    """Whether two boxes share a line: their vertical extents mostly overlap."""
    overlap = min(first.y1, second.y1) - max(first.y0, second.y0)
    return overlap > 0.5 * min(first.height, second.height)


def _count(parts: list[str]) -> str:
    return "1 picture" if len(parts) == 1 else f"{len(parts)} pictures"


def _looks_like_media_noise(data: bytes) -> bool:
    """An empty or placeholder file under ``media/``, which holds no picture."""
    return len(data) < 16
