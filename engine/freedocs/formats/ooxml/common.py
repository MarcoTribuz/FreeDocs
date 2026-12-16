"""Anchoring and write-back shared by every Office format.

Word, Excel and PowerPoint keep their text in different elements but need the
same two things: a way to anchor an XML *attribute* as well as element text, and
one place where an edit is turned back into a change on the tree.

Attributes matter more than they sound. A hyperlink's address, a sheet's name, a
table column heading and every value in a pivot cache are attributes, not text
nodes. A handler that only anchors ``.text`` cannot reach any of them, and those
are exactly the places a reader never looks.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from typing import Protocol, runtime_checkable
from urllib.parse import quote

from ...core.stream import AnchorEdit, TextStreamBuilder, apply_anchor_edits
from .zip_part import NS, OoxmlPackage

RELATIONSHIP_TAG = f"{{{NS['rel']}}}Relationship"


@dataclass(frozen=True)
class AttributeLocator:
    """An anchor pointing at an XML attribute rather than element text.

    ``sanitise`` exists because some attributes are not free text. An Excel sheet
    name cannot contain ``[`` or ``]``, so writing ``[PERSON_1]`` into one
    produces a workbook Excel refuses to open — which was exactly what happened
    before this hook was added. The constraint is format-specific, so the handler
    supplies the function and this module stays ignorant of it.
    """

    element: object
    name: str
    sanitise: Callable[[str], str] | None = None

    def read(self) -> str:
        return self.element.get(self.name) or ""  # type: ignore[attr-defined]

    def write(self, value: str) -> None:
        if self.sanitise is not None:
            value = self.sanitise(value)
        self.element.set(self.name, value)  # type: ignore[attr-defined]


def add_attribute(
    builder: TextStreamBuilder,
    element: object,
    attribute: str,
    *,
    part: str,
    separator: str = "\n",
    sanitise: Callable[[str], str] | None = None,
) -> None:
    """Anchor an attribute's value, if it has one."""
    value = element.get(attribute)  # type: ignore[attr-defined]
    if not value:
        return
    builder.add(value, part=part, locator=AttributeLocator(element, attribute, sanitise))
    builder.add_filler(separator)


@runtime_checkable
class ValueLocator(Protocol):
    """An anchor that reads and writes its own value instead of an element's text.

    For values whose container has rules of its own: an attribute, a number
    slot, a spreadsheet cell whose type changes with what is written into it.
    """

    def read(self) -> str: ...

    def write(self, value: str) -> None: ...


#: Shortest number anchored as possibly-confidential, in a cell or a chart's
#: cache. An AHV number is 13 digits, a partita IVA 11, a codice fiscale is text;
#: invoice totals and quantities are shorter than this in any realistic sheet.
MIN_NUMERIC_LENGTH = 9

#: What a numeric slot holds once its value was removed. A placeholder cannot go
#: there: the schema types the slot as a number.
REMOVED_NUMBER = "0"

_WHOLE_NUMBER = re.compile(r"-?\d+")


@dataclass(frozen=True)
class NumberLocator:
    """An anchor on an element whose text the schema says is a number.

    A chart's ``c:numCache`` keeps a copy of the plotted values, typed
    ``xsd:double``. A placeholder written there gave a Word document that
    opened with "Word experienced an error trying to open the file": every
    part well-formed, and 39 cached values reading ``[PHONE_1]``,
    ``[CARD_1]`` and ``[NATIONAL_ID_1]``. So a removed value becomes
    ``REMOVED_NUMBER`` - the number is gone, which is what stage 6 checks,
    and the chart draws a zero where it stood. The handler says so with a
    warning, because a zero in a chart reads as data.
    """

    element: object

    def read(self) -> str:
        return self.element.text or ""  # type: ignore[attr-defined]

    def write(self, value: str) -> None:
        try:
            float(value)
        except ValueError:
            value = REMOVED_NUMBER
        self.element.text = value  # type: ignore[attr-defined]


def is_identifier_shaped(text: str) -> bool:
    """Could this number be an identifier rather than a measurement?

    Only a whole number of ``MIN_NUMERIC_LENGTH`` digits or more. A decimal is
    the result of a calculation: a chart of percentages caches
    ``0.47058823529411764``, and seventeen digits after the point pass a phone
    plan, a Luhn check or a national-ID checksum often enough that one real
    report lost 39 of them. No identifier this tool covers is written with a
    decimal point.
    """
    text = text.strip()
    return bool(_WHOLE_NUMBER.fullmatch(text)) and len(text.lstrip("-")) >= MIN_NUMERIC_LENGTH


