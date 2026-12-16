"""Word documents, edited in place at run level.

This is the format the anchor design was built for. Word splits text across
``<w:r>`` runs whenever formatting changes — and often when it does not, after a
spell-check or an edit — so ``Mario Rossi`` routinely lives in three separate
elements. A detector needs it joined; a writer must put characters back into
those same three elements or the formatting is gone.

``extract()`` flattens every ``<w:t>`` into one stream, remembering the element
each character came from. ``write_back()`` sets ``.text`` on those same elements.
Nothing is rebuilt, no run is merged or invented, and every part nobody touched
is copied through as bytes.

Two details that are easy to get wrong and expensive to notice later:

* ``xml:space="preserve"`` has to be added when a replacement gains leading or
  trailing whitespace, or Word silently eats it and words fuse together.
* ``<w:instrText>`` is treated as text too. A HYPERLINK field holds its target
  there, so ``mailto:mario.rossi@example.com`` hides in a place no amount of
  reading the visible document would reveal.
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
    is_drawing_properties,
    warn_zeroed_numbers,
)
from .docprops import unextracted_properties_text
from .docx_hidden import scrub_docx_hidden
from .media import MediaText, picture_ranges, scrub_image_metadata
from .nested import EmbeddedPackages
from .regions import ooxml_region
from .roles import ooxml_anchor_role
from .zip_part import OoxmlPackage, qn

#: The part holding the document body.
DOCUMENT = "word/document.xml"

#: Parts whose text is part of the document and must be scrubbed as well.
#: Headers and footers are where the client name sits on every page, and
#: footnotes are where the caveat naming the person tends to live.
TEXT_PART_PREFIXES = (
    "word/header",
    "word/footer",
    "word/footnotes",
    "word/endnotes",
)

#: Elements whose ``.text`` is document content.
TEXT_TAGS = frozenset({qn("w:t"), qn("w:instrText")})

#: Structural elements that separate text. Emitted as filler so the detector sees
#: a boundary instead of two words fused across a cell or a line break.
PARAGRAPH_TAG = qn("w:p")
TAB_TAG = qn("w:tab")
BREAK_TAGS = frozenset({qn("w:br"), qn("w:cr")})

#: A link's display text lives inside this, and the words around it do not.
#: Word writes no structural element between the two, so without a boundary here
#: the flat stream reads ``Malakoff Humanisconsulte`` - the company name whole,
#: with the next word glued on. Nothing shows that in Word, and it is not
#: cosmetic: ``detect/propagate.py`` matches on ``(?<!\w)``/``(?!\w)``, so a
#: second sighting that ends fused is invisible to propagation, while stage 6
#: counts substrings and finds it in the output. The name stays in the document
#: and the scrub reports a leak against the occurrence that worked.
HYPERLINK_TAG = qn("w:hyperlink")


def _enclosing_link(element: object) -> object | None:
    """The ``w:hyperlink`` this text sits in, or ``None``.

    Walks up rather than being tracked on the way down, because ``iter()`` is a
    flat document-order pass and reports no exit from an element. The walk is
    two hops in an ordinary document (``w:t`` -> ``w:r`` -> ``w:hyperlink``) and
    stops at the part root, so a text box nesting a paragraph inside a run costs
    a few more and nothing is unbounded.
    """
    parent = element.getparent()  # type: ignore[attr-defined]
    while parent is not None:
        if parent.tag == HYPERLINK_TAG:
            return parent
        parent = parent.getparent()
    return None


class DocxHandler(FormatHandler):
    name = "docx"
    extensions = (".docx", ".docm")

    def __init__(self, path: Path, data: bytes) -> None:
        super().__init__(path, data)
        self.package = OoxmlPackage.open(data, name=path.name)
        if not self.package.has(DOCUMENT):
            raise MalformedDocument(f"{path.name} is an OOXML container but has no {DOCUMENT}")
        self.media = MediaText(self.package, path.name, self.warn)
        self.embedded = EmbeddedPackages(self.package, "word/embeddings/", self.warn)

    @classmethod
    def sniff(cls, path: Path, head: bytes) -> bool:
        if not head.startswith(b"PK\x03\x04"):
            return False
        # The extension is the reliable signal for which OOXML format this is;
        # xlsx and pptx are the same container. The document part is verified in
        # __init__, so a mislabelled file fails with a clear message rather than
        # being processed as the wrong format.
        return path.suffix.lower() in cls.extensions

    # -- parts -----------------------------------------------------------------

    def text_parts(self) -> list[str]:
        """Every part contributing document text, in a stable order.

        Body first, then the rest sorted, so two files differing only in zip
        ordering produce the same stream and therefore the same offsets.
        """
        parts = [DOCUMENT]
        for prefix in TEXT_PART_PREFIXES:
            parts.extend(self.package.matching(prefix))
        return parts

    # -- extraction ------------------------------------------------------------

    def extract(self) -> TextStream:
        builder = TextStreamBuilder()
        for part in self.text_parts():
            tree = self.package.tree(part)
            # A single document-order pass over the whole part. Iterating
            # paragraphs and then their descendants would visit the contents of a
            # text box twice, once as the outer paragraph's descendants and once
            # as its own paragraph.
            # Only walked when the part has a link at all, because the check is a
            # parent lookup per text element and most parts have none.
            links = tree.find(f".//{HYPERLINK_TAG}") is not None
            inside: object | None = None
            for element in tree.iter():
                tag = element.tag
                if tag in TEXT_TAGS:
                    if links:
                        link = _enclosing_link(element)
                        # Crossing into a link, out of one, or straight from one
                        # into the next are all boundaries. A space rather than a
                        # newline: a link sits inside a sentence, and a line break
                        # would stop `detect/addresses.py` assembling an address
                        # written around one.
                        if link is not inside:
                            builder.add_filler(" ")
                        inside = link
                    builder.add(element.text or "", part=part, locator=element)
                elif tag == PARAGRAPH_TAG:
                    # Emitted before the paragraph's own content, which is what
                    # makes nesting work without special cases.
                    builder.add_filler("\n")
                elif tag == TAB_TAG:
                    builder.add_filler("\t")
                elif tag in BREAK_TAGS:
                    builder.add_filler("\n")
                elif is_drawing_properties(element):
                    # A picture's alt text, its title and its name. Attributes,
                    # so reading every `w:t` never reached them, and alt text is
                    # where somebody writes who is in the photograph.
                    add_drawing_properties(builder, element, part=part)
            builder.add_filler("\n")

        # A chart's title and cached labels, and SmartArt's own copy of its text:
        # separate parts, and nothing in the body repeats them.
        add_drawingml_parts(self.package, builder, ("word/charts/", "word/diagrams/"))

        # Pictures after the text, never inside it: a screenshot is its own block,
        # and its words must not fuse with the paragraph it was pasted beside.
        self.media.add_to(builder)

        # Hyperlink addresses live in the rels parts, not in the body: redacting
        # the visible link text would leave mailto:someone@example.com behind.
        add_relationship_targets(self.package, builder, "word/_rels")
        # The workbook behind each chart, scrubbed as a workbook; anything else
        # embedded is named in a warning.
        self.embedded.add_to(builder)
        return builder.build()

    # -- hidden content --------------------------------------------------------

    def verification_extras(self, stream: TextStream) -> str:
        mine, theirs = self.embedded.verification_extras(stream)
        chunks = [unextracted_properties_text(self.package, mine), *theirs]
        return "\n".join(chunk for chunk in chunks if chunk)

    def anchor_role(self, anchor: Anchor) -> str | None:
        return ooxml_anchor_role(anchor)

    def region_of(self, part: str) -> Region:
        if part.startswith("xl/"):
            # An embedded workbook's parts: the data behind a chart.
            return Region("chart")
        # No numbers: a Word document has no pages until Word lays it out.
        return ooxml_region(part)

    def scrub_hidden(self) -> list[HiddenItem]:
        removed = scrub_docx_hidden(self.package) + scrub_image_metadata(self.package, self.warn)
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
