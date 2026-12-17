"""The preview's `roles`: which stretches of extracted text are not the page.

A slide's extracted text carries each shape's name ("TextBox 3") between its
paragraphs, because a name can hide there. Shown as body text it reads as
words on the slide that nobody can find. These tests pin that such stretches
are marked, that the body is not, and that the vocabulary stays closed - the
window translates it by key.
"""

from __future__ import annotations

import io
from pathlib import Path

import pytest

pptx = pytest.importorskip("pptx")

from pptx.util import Inches  # noqa: E402

from freedocs.formats.base import ANCHOR_ROLES  # noqa: E402
from freedocs.rpc import Session  # noqa: E402

from .test_rpc import result_of  # noqa: E402


@pytest.fixture
def deck(tmp_path: Path) -> Path:
    presentation = pptx.Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    box = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(4), Inches(1))
    box.name = "Riquadro clienti"
    box.text_frame.text = "Riunione con il cliente"
    path = tmp_path / "riunione.pptx"
    presentation.save(path)
    return path


def _preview(path: Path) -> dict:
    session = Session(out=io.StringIO())
    return result_of(session, "inspect", path=str(path), detectors="l1", include_text=True)


def test_a_shape_name_is_marked_and_the_slide_text_is_not(deck: Path):
    preview = _preview(deck)
    text = preview["text"]
    marked = {text[r["start"] : r["end"]]: r["role"] for r in preview["roles"]}
    assert marked.get("Riquadro clienti") == "shape-name"
    body = text.index("Riunione con il cliente")
    assert not any(r["start"] <= body < r["end"] for r in preview["roles"])


def test_every_role_on_the_wire_is_in_the_closed_vocabulary(deck: Path):
    assert {r["role"] for r in _preview(deck)["roles"]} <= ANCHOR_ROLES


def test_plain_text_has_no_roles(tmp_path: Path):
    path = tmp_path / "nota.txt"
    path.write_text("Solo testo.\n", encoding="utf-8")
    assert _preview(path)["roles"] == []


def test_a_warning_listing_parts_comes_with_a_brief_form(deck: Path):
    """37 part names filled half the review; the preview gets them apart."""
    import zipfile

    with zipfile.ZipFile(deck, "a") as package:
        for n in (1, 2):
            package.writestr(f"ppt/embeddings/oleObject{n}.bin", b"\xd0\xcf\x11\xe0legacy")
    preview = _preview(deck)
    assert len(preview["warning_parts"]) == len(preview["warnings"])
    at = next(i for i, w in enumerate(preview["warnings"]) if "embedded objects" in w)
    listed = preview["warning_parts"][at]
    assert listed["parts"] == ["ppt/embeddings/oleObject1.bin", "ppt/embeddings/oleObject2.bin"]
    assert "oleObject" not in listed["brief"]
    assert listed["brief"].startswith("2 embedded objects could not be read")
    # The report and the console keep the whole sentence.
    assert "ppt/embeddings/oleObject1.bin" in preview["warnings"][at]
