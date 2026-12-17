"""What a person decided after reading the preview.

Detection is a measurement and it is never going to be complete: the corpus says
99.6% of what it should remove, which means a real document sometimes carries a
name no layer nominated, and sometimes flags a place that is nobody's address.
Both are fixable in one place — by the person looking at the preview — and
neither is fixable by another rule.

This module is that channel, and it is deliberately not a detector. It produces
nothing on its own, it cannot run without a caller supplying the decision, and it
holds no opinion about what confidential means. That opinion is the one thing the
window is not allowed to have; see the note in ``CLAUDE.md`` on why the app holds
no rules.

Two asymmetries are worth stating, because they are the design:

**A keep is addressed by span, a removal by value.** The window shows one row per
occurrence, so "keep *this* one" is a range the caller already has — and it has to
be a range, since the same city is confidential in an address and not in a
jurisdiction clause. A removal has no row to point at, and no coordinate the
caller could have obtained without the document text, which the preview does not
send. So a removal names a string and this module finds every occurrence of it.
That also matches what the caller means: a name the detectors missed once was
probably missed everywhere.

The exception is a value the preview *did* list and the policy left in place -
a flagged job title, a type the caller keeps. That one has a row, and so a
coordinate, and "remove this one" is a range exactly as "keep this one" is: see
:class:`RemovedSpan`.

**A stale keep is a leak and a stale removal is not.** A range whose text has
changed is pointing at something the caller never saw. If that is honoured, a
confidential value survives because of a decision made about a different value —
so :meth:`Override.apply` raises rather than guessing. A removal that matches
nothing merely removes nothing, and is reported instead.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field

from .findings import EntityType, Finding, Layer, Span

#: Marks a finding that exists because somebody said so, in the report and in
#: ``inspect`` output. Distinguishable from a detector name on sight, because
#: "who claimed this" is the first question asked of a finding nobody expected.
DETECTOR = "human"

#: The same mark for a value that came from the firm's term list rather than
#: from the person at the preview. Layer ``H`` either way - both are
#: instructions, not inferences - but "I added this now" and "the list added
#: this" are different answers to "who claimed it", and the second one is also
#: the one whose absent values must never be quoted: see :meth:`Override.unmatched`.
TERMS_DETECTOR = "terms"


class StaleOverride(ValueError):
    """A kept span no longer covers the text the caller saw.

    Raised rather than ignored. The alternative is honouring a decision about
    text that is no longer there, which keeps whatever moved into that range —
    and the caller believes they exempted something harmless. A file edited
    between the preview and the scrub is the ordinary way to reach this.
    """


@dataclass(frozen=True)
class KeptSpan:
    """One occurrence the caller does not want removed.

    ``text`` is not decoration. It is what makes the span checkable: offsets come
    from a previous extraction of the same file, and nothing guarantees the file
    is unchanged since.
    """

    start: int
    end: int
    text: str
    #: Which document this decision is about. ``None`` means every document in the
    #: request, which is almost never what a span means: offsets belong to one
    #: extraction, so an unscoped span applied to the second file of a batch is
    #: stale by construction and would be refused. Kept as an option only because
    #: a single-file caller has nothing to scope to.
    path: str | None = None

    @property
    def span(self) -> Span:
        return Span(self.start, self.end)


@dataclass(frozen=True)
class RemovedValue:
    """A literal string the caller wants gone wherever it appears.

    ``entity`` decides the placeholder and the report line. It defaults to
    :attr:`EntityType.OTHER` because a caller who has not said what a value *is*
    has still said it must go, and inventing a category for them would put a
    guess in the output where a placeholder belongs.
    """

    value: str
    entity: EntityType = EntityType.OTHER
    #: Which document this decision is about, or ``None`` for all of them. Unlike
    #: a span, a value is meaningful across a batch — one list of names over a
    #: folder of contracts — so both readings are useful here.
    path: str | None = None
    #: Who asked: :data:`DETECTOR` for a person at the preview,
    #: :data:`TERMS_DETECTOR` for the term list. Carried onto every finding.
    detector: str = DETECTOR


@dataclass(frozen=True)
class RemovedSpan:
    """One listed occurrence the caller wants gone, and only that one.

    The mirror of :class:`KeptSpan`, and it carries ``text`` for the same reason:
    a range from a previous extraction applied to a changed file would remove
    whatever moved there while the value the caller pointed at stays. So a stale
    one is refused, not reinterpreted - the opposite of a stale
    :class:`RemovedValue`, which merely removes nothing and can say so.

    It exists for a finding the preview listed and the policy left in the
    document: a flagged quasi-identifier, or a type the caller keeps. Removing
    it by value would take every occurrence, which is a different instruction.
    """

    start: int
    end: int
    text: str
    entity: EntityType = EntityType.OTHER
    #: One extraction's offsets, so in practice always set; see :class:`KeptSpan`.
    path: str | None = None

    @property
    def span(self) -> Span:
        return Span(self.start, self.end)


@dataclass(frozen=True)
class TermsUse:
    """How much of the term list one document met. Counts, never values.

    ``loaded`` is the list's size and ``matched`` the number of its entries that
    removed at least one occurrence in this document. That is what the report carries instead of the
    unmatched sentence a caller-named value gets, because a term list is mostly
    absent from any given document by design: quoting its misses would write the
    firm's client register into every report.
    """

    loaded: int
    matched: int


@dataclass(frozen=True)
class TermFound:
    """One term-list entry that removed something here. See ``terms_found``."""

    value: str
    entity: str
    removed: int
    first: int


@dataclass(frozen=True)
class RemovalUse:
    """What one value a person asked to remove did in this document.

    For the preview, so the person sees where what they typed went: the window
    showed nothing, and a value that matched nothing looked exactly like one
    that worked. ``removed`` counts the occurrences this value will replace;
    ``present`` is false only when the text does not contain it at all, so
    ``removed == 0`` with ``present`` true means a longer value or a kept span
    already covers every occurrence. ``first`` is the earliest removed
    occurrence's start, in code points, for "show me". Never in a report: these
    are values.
    """

    value: str
    removed: int
    first: int | None
    present: bool


@dataclass(frozen=True)
class Override:
    """Per-occurrence decisions layered over whatever the detectors returned."""

    keep: tuple[KeptSpan, ...] = field(default_factory=tuple)
    remove: tuple[RemovedValue, ...] = field(default_factory=tuple)
    remove_spans: tuple[RemovedSpan, ...] = field(default_factory=tuple)

    def __bool__(self) -> bool:
        return bool(self.keep or self.remove or self.remove_spans)

    def for_path(self, path: str) -> Override:
        """The subset of these decisions that applies to one document.

        A batch is scrubbed with one set of parameters, and a kept span is an
        offset into one particular extraction. Without this, the second file of a
        batch is checked against the first file's spans and fails as stale — which
        is the check working, on a question nobody asked.
        """
        return Override(
            keep=tuple(k for k in self.keep if k.path in (None, path)),
            remove=tuple(r for r in self.remove if r.path in (None, path)),
            remove_spans=tuple(r for r in self.remove_spans if r.path in (None, path)),
        )

    def apply(self, text: str, findings: Iterable[Finding]) -> list[Finding]:
        """Return ``findings`` with the caller's decisions applied.

        Order matters and is not arbitrary. Removals are located first, then the
        detected findings are filtered, so that a kept span can exempt an
        occurrence the caller *also* asked to remove by value — the narrower
        instruction wins, which is the only reading under which both controls do
        what their labels say.
        """
        self._check(text)
        kept_spans = [kept.span for kept in self.keep]
        # A named occurrence first, then values around it. The two can meet - the
        # same string removed here and everywhere - and two edits on one range
        # is what `plan_edits` refuses. Either way the characters go.
        named = [
            Finding(
                span=item.span,
                entity=item.entity,
                text=item.text,
                layer=Layer.HUMAN,
                detector=DETECTOR,
                confidence=1.0,
            )
            for item in self.remove_spans
        ]
        # Applied to the caller's own additions as well, not only to what the
        # detectors returned. "Remove this value" and "keep this occurrence" is a
        # coherent pair of instructions — remove the company name everywhere
        # except in the letterhead — and honouring only the broader one would make
        # the keep silently inert on exactly the span it names.
        added = named + [
            new
            for new in self._added(text)
            if not any(new.span.overlaps(span) for span in kept_spans)
            and not any(new.span.overlaps(item.span) for item in named)
        ]

        surviving: list[Finding] = []
        for finding in findings:
            if any(finding.span.overlaps(span) for span in kept_spans):
                continue
            # A human removal and a detector claim on the same characters would be
            # two edits on one range, which `plan_edits` refuses. The human wins:
            # see LAYER_PRECEDENCE. Dropped here rather than left to
            # `resolve_overlaps`, because this runs after the registry has already
            # resolved and nothing would resolve it again.
            if any(finding.span.overlaps(new.span) for new in added):
                continue
            surviving.append(finding)

        return sorted(surviving + added, key=lambda f: (f.span.start, f.span.end))

    def spared(self, left: Iterable[Finding]) -> list[str]:
        """Listed occurrences that stay because the caller removed a sibling.

        Stage 6 is value-based. Removing one flagged ``Direttore Vendite`` puts
        the value in ``removed``, and the two flagged copies the caller left
        alone are then counted as survivors - the file is refused and the button
        reads as broken. Each of these is a finding the preview listed at its own
        span beside the one the caller chose, so leaving it is a decision made
        while looking at it: the same standing as a kept span, and granted as
        the same thing, a count.

        ``left`` is what the policy did not rewrite. Only a finding counts, so an
        occurrence no layer listed is still a survivor, still refused, and the
        window's "Remove everywhere" is the way out of it.
        """
        named = {item.text.casefold() for item in self.remove_spans}
        if not named:
            return []
        return [f.text for f in left if f.text.casefold() in named]

    def unmatched(self, text: str) -> list[str]:
        """Values that appear nowhere in ``text``.

        Reported, never raised. A caller pasting a value that is not in this
        document is doing something ordinary — scrubbing a batch with one list of
        names — and failing the file would be wrong. Saying nothing would not:
        "it was removed" and "it was not there" look identical in the output.
        """
        return [
            item.value
            for item in self.remove
            if item.detector == DETECTOR
            and item.value
            and _pattern(item.value).search(text) is None
        ]

    def removal_use(self, text: str, findings: Iterable[Finding]) -> list[RemovalUse]:
        """Each caller-named removal's count, read from the final findings.

        From the findings :meth:`apply` returned, as ``terms_use`` is, so a value
        counts what it will actually replace rather than what a second search
        finds. The term list is left out: its entries are a register, and the
        person did not type them into this document.
        """
        findings = [f for f in findings if f.detector == DETECTOR]
        out: list[RemovalUse] = []
        for item in self.remove:
            if item.detector != DETECTOR or not item.value:
                continue
            pattern = _pattern(item.value)
            hits = [f for f in findings if pattern.fullmatch(f.text)]
            out.append(
                RemovalUse(
                    value=item.value,
                    removed=len(hits),
                    first=min((f.span.start for f in hits), default=None),
                    present=pattern.search(text) is not None,
                )
            )
        return out

    def terms_found(self, findings: Iterable[Finding]) -> list[TermFound]:
        """The term-list entries that removed something in this document.

        Only the ones that matched, and that is the line ``terms_use`` draws: an
        entry absent from a document is named nowhere, because a register is
        mostly absent and listing its misses would hand out the register. One
        that matched is already on this pipe as a finding's text; this adds the
        entry's own spelling and type, so the window can retype it or take it
        out of the list from where the person is looking.
        """
        findings = [f for f in findings if f.detector == TERMS_DETECTOR]
        out: list[TermFound] = []
        for item in self.remove:
            if item.detector != TERMS_DETECTOR or not item.value:
                continue
            pattern = _pattern(item.value)
            hits = [f for f in findings if pattern.fullmatch(f.text)]
            if hits:
                out.append(
                    TermFound(
                        value=item.value,
                        entity=item.entity.value,
                        removed=len(hits),
                        first=min(f.span.start for f in hits),
                    )
                )
        return out

    def terms_use(self, findings: Iterable[Finding]) -> TermsUse | None:
        """The term list's counts for this document, or None when none was used.

        ``matched`` is read from the findings :meth:`apply` returned rather than
        by searching the text again, and that is a definition as well as a
        saving: an entry counts when it removed something. One nested inside a
        longer entry, or sitting only in a span the person kept, is in the
        document and removed nothing, and the report should not say otherwise.
        The second search was also half the cost - 1.3 s of a 2.6 s inspect at
        the list's ceiling, see ``limits.MAX_TERMS``.
        """
        loaded = sum(1 for item in self.remove if item.detector == TERMS_DETECTOR)
        if not loaded:
            return None
        # Casefolded because a removal now matches regardless of case, so one
        # entry can claim `Acme` and `ACME` - still one entry that matched.
        matched = {f.text.casefold() for f in findings if f.detector == TERMS_DETECTOR}
        return TermsUse(loaded=loaded, matched=len(matched))

    def _check(self, text: str) -> None:
        for item in self.remove_spans:
            if item.start < 0 or item.end > len(text) or item.start >= item.end:
                raise StaleOverride(
                    f"removed span [{item.start}, {item.end}) is outside a document of "
                    f"{len(text)} characters"
                )
            actual = text[item.start : item.end]
            if actual != item.text:
                # Quoted for the reason given below for a kept span: this
                # travels the local pipe, never a report.
                raise StaleOverride(
                    f"removed span [{item.start}, {item.end}) covers {actual!r}, "
                    f"but the caller saw {item.text!r}; re-inspect the file"
                )
        for kept in self.keep:
            if kept.start < 0 or kept.end > len(text) or kept.start >= kept.end:
                raise StaleOverride(
                    f"kept span [{kept.start}, {kept.end}) is outside a document of "
                    f"{len(text)} characters"
                )
            actual = text[kept.start : kept.end]
            if actual != kept.text:
                # Both halves are quoted, and the old justification for that was
                # only half true. `kept.text` is the caller's own and came from
                # this channel, so naming it reveals nothing new. `actual` is a
                # slice of the document *as it is now*, which the caller has by
                # definition not seen - that is the whole reason this check
                # fired. It is quoted anyway, and the reason is the channel
                # rather than the value: this travels the local pipe, which
                # already carries matched text and, on request, the entire
                # extracted document. What it must never do is reach a report or
                # the traceback sink, and `rpc.scrub` catches it into a per-file
                # failure for exactly that.
                raise StaleOverride(
                    f"kept span [{kept.start}, {kept.end}) covers {actual!r}, "
                    f"but the caller saw {kept.text!r}; re-inspect the file"
                )

    def _added(self, text: str) -> Iterable[Finding]:
        """One finding per occurrence of each requested value.

        Occurrences are found by plain substring search, not the word-bounded
        match ``propagate`` uses. The difference is deliberate: propagation is an
        inference about a value a detector found, and has to be conservative,
        while this is an instruction. A caller who asks for ``Acme`` inside
        ``Acmegraph`` gets it, and the preview they are about to re-read shows
        exactly that.

        **Case is ignored, because stage 6 ignores it.** The search used to be
        exact while verification casefolds, so removing ``Mario Rossi`` left a
        ``MARIO ROSSI`` in a header, verification found it, and the file was
        refused again - the window's "Remove everywhere" on a survivor would have
        gone round that loop. Each finding carries the text it actually covers,
        so the report and a key file see the document's own spelling.
        """
        claimed: list[Span] = []
        # Longest first. Two requested values can nest - "Acme" inside "Acme
        # Corp" - and whichever claims the characters first wins the overlap. In
        # the caller's own order a short value listed first would take "Acme"
        # and leave " Corp" in the document; a term list of a thousand names
        # makes that order an accident of the alphabet. The longer value removes
        # a superset of the characters, which is the direction to err in.
        for item in sorted(self.remove, key=lambda item: -len(item.value)):
            if not item.value:
                continue
            pattern = _pattern(item.value)
            match = pattern.search(text)
            while match is not None:
                start = match.start()
                span = Span(start, match.end())
                # Nested values: the longer one got here first (see above), and
                # the shorter is not a second edit on the same characters.
                if not any(span.overlaps(other) for other in claimed):
                    claimed.append(span)
                    yield Finding(
                        span=span,
                        entity=item.entity,
                        text=match.group(0),
                        layer=Layer.HUMAN,
                        detector=item.detector,
                        confidence=1.0,
                    )
                match = pattern.search(text, start + 1)


def _pattern(value: str) -> re.Pattern[str]:
    """A requested value as a case-insensitive literal.

    ``re.IGNORECASE`` and not ``casefold``: casefolding can change a string's
    length (``ß`` -> ``ss``), which would move every offset after it, while a
    case-insensitive match always returns a span of the text as it is.
    """
    return re.compile(re.escape(value), re.IGNORECASE)


def parse_override(
    keep: Sequence[dict] | None,
    remove: Sequence[dict] | None,
    remove_spans: Sequence[dict] | None = None,
) -> Override:
    """Build an :class:`Override` from decoded JSON, rejecting what it cannot read.

    Lives here rather than in ``rpc`` so that the CLI and the pipe agree on what a
    decision is. An unknown entity name is an error and not a fallback to
    ``OTHER``: a caller who names a type this build does not have is working from
    a different contract, and quietly downgrading them would put an unexpected
    placeholder in the document.
    """
    kept: list[KeptSpan] = []
    for item in keep or []:
        try:
            kept.append(
                KeptSpan(
                    start=int(item["start"]),
                    end=int(item["end"]),
                    text=str(item["text"]),
                    path=_optional_path(item),
                )
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(
                "each kept span needs integer 'start' and 'end' and the 'text' it covers"
            ) from exc

    removals: list[RemovedValue] = []
    for item in remove or []:
        if isinstance(item, str):
            removals.append(RemovedValue(value=item))
            continue
        try:
            value = str(item["value"])
        except (KeyError, TypeError) as exc:
            raise ValueError("each removal needs a 'value'") from exc
        where = _optional_path(item)
        name = item.get("entity")
        if name is None:
            removals.append(RemovedValue(value=value, path=where))
            continue
        try:
            removals.append(
                RemovedValue(value=value, entity=EntityType(str(name).upper()), path=where)
            )
        except ValueError as exc:
            raise ValueError(f"unknown entity type {name!r}") from exc

    named: list[RemovedSpan] = []
    for item in remove_spans or []:
        try:
            start, end, text = int(item["start"]), int(item["end"]), str(item["text"])
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(
                "each removed span needs integer 'start' and 'end' and the 'text' it covers"
            ) from exc
        name = item.get("entity")
        try:
            entity = EntityType.OTHER if name is None else EntityType(str(name).upper())
        except ValueError as exc:
            raise ValueError(f"unknown entity type {name!r}") from exc
        named.append(RemovedSpan(start, end, text, entity=entity, path=_optional_path(item)))

    # Keep and remove on the same characters is two instructions that cannot
    # both be followed, and neither is narrower. Refused rather than settled by
    # an order nobody chose: settling it for "keep" is a value the caller asked
    # to be gone, which is the failure this module is built against.
    for removal in named:
        for kept_span in kept:
            if kept_span.path == removal.path and kept_span.span.overlaps(removal.span):
                raise ValueError(f"[{removal.start}, {removal.end}) is both kept and removed")

    return Override(keep=tuple(kept), remove=tuple(removals), remove_spans=tuple(named))


def _optional_path(item: dict) -> str | None:
    where = item.get("path")
    return None if where is None else str(where)
