"""`render_page`: a PDF page as a picture, and where each finding sits on it.

The window draws the page and outlines each finding over it. It must not work
out the geometry itself, so these tests pin that the rectangles are the ones
the scrub redacts - the outline is where the value is - and that the request
refuses what it cannot answer honestly rather than approximating.
"""

from __future__ import annotations

import base64
import io
from pathlib import Path

import pytest

pymupdf = pytest.importorskip("pymupdf")

from freedocs.rpc import Session  # noqa: E402

from .conftest import CANARIES  # noqa: E402
from .test_pdf import make_pdf  # noqa: E402
from .test_rpc import error_of, result_of  # noqa: E402

PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


@pytest.fixture
def session() -> Session:
    return Session(out=io.StringIO())


@pytest.fixture
def pdf(tmp_path: Path) -> Path:
    return make_pdf(
        tmp_path / "contratto.pdf",
        ["Contratto di servizio", f"IBAN: {CANARIES['IBAN']}", "Fine del documento"],
        pages=2,
    )


def _iban(session: Session, path: Path) -> dict:
    inspection = result_of(session, "inspect", path=str(path), detectors="l1")
    return next(
        f for f in inspection["findings"] if f["entity"] == "IBAN" and f["part"] == "page:1"
    )


def test_the_page_is_a_png_of_the_page_size(session: Session, pdf: Path):
    page = result_of(session, "render_page", path=str(pdf), page=1, detectors="l1")
    assert base64.b64decode(page["png"]).startswith(PNG_MAGIC)
    assert page["pages"] == 2
    # pymupdf's default page is A4 portrait, in points.
    assert page["width"] == pytest.approx(595, abs=1)
    assert page["height"] == pytest.approx(842, abs=1)


def test_a_finding_is_outlined_where_its_characters_are(session: Session, pdf: Path):
    finding = _iban(session, pdf)
    page = result_of(
        session,
        "render_page",
        path=str(pdf),
        page=1,
        detectors="l1",
        spans=[[finding["start"], finding["end"]]],
    )
    [[rect]] = page["rects"]
    x0, y0, x1, y1 = rect
    # Second line, inserted at baseline y=100 from x=60: the box holds it.
    assert 60 < x0 < x1 < 595
    assert y0 < 100 <= y1 + 3
    # And it is the IBAN's text under that box, read back from the page.
    words = pymupdf.open(pdf)[0].get_text("text", clip=pymupdf.Rect(rect))
    assert CANARIES["IBAN"].replace(" ", "")[:8] in words.replace(" ", "")


def test_a_span_on_another_page_has_no_rectangle_here(session: Session, pdf: Path):
    finding = _iban(session, pdf)
    page = result_of(
        session,
        "render_page",
        path=str(pdf),
        page=2,
        detectors="l1",
        spans=[[finding["start"], finding["end"]]],
    )
    assert page["rects"] == [[]]


def test_a_page_outside_the_document_is_refused(session: Session, pdf: Path):
    assert "outside" in error_of(session, "render_page", path=str(pdf), page=3)["message"]


def test_a_format_without_pages_is_refused(session: Session, tmp_path: Path):
    text = tmp_path / "nota.txt"
    text.write_text("Nulla da vedere.\n", encoding="utf-8")
    error = error_of(session, "render_page", path=str(text), page=1, detectors="l1")
    assert "no pages" in error["message"]


@pytest.mark.parametrize("spans", [[[5]], [[3, 1]], [["a", 2]], "0-4", [[True, 2]]])
def test_malformed_spans_are_refused(session: Session, pdf: Path, spans):
    error_of(session, "render_page", path=str(pdf), page=1, detectors="l1", spans=spans)


def test_an_inspection_says_how_many_pages_it_can_draw(session: Session, pdf: Path, tmp_path: Path):
    assert result_of(session, "inspect", path=str(pdf), detectors="l1")["pages"] == 2
    text = tmp_path / "nota.txt"
    text.write_text("Nulla.\n", encoding="utf-8")
    assert "pages" not in result_of(session, "inspect", path=str(text), detectors="l1")


def test_a_page_carries_its_text_where_it_is_drawn(session: Session, pdf: Path):
    page = result_of(session, "render_page", path=str(pdf), page=1, detectors="l1")
    runs = page["text"]
    assert runs, "a born-digital page has text to select"
    assert "IBAN" in " ".join(run[4] for run in runs)
    for x0, y0, x1, y1, _ in runs:
        assert 0 <= x0 < x1 <= page["width"] and 0 <= y0 < y1 <= page["height"]
