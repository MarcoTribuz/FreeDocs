# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

FreeDocs removes confidential data from documents so they can be handed to an
LLM. Local, offline, AGPL-3.0. See `README.md` for the positioning and the
competitive gap it targets.

**`README.md` is a landing page; the deep documentation lives in `docs/`.** The
README is the 30-second decision — hero, one reproducible demo, the honest "what
it does not do" list — and every long explanation moved to `docs/architecture.md`,
`benchmark.md`, `cli.md`, `hidden-content.md`, `scanned-pdfs.md`,
`desktop-app.md`, `packaging.md` and `llm-review.md`. **It exists in four
languages** (`README.md` canonical English, plus `README.it.md`, `README.de.md`,
`README.fr.md`) and `docs/` is **not** translated: a measurement duplicated four
times is a measurement that disagrees with itself after the next benchmark run.
Inside the translated READMEs the window's own rule applies — enum-shaped things
get real words, engine output is quoted in English verbatim. Every published
figure comes from a `freedocs benchmark` run, and the same figures appear in all
four files; a test of that is a `grep`, not a suite.

**Current state: M8 complete, plus international coverage.** The engine handles
plain text, PDF (born-digital and scanned), `docx`, `xlsx` and `pptx`, with
checksum, NER and value-propagation detection. Identifiers are checksum-confirmed
for twelve countries (ch, it, de, at, fr, be, es, pt, nl, pl, se, gb) and the NER
layer reads it/de/fr/en without being told which. Three passes then correct the
free-text layer: `detect/addresses.py` assembles a street address around its
postal code, `detect/organisations.py` finds a company name from its legal form
where the model found nothing, and `detect/suppress.py` drops the places that
identify nobody. Every table that matches prose folds diacritics through
`core/text.py`, because the tables are written unaccented and real French and
German documents are not. A Tauri app in `app/` drives it
over a JSON pipe, and an opt-in local-LLM pass reviews the output. After reading
the preview a caller can excuse one occurrence or name a value the detectors
missed, through `core/overrides.py`, and stage 6 verifies the result either way.
There is also an opt-in reverse path: `scrub --map` writes an encrypted key file
and `freedocs restore` puts the values back into whatever came back from the
model. A firm can keep an encrypted term list (`freedocs terms`, `--terms`) of
values removed on every scrub; see `docs/terms.md`. Off by default, because it is the one thing that makes a scrub reversible —
see *The reverse path*.
Anything further is new work, not a remaining milestone.

**The window was rebuilt.** Three steps, a design system of its own, the
extracted document shown with every finding marked and walkable from the
keyboard, and an interface in it/de/fr/en. The engine grew the answers that made
that possible and no rules: `inspect` can return the text its offsets point into,
a `stage` notification says where inside a file a run is, and `doctor` and
`countries` publish what this machine can do and what each country actually gets.
See *The desktop app*.

## Where the context lives

The project's memory is in the repository, so a fresh clone on another machine
has all of it. Three files, split by what they are about; the two below this one
load on their own when a file in their directory is read:

- `CLAUDE.md` (this file): what the project is, commands and the gate, the
  branching model, conventions.
- `engine/CLAUDE.md`: architecture, detection layers, the review layer, the JSON
  pipe, *Invariants*, *The reverse path*. **Read it before changing or judging
  anything the engine does**, even from outside `engine/`.
- `app/CLAUDE.md`: the desktop window, the Rust shell, packaging, the portable
  bundle. Read it before touching `app/`, `engine/packaging/` or
  `engine/freedocs/diagnostics.py`.

The brand — tokens, logo, guidelines, tone of voice — lives in its own public
repository, `MarcoTribuz/freedocs-brand`, with its own `CLAUDE.md`, so the
website can take it from the same place. `assets/brand/` and the token blocks
of `app/src/app.css` are this repository's copy of it.

