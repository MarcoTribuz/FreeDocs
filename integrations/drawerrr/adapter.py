"""FreeDocs as a text adapter for the Drawerrr data-leakage harness.

The harness imports this file in a fresh process per case and calls ``redact``.
Install FreeDocs into the same environment as the harness; ``docs/evaluation.md``
has the commands.

It is the ordinary scrub of pasted text, with nothing added for the benchmark: a
rule that existed only here would score something no user gets. A leak raises, so
the harness records a failed case instead of text that did not pass verification.
"""

from __future__ import annotations

import os

from freedocs.core.egress import block_external
from freedocs.pipeline import Scrubber, build_registry
from freedocs.text_mode import decoded, handler_for_text

#: Checksums and patterns only. The model adds names, organisations and places,
#: but it loads once per case, and that alone comes close to the harness's
#: default ten-second timeout. ``all`` needs ``--extra ner`` and ``--timeout 60``.
DETECTORS = os.environ.get("FREEDOCS_DETECTORS", "l1")


def redact(text: str) -> str:
    block_external()
    handler = handler_for_text(text)
    result = Scrubber(registry=build_registry(DETECTORS)).scrub(handler)
    return decoded(handler, result.output)
