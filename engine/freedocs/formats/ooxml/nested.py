"""Packages inside packages: the workbook behind a chart, and everything else.

A chart in PowerPoint or Word embeds its whole source workbook as
``*/embeddings/*.xlsx`` - sheets, string table, metadata - and a chart of three
bars can carry five hundred rows. Each one is scrubbed by nesting a real
:class:`~freedocs.formats.ooxml.xlsx.XlsxHandler` and folding its anchors into the
parent stream, so detection and policy apply to it exactly as to a workbook on its
own. This was written for PowerPoint first and lived in ``pptx.py``; Word charts
embed the same workbook and were not read at all, so it moved here to be one
mechanism rather than two.

**Anything else embedded is named, never passed in silence.** An
``oleObject1.bin`` is a compound file - a legacy ``.doc`` or ``.xls`` pasted into
the document - and reading one needs a parser for the binary Office formats this
build does not have. A ``.docx`` or ``.pptx`` inside one is not nested, to bound
the recursion. Before this module, both were copied through with no word said,
which is the silence ``FormatHandler.warn`` exists to prevent: the warning names
the parts and says their contents were not redacted. The preview Office shows for
such an object is a picture under ``media/``, usually EMF, and ``media.py`` names
that as unread too.
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import TYPE_CHECKING

from ...core.errors import InputTooLarge
from ...core.stream import AnchorEdit, TextStream, TextStreamBuilder
from ..base import HiddenItem
from .docprops import unextracted_properties_text
from .zip_part import OoxmlPackage

if TYPE_CHECKING:  # pragma: no cover
    from ..base import FormatHandler

#: Embedded packages scrubbed recursively. Presentations and documents are
#: excluded on purpose: a deck embedding a deck would recurse, and one level is
#: enough for every chart.
NESTABLE_SUFFIXES = (".xlsx", ".xlsm")


class EmbeddedPackages:
    """The embedded workbooks of one package, and what to say about the rest.

    ``nest`` is False for a workbook, which is itself what gets nested: its own
    embeddings are named, not opened, so the recursion is one level deep.
    """

    def __init__(
        self,
        package: OoxmlPackage,
        prefix: str,
        warn: Callable[..., None],
        *,
        nest: bool = True,
    ) -> None:
        self.package = package
        self.prefix = prefix
        self.warn = warn
        self.nest = nest
        self._handlers: dict[str, FormatHandler] | None = None
        #: ``id(locator)`` of every anchor belonging to an embedded package, so
        #: write-back can route its edits to the right handler. Keyed by identity
        #: rather than by a prefixed part name: no string to parse, nothing to get
        #: wrong when a part name happens to contain a separator.
        self._owner: dict[int, str] = {}

    def handlers(self) -> dict[str, FormatHandler]:
        """Handlers for the nestable packages, built once."""
        if self._handlers is None:
            from .xlsx import XlsxHandler

            self._handlers = {}
            if not self.nest:
                return self._handlers
            for name in self.package.matching(self.prefix, ""):
                if not name.lower().endswith(NESTABLE_SUFFIXES):
                    continue
                try:
                    self._handlers[name] = XlsxHandler(
                        Path(name),
                        self.package.raw(name),
                        spent=self.package.inflated_bytes(),
                    )
                except InputTooLarge:
                    # Not warned about and not skipped. A malformed embedding is
                    # one part of a document the rest of which can still be
                    # scrubbed; an embedding built to exhaust the process is the
                    # document, and letting it through as a warning would make
                    # the nesting the way around the limit.
                    raise
                except Exception as exc:
                    # A malformed embedding must not take down the whole scrub,
                    # but it must not pass silently either: its contents stay in
                    # the file and the user has to know.
                    self.warn(
                        f"the workbook embedded at {name} could not be opened "
                        f"({exc}), so its contents were NOT scrubbed"
                    )
        return self._handlers

    def warn_unread(self) -> None:
        """Name every embedded object this build does not open."""
        opened = set(self.handlers())
        unread = [name for name in self.package.matching(self.prefix, "") if name not in opened]
        if unread:
            noun = "1 embedded object" if len(unread) == 1 else f"{len(unread)} embedded objects"
            tail = (
                " could not be read by this build, so their contents were NOT "
                "redacted; open the original and check them, or remove them before sending"
            )
            self.warn(f"{noun} ({', '.join(unread)}){tail}", brief=f"{noun}{tail}", parts=unread)

    def add_to(self, builder: TextStreamBuilder) -> None:
        """Fold each embedded workbook's own stream into this one.

        The nested handler does the format-specific work; this only re-anchors its
        chunks at the parent's offsets. Filler between chunks rather than the
        nested stream's own separators: the offsets differ, and the detectors only
        need boundaries.
        """
        for name, handler in self.handlers().items():
            nested = handler.extract()
            for anchor in nested.anchors:
                builder.add(
                    nested.text[anchor.start : anchor.end],
                    # The nested part name is kept unprefixed on purpose. It is
                    # what the nested package calls the part, and write-back uses
                    # it to mark that part dirty *in that package*. Prefixing it
                    # for readability meant mark_dirty was handed a name the
                    # nested package had never heard of, so the edit was made on
                    # the element and then thrown away in favour of the original
                    # bytes. Which embedding it came from is reported separately.
                    part=anchor.part,
                    locator=anchor.locator,
                )
                self._owner[id(anchor.locator)] = name
                builder.add_filler("\n")
        self.warn_unread()

    def owns(self, locator: object) -> bool:
        return id(locator) in self._owner

    def split(
        self, edits: list[AnchorEdit]
    ) -> tuple[list[AnchorEdit], dict[str, list[AnchorEdit]]]:
        """The parent's own edits, and each embedded package's."""
        own: list[AnchorEdit] = []
        nested: dict[str, list[AnchorEdit]] = {}
        for edit in edits:
            name = self._owner.get(id(edit.anchor.locator))
            if name is None:
                own.append(edit)
            else:
                nested.setdefault(name, []).append(edit)
        return own, nested

    def write_back(self, nested: dict[str, list[AnchorEdit]]) -> None:
        """Re-serialise every embedded workbook into the parent package.

        Even one with no edits of its own: its metadata was scrubbed in
        ``scrub_hidden``, and those changes live in the nested package until they
        are written back into this one.
        """
        for name, handler in self.handlers().items():
            self.package.replace(name, handler.write_back(nested.get(name, [])))
            self.warn(
                f"the workbook embedded at {name} was scrubbed as a document in "
                "its own right; its chart still works, but its metadata is gone"
            )

    def scrub_hidden(self) -> list[HiddenItem]:
        removed: list[HiddenItem] = []
        for name, handler in self.handlers().items():
            for item in handler.scrub_hidden():
                removed.append(
                    HiddenItem(part=f"{name} :: {item.part}", kind=item.kind, detail=item.detail)
                )
        return removed

    def verification_extras(self, stream: TextStream) -> tuple[list[object], list[str]]:
        """This package's own anchors, and each embedded workbook's ``docProps/``.

        Anchors are split by owner because a nested workbook names its parts
        exactly as its parent does - both have a ``docProps/app.xml`` - and the
        nested workbook's anchors were read as excluding the parent's elements,
        or the other way round.
        """
        mine = [a for a in stream.anchors if id(a.locator) not in self._owner]
        chunks = []
        for name, handler in self.handlers().items():
            theirs = [a for a in stream.anchors if self._owner.get(id(a.locator)) == name]
            chunks.append(unextracted_properties_text(handler.package, theirs))  # type: ignore[attr-defined]
        return mine, chunks

    def restore_pictures(self, pictures: list) -> set[str]:
        restored: set[str] = set()
        for handler in self.handlers().values():
            restored |= handler.restore_pictures(pictures)
        return restored

    def redacted_pictures(self) -> list:
        found: list = []
        for handler in self.handlers().values():
            found.extend(handler.redacted_pictures)
        return found
