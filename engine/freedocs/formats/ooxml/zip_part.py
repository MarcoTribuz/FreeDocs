"""The OOXML container: a zip of XML parts.

Every Office format is this same shape, so docx, xlsx and pptx share the reading
and writing here and differ only in which parts they care about.

The rule that governs this module: **a part nobody edited is written back
byte-for-byte.** Round-tripping through a convenience library is what loses
charts, images and pivot tables — `openpyxl` has no management API for them and
can drop them on save. Copying raw bytes cannot lose what it never parsed.

Only parts that were parsed *and* modified get re-serialised, and even then the
edit is made on the original tree rather than a rebuilt one, so untouched
elements keep their exact attributes and namespace prefixes.
"""

from __future__ import annotations

import io
import posixpath
import zipfile
import zlib
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from ...core.errors import InputTooLarge, MalformedDocument, MissingDependency
from ...core.limits import refuse_oversized_archive

if TYPE_CHECKING:  # pragma: no cover
    from lxml import etree

#: Namespaces used across the Office formats. Kept in one place because the same
#: URI appears in docx, xlsx and pptx parts and a typo produces a silent no-match
#: rather than an error.
NS: dict[str, str] = {
    "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
    "s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "c": "http://schemas.openxmlformats.org/drawingml/2006/chart",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "rel": "http://schemas.openxmlformats.org/package/2006/relationships",
    "cp": "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
    "dc": "http://purl.org/dc/elements/1.1/",
    "dcterms": "http://purl.org/dc/terms/",
    "ep": "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties",
    "vt": "http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes",
    "xml": "http://www.w3.org/XML/1998/namespace",
}


def qn(tag: str) -> str:
    """``"w:t"`` -> ``"{http://...}t"``, the form lxml wants."""
    prefix, _, local = tag.partition(":")
    return f"{{{NS[prefix]}}}{local}"


def lxml_etree() -> etree:
    try:
        from lxml import etree
    except ImportError as exc:  # pragma: no cover - depends on the environment
        raise MissingDependency(
            "lxml is required for Office formats; install the 'ooxml' extra"
        ) from exc
    return etree


