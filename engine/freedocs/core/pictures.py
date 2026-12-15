"""What a key file needs to undo a redaction drawn into a picture's pixels.

Here rather than in ``formats/`` because ``core/mapping.py`` writes it and core
does not reach into the format layer; the Office handlers fill it in.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class PicturePatch:
    """The original pixels of one redacted rectangle, as a PNG.

    ``box`` is ``(x0, y0, x1, y1)`` in the picture's *stored* pixel grid - before
    any EXIF orientation is applied - because that is the grid a restore decodes.
    These are confidential pixels: they travel only inside an encrypted key file.
    """

    box: tuple[int, int, int, int]
    png: bytes


@dataclass(frozen=True)
class RedactedPicture:
    """Enough to undo the redaction of one picture, and to recognise it again.

    A picture is recognised by the SHA-256 of the bytes this engine wrote, and by
    nothing looser. A model that re-encoded, resized or regenerated it has
    returned a different picture, and pasting pixels into it by guesswork would put
    real values into a place nobody chose - the reason ``restore`` matches text
    literally applies to pixels unchanged.
    """

    part: str
    sha256: str
    placeholders: tuple[str, ...]
    patches: tuple[PicturePatch, ...]
