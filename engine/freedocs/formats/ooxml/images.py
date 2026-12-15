"""The bytes of a picture: what it is, how big it says it is, what it carries.

Pure byte work, no decoder, so it runs without PyMuPDF and costs nothing on a
document with a hundred pictures. Three questions, each asked before a pixel is
decoded:

* **What format is it**, read from the magic bytes and not the extension. A part
  called ``image1.png`` is whatever Office stored, and the extension only matters
  on the way out, where ``[Content_Types].xml`` keys on it.
* **How large does it claim to be**, from the header, so ``core/limits.py`` can
  refuse a gigapixel before MuPDF allocates it.
* **What does it carry besides pixels.** A photograph pasted into a report keeps
  its EXIF block - the camera, the owner's name if the camera was told it, the
  time it was taken and, on a phone, the GPS position. None of that is visible in
  Word, all of it ships with the document, and none of it is in any part this
  engine reads as text.

Metadata is removed **without re-encoding**: JPEG segments and PNG chunks are
self-delimiting, so a block can be cut out and every other byte left as it was.
Re-encoding a JPEG to strip it would cost quality on every picture in the document
to remove a few hundred bytes from some of them.

The one EXIF field kept is the **orientation**, rewritten into a block holding
nothing else. A phone stores a portrait photograph sideways and says so in that
tag; dropping it turns the picture on its side in every viewer that honours it,
and the shape around it in the document was sized for the upright picture.
"""

from __future__ import annotations

import struct
import zlib
from dataclasses import dataclass

#: Formats this module recognises, by the name ``detect_format`` returns.
JPEG = "jpeg"
PNG = "png"
GIF = "gif"
BMP = "bmp"
TIFF = "tiff"

#: Vector and metafile formats Office stores beside raster pictures. Text inside
#: them is drawn, not pixels, and neither Tesseract nor MuPDF reads them reliably,
#: so they are reported as unread rather than guessed at.
VECTOR_EXTENSIONS = (".emf", ".wmf", ".emz", ".wmz", ".svg", ".eps", ".pict", ".wdp")

#: The content type Office declares for each format this module may write.
CONTENT_TYPES = {PNG: "image/png", JPEG: "image/jpeg"}


def detect_format(data: bytes) -> str | None:
    """Which raster format these bytes are, or None."""
    if data.startswith(b"\xff\xd8\xff"):
        return JPEG
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return PNG
    if data.startswith((b"GIF87a", b"GIF89a")):
        return GIF
    if data.startswith(b"BM") and len(data) > 26:
        return BMP
    if data.startswith((b"II*\x00", b"MM\x00*")):
        return TIFF
    return None


@dataclass(frozen=True)
class Header:
    """What a picture says about itself before it is decoded."""

    width: int
    height: int
    #: EXIF orientation, 1 to 8; 1 is "stored upright". JPEG only.
    orientation: int = 1
    #: More than one frame. Only the first is read by OCR.
    animated: bool = False


def read_header(data: bytes, kind: str) -> Header | None:
    """The declared size of a picture, or None when the header cannot be read.

    None is not "small": the caller decodes it with MuPDF, which has its own
    refusal for a picture it cannot make sense of.
    """
    try:
        if kind == PNG:
            width, height = struct.unpack(">II", data[16:24])
            return Header(width, height)
        if kind == GIF:
            width, height = struct.unpack("<HH", data[6:10])
            return Header(width, height, animated=_gif_frames(data) > 1)
        if kind == BMP:
            width, height = struct.unpack("<ii", data[18:26])
            return Header(abs(width), abs(height))
        if kind == JPEG:
            return _jpeg_header(data)
    except (struct.error, IndexError, ValueError):
        return None
    return None


# -- JPEG ----------------------------------------------------------------------

#: Start-of-frame markers: every SOFn except the three that are not frames.
_SOF = frozenset(range(0xC0, 0xD0)) - {0xC4, 0xC8, 0xCC}

#: APP segments that carry pixels' meaning rather than the picture's history, and
#: are therefore kept: JFIF (APP0) says how to read the samples, ICC (APP2) is the
#: colour profile, and Adobe (APP14) says whether the samples are RGB or YCbCr -
#: dropping that one turns a CMYK picture's colours inside out.
_KEEP_APP = frozenset({0xE0, 0xE2, 0xEE})


