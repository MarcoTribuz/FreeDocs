"""Pictures inside Office documents: read by OCR, redacted in the pixels.

The case that motivated it: a Word report with a table pasted as a screenshot.
Every XML part was scrubbed, the picture was copied through as bytes, and stage 6
- which searches what a handler extracts - had nothing to search and called the
file clean. These tests build that document for each of the three formats and
read the *output pixels* back with OCR, because checking the extracted text of the
input proves nothing about what the picture in the output still says.
"""

from __future__ import annotations

import io
import posixpath
import re
import struct
import zipfile
from pathlib import Path

import pytest

pymupdf = pytest.importorskip("pymupdf")
pytest.importorskip("lxml")
PIL = pytest.importorskip("PIL", reason="Pillow builds the test pictures")

from PIL import Image  # noqa: E402

from freedocs.core.errors import InputTooLarge  # noqa: E402
from freedocs.formats.ooxml import images, media  # noqa: E402
from freedocs.formats.ooxml.docx import DocxHandler  # noqa: E402
from freedocs.formats.pdf import ocr_unavailable_reason  # noqa: E402

from .conftest import CANARIES, l1_scrubber  # noqa: E402

needs_ocr = pytest.mark.skipif(
    ocr_unavailable_reason() is not None, reason="Tesseract and its language data are needed"
)

IBAN = CANARIES["IBAN"]
AHV = CANARIES["CH_AHV"]


def table_screenshot(rows: list[tuple[str, str]]) -> bytes:
    """A PNG of a two-column table, drawn at screen resolution like a screenshot."""
    document = pymupdf.open()
    page = document.new_page(width=520, height=40 + 30 * len(rows))
    for index, (label, value) in enumerate(rows):
        page.insert_text((12, 30 + index * 30), label, fontsize=11)
        page.insert_text((150, 30 + index * 30), value, fontsize=11)
    return page.get_pixmap(dpi=96).tobytes("png")


SCREENSHOT_ROWS = [("Cliente", "riservato"), ("IBAN", IBAN), ("Numero AVS", AHV)]


def ocr_text(data: bytes) -> str:
    """What Tesseract reads in a picture, the way verification would read it."""
    from freedocs.formats.pdf import DEFAULT_OCR_LANGUAGE, _working_directory, tessdata_path

    image = pymupdf.open(stream=data)
    page = pymupdf.open("pdf", image.convert_to_pdf())[0]
    with _working_directory(tessdata_path()):
        textpage = page.get_textpage_ocr(
            flags=0, language=DEFAULT_OCR_LANGUAGE, dpi=192, full=True, tessdata="."
        )
    return page.get_text("text", textpage=textpage)


def media_in(data: bytes) -> dict[str, bytes]:
    archive = zipfile.ZipFile(io.BytesIO(data))
    return {name: archive.read(name) for name in archive.namelist() if "/media/" in name}


def dangling_relationships(data: bytes) -> list[str]:
    archive = zipfile.ZipFile(io.BytesIO(data))
    names = set(archive.namelist())
    out = []
    for rels in [name for name in names if name.endswith(".rels")]:
        base = posixpath.dirname(posixpath.dirname(rels))
        for element in re.findall(r"<Relationship\b[^>]*>", archive.read(rels).decode()):
            if 'TargetMode="External"' in element:
                continue
            target = re.search(r'Target="([^"]+)"', element)
            if target:
                resolved = posixpath.normpath(posixpath.join(base, target.group(1))).lstrip("/")
                if resolved not in names:
                    out.append(resolved)
    return out


def build_docx(path: Path, picture: bytes, *, text: str = "Allegato: tabella") -> Path:
    docx = pytest.importorskip("docx")
    document = docx.Document()
    document.add_paragraph(text)
    document.add_picture(io.BytesIO(picture))
    document.save(path)
    return path


# -- the three formats -------------------------------------------------------


