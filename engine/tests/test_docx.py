"""Word documents: does the text leave, and does the document survive?

Two failure modes matter equally here and pull in opposite directions. A scrubber
that misses the deleted paragraph still in ``word/document.xml`` is unsafe. A
scrubber that returns a file Word opens with the formatting gone is useless, and
that is the one every competing tool trips over, because rebuilding a paragraph
is so much easier than editing the runs inside it.

So the leak checks look inside every zip part, and the fidelity checks assert the
XML tree comes back the same shape it went in.
"""

from __future__ import annotations

from pathlib import Path

import pytest

pytest.importorskip("lxml", reason="lxml is required for Office formats")

from lxml import etree

from freedocs.core.findings import EntityType, Span
from freedocs.core.overrides import Override, RemovedValue
from freedocs.core.stream import Edit
from freedocs.formats.ooxml import docprops
from freedocs.formats.ooxml.common import AttributeLocator, valid_link_target
from freedocs.formats.ooxml.docx import DOCUMENT, DocxHandler
from freedocs.formats.router import handler_for
from freedocs.verify import LeakDetected

from .conftest import CANARIES, l1_scrubber
from .docx_builder import (
    DocxSpec,
    all_part_text,
    build_docx,
    part_names,
    part_text,
    write_docx,
)

#: A name deliberately split across three runs, the case that breaks naive tools.
SPLIT_NAME_PARAGRAPH = ["Cliente: ", "Mario", " Rossi"]

BASE_PARAGRAPHS = [
    ["Scheda cliente - RISERVATA"],
    SPLIT_NAME_PARAGRAPH,
    [f"Codice fiscale: {CANARIES['IT_CODICE_FISCALE']}"],
    [f"IBAN: {CANARIES['IBAN']}"],
    ["Note: contratto annuale, rinnovo automatico"],
]

#: Ignored when comparing structure: these are added on purpose when a
#: replacement gains surrounding whitespace.
IGNORED_ATTRIBUTES = frozenset({"{http://www.w3.org/XML/1998/namespace}space"})


def make(path: Path, **overrides) -> Path:
    spec = DocxSpec(paragraphs=overrides.pop("paragraphs", list(BASE_PARAGRAPHS)), **overrides)
    return write_docx(path, spec)


def structure(data: bytes, part: str) -> list[tuple[int, str, tuple[tuple[str, str], ...]]]:
    """The shape of a part: depth, tag and attributes, in document order.

    Text is deliberately excluded — that is what a scrub is supposed to change.
    Everything else must come back untouched.
    """
    root = etree.fromstring(part_text(data, part).encode("utf-8"))
    out = []

    def walk(element, depth: int) -> None:
        attributes = tuple(
            sorted(
                (key, value)
                for key, value in element.attrib.items()
                if key not in IGNORED_ATTRIBUTES
            )
        )
        out.append((depth, element.tag, attributes))
        for child in element:
            walk(child, depth + 1)

    walk(root, 0)
    return out


def texts(data: bytes, part: str = DOCUMENT) -> str:
    """Concatenated ``w:t`` content of a part."""
    root = etree.fromstring(part_text(data, part).encode("utf-8"))
    tag = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t"
    return "".join(element.text or "" for element in root.iter(tag))


def survives_anywhere(data: bytes, value: str) -> bool:
    """Search inside the parts, not the container: the zip is compressed."""
    return value in all_part_text(data)


# -- routing ------------------------------------------------------------------


def test_router_picks_the_docx_handler(tmp_path: Path):
    assert isinstance(handler_for(make(tmp_path / "scheda.docx")), DocxHandler)


def test_a_zip_that_is_not_a_word_file_is_not_claimed(tmp_path: Path):
    path = tmp_path / "archivio.docx"
    path.write_bytes(b"PK\x03\x04" + b"\x00" * 64)
    with pytest.raises(Exception):  # noqa: B017 - any failure beats silent success
        handler_for(path)


# -- extraction ---------------------------------------------------------------