A section named in italics in one file may be in another of the three. **A fact
worth remembering about this project goes in one of these files or in `docs/`,
never only in Claude's local memory**, which does not travel with the repository.
The repository is public: nothing personal, no client names, no credentials.
FreeDocs is developed by one person and belongs to no company: the app
identifier (`io.github.marcotribuz.freedocs`), the Store identity and the sample
documents name none, and a fictitious company in an example stays fictitious.

The rules that hold everywhere, each argued in the file that owns it:

- The mapping never reaches disk unless `--map` asks, and then only encrypted.
  Reports, warnings and errors never carry a confidential value.
- Verification fails loudly: a survivor means no output file, unless a
  person asks for that one with `allow_leaks`.
- No network call is part of a scrub.
- The window holds no rules. Every judgement is in Python.
- Offsets sent to the engine are the engine's own code points, never UTF-16.
- Quality is measured with `freedocs benchmark`, not asserted in a unit test.

## Commands

All Python work happens in `engine/`.

```bash
cd engine
uv sync --extra dev --extra pdf --extra ooxml --extra ner --extra restore   # Python 3.12, pinned

uv run pytest -q                       # full suite (~675 tests, ~30s with model+OCR)
uv run pytest -q -m "not slow"         # skip the model-backed tests (~1s)
uv run pytest -q -m leak               # only the end-to-end leak checks
uv run pytest tests/test_stream.py -q  # one file
uv run pytest -q -k plan_edits         # one test by name
uv run ruff check . && uv run ruff format --check .

uv run freedocs inspect FILE           # report findings, write nothing
uv run freedocs scrub FILE -o out/     # write a scrubbed copy
uv run freedocs scrub FILE -o out/ --map keys/   # ... plus an encrypted key file
uv run freedocs restore FILE --map keys/FILE.fdmap -o back/   # put the values back
uv run freedocs terms create firm.fdterms     # an encrypted term list (FREEDOCS_TERMS_PASSPHRASE)
uv run freedocs scrub FILE -o out/ --terms firm.fdterms --remove "Acme"   # plus firm-wide removals
uv run freedocs entities               # list supported entity types
uv run freedocs countries              # list countries and what each one gets
uv run freedocs doctor                 # what this machine can actually do
uv run freedocs doctor --strict        # non-zero when any optional layer is missing
uv run freedocs benchmark              # score detectors against corpus/
uv run freedocs benchmark --detectors "l1,all:gliner2,all:presidio"
uv run freedocs benchmark --countries ch,it              # price a country selection
uv run freedocs benchmark --apply-min-confidence 0.5     # what a scrub would do
```

`--extra ner` fetches ~1.2 GB of model weights to the Hugging Face cache on first
use. CI deliberately omits it: the `slow`-marked tests skip themselves, and
detection quality is measured by `benchmark`, not asserted in CI.

**GitHub Actions is on again, and `scripts/ci.py` is still the gate.** While the
repository was private its included minutes were exhausted twice; the second time
every job on every workflow began failing in two seconds with no runner assigned
and no steps executed — which reads exactly like a broken commit and is not one,
and cost an afternoon to diagnose the first time. So Actions was switched off at
the repository setting and stayed off until 12 October 2026: a public repository
runs on standard runners at no charge, which removed the reason. The workflow
files were left untouched while dormant, so re-enabling was one call and nothing
had to be reconstructed. They were hardened in that time, which is when it is
free: every action pinned to a commit SHA with the tag as a comment,
`permissions: contents: read` at workflow level raised to `write` only on the job
that opens a draft release (which also holds `id-token` and `attestations` for
the build attestation, the one provenance claim a swapped download cannot
carry), `--locked` on both `uv sync` calls, and the audit and
checksum steps added so re-enabling does not lose them. `cargo audit` and the
Rust SBOM are deliberately *not* in the workflows: both need a multi-minute
`cargo install` on three runners to describe a tree `Cargo.lock` already pins,
which is the shape of cost that emptied the allowance twice.