def _jpeg_segments(data: bytes) -> list[tuple[int, int, int]]:
    """``(marker, start, end)`` for every segment before the scan data.

    ``end`` is exclusive and covers the marker and its length field. Stops at the
    start of scan (``SOS``), after which the bytes are entropy-coded and nothing
    this module removes lives there.
    """
    segments: list[tuple[int, int, int]] = []
    position = 2
    while position + 4 <= len(data):
        if data[position] != 0xFF:
            raise ValueError("not at a JPEG marker")
        marker = data[position + 1]
        if marker == 0xFF:
            # Fill byte before a marker.
            position += 1
            continue
        if marker == 0xDA:
            segments.append((marker, position, len(data)))
            break
        (length,) = struct.unpack(">H", data[position + 2 : position + 4])
        end = position + 2 + length
        if end > len(data):
            raise ValueError("JPEG segment runs past the end of the file")
        segments.append((marker, position, end))
        position = end
    return segments


def _jpeg_header(data: bytes) -> Header | None:
    orientation = 1
    for marker, start, end in _jpeg_segments(data):
        if marker == 0xE1 and data[start + 4 : start + 10] == b"Exif\x00\x00":
            orientation = _exif_orientation(data[start + 10 : end]) or 1
        if marker in _SOF:
            height, width = struct.unpack(">HH", data[start + 5 : start + 9])
            return Header(width, height, orientation=orientation)
    return None


def _exif_orientation(tiff: bytes) -> int | None:
    """The orientation tag of an EXIF block's first directory, or None."""
    if tiff[:2] == b"II":
        order = "<"
    elif tiff[:2] == b"MM":
        order = ">"
    else:
        return None
    (offset,) = struct.unpack(order + "I", tiff[4:8])
    (count,) = struct.unpack(order + "H", tiff[offset : offset + 2])
    for index in range(count):
        entry = offset + 2 + index * 12
        tag, kind = struct.unpack(order + "HH", tiff[entry : entry + 4])
        if tag == 0x0112 and kind == 3:
            (value,) = struct.unpack(order + "H", tiff[entry + 8 : entry + 10])
            return value if 1 <= value <= 8 else None
    return None


def orientation_segment(orientation: int) -> bytes:
    """An APP1 EXIF segment holding the orientation tag and nothing else.

    Big-endian TIFF header, one directory with one entry, no next directory. Built
    rather than copied from the original, because the original's directory also
    points at every other tag the block carried.
    """
    tiff = (
        b"MM\x00\x2a\x00\x00\x00\x08"  # header, first directory at offset 8
        + struct.pack(">H", 1)  # one entry
        + struct.pack(">HHIHH", 0x0112, 3, 1, orientation, 0)  # SHORT, padded
        + struct.pack(">I", 0)  # no next directory
    )
    payload = b"Exif\x00\x00" + tiff
    return b"\xff\xe1" + struct.pack(">H", len(payload) + 2) + payload


def with_orientation(jpeg: bytes, orientation: int) -> bytes:
    """``jpeg`` with an orientation block inserted after its JFIF header.

    For a picture this engine re-encoded: the encoder writes no EXIF at all, and
    the redrawn pixels are in the stored orientation, so the tag has to travel
    with them or the picture turns.
    """
    if orientation == 1:
        return jpeg
    segments = _jpeg_segments(jpeg)
    insert = 2
    if segments and segments[0][0] == 0xE0:
        insert = segments[0][2]
    return jpeg[:insert] + orientation_segment(orientation) + jpeg[insert:]


def _strip_jpeg(data: bytes) -> bytes | None:
    """``data`` without EXIF, XMP, IPTC and comments, or None if it had none."""
    out = [data[:2]]
    removed = False
    orientation = 1
    for marker, start, end in _jpeg_segments(data):
        segment = data[start:end]
        if (
            marker == 0xE1
            or marker == 0xED
            or marker == 0xFE
            or (0xE0 <= marker <= 0xEF and marker not in _KEEP_APP)
        ):
            # APP1 is EXIF or XMP, APP13 is Photoshop's IPTC block, FE is a
            # comment, and the remaining APPn are vendor blocks no decoder needs.
            if marker == 0xE1 and segment[4:10] == b"Exif\x00\x00":
                orientation = _exif_orientation(segment[10:]) or 1
            removed = True
            continue
        out.append(segment)
    if not removed:
        return None
    # Back where EXIF belongs - straight after SOI or JFIF - rather than where the
    # old block happened to sit.
    return with_orientation(b"".join(out), orientation)