@needs_ocr
def test_a_screenshot_in_word_is_redacted_in_its_pixels(tmp_path: Path):
    source = build_docx(tmp_path / "report.docx", table_screenshot(SCREENSHOT_ROWS))
    original = media_in(source.read_bytes())

    result = l1_scrubber().scrub_file(source)
    pictures = media_in(result.output)

    assert pictures.keys() == original.keys()
    (picture,) = pictures.values()
    read = ocr_text(picture)
    assert "0076 2011" not in read and "5678" not in read
    # The table is still there: what was not confidential is still readable.
    assert "Cliente" in read
    before = Image.open(io.BytesIO(next(iter(original.values()))))
    after = Image.open(io.BytesIO(picture))
    assert after.size == before.size and after.format == "PNG"
    assert not dangling_relationships(result.output)
    # Word's own reader still opens it and still finds one picture.
    docx = pytest.importorskip("docx")
    assert len(docx.Document(io.BytesIO(result.output)).inline_shapes) == 1


@needs_ocr
def test_the_value_in_the_picture_reaches_the_findings(tmp_path: Path):
    source = build_docx(tmp_path / "report.docx", table_screenshot(SCREENSHOT_ROWS))
    result = l1_scrubber().scrub_file(source)
    regions = {
        decision.finding.entity.name
        for decision in result.decisions
        if decision.finding.text.replace(" ", "") == IBAN.replace(" ", "")
    }
    assert "IBAN" in regions
    assert any("read by OCR" in warning for warning in result.warnings)


@needs_ocr
def test_a_screenshot_in_excel_is_redacted(tmp_path: Path):
    openpyxl = pytest.importorskip("openpyxl")
    from openpyxl.drawing.image import Image as SheetImage

    workbook = openpyxl.Workbook()
    workbook.active["A1"] = "Allegato"
    workbook.active.add_image(SheetImage(io.BytesIO(table_screenshot(SCREENSHOT_ROWS))), "B3")
    source = tmp_path / "sheet.xlsx"
    workbook.save(source)

    result = l1_scrubber().scrub_file(source)
    (picture,) = media_in(result.output).values()
    assert "0076 2011" not in ocr_text(picture)
    openpyxl.load_workbook(io.BytesIO(result.output))


@needs_ocr
def test_a_screenshot_in_powerpoint_is_redacted(tmp_path: Path):
    pptx = pytest.importorskip("pptx")
    from pptx.util import Inches

    presentation = pptx.Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    slide.shapes.add_picture(io.BytesIO(table_screenshot(SCREENSHOT_ROWS)), Inches(1), Inches(1))
    source = tmp_path / "deck.pptx"
    presentation.save(source)

    result = l1_scrubber().scrub_file(source)
    (picture,) = media_in(result.output).values()
    assert "0076 2011" not in ocr_text(picture)
    pptx.Presentation(io.BytesIO(result.output))


# -- what is left alone -------------------------------------------------------


def jpeg_with_exif(*, orientation: int = 1, size: tuple[int, int] = (120, 80)) -> bytes:
    picture = Image.new("RGB", size, "white")
    exif = Image.Exif()
    exif[0x0112] = orientation
    exif[0x013B] = "Camera Owner"  # Artist
    exif[0x010F] = "PhoneMaker"  # Make
    buffer = io.BytesIO()
    picture.save(buffer, "JPEG", exif=exif.tobytes())
    return buffer.getvalue()


def scan_data(jpeg: bytes) -> bytes:
    return jpeg[jpeg.index(b"\xff\xda") :]


def test_a_picture_with_nothing_in_it_keeps_its_pixels_and_loses_its_exif(tmp_path: Path):
    source = build_docx(tmp_path / "photo.docx", jpeg_with_exif(orientation=6))
    (before,) = media_in(source.read_bytes()).values()

    result = l1_scrubber().scrub_file(source)
    (after,) = media_in(result.output).values()

    # Not re-encoded: the entropy-coded scan is byte for byte the original.
    assert scan_data(after) == scan_data(before)
    exif = Image.open(io.BytesIO(after)).getexif()
    assert dict(exif) == {0x0112: 6}
    assert b"Camera Owner" not in after and b"PhoneMaker" not in after
    kinds = {item.kind for item in result.hidden_removed}
    assert "image-metadata" in kinds