def warn_zeroed_numbers(warn: Callable[[str], None], edits: Iterable[AnchorEdit]) -> None:
    """Say how many chart values became ``REMOVED_NUMBER``, never which.

    A count and nothing else: the value is the identifier that was removed.
    """
    zeroed = {
        id(edit.anchor.locator) for edit in edits if isinstance(edit.anchor.locator, NumberLocator)
    }
    if zeroed:
        warn(
            f"{len(zeroed)} chart value(s) matched a removed value and were set to "
            f"{REMOVED_NUMBER}, because a chart's numbers cannot hold a placeholder; "
            "the chart will draw them as zero"
        )


#: Characters RFC 3986 allows in a URI as written. Anything else - ``[`` and
#: ``]`` above all, which every placeholder contains - makes the target invalid.
_URI_CHARACTERS = frozenset(
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~:/?#@!$&'()*+,;=%"
)

#: Where a redacted link points. ``.invalid`` is reserved and never resolves, so
#: a reader who clicks it reaches nothing - least of all the original address.
REDACTED_LINK = "https://redacted.invalid/"


#: What a placeholder looks like once written: one bracketed token, no spaces.
_PLACEHOLDER = re.compile(r"\[[^\[\]\s]+\]")


def valid_link_target(value: str) -> str:
    """Make a redacted relationship target a URI Word will accept.

    A placeholder written straight into a link gave ``mailto:[EMAIL_1]`` and
    ``https://prod.[ORGANISATION_2]-ge.ch/...``. Square brackets are legal in a
    URI only around an IPv6 address, Word parses relationship targets strictly,
    and a real document with sixteen redacted links opened with "Word found
    unreadable content" every time - while the file itself was well-formed.

    The rewritten target keeps **the placeholders and nothing else** of the
    original. The first version percent-encoded the whole edited address, and
    that hid from stage 6 anything the edit had missed: ``Genève`` left in the
    path became ``Gen%C3%A8ve`` and a two-word name became ``Mario%20Rossi``,
    neither of which a search for the value finds. Dropping the rest also drops
    whatever no detector named - the direction to err in for a link nobody sees.

    A ``mailto:`` keeps its scheme; anything else points under ``REDACTED_LINK``,
    whose ``.invalid`` domain never resolves. The placeholder path is encoded
    because the brackets must be, and it is the only text the encoding touches.
    Only called on a target an edit changed; an already-valid one is returned
    as it is.
    """
    if all(char in _URI_CHARACTERS for char in value):
        return value
    tokens = "/".join(quote(token, safe="") for token in _PLACEHOLDER.findall(value))
    if value.lower().startswith("mailto:"):
        return "mailto:" + (tokens or "redacted@redacted.invalid")
    return REDACTED_LINK + tokens


def add_relationship_targets(
    package: OoxmlPackage, builder: TextStreamBuilder, prefix: str
) -> None:
    """Anchor every external relationship target under ``prefix``.

    Internal targets are skipped: they name other parts of the same package and
    hold no addresses. External ones hold ``mailto:`` addresses and UNC paths
    with usernames in them, neither of which appears in the visible document.
    """
    for part in package.matching(prefix, ".rels"):
        tree = package.tree(part)
        for relationship in tree.iter(RELATIONSHIP_TAG):  # type: ignore[attr-defined]
            if relationship.get("TargetMode") != "External":
                continue
            add_attribute(builder, relationship, "Target", part=part, sanitise=valid_link_target)


def apply_ooxml_edits(package: OoxmlPackage, edits: Iterable[AnchorEdit]) -> None:
    """Push edits back through their anchors and mark the parts dirty.

    Grouped by locator identity rather than by part: several edits can land in
    one element, and each element's text has to be spliced in a single pass or
    the offsets of the later edits are wrong.
    """
    grouped: dict[int, list[AnchorEdit]] = {}
    for edit in edits:
        grouped.setdefault(id(edit.anchor.locator), []).append(edit)

    for element_edits in grouped.values():
        locator = element_edits[0].anchor.locator
        part = element_edits[0].part
        if isinstance(locator, ValueLocator):
            original = locator.read()
            replaced = apply_anchor_edits(original, element_edits)
            if replaced != original:
                locator.write(replaced)
                package.mark_dirty(part)
            continue

        original = locator.text or ""  # type: ignore[attr-defined]
        replaced = apply_anchor_edits(original, element_edits)
        if replaced == original:
            continue
        locator.text = replaced  # type: ignore[attr-defined]
        preserve_space(locator, replaced)
        package.mark_dirty(part)


XML_SPACE = f"{{{NS['xml']}}}space"