# -- PNG -----------------------------------------------------------------------

#: Text, EXIF and timestamp chunks. Colour-management chunks (``iCCP``, ``sRGB``,
#: ``gAMA``, ``cHRM``) and the physical size (``pHYs``) describe how to show the
#: pixels and stay.
_PNG_DROP = frozenset({b"tEXt", b"zTXt", b"iTXt", b"eXIf", b"tIME"})


def _strip_png(data: bytes) -> bytes | None:
    out = [data[:8]]
    removed = False
    position = 8
    while position + 12 <= len(data):
        (length,) = struct.unpack(">I", data[position : position + 4])
        kind = data[position + 4 : position + 8]
        end = position + 12 + length
        if end > len(data):
            raise ValueError("PNG chunk runs past the end of the file")
        if kind in _PNG_DROP:
            removed = True
        else:
            out.append(data[position:end])
        position = end
        if kind == b"IEND":
            break
    if not removed:
        return None
    return b"".join(out)


# -- GIF -----------------------------------------------------------------------


def _gif_blocks(data: bytes) -> list[tuple[str, int, int]]:
    """``(kind, start, end)`` for every block after the screen descriptor.

    ``kind`` is ``"image"``, ``"comment"``, ``"xmp"``, ``"extension"`` or
    ``"trailer"``.
    """
    flags = data[10]
    position = 13
    if flags & 0x80:
        position += 3 * (2 ** ((flags & 0x07) + 1))
    blocks: list[tuple[str, int, int]] = []
    while position < len(data):
        start = position
        introducer = data[position]
        if introducer == 0x3B:
            blocks.append(("trailer", start, position + 1))
            break
        if introducer == 0x21:
            label = data[position + 1]
            position += 2
            first = position
            position = _skip_sub_blocks(data, position)
            if label == 0xFE:
                kind = "comment"
            elif label == 0xFF and data[first + 1 : first + 12] == b"XMP DataXMP":
                kind = "xmp"
            else:
                kind = "extension"
            blocks.append((kind, start, position))
            continue
        if introducer == 0x2C:
            local = data[position + 9]
            position += 10
            if local & 0x80:
                position += 3 * (2 ** ((local & 0x07) + 1))
            position += 1  # LZW minimum code size
            position = _skip_sub_blocks(data, position)
            blocks.append(("image", start, position))
            continue
        raise ValueError("unknown GIF block")
    return blocks


def _skip_sub_blocks(data: bytes, position: int) -> int:
    while True:
        size = data[position]
        position += 1
        if size == 0:
            return position
        position += size
        if position > len(data):
            raise ValueError("GIF sub-block runs past the end of the file")


def _gif_frames(data: bytes) -> int:
    try:
        return sum(1 for kind, _, _ in _gif_blocks(data) if kind == "image")
    except (IndexError, ValueError):
        return 1


def _strip_gif(data: bytes) -> bytes | None:
    blocks = _gif_blocks(data)
    if not any(kind in ("comment", "xmp") for kind, _, _ in blocks):
        return None
    head = data[: blocks[0][1]] if blocks else data
    kept = [data[start:end] for kind, start, end in blocks if kind not in ("comment", "xmp")]
    return head + b"".join(kept)


# -- entry point ---------------------------------------------------------------


def strip_metadata(data: bytes, kind: str) -> bytes | None:
    """The picture without the data it carries about itself, or None if unchanged.

    TIFF is not handled here: its metadata lives in the same directories as the
    pixel layout, so it cannot be cut out byte-wise, and ``media.py`` rewrites a
    TIFF as a PNG instead. BMP carries none.

    A picture whose structure cannot be walked is returned as None - unchanged -
    and the decoder that reads it next is what refuses it, with its own error.
    """
    try:
        if kind == JPEG:
            return _strip_jpeg(data)
        if kind == PNG:
            return _strip_png(data)
        if kind == GIF:
            return _strip_gif(data)
    except (struct.error, IndexError, ValueError, zlib.error):
        return None
    return None