def test_without_ocr_the_pictures_are_named_and_left_alone(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(media, "ocr_unavailable", lambda: "no Tesseract here")
    picture = table_screenshot(SCREENSHOT_ROWS)
    source = build_docx(tmp_path / "report.docx", picture)

    result = l1_scrubber().scrub_file(source)

    warning = next(w for w in result.warnings if "not available" in w)
    assert "word/media/" in warning and "not redacted" in warning
    # The picture is shipped as it came, which is exactly what the warning says.
    (after,) = media_in(result.output).values()
    assert after == picture
    assert IBAN not in warning


def test_a_drawing_format_is_named_as_unread(tmp_path: Path):
    source = build_docx(tmp_path / "report.docx", table_screenshot([("a", "b")]))
    archive = zipfile.ZipFile(source, "a")
    archive.writestr("word/media/image9.emf", b"\x01\x00\x00\x00" + b"\x00" * 80)
    archive.close()

    result = l1_scrubber().scrub_file(source)

    assert any("image9.emf" in w and "cannot read" in w for w in result.warnings)


def test_a_picture_larger_than_any_photograph_is_refused(tmp_path: Path, monkeypatch):
    from freedocs.core import limits

    monkeypatch.setattr(limits, "MAX_IMAGE_PIXELS", 100)
    source = build_docx(tmp_path / "report.docx", table_screenshot([("a", "b")]))
    with pytest.raises(InputTooLarge, match="megapixels"):
        l1_scrubber().scrub_file(source)


def test_a_tiff_becomes_a_png_and_the_package_follows_it(tmp_path: Path):
    buffer = io.BytesIO()
    Image.new("RGB", (60, 40), "white").save(
        buffer,
        "TIFF",
        tiffinfo={315: "Camera Owner"},  # Artist
    )
    source = build_docx(tmp_path / "report.docx", table_screenshot([("a", "b")]))
    # python-docx refuses TIFF on insert, so the picture is swapped in afterwards
    # under the name and relationship the PNG already has.
    data = source.read_bytes()
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as old, zipfile.ZipFile(out, "w") as new:
        for info in old.infolist():
            body = old.read(info.filename)
            name = info.filename
            if name == "word/media/image1.png":
                name, body = "word/media/image1.tiff", buffer.getvalue()
            elif name.endswith(".rels") or name == "[Content_Types].xml":
                body = body.replace(b"image1.png", b"image1.tiff")
                body = body.replace(
                    b'<Default Extension="png" ContentType="image/png"/>',
                    b'<Default Extension="tiff" ContentType="image/tiff"/>',
                )
            new.writestr(name, body)
    source.write_bytes(out.getvalue())

    result = l1_scrubber().scrub_file(source)

    assert list(media_in(result.output)) == ["word/media/image1.png"]
    assert b"Camera Owner" not in result.output
    assert not dangling_relationships(result.output)
    types = zipfile.ZipFile(io.BytesIO(result.output)).read("[Content_Types].xml")
    assert b'Extension="png"' in types


def test_the_report_names_pictures_by_part_and_never_by_content(tmp_path: Path):
    from freedocs.report import build_report

    source = build_docx(tmp_path / "photo.docx", jpeg_with_exif())
    result = l1_scrubber().scrub_file(source)
    report = str(build_report(result))
    assert "Camera Owner" not in report and "PhoneMaker" not in report


# -- orientation --------------------------------------------------------------


@pytest.mark.parametrize("orientation", range(1, 9))
def test_a_redrawn_picture_keeps_the_orientation_it_was_stored_in(orientation: int):
    """MuPDF opens a JPEG upright; the redrawn one must be stored as the original was.

    The shape in the document was sized for the picture as stored and turned by
    its tag, so a redrawn picture saved upright *and* tagged would be turned
    twice. A dark quadrant marks the stored top-left corner.
    """
    stored = Image.new("RGB", (160, 100), "white")
    stored.paste((0, 0, 0), (0, 0, 40, 30))
    exif = Image.Exif()
    exif[0x0112] = orientation
    buffer = io.BytesIO()
    stored.save(buffer, "JPEG", exif=exif.tobytes(), quality=95)
    data = buffer.getvalue()

    header = images.read_header(data, images.JPEG)
    assert header is not None and header.orientation == orientation
    fitz = pymupdf
    document = fitz.open("pdf", fitz.open(stream=data, filetype="jpeg").convert_to_pdf())
    picture = media._Picture(
        kind=images.JPEG, data=data, header=header, document=document, page=document[0]
    )
    redrawn = media.MediaText.__new__(media.MediaText)._render(fitz, picture)

    result = Image.open(io.BytesIO(redrawn))
    assert result.size == (160, 100)
    assert result.getexif().get(0x0112, 1) == orientation
    assert result.getpixel((5, 5))[0] < 60  # the dark corner is still top-left
    assert result.getpixel((150, 90))[0] > 200


# -- the byte-level stripping -------------------------------------------------


def test_png_text_chunks_go_and_colour_chunks_stay():
    buffer = io.BytesIO()
    from PIL import PngImagePlugin

    info = PngImagePlugin.PngInfo()
    info.add_text("Author", "Camera Owner")
    info.add_itxt("Comment", "Via Roma 1")
    Image.new("RGB", (20, 20), "white").save(buffer, "PNG", pnginfo=info, dpi=(96, 96))
    data = buffer.getvalue()

    stripped = images.strip_metadata(data, images.PNG)

    assert stripped is not None
    assert b"Camera Owner" not in stripped and b"Via Roma" not in stripped
    assert b"pHYs" in stripped
    assert Image.open(io.BytesIO(stripped)).size == (20, 20)


def test_a_picture_with_no_metadata_is_left_as_it_is():
    buffer = io.BytesIO()
    Image.new("RGB", (20, 20), "white").save(buffer, "PNG")
    assert images.strip_metadata(buffer.getvalue(), images.PNG) is None


def test_gif_comments_go_and_frames_stay():
    buffer = io.BytesIO()
    frames = [Image.new("RGB", (20, 20), colour) for colour in ("red", "blue")]
    frames[0].save(buffer, "GIF", save_all=True, append_images=frames[1:], comment=b"Camera Owner")
    data = buffer.getvalue()
    assert b"Camera Owner" in data

    stripped = images.strip_metadata(data, images.GIF)

    assert stripped is not None and b"Camera Owner" not in stripped
    assert Image.open(io.BytesIO(stripped)).n_frames == 2
    header = images.read_header(stripped, images.GIF)
    assert header is not None and header.animated


def test_the_orientation_segment_is_a_valid_exif_block():
    jpeg = jpeg_with_exif(orientation=8)
    stripped = images.strip_metadata(jpeg, images.JPEG)
    assert stripped is not None
    assert dict(Image.open(io.BytesIO(stripped)).getexif()) == {0x0112: 8}
    length = struct.unpack(">H", images.orientation_segment(8)[2:4])[0]
    assert length == len(images.orientation_segment(8)) - 2


def test_a_handler_reads_no_picture_smaller_than_a_character(tmp_path: Path, monkeypatch):
    calls = []
    monkeypatch.setattr(media.MediaText, "_open", lambda self, *a: calls.append(a) or None)
    buffer = io.BytesIO()
    Image.new("RGB", (8, 8), "white").save(buffer, "PNG")
    source = build_docx(tmp_path / "icon.docx", buffer.getvalue())
    handler = DocxHandler(source, source.read_bytes())
    handler.extract()
    assert calls == []


# -- alt text, charts, embedded objects ---------------------------------------


def _rewrite(path: Path, change) -> None:
    """Rewrite some parts of a package in place: ``change(name, body)`` -> body."""
    out = io.BytesIO()
    with zipfile.ZipFile(path) as old, zipfile.ZipFile(out, "w") as new:
        for info in old.infolist():
            new.writestr(info.filename, change(info.filename, old.read(info.filename)))
    path.write_bytes(out.getvalue())


def _parts(data: bytes) -> dict[str, bytes]:
    archive = zipfile.ZipFile(io.BytesIO(data))
    return {name: archive.read(name) for name in archive.namelist()}


def test_alt_text_on_a_word_picture_is_scrubbed(tmp_path: Path):
    source = build_docx(tmp_path / "photo.docx", jpeg_with_exif())
    _rewrite(
        source,
        lambda name, body: (
            body.replace(b'descr=""', f'descr="IBAN {IBAN}"'.encode())
            if name == "word/document.xml" and b'descr=""' in body
            else body.replace(b"<wp:docPr ", f'<wp:docPr descr="IBAN {IBAN}" '.encode())
            if name == "word/document.xml"
            else body
        ),
    )
    assert IBAN.encode() in source.read_bytes() or IBAN.encode() in b"".join(
        _parts(source.read_bytes()).values()
    )

    result = l1_scrubber().scrub_file(source)

    body = _parts(result.output)["word/document.xml"]
    assert IBAN.encode() not in body
    assert b"[IBAN_1]" in body


def test_a_text_box_and_alt_text_on_an_excel_sheet_are_scrubbed(tmp_path: Path):
    openpyxl = pytest.importorskip("openpyxl")
    from openpyxl.drawing.image import Image as SheetImage

    workbook = openpyxl.Workbook()
    workbook.active.add_image(SheetImage(io.BytesIO(jpeg_with_exif())), "B3")
    source = tmp_path / "sheet.xlsx"
    workbook.save(source)
    _rewrite(
        source,
        lambda name, body: (
            body.replace(b'descr="Picture"', f'descr="Numero AVS {AHV}"'.encode())
            if name.startswith("xl/drawings/drawing")
            else body
        ),
    )
    assert any(AHV.encode() in body for body in _parts(source.read_bytes()).values())

    result = l1_scrubber().scrub_file(source)

    assert not any(AHV.encode() in body for body in _parts(result.output).values())


def _chart_part(value: str) -> bytes:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" '
        'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart>'
        f"<c:title><c:tx><c:rich><a:p><a:r><a:t>Conto {value}</a:t></a:r></a:p>"
        "</c:rich></c:tx></c:title><c:plotArea><c:barChart><c:ser><c:cat><c:strRef>"
        f'<c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>{value}</c:v></c:pt>'
        "</c:strCache></c:strRef></c:cat></c:ser></c:barChart></c:plotArea>"
        "</c:chart></c:chartSpace>"
    ).encode()


