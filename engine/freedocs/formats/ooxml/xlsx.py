"""Excel workbooks.

Spreadsheets scatter their text more widely than any other format, and most of
the places are not cells:

* **The string table.** Excel deduplicates every string into
  ``xl/sharedStrings.xml`` and cells reference it by index. Redacting there fixes
  every cell at once. Other producers — ``openpyxl`` among them — write inline
  strings instead, so both have to be handled or half the real files are missed.
* **Sheet names appear twice.** Once in ``xl/workbook.xml`` and again in
  ``docProps/app.xml`` as ``TitlesOfParts``. Redacting one leaves the other, and a
  sheet called "Stipendi Rossi" is as identifying as a cell.
* **Caches hold copies of the data.** A pivot cache stores its own copy of the
  source rows. A chart stores its category labels. An external link stores the
  last-seen values of the workbook it points at. All three survive redacting
  every cell on every sheet.
* **Formulas contain literals**, and a formula's last computed string result is
  cached in the cell next to it.

The caches are redacted rather than deleted. Dropping a pivot cache leaves the
pivot table blank until someone refreshes it, and dropping a chart cache empties
the chart; editing the values in place removes the data and keeps the document
working. That is only possible because they are attributes and text nodes like
any other, reachable through :class:`~freedocs.formats.ooxml.common.AttributeLocator`.

Numeric cells are anchored only when they are long enough to be an identifier.
A spreadsheet is mostly numbers, and an eleven-digit partita IVA check passes on
roughly one in ten arbitrary numbers of that length — anchoring every amount
would turn the ledger into placeholders.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from ...core.errors import MalformedDocument
from ...core.stream import Anchor, AnchorEdit, TextStream, TextStreamBuilder
from ..base import FormatHandler, HiddenItem, RedactedPicture, Region
from .common import (
    MIN_NUMERIC_LENGTH,
    AttributeLocator,
    add_attribute,
    add_drawingml_parts,
    add_relationship_targets,
    apply_ooxml_edits,
    preserve_space,
    warn_zeroed_numbers,
)
from .docprops import unextracted_properties_text
from .media import MediaText, picture_ranges, scrub_image_metadata
from .nested import EmbeddedPackages
from .regions import ooxml_region, ordered_parts
from .roles import ooxml_anchor_role
from .xlsx_hidden import scrub_xlsx_hidden
from .zip_part import NS, OoxmlPackage, lxml_etree, qn

WORKBOOK = "xl/workbook.xml"
SHARED_STRINGS = "xl/sharedStrings.xml"

#: ``<t>`` in the spreadsheet namespace covers shared strings, inline strings and
#: comment text. ``<f>`` is a formula's source, which can hold string literals.
TEXT_TAG = qn("s:t")
FORMULA_TAG = qn("s:f")
VALUE_TAG = qn("s:v")
CELL_TAG = qn("s:c")
ROW_TAG = qn("s:row")
STRING_ITEM_TAG = qn("s:si")

#: ``docProps/app.xml`` lists every sheet name in these.
LPSTR_TAG = f"{{{NS['vt']}}}lpstr"

#: Cell types whose ``<v>`` holds text: a cached formula result, or an error.
TEXT_CELL_TYPES = frozenset({"str", "e"})

#: Excel rejects these in a sheet name, and a workbook containing one will not
#: open at all. The placeholder form ``[PERSON_1]`` contains two of them.
ILLEGAL_NAME_CHARS = str.maketrans({character: "_" for character in r"[]:*?/\\"})

#: Excel's hard limit on a sheet name.
MAX_NAME_LENGTH = 31


def sanitise_name(value: str) -> str:
    """Make a redacted value legal as an Excel sheet or table name."""
    cleaned = value.translate(ILLEGAL_NAME_CHARS).strip("'")[:MAX_NAME_LENGTH]
    return cleaned or "_"


@dataclass(frozen=True)
class CellValueLocator:
    """A cell's ``<v>``, whose type has to change when a placeholder replaces a number.

    A cell without ``t`` or with ``t="n"`` is a number, and ``[TAX_ID_1]``
    written into its ``<v>`` gave a workbook that neither Excel nor openpyxl
    would read. Unlike a chart's cache a cell can hold text, so the
    placeholder stays and the cell becomes text: a formula's cached result
    becomes ``t="str"``, a plain value an inline string. An external link's
    cache has no inline strings (``inline=False``) and takes ``t="str"``.
    A number written back - a restore - leaves the cell as it was.
    """

    cell: object
    value: object
    inline: bool = True

    def read(self) -> str:
        return self.value.text or ""  # type: ignore[attr-defined]

    def write(self, value: str) -> None:
        cell, element = self.cell, self.value
        try:
            float(value)
        except ValueError:
            pass
        else:
            element.text = value  # type: ignore[attr-defined]
            return
        has_formula = cell.find(FORMULA_TAG) is not None  # type: ignore[attr-defined]
        if has_formula or not self.inline:
            cell.set("t", "str")  # type: ignore[attr-defined]
            element.text = value  # type: ignore[attr-defined]
            return
        cell.set("t", "inlineStr")  # type: ignore[attr-defined]
        cell.remove(element)  # type: ignore[attr-defined]
        etree = lxml_etree()
        inline = etree.SubElement(cell, qn("s:is"))
        text = etree.SubElement(inline, TEXT_TAG)
        text.text = value
        preserve_space(text, value)


def _is_attribute(edit: AnchorEdit) -> bool:
    return isinstance(edit.anchor.locator, AttributeLocator)


class XlsxHandler(FormatHandler):
    name = "xlsx"
    extensions = (".xlsx", ".xlsm", ".xltx", ".xltm")

    def __init__(self, path: Path, data: bytes, *, spent: int = 0) -> None:
        super().__init__(path, data)
        # `spent` is what a package holding this one has already used. A chart's
        # workbook is a zip inside a zip, and the outer package counts it as one
        # still-compressed part - so without carrying the budget inward, nesting
        # is simply the way past the limit.
        self.package = OoxmlPackage.open(data, name=path.name, spent=spent)
        if not self.package.has(WORKBOOK):
            raise MalformedDocument(f"{path.name} is an OOXML container but has no {WORKBOOK}")
        self.media = MediaText(self.package, path.name, self.warn)
        # Not nested: a workbook is what gets nested, so its own embeddings are
        # named rather than opened, and the recursion stays one level deep.
        self.embedded = EmbeddedPackages(self.package, "xl/embeddings/", self.warn, nest=False)
        #: ``(kind, original name)`` for every sheet, table, column and defined
        #: name anchored. Used to warn about the references a rename breaks.
        self._named_entities: list[tuple[str, str]] = []

    @classmethod
    def sniff(cls, path: Path, head: bytes) -> bool:
        if not head.startswith(b"PK\x03\x04"):
            return False
        return path.suffix.lower() in cls.extensions

    # -- extraction ------------------------------------------------------------

    def extract(self) -> TextStream:
        builder = TextStreamBuilder()
        self._add_shared_strings(builder)
        self._add_sheets(builder)
        self._add_workbook_names(builder)
        self._add_app_titles(builder)
        self._add_tables(builder)
        self._add_pivot_caches(builder)
        # Chart caches hold the category labels as plain text; the drawing layer
        # holds every text box drawn on a sheet and every picture's alt text.
        add_drawingml_parts(self.package, builder, ("xl/charts/", "xl/drawings/", "xl/diagrams/"))
        self._add_external_links(builder)
        self.media.add_to(builder)
        self.embedded.warn_unread()
        add_relationship_targets(self.package, builder, "xl/")
        add_relationship_targets(self.package, builder, "_rels")
        return builder.build()

    def _add_shared_strings(self, builder: TextStreamBuilder) -> None:
        """The string table, one entry per distinct string in the workbook.

        A single edit here fixes every cell that references the entry, which is
        both correct and the reason a workbook with a name repeated in a thousand
        rows costs one replacement rather than a thousand.
        """
        if not self.package.has(SHARED_STRINGS):
            return
        tree = self.package.tree(SHARED_STRINGS)
        for item in tree.iter(STRING_ITEM_TAG):
            # Rich text splits one string into several <r><t> runs, exactly as
            # Word splits a paragraph into runs.
            for text_element in item.iter(TEXT_TAG):
                builder.add(text_element.text or "", part=SHARED_STRINGS, locator=text_element)
            builder.add_filler("\n")

    def _add_sheets(self, builder: TextStreamBuilder) -> None:
        for part in self.package.matching("xl/worksheets/sheet"):
            tree = self.package.tree(part)
            for row in tree.iter(ROW_TAG):
                for cell in row.iter(CELL_TAG):
                    self._add_cell(builder, cell, part)
                    builder.add_filler("\t")
                builder.add_filler("\n")
            builder.add_filler("\n")

    def _add_cell(self, builder: TextStreamBuilder, cell: object, part: str) -> None:
        cell_type = cell.get("t")  # type: ignore[attr-defined]
        for element in cell.iter():  # type: ignore[attr-defined]
            if element.tag == TEXT_TAG:
                # An inline string, written by producers that skip the table.
                builder.add(element.text or "", part=part, locator=element)
            elif element.tag == FORMULA_TAG:
                builder.add(element.text or "", part=part, locator=element)
            elif element.tag == VALUE_TAG:
                self._add_value(builder, cell, element, cell_type, part)

    def _add_value(
        self,
        builder: TextStreamBuilder,
        cell: object,
        element: object,
        cell_type: str | None,
        part: str,
    ) -> None:
        text = element.text or ""  # type: ignore[attr-defined]
        if not text:
            return
        if cell_type == "s":
            # An index into the string table, not text. Redacting "42" here would
            # repoint the cell at an unrelated string.
            return
        if cell_type in TEXT_CELL_TYPES:
            builder.add(text, part=part, locator=element)
        elif len(text) >= MIN_NUMERIC_LENGTH:
            builder.add(text, part=part, locator=CellValueLocator(cell, element))

    def _add_workbook_names(self, builder: TextStreamBuilder) -> None:
        """Sheet names and defined names.

        A defined name's text is a formula reference, but its ``name`` attribute
        is user-chosen and routinely describes what the range holds.
        """
        tree = self.package.tree(WORKBOOK)
        for sheet in tree.iter(qn("s:sheet")):
            add_attribute(builder, sheet, "name", part=WORKBOOK, sanitise=sanitise_name)
            self._named_entities.append(("sheet", sheet.get("name") or ""))
        for defined in tree.iter(qn("s:definedName")):
            add_attribute(builder, defined, "name", part=WORKBOOK, sanitise=sanitise_name)
            self._named_entities.append(("defined name", defined.get("name") or ""))
            if defined.text:
                builder.add(defined.text, part=WORKBOOK, locator=defined)
                builder.add_filler("\n")

    def _add_app_titles(self, builder: TextStreamBuilder) -> None:
        """``TitlesOfParts`` in ``docProps/app.xml``: the sheet names, again.

        Redacting ``workbook.xml`` alone leaves a full list of sheet names in the
        metadata, which is the sort of half-measure this whole project exists to
        avoid.
        """
        part = "docProps/app.xml"
        if not self.package.has(part):
            return
        tree = self.package.tree(part)
        for element in tree.iter(LPSTR_TAG):
            if element.text:
                builder.add(element.text, part=part, locator=element)
                builder.add_filler("\n")

    def _add_tables(self, builder: TextStreamBuilder) -> None:
        for part in self.package.matching("xl/tables/"):
            tree = self.package.tree(part)
            for attribute in ("name", "displayName"):
                add_attribute(builder, tree, attribute, part=part, sanitise=sanitise_name)
            if tree.get("displayName"):
                self._named_entities.append(("table", tree.get("displayName")))
            for column in tree.iter(qn("s:tableColumn")):
                add_attribute(builder, column, "name", part=part, sanitise=sanitise_name)
                self._named_entities.append(("table column", column.get("name") or ""))

    def _add_pivot_caches(self, builder: TextStreamBuilder) -> None:
        """The pivot cache: Excel's own copy of the source rows.

        ``sharedItems`` lists every distinct value of every source field, so a
        pivot over a staff table contains the staff table. Redacting the cache
        keeps the pivot working; deleting it would leave it blank until refreshed.
        """
        for part in self.package.matching("xl/pivotCache/"):
            tree = self.package.tree(part)
            for element in tree.iter(qn("s:s")):
                add_attribute(builder, element, "v", part=part)
            builder.add_filler("\n")

    def _add_external_links(self, builder: TextStreamBuilder) -> None:
        """Values cached from another workbook, plus its sheet names."""
        for part in self.package.matching("xl/externalLinks/"):
            tree = self.package.tree(part)
            for element in tree.iter(qn("s:sheetName")):
                add_attribute(builder, element, "val", part=part)
            for element in tree.iter(VALUE_TAG):
                if element.text:
                    locator = CellValueLocator(element.getparent(), element, inline=False)
                    builder.add(element.text, part=part, locator=locator)
                    # A newline, not a tab: these are a flat list of cached
                    # values, not a row. Joining them with a tab let the model
                    # read two adjacent amounts as one credit card number.
                    builder.add_filler("\n")
            builder.add_filler("\n")

    # -- hidden content --------------------------------------------------------

    def verification_extras(self, stream: TextStream) -> str:
        return unextracted_properties_text(self.package, stream.anchors)

    def anchor_role(self, anchor: Anchor) -> str | None:
        return ooxml_anchor_role(anchor)

    def region_of(self, part: str) -> Region:
        region = ooxml_region(part)
        if region.kind != "sheet":
            return region
        if not hasattr(self, "_sheet_order"):
            self._sheet_order = ordered_parts(self.package, WORKBOOK, qn("s:sheet"))
        return Region("sheet", self._sheet_order.get(part))

    def scrub_hidden(self) -> list[HiddenItem]:
        return scrub_xlsx_hidden(self.package) + scrub_image_metadata(self.package, self.warn)

    # -- write-back ------------------------------------------------------------

    def write_back(self, edits: list[AnchorEdit]) -> bytes:
        # Read before the edits land and reported after them, because the useful
        # half of "this was renamed" is what it is called *now* - see
        # _renamed_entities for why that is also the only half that may be said.
        anchored = {
            edit.anchor.locator.read(): edit.anchor.locator for edit in edits if _is_attribute(edit)
        }
        warn_zeroed_numbers(self.warn, edits)
        apply_ooxml_edits(self.package, self.media.write_back(edits))
        self.redacted_pictures = list(self.media.redacted)
        renamed = self._renamed_entities(anchored)
        if renamed:
            # Excel stores a cross-sheet reference as the sheet's *name*
            # ('Clienti'!A1), and a structured reference as the table's name, so
            # redacting a name and leaving the formulas alone breaks them. The
            # alternative was to leave identifying names in the file, which the
            # leak check would rightly reject. Safety wins, and the cost is said
            # out loud rather than discovered later.
            self.warn(
                "renamed "
                + ", ".join(sorted(renamed))
                + "; formulas referring to them by name will need updating, and "
                "characters Excel forbids in a name were replaced with '_'"
            )
        return self.package.to_bytes()

    def restore_pictures(self, pictures: list[RedactedPicture]) -> set[str]:
        return self.media.restore(pictures)

    def picture_ranges(self, stream: TextStream) -> list[tuple[int, int]]:
        return picture_ranges(stream)

    def _renamed_entities(self, anchored: dict[str, AttributeLocator]) -> set[str]:
        """What each renamed entity is called now, never what it was called before.

        This string reaches ``ScrubResult.warnings`` and from there
        ``build_report``, which is written to disk - so the old name must not be
        in it. A sheet called ``Clienti-Rossi`` is exactly the identifying value
        the rename existed to remove, and naming it in the report next to the
        scrubbed workbook would undo the removal for anyone reading either.

        The new name is safe for the same reason ``build_restore_report`` prints
        placeholders: it is a label the scrubbed workbook already publishes to
        whoever opens it. It is also the more actionable half, because it is what
        a formula that broke now refers to.

        ``anchored`` maps each edited attribute's original value to its locator,
        captured before the edits were applied; the locator now reads the new
        value. Comparing the two is what makes this report only the attributes
        that actually changed, rather than every attribute an edit touched.
        """
        return {
            f"{kind} {anchored[name].read()!r}"
            for kind, name in self._named_entities
            if name in anchored and anchored[name].read() != name
        }