def preserve_space(element: object, text: str) -> None:
    """Keep leading and trailing whitespace from being stripped.

    Without ``xml:space="preserve"`` Word and Excel both drop it, and the word
    before the replacement runs into the one after. Only ever added, never
    removed: a document that already declared it meant it.
    """
    if text != text.strip() and element.get(XML_SPACE) != "preserve":  # type: ignore[attr-defined]
        element.set(XML_SPACE, "preserve")  # type: ignore[attr-defined]


#: DrawingML text, a chart cache value, and the paragraph that separates runs.
DRAWING_TEXT_TAG = f"{{{NS['a']}}}t"
DRAWING_PARAGRAPH_TAG = f"{{{NS['a']}}}p"
CHART_VALUE_TAG = f"{{{NS['c']}}}v"
CHART_NUMBER_CACHE_TAG = f"{{{NS['c']}}}numCache"

#: The non-visual properties of a drawing, by local name. Word writes ``wp:docPr``
#: around a picture and ``pic:cNvPr`` inside it; Excel writes ``xdr:cNvPr``; a
#: shape, a chart frame and a group each carry their own. Matched by local name
#: because the namespace differs with every producer and every shape kind, and a
#: namespace missed is an alt text read nowhere.
DRAWING_PROPERTY_NAMES = frozenset({"docPr", "cNvPr"})

#: Attributes on those elements that hold text a person typed: the alt text
#: (``descr``), its title, and the name shown in the selection pane.
DRAWING_PROPERTY_ATTRIBUTES = ("descr", "title", "name")


def is_drawing_properties(element: object) -> bool:
    tag = element.tag  # type: ignore[attr-defined]
    return isinstance(tag, str) and tag.rpartition("}")[2] in DRAWING_PROPERTY_NAMES


def add_drawing_properties(builder: TextStreamBuilder, element: object, *, part: str) -> None:
    """Anchor a drawing's alt text, title and name.

    Alt text is a description somebody typed about what the picture shows, which
    makes it the most likely place in the package for a name: "Foto di Mario
    Rossi". Filler before as well as after, because these attributes sit between
    the text of the paragraph before the picture and the one after it.
    """
    builder.add_filler("\n")
    for attribute in DRAWING_PROPERTY_ATTRIBUTES:
        add_attribute(builder, element, attribute, part=part)


def in_number_cache(element: object) -> bool:
    """Is this ``c:v`` a cached number (``c:numCache/c:pt/c:v``) rather than a label?"""
    point = element.getparent()  # type: ignore[attr-defined]
    cache = point.getparent() if point is not None else None
    return cache is not None and cache.tag == CHART_NUMBER_CACHE_TAG


def add_drawingml_parts(
    package: OoxmlPackage, builder: TextStreamBuilder, prefixes: Iterable[str]
) -> None:
    """Anchor the text of every DrawingML part under ``prefixes``.

    Charts, SmartArt data and Excel's drawing layer are all DrawingML, and all
    three hold text no body part repeats: a chart's title and its cached series
    and category labels, a SmartArt diagram's own copy of its words, the text
    box someone drew on a sheet, and the alt text of every picture on it.

    A cached chart value is its own anchor with a line break after it. Two
    independent amounts joined by a tab are what produced a credit-card false
    positive in the first place; runs of one DrawingML paragraph are joined with
    nothing, the way the paragraph reads.
    """
    for prefix in prefixes:
        for part in package.matching(prefix):
            tree = package.tree(part)
            for element in tree.iter():  # type: ignore[attr-defined]
                tag = element.tag
                if tag == DRAWING_TEXT_TAG:
                    builder.add(element.text or "", part=part, locator=element)
                elif tag == CHART_VALUE_TAG:
                    if in_number_cache(element):
                        # A plotted value, not a label: anchored only when it
                        # could be an identifier, and never given a placeholder.
                        if element.text and is_identifier_shaped(element.text):
                            builder.add_filler("\n")
                            builder.add(element.text, part=part, locator=NumberLocator(element))
                            builder.add_filler("\n")
                    elif element.text:
                        # A boundary on both sides: a chart's title is a run of
                        # text with no paragraph after it, and the first cached
                        # label would otherwise continue it - an IBAN in the title
                        # fused with the same IBAN as a label, and the checksum
                        # rejected the fusion.
                        builder.add_filler("\n")
                        builder.add(element.text, part=part, locator=element)
                        builder.add_filler("\n")
                elif tag == DRAWING_PARAGRAPH_TAG:
                    builder.add_filler("\n")
                elif is_drawing_properties(element):
                    add_drawing_properties(builder, element, part=part)
            builder.add_filler("\n")