def test_a_word_chart_and_the_workbook_behind_it_are_scrubbed(tmp_path: Path):
    openpyxl = pytest.importorskip("openpyxl")
    workbook = openpyxl.Workbook()
    workbook.active["A1"] = f"IBAN {IBAN}"
    embedded = io.BytesIO()
    workbook.save(embedded)

    source = build_docx(tmp_path / "chart.docx", table_screenshot([("a", "b")]))
    with zipfile.ZipFile(source, "a") as archive:
        archive.writestr("word/charts/chart1.xml", _chart_part(IBAN))
        archive.writestr("word/embeddings/Microsoft_Excel_Worksheet.xlsx", embedded.getvalue())

    result = l1_scrubber().scrub_file(source)

    parts = _parts(result.output)
    assert IBAN.encode() not in parts["word/charts/chart1.xml"]
    inner = _parts(parts["word/embeddings/Microsoft_Excel_Worksheet.xlsx"])
    assert not any(IBAN.encode() in body for body in inner.values())


def _number_cache_chart(values: list[str]) -> bytes:
    points = "".join(
        f'<c:pt idx="{index}"><c:v>{value}</c:v></c:pt>' for index, value in enumerate(values)
    )
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart">'
        "<c:chart><c:plotArea><c:barChart><c:ser><c:val><c:numRef><c:numCache>"
        f'<c:ptCount val="{len(values)}"/>{points}'
        "</c:numCache></c:numRef></c:val></c:ser></c:barChart></c:plotArea>"
        "</c:chart></c:chartSpace>"
    ).encode()