def test_a_name_split_across_runs_reads_as_one_string(tmp_path: Path):
    """The whole reason the anchor design exists."""
    stream = handler_for(make(tmp_path / "s.docx")).extract()
    assert "Cliente: Mario Rossi" in stream.text


def test_every_anchor_maps_back_to_its_element(tmp_path: Path):
    stream = handler_for(make(tmp_path / "s.docx")).extract()
    for anchor in stream.anchors:
        assert stream.text[anchor.start : anchor.end] == (
            anchor.locator.text
            if not isinstance(anchor.locator, AttributeLocator)
            else anchor.locator.element.get(anchor.locator.name)
        )


def test_header_and_footer_text_is_extracted(tmp_path: Path):
    """Where the client name sits on every page, and where tools forget to look."""
    path = make(tmp_path / "s.docx", header="Fiordaliso Consulting SA", footer="Pagina 1")
    stream = handler_for(path).extract()
    assert "Fiordaliso Consulting SA" in stream.text
    assert "Pagina 1" in stream.text


def test_table_cells_are_separated(tmp_path: Path):
    """Without a boundary, two cells fuse and produce phantom matches."""
    path = make(tmp_path / "s.docx", table_cell="prima cella")
    stream = handler_for(path).extract()
    assert "prima cella" in stream.text
    assert "prima cellaseconda" not in stream.text


def test_text_box_content_is_extracted_exactly_once(tmp_path: Path):
    """A text box nests a paragraph inside a run; a naive walk visits it twice."""
    path = make(tmp_path / "s.docx", textbox="Nota interna riservata")
    stream = handler_for(path).extract()
    assert stream.text.count("Nota interna riservata") == 1


def test_external_hyperlink_targets_are_extracted(tmp_path: Path):
    """The address lives in the rels part, not in the body anyone can read."""
    path = make(
        tmp_path / "s.docx", hyperlink=("scrivi al referente", f"mailto:{CANARIES['EMAIL']}")
    )
    stream = handler_for(path).extract()
    assert f"mailto:{CANARIES['EMAIL']}" in stream.text


def test_internal_relationships_are_not_extracted(tmp_path: Path):
    """They point at other parts of the same file and hold no addresses."""
    stream = handler_for(make(tmp_path / "s.docx")).extract()
    assert "settings.xml" not in stream.text


# -- fidelity -----------------------------------------------------------------


def test_an_unedited_write_back_leaves_every_part_byte_identical(tmp_path: Path):
    """Nothing dirty means nothing re-serialised. The baseline for every format."""
    path = make(tmp_path / "s.docx", header="Intestazione", footer="Piede")
    source = path.read_bytes()
    output = handler_for(path).write_back([])
    for name in part_names(source):
        assert part_text(output, name) == part_text(source, name), name


def test_editing_preserves_the_xml_structure(tmp_path: Path):
    """The formatting regression competing tools ship: runs merged or rebuilt."""
    path = make(tmp_path / "s.docx", table_cell="AVS: 756.1234.5678.97")
    source = path.read_bytes()
    handler = handler_for(path)
    stream = handler.extract()
    start = stream.text.index("Mario Rossi")
    output = handler.write_back(
        stream.plan_edits([Edit(Span(start, start + len("Mario Rossi")), "[PERSONA_1]")])
    )
    assert structure(output, DOCUMENT) == structure(source, DOCUMENT)


def test_the_three_runs_of_a_split_name_all_survive(tmp_path: Path):
    """The replacement goes in the first run; the others only lose characters."""
    path = make(tmp_path / "s.docx")
    handler = handler_for(path)
    stream = handler.extract()
    start = stream.text.index("Mario Rossi")
    output = handler.write_back(
        stream.plan_edits([Edit(Span(start, start + len("Mario Rossi")), "[PERSONA_1]")])
    )
    assert texts(output).count("Cliente: ") == 1
    assert "[PERSONA_1]" in texts(output)
    assert "Mario" not in texts(output)