What runs where now: `engine.yml` and `frontend.yml` on every pull request and on
a push to `main`, and their four jobs are **required checks** on the
`main and develop` ruleset, so a contributor's pull request cannot be merged red.
`scripts/ci.py check` still runs before the maintainer's own merges and on a
release branch, because a `feature/` merge into `develop` is a local push the
admin bypass lets through without waiting for anything, and because it is the
only place `cargo audit` runs and the only pre-merge place `cargo test` does
(`app.yml` runs it, after the fact).

```bash
python3 scripts/ci.py check       # the pull-request gate, ~90s
python3 scripts/ci.py build       # sidecar, desktop bundle, and its manifest
python3 scripts/version.py show -v   # the nine version sites and what each says
python3 scripts/version.py check     # first step of the gate; never edit a version by hand
python3 scripts/version.py install-hooks   # once per clone: git ships no hooks
gh api /repos/MarcoTribuz/FreeDocs/actions/permissions   # enabled: true
```

Do not diagnose a two-second all-red run as a code problem. Check
`gh api /repos/MarcoTribuz/FreeDocs/actions/permissions` first: `enabled: false`
means somebody switched it off again, and an empty `steps: []` on a job that did
run is the billing signature. Re-enabling needs the JSON body — `-F enabled=true`
answers 204 and changes nothing, measured on the day it was turned back on:

```bash
echo '{"enabled":true,"allowed_actions":"all"}' | gh api -X PUT /repos/MarcoTribuz/FreeDocs/actions/permissions --input -
```

Three things in `scripts/ci.py` are not transcriptions of the YAML, because a
laptop is not a runner. The Python floor gets **its own virtualenv**
(`UV_PROJECT_ENVIRONMENT=.venv-310`): CI gives each matrix entry a fresh machine,
but here `uv sync --python 3.10` would *delete* the 3.12 environment it does not
recognise — the local shape of the bug `engine.yml` already documents. **`cargo`
is resolved *and put on PATH***, which are two fixes and not one: it is routinely
absent from a non-interactive shell's PATH, and handing a step the absolute
binary satisfies `cargo test` while doing nothing for `tauri build`, which shells
out to `cargo metadata` by bare name. The first run of the script proved it —
the sidecar built for 143 seconds and the bundle then died instantly on
`os error 2`. Same shape as `FREEDOCS_TESSERACT`, which extends PATH because
PyMuPDF, not FreeDocs, is what runs Tesseract. And `tauri build` is given
`CI=true`, without which the `.dmg` step hangs on Finder automation.

**`check` ends with a dependency audit and `build` ends with a manifest.** The
audit is `pip-audit` over the *lockfile* (`uv export --all-extras`, so torch is
covered even though `check` does not install `ner`), `npm audit --omit=dev`, and
`cargo audit`. There was no ignore list, and that was measured: `cargo audit`
fails only on vulnerabilities and this tree has zero, plus seventeen *warnings*
that are the unmaintained GTK3 bindings and the `glib` unsoundness
`dependabot.yml` explains cannot be fixed from here — so `-D warnings` would turn
a standing fact into a red gate.

**There is now one, `EXCUSED_ADVISORIES` in `scripts/ci.py`, and upgrading was
the wrong answer.** `PYSEC-2026-3804` is a path traversal in `accelerate`'s
`load_checkpoint_in_model` and `load_checkpoint_and_dispatch` via a sharded
checkpoint's `weight_map`. `accelerate 1.15.0` makes `pip-audit` pass — the
advisory reads "through 1.14.0" — while both functions are byte-identical to
1.14.0, so the upgrade would have turned the gate green with the code unchanged,
and red again the day the advisory's range is corrected. Nothing in this build
calls either function: `accelerate` arrives only through `peft`, which uses its
hooks and device map, and the model is one `model.safetensors` with no shard
index. So the advisory is excused, with that sentence printed on every run.

