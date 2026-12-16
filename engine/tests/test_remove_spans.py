"""A person's removal is a removal, whatever the type and however it is named.

Two bugs found by a person using the window. A term filed as a job title came
back "flagged, not removed" and stayed in the document while stage 6 never
searched for it. And a flagged finding had no control to say "no, remove this
one" - only the two "keep" controls a removed finding has.

The end-to-end tests here use a stub detector, because the property is about the
policy, the override and stage 6, and a model would make it slow and
threshold-sensitive for no gain.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from freedocs.core.findings import EntityType, Finding, Layer, Span
from freedocs.core.overrides import (
    KeptSpan,
    Override,
    RemovedSpan,
    RemovedValue,
    StaleOverride,
    parse_override,
)
from freedocs.core.policy import Action
from freedocs.core.terms import Term, TermList, with_terms
from freedocs.detect.registry import DetectorRegistry
from freedocs.pipeline import Scrubber
from freedocs.verify import LeakDetected

TITLE = "Direttore Vendite"
TEXT = f"Il {TITLE} firma. Poi il {TITLE} approva. Infine il {TITLE} archivia.\n"
OCCURRENCES = [i for i in range(len(TEXT)) if TEXT.startswith(TITLE, i)]


def flagged(text: str) -> list[Finding]:
    """What a model does with a job title: finds it, and the policy flags it."""
    return [
        Finding(
            span=Span(start, start + len(TITLE)),
            entity=EntityType.JOB_TITLE,
            text=TITLE,
            layer=Layer.NER,
            detector="stub",
            confidence=0.9,
        )
        for start in range(len(text))
        if text.startswith(TITLE, start)
    ]


def scrubber(override: Override) -> Scrubber:
    class Stub:
        def detect(self, text: str):
            return flagged(text)

    return Scrubber(registry=DetectorRegistry(detectors=[Stub()]), overrides=override)


@pytest.fixture
def source(tmp_path: Path) -> Path:
    path = tmp_path / "doc.txt"
    path.write_bytes(TEXT.encode("utf-8"))
    return path


def written(result) -> str:
    return result.output.decode("utf-8")


class TestAPersonsRemovalWins:
    def test_a_term_filed_as_a_quasi_identifier_is_removed(self, source: Path):
        """The reported bug: a term-list entry typed JOB_TITLE came back flagged."""
        terms = TermList(terms=(Term(value=TITLE, entity=EntityType.JOB_TITLE),))
        result = scrubber(with_terms(Override(), terms)).scrub(source)
        assert TITLE not in written(result)
        assert result.verify.ok, result.verify.summary()
        assert {d.action for d in result.decisions} == {Action.REDACT}

    def test_without_the_list_the_same_value_is_only_flagged(self, source: Path):
        """The control: REPORT_ONLY still holds for what a detector found alone."""
        result = scrubber(Override()).scrub(source)
        assert written(result) == TEXT
        assert {d.action for d in result.decisions} == {Action.REPORT}

    def test_a_term_list_keeps_the_callers_named_occurrences(self):
        """`with_terms` used to rebuild `Override` field by field and dropped the rest."""
        named = (RemovedSpan(OCCURRENCES[0], OCCURRENCES[0] + len(TITLE), TITLE),)
        terms = TermList(terms=(Term(value="Acme"),))
        assert with_terms(Override(remove_spans=named), terms).remove_spans == named


class TestRemoveThisOccurrence:
    def _one(self, index: int = 1) -> Override:
        start = OCCURRENCES[index]
        return Override(
            remove_spans=(
                RemovedSpan(start, start + len(TITLE), TITLE, entity=EntityType.JOB_TITLE),
            )
        )

    def test_only_the_named_occurrence_goes(self, source: Path):
        result = scrubber(self._one()).scrub(source)
        assert written(result).count(TITLE) == 2
        assert "[ROLE_1]" in written(result)

    def test_its_flagged_siblings_are_not_read_as_a_leak(self, source: Path):
        """The trap: the value is now in `removed`, and the two left are survivors.

        Without the allowance the file is refused and the button reads as broken.
        """
        result = scrubber(self._one()).scrub(source)
        assert result.verify.ok, result.verify.summary()

    def test_an_unlisted_copy_of_the_value_is_still_a_leak(self, tmp_path: Path):
        """The allowance counts listed findings, never the value's other copies.

        A copy no layer listed was never shown as a row, so nobody decided
        anything about it: stage 6 must still refuse it. Fused to the next word
        so propagation cannot reach it and list it after all - the shape a
        hyperlink boundary produced on a real document.
        """
        path = tmp_path / "doc.txt"
        path.write_bytes(f"{TITLE} e {TITLE}Nord.\n".encode())

        class OnlyTheFirst:
            def detect(self, text: str):
                return flagged(text)[:1]

        run = Scrubber(
            registry=DetectorRegistry(detectors=[OnlyTheFirst()]),
            overrides=Override(remove_spans=(RemovedSpan(0, len(TITLE), TITLE),)),
        )
        with pytest.raises(LeakDetected):
            run.scrub(path)

    def test_a_named_occurrence_that_moved_is_refused(self, source: Path):
        start = OCCURRENCES[1] + 1
        override = Override(remove_spans=(RemovedSpan(start, start + len(TITLE), TITLE),))
        with pytest.raises(StaleOverride):
            scrubber(override).scrub(source)

    def test_a_span_past_the_end_is_refused(self):
        override = Override(remove_spans=(RemovedSpan(0, len(TEXT) + 5, TEXT + "xxxxx"),))
        with pytest.raises(StaleOverride):
            override.apply(TEXT, [])

    def test_it_displaces_the_detector_claim_on_the_same_characters(self):
        found = self._one().apply(TEXT, flagged(TEXT))
        at = [f for f in found if f.span.start == OCCURRENCES[1]]
        assert len(at) == 1 and at[0].layer is Layer.HUMAN

    def test_a_value_removal_on_the_same_characters_is_one_edit(self):
        override = Override(
            remove=(RemovedValue(TITLE),),
            remove_spans=self._one().remove_spans,
        )
        found = override.apply(TEXT, [])
        assert [f.span.start for f in found] == OCCURRENCES


class TestReadingItOffTheWire:
    def test_a_span_with_its_type_is_read(self):
        override = parse_override(
            None,
            None,
            [{"start": 3, "end": 20, "text": TITLE, "entity": "job_title", "path": "/a"}],
        )
        assert override.remove_spans == (
            RemovedSpan(3, 20, TITLE, entity=EntityType.JOB_TITLE, path="/a"),
        )

    def test_a_span_without_its_text_is_an_error(self):
        with pytest.raises(ValueError, match="removed span"):
            parse_override(None, None, [{"start": 0, "end": 2}])

    def test_an_unknown_type_is_an_error_not_a_downgrade(self):
        with pytest.raises(ValueError, match="unknown entity"):
            parse_override(None, None, [{"start": 0, "end": 2, "text": "Il", "entity": "NOPE"}])

    def test_kept_and_removed_on_the_same_characters_is_refused(self):
        """Neither is narrower, and settling it for "keep" would be a leak."""
        with pytest.raises(ValueError, match="both kept and removed"):
            parse_override(
                [{"start": 0, "end": 2, "text": "Il"}],
                None,
                [{"start": 0, "end": 2, "text": "Il"}],
            )

    def test_spans_are_scoped_per_document(self):
        override = Override(
            remove_spans=(RemovedSpan(0, 2, "Il", path="/a.txt"),),
            keep=(KeptSpan(0, 2, "Il", path="/b.txt"),),
        )
        assert override.for_path("/b.txt").remove_spans == ()
        assert override.for_path("/a.txt").remove_spans != ()