def test_run_properties_are_not_disturbed(tmp_path: Path):
    """Bold stays bold: the run keeps its own rPr because it is never replaced."""
    from .docx_builder import runs_xml

    assert "<w:b/>" in runs_xml(["grassetto", " normale"], bold_first=True)

    path = make(tmp_path / "s.docx")
    source = path.read_bytes()
    handler = handler_for(path)
    stream = handler.extract()
    start = stream.text.index(CANARIES["IBAN"])
    output = handler.write_back(
        stream.plan_edits([Edit(Span(start, start + len(CANARIES["IBAN"])), "[IBAN_1]")])
    )
    assert structure(output, DOCUMENT) == structure(source, DOCUMENT)


def test_leading_space_survives_a_replacement(tmp_path: Path):
    """Without xml:space="preserve" Word eats it and the words fuse."""
    path = make(tmp_path / "s.docx", paragraphs=[["Saldo: ", "1000", " EUR"]])
    handler = handler_for(path)
    stream = handler.extract()
    start = stream.text.index("1000")
    output = handler.write_back(stream.plan_edits([Edit(Span(start, start + 4), "[IMPORTO]")]))
    assert "Saldo: [IMPORTO] EUR" in texts(output)


def test_the_output_is_still_a_readable_container(tmp_path: Path):
    path = make(tmp_path / "s.docx", header="Intestazione")
    output = l1_scrubber().scrub_file(path).output
    names = part_names(output)
    assert "[Content_Types].xml" in names
    assert DOCUMENT in names
    for name in names:
        if name.endswith((".xml", ".rels")):
            etree.fromstring(part_text(output, name).encode("utf-8"))


# -- leaks --------------------------------------------------------------------


@pytest.mark.leak
@pytest.mark.parametrize(
    "value",
    [
        CANARIES["IT_CODICE_FISCALE"],
        CANARIES["IBAN"],
        CANARIES["CH_AHV"],
        CANARIES["EMAIL"],
    ],
)
def test_no_canary_survives_in_any_part(tmp_path: Path, value: str):
    path = make(
        tmp_path / "s.docx",
        paragraphs=[
            *BASE_PARAGRAPHS,
            [f"AVS: {CANARIES['CH_AHV']}"],
            [f"Contatto: {CANARIES['EMAIL']}"],
        ],
    )
    result = l1_scrubber().scrub_file(path)
    assert not survives_anywhere(result.output, value)


@pytest.mark.leak
def test_a_canary_in_the_header_does_not_survive(tmp_path: Path):
    path = make(tmp_path / "s.docx", header=f"IBAN {CANARIES['IBAN']}")
    result = l1_scrubber().scrub_file(path)
    assert not survives_anywhere(result.output, CANARIES["IBAN"])


@pytest.mark.leak
def test_a_canary_in_a_hyperlink_target_does_not_survive(tmp_path: Path):
    """Redacting the visible link text would leave the address in the rels part."""
    path = make(tmp_path / "s.docx", hyperlink=("scrivi", f"mailto:{CANARIES['EMAIL']}"))
    result = l1_scrubber().scrub_file(path)
    assert not survives_anywhere(result.output, CANARIES["EMAIL"])
    # Percent-encoded: a bracket is not legal in a URI, and Word refuses the file.
    assert "mailto:%5BEMAIL_1%5D" in part_text(result.output, "word/_rels/document.xml.rels")


def _targets(data: bytes) -> list[str]:
    root = etree.fromstring(part_text(data, "word/_rels/document.xml.rels").encode("utf-8"))
    return [rel.get("Target") for rel in root if rel.get("TargetMode") == "External"]


#: RFC 3986's characters as written. Anything else and Word reports the file as
#: holding unreadable content - verbatim what a real document did.
_URI_SAFE = set(
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~:/?#@!$&'()*+,;=%"
)


@pytest.mark.parametrize(
    ("target", "value", "entity"),
    [
        (f"mailto:{CANARIES['EMAIL']}", None, None),
        ("https://prod.nordwind-consulting.ch/wiki/page", "nordwind", EntityType.ORGANISATION),
    ],
)
def test_a_redacted_link_target_is_still_a_valid_uri(tmp_path: Path, target, value, entity):
    """``[ORGANISATION_1]`` in a link made Word ask to repair the document."""
    path = make(tmp_path / "s.docx", hyperlink=("vedi", target))
    overrides = Override(remove=(RemovedValue(value, entity),)) if value else Override()
    result = l1_scrubber(overrides=overrides).scrub_file(path)
    assert result.verify.ok, result.verify.summary()
    for written in _targets(result.output):
        assert set(written) <= _URI_SAFE, written
        assert "[" not in written