Two rules for the list. **An entry is bound to the locked version it was judged
against**: `excused_arguments()` reads `uv.lock` and stops excusing the moment the
pin moves, so an exception cannot outlive its reasoning silently. And **the reason
names what ends it** — here, a release that sanitises `weight_map`. The workflow
repeats the flag without the version guard, because YAML cannot read the lock;
re-enabling CI should call the list rather than copy it.

**Since 2.1.1 there are three, and the second is the one that was nearly done
wrong.** `CVE-2026-145808` is in `transformers serve`, an HTTP server this project
never starts, and `CVE-2026-137940` is in Pillow's `ImageMath`, which nothing here
evaluates. The fix for the first arrived as a Dependabot security pull request
(#53), which was closed: taking `transformers 5.25.0` also put `gliner2 2.2.0` on
the 3.10 floor while every other interpreter kept 1.3.2, and moved
`huggingface-hub` to 2.x — a change to the NER stack, which is measured with
`benchmark` rather than taken as a lock refresh. That upgrade is what ends the
entry. And the guard read only the *first* `[[package]]` block for a name: Pillow
is locked twice, 12.3.0 below 3.11 and 13.0.0 above, so an advisory against
13.0.0 could never be excused. `locked_versions()` returns every pin.

`cargo-audit` and `cargo-cyclonedx` are separate binaries and go
through the `skip=` mechanism; `pip-audit` does not need to, because
`uv run --with` fetches it the way the sidecar step already fetches PyInstaller.

`scripts/provenance.py` writes `dist/SHA256SUMS` and a CycloneDX SBOM per stack.
The engine SBOM describes the **environment** (PyInstaller freezes what is
installed) while the audit reads the **lockfile** — opposite choices, opposite
reasons, both deliberate. The frontend SBOM keeps dev dependencies: nothing in
`node_modules` ships as a file, but Svelte's runtime is inlined into the SPA, so
a production-only SBOM would read as "no JavaScript dependencies". Two things it
refuses rather than publishes, both found by running it once: `hdiutil`'s
`rw.<pid>.<name>.dmg` shadow files, which are a half-written copy of the artifact,
and two `target/` trees holding the same version, which would put two hashes
under one name. And `cargo cyclonedx` invokes `rustc` by bare name — the third
appearance of the `cargo metadata` / `FREEDOCS_TESSERACT` shape, fixed the same
way.

What CI ran and this cannot is **the matrix**: Linux and Windows. That is where
this project's cross-platform failures have actually been — `write_text`
translating `\n` to CRLF, `npm` being `npm.cmd` — so a green local run is a
weaker claim than a green CI run was. Say so rather than forget it. 3.10 is the
declared floor in `pyproject.toml`, so avoid 3.11+ syntax; the floor pass covers
the language question, nothing covers the platform one right now.

**It had never passed once before 22 August 2026, and two of the reasons are
worth not reinventing.** The 3.10 job was never running 3.10: `--python` was
passed to `uv sync` and to nothing else, so the next plain `uv run` chose the
runner's default interpreter, *deleted* the virtualenv it did not recognise, made
a three-package one and died on `Failed to spawn: ruff` before linting a line.
`UV_PYTHON` is job-level for that reason; do not go back to flagging one command.
And one RPC test asked for `detectors="ner"`, which no build without the extra can
answer, so it failed on every run — a model-backed test has to skip itself or ask
something the model is not needed for.

`.github/workflows/app.yml` is the expensive one and it does **not** run on pull
requests. Bundling is 8 minutes on macOS, 13 on Linux and 26 on Windows, three
times over, and it was running on every push to every open branch. It now runs on
a push to `main`, on a `v*` tag, and on `workflow_dispatch`. The trade is
deliberate: a change that breaks packaging is found just after it lands rather
than just before, and the engine workflow — which is what a pull request runs —
covers Windows so the class of bug that motivated the bundle on PRs is still
caught early. Do not add a `paths` filter to it: the same filter would apply to
the tag trigger, and a release tag whose commit touches nothing under `app/`
would silently skip the build that makes the release.

## The branching model

Gitflow, with one version authority under it. `docs/gitflow.md` is the runbook;
what follows is why it is shaped this way.

**Every artifact this project ever produced said `0.1.0`,** and that was the
absence of a mechanism rather than a stale bump: zero tags, zero releases, and
the version written by hand in **nine lines across eight files** that nothing
compared. `scripts/provenance.py`'s `refuse_duplicates()` was already tripping
over it, because two builds of one version put two hashes under one name.

**Three of the nine are lockfile entries, and that is what makes a partial bump
dangerous.** `engine/uv.lock`, `app/package-lock.json` (twice) and
`app/src-tauri/Cargo.lock` each record the local package's own version, and
`uv sync --locked` and `npm ci` *fail* when a manifest and its lock disagree —
so a bump that edits five files and not nine does not look wrong, it looks fine
until the gate breaks in somebody else's checkout. `scripts/version.py` writes
all nine and reads them back afterwards, because a regex that finds *something*
writes *somewhere* and says nothing.

**Lockfiles are edited in place, never regenerated.** `uv lock` and
`npm install --package-lock-only` can reach the network, and a project whose
premise is that it works offline must not need a registry to change its own
version number. The anchors are exact — the `version =` line of the
`[[package]]` block naming this project, and `package-lock.json`'s two — and an
anchor matching zero times or twice is an error rather than a best-effort write.

**One value, two spellings, and that is not cosmetic.** PEP 440 normalises
`0.2.0-dev.1` to `0.2.0.dev1`. `diagnostics.engine_version()` prefers
`importlib.metadata.version("freedocs")` and falls back to `__init__.__version__`
when frozen, so writing the SemVer spelling into the Python files makes a
checkout and a bundle report **different strings** — verbatim the split that
function was written to unify. So the three Python sites get PEP 440, the five
JavaScript/Rust sites get SemVer, and `version.py check` compares the *parsed*
value so the difference is not read as drift.

**The ordering is the whole reason develop may run ahead.** `0.3.0-dev.7` <
`0.3.0` < `0.3.1`. A development counter sorts below the release it leads to, so
`develop` can spend a whole cycle above `main` without ever reaching a number a
hotfix wants. `bump major|minor|patch` therefore always ends in `-dev.0`: a
version reached by bumping is never a version anything ships, and the release
number is settled by `release`, on the release branch.

**`Identity` still carries no version, and must not gain one.** `engine.rs` and
`lib.rs` argue that path and mtime are the distinguishing facts because two
bundles a day apart both say `0.1.0`. A real version does not retire that — two
bundles of `0.3.0-dev.4` still exist.

**The hooks are a seatbelt; the rulesets are the server half.** The repository
went public, which is what made protection available — before that
`/branches/main/protection` answered HTTP 403. Two rulesets now hold:
`main and develop` (no deletion, no force push, pull request only, code-owner
approval, merge commits only) and `release tags` (nobody creates, moves or
deletes a `v*`). The repository admin role bypasses both **always**, which is
the whole of "only the maintainer merges": `.github/CODEOWNERS` puts the
maintainer on every path, nobody else has write access, and a contribution
arrives as a fork's pull request against `develop`, merged locally with
`--no-ff` and a `feature/` subject so `post-merge` bumps.

Two things about that are deliberate. **The bypass is `always`, not
`pull_request`**: `post-merge` pushes its bump straight to `develop` and a
release is merged into `main` locally and tagged, and a PR-only bypass refuses
the first push of either. **The required checks are the pull-request
workflows' four jobs** — `test (ubuntu-latest, 3.10)`, `test (ubuntu-latest, 3.12)`,
`test (windows-latest, 3.12)` and `check` — and nothing from `app.yml`, which does
not run on a pull request, so requiring it would leave every one waiting forever.
They were added the day Actions came back; while it was off a required check was
one nothing posted. Squash and rebase merging are off because both remove
the merge commit `post-merge` keys on.

Dependabot targets `develop` (`target-branch` on every entry). Its pull requests
used to open against `main` with `main`'s version on the lockfile entries, so
each conflicted with `develop` on the version number. Security updates ignore
that setting and still target `main`; take those through a hotfix.

- **`post-merge` cannot fail a merge** — git ignores its exit status — so it does
  not try to. It bumps only when the branch is `develop`, `HEAD` is a merge
  commit, and the subject names a `feature/` branch. That last guard is why an
  ordinary `git pull`, whose subject is `Merge branch 'develop' of https://...`,
  does not inflate the counter on every fetch. When it cannot commit it puts the
  files back, because eight modified files nobody edited is a worse state to
  hand somebody than no bump.
- **The bump commit is built with plumbing, and two simpler ways were tried
  first.** Git runs `post-merge` *before* it clears the merge state, so
  `MERGE_HEAD` still exists: a partial commit is refused outright
  (`fatal: cannot do a partial commit during a merge`) and a full `git commit`
  would read `MERGE_HEAD` and give the bump a second parent, quietly making it
  another merge commit. Staging the bump earlier from `prepare-commit-msg` does
  not work either — git has already written the merge tree by then and ignores
  the index change, so the merge lands without the version in it. `write-tree` +
  `commit-tree` + `update-ref` consults none of that state.
- **`pre-push` can refuse, so it is where the enforcement went**: a drifted tree,
  a `main` carrying a development version, and a `v*` tag whose name does not
  match the commit it points at. The last one closes a real hole — `app.yml`
  hands `tagName` to `tauri-action` verbatim and checks it against nothing.
- **A merge in the GitHub web interface runs neither.** Stated in
  `docs/gitflow.md` rather than papered over; `pre-push` catches the drift on the
  next push whoever did the merge.

**The hook makes no network call, and the milestone is documentation.** Same
reasoning as `core/egress.py`: asking the GitHub API which milestone a pull
request carried would make a merge fail on a train. The trigger is the merge.

**Windows installers reject a prerelease version** — WiX needs a numeric
`X.Y.Z` — so `ci.py build` on Windows from a `develop` checkout fails in the
bundler. It does not affect CI, which bundles only on `main`, a `v*` tag or a
dispatch. A stated limitation, not a blocker.

## Conventions

- Comments explain *why*, especially where a simpler approach was tried and
  failed. The codebase is small; the reasoning is the part worth preserving.
- Docstrings state the failure mode a piece of code prevents, not what the
  signature already says.
- New entity types go in `core/findings.EntityType` plus a label in every locale
  of `core/policy.PLACEHOLDER_LABELS` that needs one — a locale falls back to
  English for anything it omits. Quasi-identifiers belong in `REPORT_ONLY`:
  removing a date silently hides residual risk instead of surfacing it.
- **The type says what a number is for; the country lives on the finding.**
  `NATIONAL_ID`, `TAX_ID`, `VAT_ID`, `COMPANY_ID` rather than one member per
  country per number, which would be an enum of several hundred with every entry
  spelled again in the placeholder table, the report, the corpus labels and the
  tests. The country reaches the report and never the placeholder: `[TAX_ID_DE_1]`
  would hand the reader of the scrubbed text one more thing to re-identify with.
- **Placeholders are English by default and the stems are per locale.** The reader
  of a scrubbed document is usually a language model. The country-issued types are
  not translated in any locale: one stem stands for twelve countries and every
  national name for it would be wrong on eleven.
- Never claim the output is guaranteed clean. `report.CAVEATS` states the limits
  and should be updated as milestones change what is actually true.