def _cached_numbers(chart: bytes) -> list[str]:
    return re.findall(r"<c:v>([^<]*)</c:v>", chart.decode())


#: Seventeen digits after the point: what a chart of percentages caches.
PLOTTED = "0.47058823529411764"
#: A whole number of identifier length, removed because a person named it.
WHOLE = "4111111111111111"


def test_a_plotted_decimal_is_not_read_as_an_identifier(tmp_path: Path):
    source = build_docx(tmp_path / "chart.docx", table_screenshot([("a", "b")]))
    with zipfile.ZipFile(source, "a") as archive:
        archive.writestr("word/charts/chart1.xml", _number_cache_chart([PLOTTED, "12", WHOLE]))

    text = DocxHandler(source, source.read_bytes()).extract().text

    assert PLOTTED not in text
    assert "12" not in text.split()
    assert WHOLE in text


def test_a_removed_chart_number_becomes_a_number_not_a_placeholder(tmp_path: Path):
    from freedocs.core.findings import EntityType
    from freedocs.core.overrides import Override, RemovedValue

    source = build_docx(tmp_path / "chart.docx", table_screenshot([("a", "b")]))
    with zipfile.ZipFile(source, "a") as archive:
        archive.writestr("word/charts/chart1.xml", _number_cache_chart([PLOTTED, WHOLE]))
    override = Override(remove=(RemovedValue(WHOLE, EntityType.OTHER),))

    result = l1_scrubber(overrides=override).scrub_file(source)

    # Word refuses the whole file over one placeholder in a c:numCache, so each
    # cached value must still parse as a number.
    cached = _cached_numbers(_parts(result.output)["word/charts/chart1.xml"])
    assert cached == [PLOTTED, "0"]
    assert all(float(value) is not None for value in cached)
    warning = next(w for w in result.warnings if "chart value" in w)
    assert WHOLE not in warning