@dataclass
class OoxmlPackage:
    """An open OOXML container, with lazy per-part parsing.

    Parts are parsed only when asked for and re-serialised only when marked
    dirty. Everything else is passed through as the bytes it arrived as.
    """

    #: Original entry order and metadata, so the rewritten zip looks like the
    #: original to anything that cares (and some tools do).
    _infos: list[zipfile.ZipInfo] = field(default_factory=list, repr=False)
    _raw: dict[str, bytes] = field(default_factory=dict, repr=False)
    _trees: dict[str, object] = field(default_factory=dict, repr=False)
    _dirty: set[str] = field(default_factory=set, repr=False)
    _dropped: set[str] = field(default_factory=set, repr=False)

    @classmethod
    def open(
        cls, data: bytes, *, name: str = "the OOXML container", spent: int = 0
    ) -> OoxmlPackage:
        """Read every part, refusing a container that does not fit first.

        Decided from ``infolist()`` before ``testzip()`` and before any read, so
        a bomb costs a stat of the directory rather than the decompression.
        ``spent`` is what a parent package has already used, so an embedded
        workbook is charged against the same budget as the presentation holding
        it - nesting is otherwise the way past the limit.

        ``zipfile``'s own exceptions are translated. A file built to break the
        reader is a property of the document, and the caller needs to hear that
        rather than ``BadZipFile: Bad CRC-32 for 'word/blob.bin'``.
        """
        package = cls()
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                infos = [info for info in archive.infolist() if not info.is_dir()]
                refuse_oversized_archive(name, [info.file_size for info in infos], already=spent)
                if archive.testzip() is not None:  # pragma: no cover - corrupt input
                    raise MalformedDocument(f"{name} has a corrupt entry")
                package._infos = list(archive.infolist())
                for info in infos:
                    package._raw[info.filename] = archive.read(info.filename)
        except InputTooLarge:
            # Ours, and raised inside the block above. It has to come first
            # because it is a `RuntimeError` subclass and the clause below claims
            # those.
            raise
        except (zipfile.BadZipFile, zlib.error, EOFError, NotImplementedError, RuntimeError) as exc:
            # Five types, and `scripts/fuzz.py` found four of them - which is the
            # argument for the fuzzer in one line, because none of the four is
            # something anyone would have thought to write a test for.
            #
            # `BadZipFile` is the header. `zlib.error` and `EOFError` come out of
            # the *decompressor*, deeper, when an entry's stream is damaged
            # rather than its directory - a flipped bit inside a deflate stream,
            # which is the most ordinary way a file gets damaged.
            # `NotImplementedError` is `zipfile` refusing a compression method or
            # a version it does not implement, which a corrupted header routinely
            # claims. And `RuntimeError` is its way of saying an entry is
            # encrypted. Every one of them means the container is not one this
            # build can read, which is what the caller needs to hear.
            raise MalformedDocument(f"{name} is not a readable zip container: {exc}") from exc
        return package

    def inflated_bytes(self) -> int:
        """What this package has spent, for a nested one to add itself to."""
        return sum(len(payload) for payload in self._raw.values())

    # -- inspection ------------------------------------------------------------

    def names(self) -> list[str]:
        return [name for name in self._raw if name not in self._dropped]

    def has(self, name: str) -> bool:
        return name in self._raw and name not in self._dropped

    def raw(self, name: str) -> bytes:
        return self._raw[name]

    def matching(self, prefix: str, suffix: str = ".xml") -> list[str]:
        """Part names starting with ``prefix``, sorted.

        Sorted rather than in zip order: ``header2.xml`` must always be visited
        after ``header1.xml`` or the extracted text stream would differ between
        two files that only differ in how the zip was written.
        """
        return sorted(
            name for name in self.names() if name.startswith(prefix) and name.endswith(suffix)
        )

    # -- parts -----------------------------------------------------------------

    def tree(self, name: str) -> object:
        """Parse a part and cache the tree. Editing the tree requires ``mark_dirty``."""
        if name in self._dropped or name not in self._raw:
            raise KeyError(name)
        if name not in self._trees:
            etree = lxml_etree()
            # No pretty-printing on the way out and no blank-text stripping on the
            # way in: whitespace inside a w:t is document content.
            parser = etree.XMLParser(remove_blank_text=False, resolve_entities=False)
            self._trees[name] = etree.fromstring(self._raw[name], parser)
        return self._trees[name]

    def mark_dirty(self, name: str) -> None:
        self._dirty.add(name)

    def drop(self, name: str) -> bool:
        """Remove a part and any relationship pointing at it.

        Removing the part alone would leave a dangling relationship, which makes
        the package structurally invalid: Word offers to repair the file, and a
        strict consumer rejects it outright. The two removals belong together, so
        they live in one method rather than in every caller's discipline.
        """
        if not self.has(name):
            return False
        self._dropped.add(name)
        self.drop_relationships_to(name)
        self._drop_content_type_override(name)
        return True

    def _drop_content_type_override(self, name: str) -> None:
        """Remove the ``[Content_Types].xml`` entry for a dropped part.

        An override naming a part that no longer exists is the other half of the
        dangling-reference problem.
        """
        types_part = "[Content_Types].xml"
        if not self.has(types_part):
            return
        tree = self.tree(types_part)
        wanted = f"/{name}"
        for override in list(tree.iter()):  # type: ignore[attr-defined]
            if override.tag.endswith("}Override") and override.get("PartName") == wanted:
                parent = override.getparent()
                if parent is not None:
                    parent.remove(override)
                    self.mark_dirty(types_part)

    def relationship_parts(self) -> list[str]:
        return sorted(part for part in self.names() if part.endswith(".rels"))

    @staticmethod
    def _resolve(rels_part: str, target: str) -> str:
        """Resolve a relationship target to a package-absolute part name.

        Targets are relative to the directory of the part that owns the
        relationships: ``word/_rels/document.xml.rels`` owns ``word/document.xml``,
        so its ``comments.xml`` means ``word/comments.xml``.
        """
        directory = posixpath.dirname(posixpath.dirname(rels_part))
        return posixpath.normpath(posixpath.join(directory, target)).lstrip("/")

    def drop_relationships_to(self, target_part: str) -> int:
        """Remove every relationship resolving to ``target_part``."""
        removed = 0
        tag = f"{{{NS['rel']}}}Relationship"
        for rels_part in self.relationship_parts():
            tree = self.tree(rels_part)
            for relationship in list(tree.iter(tag)):  # type: ignore[attr-defined]
                if relationship.get("TargetMode") == "External":
                    continue
                target = relationship.get("Target") or ""
                if not target or self._resolve(rels_part, target) != target_part:
                    continue
                parent = relationship.getparent()
                if parent is not None:
                    parent.remove(relationship)
                    removed += 1
                    self.mark_dirty(rels_part)
        return removed

    def rename(self, old: str, new: str, data: bytes, content_type: str) -> None:
        """Move a part to a new name with new bytes, and repoint what referred to it.

        A picture rewritten in another format has to change its extension: Office
        reads a picture's type from ``[Content_Types].xml``, keyed by extension,
        and PNG bytes under ``image1.tiff`` are a picture declared as one thing and
        stored as another. Like :meth:`drop`, the part and its references move
        together or the package is left pointing at a part that is not there.

        Relationship targets are rewritten by replacing the final path segment
        only, so a target written relative to its owner (``media/image1.tiff``,
        ``../media/image1.tiff``) keeps the form it was written in.
        """
        if not self.has(old) or self.has(new):
            raise KeyError(new if self.has(new) else old)
        self._raw[new] = data
        for index, info in enumerate(self._infos):
            if info.filename == old:
                moved = zipfile.ZipInfo(new, date_time=info.date_time)
                moved.compress_type = info.compress_type
                moved.external_attr = info.external_attr
                moved.create_system = info.create_system
                self._infos.insert(index + 1, moved)
                break
        self._dropped.add(old)
        self._trees.pop(old, None)
        self._dirty.discard(old)

        tag = f"{{{NS['rel']}}}Relationship"
        old_base, new_base = posixpath.basename(old), posixpath.basename(new)
        for rels_part in self.relationship_parts():
            tree = self.tree(rels_part)
            for relationship in tree.iter(tag):  # type: ignore[attr-defined]
                if relationship.get("TargetMode") == "External":
                    continue
                target = relationship.get("Target") or ""
                if target and self._resolve(rels_part, target) == old:
                    relationship.set("Target", target[: -len(old_base)] + new_base)
                    self.mark_dirty(rels_part)

        self._drop_content_type_override(old)
        self._ensure_default_content_type(posixpath.splitext(new)[1][1:], content_type)

    def _ensure_default_content_type(self, extension: str, content_type: str) -> None:
        """Declare ``extension`` in ``[Content_Types].xml`` if nothing does yet."""
        types_part = "[Content_Types].xml"
        if not self.has(types_part) or not extension:
            return
        tree = self.tree(types_part)
        for element in tree.iter():  # type: ignore[attr-defined]
            if (
                element.tag.endswith("}Default")
                and (element.get("Extension") or "").lower() == extension.lower()
            ):
                return
        etree = lxml_etree()
        namespace = tree.tag.partition("}")[0] + "}"  # type: ignore[attr-defined]
        default = etree.Element(
            f"{namespace}Default", Extension=extension, ContentType=content_type
        )
        # Defaults come before Overrides in every package Office writes, and a
        # strict reader of the schema's sequence expects that order.
        tree.insert(0, default)  # type: ignore[attr-defined]
        self.mark_dirty(types_part)

    def replace(self, name: str, data: bytes) -> None:
        self._raw[name] = data
        self._trees.pop(name, None)
        self._dirty.discard(name)
        self._dropped.discard(name)

    # -- output ----------------------------------------------------------------

    def to_bytes(self) -> bytes:
        etree = lxml_etree()
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            for info in self._infos:
                name = info.filename
                if name in self._dropped or info.is_dir():
                    continue
                if name in self._dirty:
                    payload = etree.tostring(
                        self._trees[name],
                        xml_declaration=True,
                        encoding="UTF-8",
                        standalone=True,
                    )
                else:
                    payload = self._raw[name]
                # Reuse the original ZipInfo so date, external attributes and
                # compression type survive; only the size changes.
                entry = zipfile.ZipInfo(name, date_time=info.date_time)
                entry.compress_type = info.compress_type
                entry.external_attr = info.external_attr
                entry.create_system = info.create_system
                archive.writestr(entry, payload)
        return buffer.getvalue()
