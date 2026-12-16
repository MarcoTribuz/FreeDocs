"""PowerPoint presentations.

A deck hides text in more places than it shows it:

* **Speaker notes** are a separate part per slide. Nobody sees them on screen and
  everybody writes the sensitive version of the sentence there.
* **Hidden slides** (``<p:sld show="0">``) are skipped when presenting and are
  fully present in the file. So is the slide someone dragged off the canvas
  instead of deleting: a shape at ``x="-4000000"`` on a 9144000-wide slide is
  invisible and intact.
* **Charts embed their whole source workbook.** ``ppt/embeddings/*.xlsx`` is a
  complete OOXML package — sheets, string table, metadata — inside this one. A
  chart of three bars can carry a workbook of five hundred rows.
* **Alt text** on a picture is a description someone typed, and it is common for
  it to name what the picture shows.
* **SmartArt keeps its own data model** in ``ppt/diagrams/``, duplicating the
  text of the shapes it renders.

The embedded workbooks are handled by nesting a real
:class:`~freedocs.formats.ooxml.xlsx.XlsxHandler` inside this one and folding its
anchors into this stream. The whole detection and policy stack then applies to
the workbook inside the chart exactly as it would to a workbook on its own —
which is the point of anchors being independent of format.
"""

from __future__ import annotations

from pathlib import Path

from ...core.errors import MalformedDocument
from ...core.stream import Anchor, AnchorEdit, TextStream, TextStreamBuilder
from ..base import FormatHandler, HiddenItem, RedactedPicture, Region
from .common import (
    add_drawing_properties,
    add_drawingml_parts,
    add_relationship_targets,
    apply_ooxml_edits,
    warn_zeroed_numbers,
)
from .docprops import unextracted_properties_text
from .media import MediaText, picture_ranges, scrub_image_metadata
from .nested import EmbeddedPackages
from .pptx_hidden import scrub_pptx_hidden
from .regions import ooxml_region, ordered_parts, slide_of_notes
from .roles import ooxml_anchor_role
from .zip_part import OoxmlPackage, qn

PRESENTATION = "ppt/presentation.xml"

#: Parts carrying slide text, in a stable order. Layouts and masters are included
#: because a customised layout holds real text, not just "Click to add title".
TEXT_PART_PREFIXES = (
    "ppt/slides/slide",
    "ppt/notesSlides/notesSlide",
    "ppt/slideLayouts/slideLayout",
    "ppt/slideMasters/slideMaster",
    "ppt/notesMasters/notesMaster",
    "ppt/diagrams/",
)

#: DrawingML holds all the text in a presentation, whatever shape contains it.
TEXT_TAG = qn("a:t")
PARAGRAPH_TAG = qn("a:p")
BREAK_TAG = qn("a:br")

#: Non-visual shape properties: ``name`` is the shape's name in the selection
#: pane, ``descr`` is its alt text.
SHAPE_PROPERTIES_TAGS = (qn("p:cNvPr"), qn("a:cNvPr"))


class PptxHandler(FormatHandler):
    name = "pptx"
    extensions = (".pptx", ".pptm", ".potx", ".ppsx")

    def __init__(self, path: Path, data: bytes) -> None:
        super().__init__(path, data)
        self.package = OoxmlPackage.open(data, name=path.name)
        if not self.package.has(PRESENTATION):
            raise MalformedDocument(f"{path.name} is an OOXML container but has no {PRESENTATION}")
        self.embedded = EmbeddedPackages(self.package, "ppt/embeddings/", self.warn)
        self.media = MediaText(self.package, path.name, self.warn)

    @classmethod
    def sniff(cls, path: Path, head: bytes) -> bool:
        if not head.startswith(b"PK\x03\x04"):
            return False
        return path.suffix.lower() in cls.extensions

    # -- embedded packages -----------------------------------------------------

    def nested_handlers(self) -> dict[str, FormatHandler]:
        """Handlers for the OOXML packages embedded in this one, built once."""
        return self.embedded.handlers()

    # -- extraction ------------------------------------------------------------

    def extract(self) -> TextStream:
        builder = TextStreamBuilder()
        for part in self._text_parts():
            tree = self.package.tree(part)
            for element in tree.iter():
                tag = element.tag
                if tag == TEXT_TAG:
                    builder.add(element.text or "", part=part, locator=element)
                elif tag in (PARAGRAPH_TAG, BREAK_TAG):
                    builder.add_filler("\n")
                elif tag in SHAPE_PROPERTIES_TAGS:
                    # Alt text, its title and the shape's name, which no amount
                    # of reading the slide reveals. Filler first as well as
                    # after: these sit between one shape's text and the next,
                    # and without a boundary the detector reads "Clienti
                    # riservatiContent Placeholder 2" as one string.
                    add_drawing_properties(builder, element, part=part)
            builder.add_filler("\n")

        add_drawingml_parts(self.package, builder, ("ppt/charts/",))
        self.media.add_to(builder)
        add_relationship_targets(self.package, builder, "ppt/")
        add_relationship_targets(self.package, builder, "_rels")
        self.embedded.add_to(builder)
        return builder.build()

    def _text_parts(self) -> list[str]:
        parts: list[str] = []
        for prefix in TEXT_PART_PREFIXES:
            parts.extend(self.package.matching(prefix))
        return parts

    # -- hidden content --------------------------------------------------------

    def verification_extras(self, stream: TextStream) -> str:
        """This package's ``docProps/`` and each embedded workbook's, apart."""
        mine, theirs = self.embedded.verification_extras(stream)
        chunks = [unextracted_properties_text(self.package, mine), *theirs]
        return "\n".join(chunk for chunk in chunks if chunk)

    def anchor_role(self, anchor: Anchor) -> str | None:
        return ooxml_anchor_role(anchor)

    def region_of(self, part: str) -> Region:
        if part.startswith("xl/"):
            # An embedded workbook's parts: the data behind a chart.
            return Region("chart")
        region = ooxml_region(part)
        if region.kind not in ("slide", "notes"):
            return region
        if not hasattr(self, "_slide_order"):
            self._slide_order = ordered_parts(self.package, PRESENTATION, qn("p:sldId"))
        slide = part if region.kind == "slide" else slide_of_notes(self.package, part)
        return Region(region.kind, self._slide_order.get(slide or ""))

    def scrub_hidden(self) -> list[HiddenItem]:
        removed = scrub_pptx_hidden(self.package) + scrub_image_metadata(self.package, self.warn)
        return removed + self.embedded.scrub_hidden()

    # -- write-back ------------------------------------------------------------

    def write_back(self, edits: list[AnchorEdit]) -> bytes:
        own, nested = self.embedded.split(edits)
        warn_zeroed_numbers(self.warn, own)
        apply_ooxml_edits(self.package, self.media.write_back(own))
        self.embedded.write_back(nested)
        self.redacted_pictures = [*self.media.redacted, *self.embedded.redacted_pictures()]
        return self.package.to_bytes()

    def restore_pictures(self, pictures: list[RedactedPicture]) -> set[str]:
        return self.media.restore(pictures) | self.embedded.restore_pictures(pictures)

    def picture_ranges(self, stream: TextStream) -> list[tuple[int, int]]:
        return picture_ranges(stream)