def test_a_redacted_web_link_points_nowhere(tmp_path: Path):
    path = make(tmp_path / "s.docx", hyperlink=("vedi", "https://prod.nordwind-consulting.ch/x"))
    overrides = Override(remove=(RemovedValue("nordwind", EntityType.ORGANISATION),))
    [target] = _targets(l1_scrubber(overrides=overrides).scrub_file(path).output)
    assert target.startswith("https://redacted.invalid/")


def test_a_valid_target_is_returned_untouched():
    """The sanitiser runs only on an edited target, and leaves a valid one alone."""
    assert valid_link_target("https://example.org/a?b=c#d") == "https://example.org/a?b=c#d"
    assert valid_link_target("mailto:[EMAIL_1]") == "mailto:%5BEMAIL_1%5D"


def test_a_rewritten_target_keeps_the_placeholders_and_nothing_else():
    """Encoding the whole address hid a missed value from stage 6 (``Gen%C3%A8ve``)."""
    rewritten = valid_link_target("https://prod.[ORGANISATION_1]-ge.ch/Genève/Mario Rossi")
    assert rewritten == "https://redacted.invalid/%5BORGANISATION_1%5D"
    assert valid_link_target("mailto:a b [EMAIL_1]") == "mailto:%5BEMAIL_1%5D"


@pytest.mark.leak
def test_a_canary_in_a_text_box_does_not_survive(tmp_path: Path):
    path = make(tmp_path / "s.docx", textbox=f"UID {CANARIES['CH_UID']}")
    result = l1_scrubber().scrub_file(path)
    assert not survives_anywhere(result.output, CANARIES["CH_UID"])


@pytest.mark.leak
def test_verification_passes(tmp_path: Path):
    result = l1_scrubber().scrub_file(make(tmp_path / "s.docx"))
    assert result.verify.ok, result.verify.summary()
    assert result.verify.checked_values >= 2


# -- hidden content -----------------------------------------------------------


@pytest.fixture
def loaded(tmp_path: Path) -> Path:
    return make(
        tmp_path / "carico.docx",
        deleted="Il precedente referente era Anna Bianchi",
        inserted="Nuovo referente confermato",
        comment="verificare con il titolare",
        header="Fiordaliso Consulting SA",
        footer="Pagina 1",
    )


def test_hidden_content_is_inventoried(loaded: Path):
    kinds = {item.kind for item in l1_scrubber().scrub_file(loaded).hidden_removed}
    assert {
        "comments",
        "commenter-directory",
        "metadata",
        "extended-metadata",
        "tracked-deletions",
        "tracked-insertions",
        "comment-anchors",
        "revision-save-ids",
        "revision-save-id-table",
    } <= kinds


@pytest.mark.leak
def test_tracked_deleted_text_does_not_survive(loaded: Path):
    """It was removed from view but left in the file, verbatim, with the author."""
    output = l1_scrubber().scrub_file(loaded).output
    assert not survives_anywhere(output, "Il precedente referente era Anna Bianchi")
    assert not survives_anywhere(output, "delText")


def test_a_tracked_insertion_keeps_its_text_and_loses_its_author(loaded: Path):
    """Insertions are visible content; only the markup around them identifies."""
    output = l1_scrubber().scrub_file(loaded).output
    assert "Nuovo referente confermato" in texts(output)
    assert not survives_anywhere(output, "w:ins")


@pytest.mark.leak
def test_comment_parts_and_their_authors_do_not_survive(loaded: Path):
    output = l1_scrubber().scrub_file(loaded).output
    assert "word/comments.xml" not in part_names(output)
    assert "word/people.xml" not in part_names(output)
    assert not survives_anywhere(output, "verificare con il titolare")
    assert not survives_anywhere(output, "a.bianchi@example.com")