def test_an_ole_object_is_named_as_unread(tmp_path: Path):
    source = build_docx(tmp_path / "ole.docx", table_screenshot([("a", "b")]))
    with zipfile.ZipFile(source, "a") as archive:
        archive.writestr("word/embeddings/oleObject1.bin", b"\xd0\xcf\x11\xe0" + b"\x00" * 60)

    result = l1_scrubber().scrub_file(source)

    warning = next(w for w in result.warnings if "oleObject1.bin" in w)
    assert "NOT redacted" in warning


# -- restore ------------------------------------------------------------------


@needs_ocr
def test_a_redacted_picture_comes_back_from_the_key_file(tmp_path: Path):
    from freedocs.core.mapping import key_map_from
    from freedocs.restore import Restorer

    source = build_docx(tmp_path / "report.docx", table_screenshot(SCREENSHOT_ROWS))
    result = l1_scrubber().scrub_file(source)
    key_map = key_map_from(result, placeholder_language="en")
    assert len(key_map.pictures) == 1 and "[IBAN_1]" in key_map.pictures[0].placeholders
    returned = tmp_path / "returned.docx"
    returned.write_bytes(result.output)

    restored = Restorer(key_map=key_map).restore(returned)

    assert restored.ok, [problem.describe() for problem in restored.problems]
    assert restored.pictures_restored == 1
    (picture,) = media_in(restored.output).values()
    assert "0076 2011" in ocr_text(picture)


@needs_ocr
def test_a_picture_the_model_changed_is_reported_not_guessed(tmp_path: Path):
    from freedocs.core.mapping import key_map_from
    from freedocs.restore import Restorer

    source = build_docx(tmp_path / "report.docx", table_screenshot(SCREENSHOT_ROWS))
    result = l1_scrubber().scrub_file(source)
    key_map = key_map_from(result, placeholder_language="en")
    returned = tmp_path / "returned.docx"
    returned.write_bytes(result.output)
    # Re-encoded on the way back, as a model that rebuilt the file would.
    _rewrite(
        returned,
        lambda name, body: _reencoded(body) if name.startswith("word/media/") else body,
    )

    restored = Restorer(key_map=key_map).restore(returned)

    assert not restored.ok
    assert {problem.kind for problem in restored.problems} == {"picture-changed"}
    assert restored.pictures_restored == 0


def _reencoded(png: bytes) -> bytes:
    buffer = io.BytesIO()
    Image.open(io.BytesIO(png)).save(buffer, "PNG", optimize=True)
    return buffer.getvalue()


def test_pictures_survive_a_key_file_round_trip(tmp_path: Path):
    pytest.importorskip("cryptography")
    from freedocs.core.mapping import KeyMap, read_key_map, write_key_map
    from freedocs.core.pictures import PicturePatch, RedactedPicture

    picture = RedactedPicture(
        part="word/media/image1.png",
        sha256="ab" * 32,
        placeholders=("[IBAN_1]",),
        patches=(PicturePatch(box=(1, 2, 30, 14), png=b"\x89PNG fake"),),
    )
    key_map = KeyMap(
        document="report.docx",
        format_name="docx",
        output_sha256="cd" * 32,
        placeholder_language="en",
        entries=(),
        pictures=(picture,),
    )
    path = tmp_path / "report.docx.fdmap"
    write_key_map(path, key_map, "a passphrase long enough")

    assert read_key_map(path, "a passphrase long enough").pictures == (picture,)


def test_a_key_file_without_pictures_is_written_as_before(tmp_path: Path):
    """A text-only key file carries no ``pictures`` field at all."""
    pytest.importorskip("cryptography")
    from freedocs.core.mapping import KeyMap, read_key_map, write_key_map

    key_map = KeyMap(
        document="a.txt",
        format_name="plaintext",
        output_sha256="00" * 32,
        placeholder_language="en",
        entries=(),
    )
    path = tmp_path / "a.txt.fdmap"
    write_key_map(path, key_map, "a passphrase long enough")
    assert read_key_map(path, "a passphrase long enough").pictures == ()
