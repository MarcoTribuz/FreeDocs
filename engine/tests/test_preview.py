"""`preview` and `preview_text`: the document as the model will read it.

The window shows a "how the AI will see it" view and holds no rules, so it cannot
number a placeholder itself. These tests pin the one property that makes the view
honest: the placeholders it is handed, put in at their spans, give exactly the
text the scrub then writes. Anything less is a preview promising `[PERSON_2]`
and a file saying `[PERSON_1]`.
"""

from __future__ import annotations

import io
import json
from pathlib import Path

import pytest

from freedocs.core.findings import EntityType
from freedocs.rpc import Session, handle

from .conftest import CANARIES
from .test_rpc import _span_of, result_of


@pytest.fixture
def session() -> Session:
    return Session(out=io.StringIO())


@pytest.fixture
def document(tmp_path: Path) -> Path:
    path = tmp_path / "scheda.txt"
    # The IBAN twice, so the test covers a value that repeats: both occurrences
    # must get the same placeholder, as the scrub gives them.
    path.write_text(
        "Scheda cliente\n"
        f"Codice fiscale: {CANARIES['IT_CODICE_FISCALE']}\n"
        f"IBAN: {CANARIES['IBAN']}\n"
        f"Accredito su {CANARIES['IBAN']}.\n",
        encoding="utf-8",
        # newline="" for the reason test_leak.py gives: on Windows write_text would
        # write CRLF, read_text would fold it back, and every offset the engine
        # returns would sit one character per line away from the test's copy.
        newline="",
    )
    return path


def _apply(text: str, placeholders: list[dict]) -> str:
    out, at = [], 0
    for item in sorted(placeholders, key=lambda p: p["start"]):
        out.append(text[at : item["start"]])
        out.append(item["placeholder"])
        at = item["end"]
    out.append(text[at:])
    return "".join(out)


def test_the_preview_is_what_the_scrub_writes(session: Session, document: Path, tmp_path: Path):
    source = document.read_text(encoding="utf-8")
    preview = result_of(session, "preview", path=str(document))
    output = tmp_path / "out"
    results = result_of(session, "scrub", paths=[str(document)], output_dir=str(output))["results"]
    written = Path(results[0]["output"]).read_text(encoding="utf-8")
    assert preview["placeholders"], "the fixture has values to replace"
    assert _apply(source, preview["placeholders"]) == written


def test_a_repeated_value_gets_one_placeholder(session: Session, document: Path):
    source = document.read_text(encoding="utf-8")
    preview = result_of(session, "preview", path=str(document))
    iban = {
        p["placeholder"]
        for p in preview["placeholders"]
        if source[p["start"] : p["end"]] == CANARIES["IBAN"]
    }
    assert len(iban) == 1


def test_the_preview_carries_no_value(session: Session, document: Path):
    """Spans and labels only: the value-to-placeholder table stays in the engine."""
    preview = result_of(session, "preview", path=str(document))
    wire = json.dumps(preview)
    assert CANARIES["IBAN"] not in wire
    assert CANARIES["IT_CODICE_FISCALE"] not in wire


def test_the_preview_follows_the_decisions(session: Session, document: Path):
    """An excused occurrence and a kept type are shown as they stand."""
    before = result_of(session, "inspect", path=str(document))
    kept = _span_of(before, EntityType.TAX_ID.value)
    after = result_of(session, "preview", path=str(document), keep_spans=[kept], keep=["IBAN"])
    starts = {p["start"] for p in after["placeholders"]}
    assert kept["start"] not in starts
    assert not after["placeholders"]


def test_the_preview_uses_the_placeholder_language(session: Session, document: Path):
    english = result_of(session, "preview", path=str(document))
    italian = result_of(session, "preview", path=str(document), placeholder_language="it")
    assert [p["start"] for p in english["placeholders"]] == [
        p["start"] for p in italian["placeholders"]
    ]


def test_the_preview_writes_nothing(session: Session, document: Path, tmp_path: Path):
    before = sorted(p.name for p in tmp_path.iterdir())
    result_of(session, "preview", path=str(document))
    assert sorted(p.name for p in tmp_path.iterdir()) == before


def test_preview_text_is_what_scrub_text_returns(session: Session):
    paste = f"Pagamento su {CANARIES['IBAN']}, codice {CANARIES['IT_CODICE_FISCALE']}."
    preview = result_of(session, "preview_text", text=paste)
    scrubbed = result_of(session, "scrub_text", text=paste)
    assert _apply(paste, preview["placeholders"]) == scrubbed["text"]


def test_an_unknown_method_is_not_how_preview_fails(session: Session, document: Path):
    """Registered in the method table, not only defined on the session."""
    request = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "preview",
        "params": {"path": str(document), "detectors": "l1"},
    }
    response = handle(session, json.dumps(request))
    assert response is not None and "result" in response