@pytest.mark.leak
def test_metadata_values_do_not_survive(loaded: Path):
    output = l1_scrubber().scrub_file(loaded).output
    for value in ("Marco Tribuzio", "Giuseppe Conti", "mtribuzio", "Riservato.dotx"):
        assert not survives_anywhere(output, value), value


def test_a_blanked_property_is_removed_not_left_empty(loaded: Path):
    """``<TotalTime/>`` is an empty ``xsd:int``, which Word reports as unreadable.

    Found on a real document: every part well-formed, and Word still offered to
    repair the file until the metadata step was bisected out.
    """
    import io
    import zipfile

    output = l1_scrubber().scrub_file(loaded).output
    with zipfile.ZipFile(io.BytesIO(output)) as archive:
        app = archive.read("docProps/app.xml").decode()
        core = archive.read("docProps/core.xml").decode()
    assert "TotalTime" not in app
    assert "creator" not in core and "lastModifiedBy" not in core


@pytest.fixture
def linked(tmp_path: Path) -> Path:
    """A link in the body, and Word's second copy of it in ``docProps/app.xml``.

    The cache also holds an address the body no longer carries - a link deleted
    after the cache was written - which no detector reading the document can
    see, so only dropping the cache whole removes it.
    """
    return make(
        tmp_path / "linked.docx",
        hyperlink=("scrivi al referente", f"mailto:{CANARIES['EMAIL']}"),
        hlinks=(
            f"mailto:{CANARIES['EMAIL']}",
            "http://intranet.rossi-consulting.invalid/clienti/bianchi",
        ),
        hyperlink_base="\\\\fileserver\\rossi-consulting\\",
    )


@pytest.mark.leak
def test_the_hyperlink_cache_does_not_survive(linked: Path):
    """Found on a real document: every URL removed from the body was still here.

    Stage 6 does not read ``docProps/``, so this was invisible to verification
    and the scrub reported success.
    """
    output = l1_scrubber().scrub_file(linked).output
    assert not survives_anywhere(output, CANARIES["EMAIL"])
    assert not survives_anywhere(output, "rossi-consulting")
    assert not survives_anywhere(output, "HLinks")


def test_the_hyperlink_cache_is_inventoried_without_its_addresses(linked: Path):
    removed = l1_scrubber().scrub_file(linked).hidden_removed
    details = {item.kind: item.detail for item in removed}
    assert details["hyperlink-cache"] == "2 cached hyperlink address(es)"
    assert "hyperlink base" in details["extended-metadata"]


def test_revision_save_ids_are_stripped(loaded: Path):
    """They fingerprint the editing session and link documents to one author."""
    output = l1_scrubber().scrub_file(loaded).output
    assert "rsidR" not in part_text(output, DOCUMENT)
    assert "w:rsids" not in part_text(output, "word/settings.xml")


def test_a_document_with_nothing_hidden_reports_nothing_removed(tmp_path: Path):
    """The inventory must not invent findings for a clean file."""
    path = make(
        tmp_path / "pulito.docx",
        paragraphs=[["Verbale di riunione"], ["Preventivo approvato."]],
        creator="",
        last_modified_by="",
        title="",
        subject="",
        keywords="",
        company="",
        manager="",
        template="",
        revision="",
        total_time="",
        rsid=None,
        rsid_table=False,
    )
    assert l1_scrubber().scrub_file(path).hidden_removed == []


# -- a hyperlink is a text boundary -------------------------------------------


def test_a_run_after_a_hyperlink_does_not_fuse_with_the_link_text():
    """Word writes no structural element between a link and the words after it.

    So the flat stream read `Malakoff Humanisconsulte` on a real document - the
    company name complete, with the next word glued to it. Nothing about that is
    visible in Word, and it is not a cosmetic problem: `propagate.py` matches on
    `(?<!\\w)`/`(?!\\w)`, so the second sighting of a name that ends fused is
    invisible to propagation while stage 6, which counts substrings, finds it in
    the output and calls it a leak. The company name stays in the document.

    A space rather than a newline: a link sits inside a sentence, and a line
    break there would stop `detect/addresses.py` assembling an address written
    around one.
    """
    spec = DocxSpec(
        paragraphs=[["Fonte:"]],
        hyperlink=("Malakoff Humanis", "https://example.invalid/etude"),
        hyperlink_tail="consulte en janvier 2025",
    )
    handler = DocxHandler(Path("link.docx"), build_docx(spec))
    text = handler.extract().text
    assert "Malakoff Humanisconsulte" not in text
    assert "Malakoff Humanis consulte" in text


def test_a_run_before_a_hyperlink_does_not_fuse_either():
    spec = DocxSpec(
        paragraphs=[],
        hyperlink=("Malakoff Humanis", "https://example.invalid/etude"),
    )
    spec.paragraphs = []
    handler = DocxHandler(Path("link.docx"), build_docx(spec))
    text = handler.extract().text
    assert "Malakoff Humanis" in text


def test_the_boundary_does_not_break_a_name_split_across_runs():
    """The filler is only at the link boundary, never between ordinary runs.

    Word routinely splits `Mario Rossi` across three runs after a spell-check,
    and joining those is the reason `core/stream.py` exists. A boundary emitted
    between every run would undo it.
    """
    spec = DocxSpec(paragraphs=[["Mario", " ", "Rossi"]])
    handler = DocxHandler(Path("split.docx"), build_docx(spec))
    assert "Mario Rossi" in handler.extract().text


def test_an_edit_still_lands_when_it_touches_the_link_text():
    """Filler has no source location: an edit covering only filler raises.

    The link text is a real anchor either side of the new boundary, so a finding
    inside it still writes back.
    """
    spec = DocxSpec(
        paragraphs=[["Fonte:"]],
        hyperlink=("Malakoff Humanis", "https://example.invalid/etude"),
        hyperlink_tail="consulte en janvier 2025",
    )
    handler = DocxHandler(Path("link.docx"), build_docx(spec))
    stream = handler.extract()
    start = stream.text.index("Malakoff Humanis")
    output = handler.write_back(
        stream.plan_edits([Edit(span=Span(start, start + 16), replacement="[ORGANISATION_1]")])
    )
    body = part_text(output, "word/document.xml")
    assert "[ORGANISATION_1]" in body
    assert "Malakoff" not in body


# -- verification reads docProps ------------------------------------------------


@pytest.mark.leak
def test_verification_sees_a_value_left_in_docprops(linked: Path, monkeypatch):
    """The HLinks bug, re-created: the cache survives and stage 6 must say so.

    Before verification read ``docProps/``, this scrub reported success with
    the address still in ``app.xml``.
    """
    monkeypatch.setattr(docprops, "drop_hyperlink_cache", lambda package: [])
    with pytest.raises(LeakDetected):
        l1_scrubber().scrub_file(linked)


def test_the_program_that_wrote_the_file_is_not_a_leak(tmp_path: Path):
    """``Microsoft Office Word`` names the producer, not anybody in the document."""
    path = make(
        tmp_path / "ms.docx",
        paragraphs=["Contratto con Microsoft per la fornitura."],
        application="Microsoft Office Word",
    )
    override = Override(remove=(RemovedValue("Microsoft", EntityType.ORGANISATION),))
    result = l1_scrubber(overrides=override).scrub_file(path)
    assert result.verify.ok, result.verify.summary()


@pytest.mark.leak
def test_the_title_cached_in_titles_of_parts_does_not_survive(tmp_path: Path):
    """``dc:title`` was blanked and Word's second copy of it was not."""
    path = make(tmp_path / "titled.docx", titles_of_parts=("Scheda cliente Bianchi Rossi",))
    result = l1_scrubber().scrub_file(path)
    assert result.verify.ok, result.verify.summary()
    assert not survives_anywhere(result.output, "Bianchi Rossi")
    kinds = {item.kind: item.detail for item in result.hidden_removed}
    assert kinds["titles-of-parts"].startswith("1 cached title")
    assert "slide" not in kinds["titles-of-parts"]  # a Word report names no slides
