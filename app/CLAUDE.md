# app/CLAUDE.md

The desktop app: the window, the Rust shell, packaging and the portable bundle.
The engine it drives, the pipe between them and the invariants are in
`engine/CLAUDE.md`; commands, branching and conventions in the root `CLAUDE.md`.

## The desktop app

```bash
cd app && npm install
npm run check          # svelte-check; also proves the four message catalogues complete
npm test               # vitest: offset arithmetic, plural rules, display names
npm run tauri dev      # see the note below before trusting which engine it used
CI=true npm run tauri build   # needs engine/dist/freedocs-engine to exist first

cd engine && uv run --with pyinstaller python packaging/build.py
```

**`tauri dev` does not necessarily run the engine you just edited.** `locate()` in
`src-tauri/src/engine.rs` prefers a bundled resource over the repository venv, and
a bundle left in `target/debug/freedocs-engine/` from an earlier
`packaging/build.py` wins. Symptom: the window is missing a feature the Python
gained after that bundle was built, which looks like a frontend bug and is not one.
Either delete that directory or set `FREEDOCS_ENGINE` to
`engine/.venv/bin/freedocs-rpc`, which beats both.

Two smaller things that cost time: `cargo` is often absent from a non-interactive
shell's PATH, and `tauri dev` dies with the shell that started it, so it needs
detaching to survive. And the engine is one long-lived process — after editing
`rpc.py` the running sidecar still has the old code, so restart the app rather than
reloading the webview.

The app holds **no rules**. Every judgement about what is confidential, what gets
removed and what the user is warned about lives in Python. Two places deciding
what an IBAN looks like is two answers that can disagree, so `app/src/lib/engine.ts`
carries messages and nothing else.

### How the window is put together

Three steps — File, Review, Result — on one route, under one bar across the top
(`TopBar.svelte`; it replaced a side rail, which cost a fifth of a 720px window). One route
because the wizard state is not addressable and a route change would drop the
in-memory `Inspection`, which cost a PDF extraction to obtain. Reachability is
**derived, never stored**: a step the user cannot be on cannot be the current
one, and two sources for that fact is a window showing Review with nothing to
review.

```
app.css                 the only global stylesheet: tokens, reset, focus ring
routes/+layout.svelte   chrome (theme, language), skip link, the two live regions
routes/+page.svelte     orchestrator: which step, what is reachable, the terminal failure
lib/app.svelte.ts       start(), the actions that cross view models, and their wiring
lib/vm/wizard           mode, step, what is running, the failure; a leaf, imports no view model
lib/vm/machine          capabilities, identity, doctor, coverage, OCR repair
lib/vm/options          countries, threshold, placeholder language, the local review
lib/vm/documents        the batch, inspections, placeholders, Undo's offer, every inspect
lib/vm/decisions        types left alone, kept/removed occurrences, named values (engine offsets)
lib/vm/run              the key file and its passphrase, the scrub, results, write anyway
lib/vm/terms            the term list: path, unlock, editor slice, the held passphrase
lib/vm/text, restore    the two other modes, each with its own one-call secret
lib/vm/review           per-file review state: selection, filter, block and segment caches
lib/platform.ts         the only Tauri imports besides engine.ts: dialogs, reveal, drop, window
lib/highlight.ts        PURE: blocks(), segment(), rebucket(), codePointOffsets()
lib/added.ts, findings.ts, errors.ts   PURE: what the screens used to work out inline
lib/i18n/               a typed message contract plus en, it, de, fr
lib/components/         the primitives; lib/screens/ the three steps and their panes
```

**The window is MVVM, and `npm run check` keeps it so.** Each view model is a
class with `$state` fields, getters and methods, exported as one instance; the
views read its fields and call its methods. Three rules, each a drift that
happened once without anyone deciding it (docs/plans/frontend-mvvm.md), are
checked by `app/scripts/layers.mjs` on every `npm run check`:

- **A view never binds into a view model field.** A binding writes the field
  without the view model knowing, which is how a passphrase could be set past
  the one method that clears it. A view uses a function binding,
  `bind:value={() => run.keyPassphrase, (v) => run.typeKeyPassphrase(v)}`, or a
  value plus an event. The list of view models is read from `lib/vm/`, so a new
  one is covered without editing the check. `review` is exempt: it is a plain
  `$state` object of discardable view state.
- **The operating system is reached through `lib/platform.ts`.** No other file
  but `lib/engine.ts` imports `@tauri-apps/*`.
- **The dependencies point one way.** `wizard` is a leaf; `documents` reads
  `decisions` and `options`; `run` reads `documents`; nothing reads `run`. What
  a view model may not import it reads through the host it is given by
  `attach(host)`, all of them wired at the bottom of `app.svelte.ts`, and no view
  model imports that module. Options are their own view model rather than part
  of `run`, because an inspection is asked with them too and `documents` reading
  `run` would be a cycle.

Secrets are private fields (`#keyPassphrase`, `#passphrase`) with a getter and a
`type…` method, never a public field. `lib/vm/session.test.ts` drives the view
models against `FakeEngine` (`lib/vm/testing.ts`), which sits at
`invoke('engine_request')` so the real `engine.ts` runs and every request body
is recorded; it pins the secrets' lifetimes, the text-mode request bodies and a
kept span past an emoji. Those are the frontend tests that are not pure-function
tests, and they test request bodies and state, never rendering.

**Tokens carry their measured contrast ratio as a comment.** There is no contrast
checker in this pipeline, so a number beside the token is the cheapest thing that
an edit can violate. Three tokens were rejected by that measurement rather than by
taste (while the brand was green): white on `#2f9e79` was 3.34:1, below what a
button label needs, so the fill became `#22785c`; `--text-3` was 4.26:1 and moved;
the `place` underline was 2.77:1 against its own tint. The petrol and lime that
replaced the green in December 2026 were measured the same way before any of
them was written down: the lime is 1.2:1 on white, so it is confined to dark
grounds, and the dark theme's accent label is dark (11.5:1).

**The brand is these tokens, and its sources are SVG.** `assets/brand/` holds
the mark, the app icon, the wordmarks and the social preview as SVG whose
letters are IBM Plex outlines (`scripts/brand_text.py`), because resvg and
GitHub both render without the font; every icon under `src-tauri/icons/`, the
favicon and the social PNG are generated from them, and `Logo.svelte` inlines
the same geometry so it follows the theme through `--accent` (brackets) and
`--text` (letters), or `--logo-bracket` / `--logo-ink` where the top bar sets
its own pair. No second palette exists, so a token change recolours the app
and the mark together. `assets/brand/README.md` has the rules, including the
one this palette adds: the lime appears on dark grounds only. **The brand's
source of truth is the separate repository `MarcoTribuz/freedocs-brand`**, whose
`tokens/tokens.json` measures every contrast pair in a build; `assets/brand/`
and these token blocks are this repository's copy of it, so change it there
first and carry the change here.

**Secondary text is a colour, not an `opacity`.** The old window built its whole
hierarchy from twelve opacity values. Opacity cannot be measured for contrast and
dims a border along with the text inside it.

**Dark mode is one attribute and two blocks.** `ssr = false` means nothing paints
before JavaScript, so `lib/theme.svelte.ts` resolves the preference and stamps
`data-theme` while it is being imported — before any markup exists. That is also
what lets a manual choice beat the OS in *both* directions, which a
`prefers-color-scheme` block cannot do without a second copy of the palette.
`system` stays a real third state: the media query is listened to.

**The window can repair a missing OCR layer, and still holds no rules.** Three
controls in the diagnostics pane — Copy beside each `Check.fix`, Check again, and
Locate Tesseract… — plus the same Locate under a refused scan, which is the moment
the user actually cares and used to be a dead end. Re-checking needs no restart
because `tesseract_binary()` and `tessdata_path()` resolve on every call.

Four decisions in there are load-bearing. **A refusal is a field in the
`use_tesseract` response, not a raised error**: an error would mean the window
rendered one message and then separately re-asked `capabilities`, and those two
answers could disagree — one payload carrying the refusal *and* the resulting
state makes that impossible, and there is no `force` parameter for the same
reason. **The refusal is an enum** (`not_executable`, `wrong_name`) so it is
translated, while the reason OCR is unavailable stays a quoted English sentence.
**Locate is gated on `caps.ocr_available`**, never on `check.name === 'OCR'` —
matching the engine's wording would be the window holding a rule about the
engine's naming, the mistake it already made once reading a colon in a detector
string. And **the remembered path is re-validated, not trusted**: it lives in
`localStorage` beside the theme, is re-applied only when the engine says OCR is
unavailable so a launcher's `FREEDOCS_TESSERACT` or a `PATH` binary still wins,
and goes back through `use_tesseract` every launch.

**`_adopt()` refuses a binary PyMuPDF cannot resolve by name, and the picker is
why.** It puts the candidate's *directory* on `PATH` and PyMuPDF looks up the bare
name, so before a person could choose the file the two were the same by
construction — `_SYSTEM_BINARIES` names it, and a script sets the variable. A
dialog breaks that: `tesseract-5.3.4` is runnable, so `ocr_available` went true
while PyMuPDF resolved something else or nothing. `_resolvable_by_name` decides
before the side effect, and the `_SYSTEM_BINARIES` loop binds rather than
returning, or one unadoptable leftover ends the scan and hides a real install.
Those two checks are also what bound the authority `use_tesseract` grants: the
target must already be executable *and* already be named `tesseract`, and nothing
reachable over the pipe writes such a file.

**The first-run screen lists the dependencies, and the OCR row can install on a
Mac.** `SetupList` shows Tesseract and Ollama with the engine's answer as each
state; the OCR row is `OcrRepair`, the same component the file step uses, so the
two cannot offer different repairs. `ocrAction` in `lib/setup.ts` maps
`ocr_available`, `ocr_install_command` and `ocr_installable` to Install, Copy or
Locate — pure, tested, and it never offers Install without a line to show. The
screen opens once for the list alone (`setup` phase, `freedocs.setup-seen`) when
the model is present and OCR is not; a machine that never reads scans must not be
nagged every launch.

**The macOS release updates itself through Sparkle, and nothing else does.**
`src-tauri/src/updater.rs` loads `Contents/Frameworks/Sparkle.framework` at run
time if it is there; only `tauri.updater.conf.json`, passed by `app.yml` on macOS,
puts it there. So the Store, `.deb`, portable and checkout builds have no updater
and the settings show no control: never add the framework to `tauri.conf.json`.
`SUEnableAutomaticChecks` is absent from `updater.Info.plist` because its absence
is what makes Sparkle ask first. The three commands are deliberately not `async`:
Sparkle must be called from the main thread. The feed is `appcast.xml` on the
release marked Latest, so publishing a draft as Latest is what ships an update.
The request comes from the shell, so the engine's `network_blocked` neither sees
nor describes it. `docs/updates.md` has the key, the measurements and the runbook.

**Ubuntu updates through apt, not through the app.** `app/packaging/apt.py` makes
each release a flat apt repository, and `tauri.apt.conf.json` puts the key and a
source with `Enabled: no` in the `.deb`. `linux/postinst` copies that source only
when it is absent, because the file in `/etc` is the person's answer. Do not
replace this with `tauri-plugin-updater`: it asks for the password itself.

**Which engine is answering is reported, and it is split by who knows.** Both
builds in the incident that prompted this called themselves `0.1.0`, so the
version cannot tell a stale sidecar from a current one — and a stale sidecar
reports a missing capability perfectly correctly, so it reads as a broken machine.
The engine's `Engine build` check says the version and whether it is frozen and
*nothing else*: in a checkout the shell spawns `freedocs-rpc` while
`sys.executable` is the interpreter, so an engine-side build date is the mtime of
Python. The route (`override`/`bundled`/`checkout`, recorded by `locate()` where
the choice is made), the path and the date come from Rust through `engine_status`.
Nothing calls a build stale — there is no reference point without the network call
this tool refuses — and comparing the sidecar's mtime against the app binary's was
rejected because `tauri build` does not promise to preserve resource timestamps.

**The engine names the install command, and runs exactly one kind.** `_PACKAGE_MANAGERS`
in `diagnostics.py` finds the manager this machine actually has, at absolute paths
for the `_SYSTEM_BINARIES` reason — under a Finder launch `shutil.which("brew")`
fails on a machine with Homebrew. This is *not* suppressed when frozen, and the
distinction from `_sync_fix` is the justification: what a packaged user should do
about a missing *extra* depends on a build shape the engine cannot see, while a
*platform* it can see and a system package installs the same way whatever build
asked.

Spawning a package manager was designed and refused, and on 13 October 2026
reopened for Homebrew alone: a first installation may reach an external source,
as the model download already does. `install_tesseract` takes no parameters, runs
only what `install_plan()` builds from the table for a manager in `_UNATTENDED`
(the two Homebrew paths — no `sudo`, no UAC), shows the exact line before it runs,
strips every `FREEDOCS_*` variable from the child, and returns its failure as a
field beside the post-install OCR state. It asks for `tesseract-lang` only when
the nine languages are not already in the directory OCR would use. The original
refusal, kept because every reason in it still bounds what was built:
`core/egress.py` patches
`socket.socket.connect` inside the engine, so an installer spawned by the shell is
a sibling process it cannot observe — the app would gain a network path while
`capabilities.network_blocked` kept reporting `true`, which is an enforced-looking
claim with the hole beside it, and the honest correction could only come from Rust
while that field comes from Python. Elevation is also not a subset of what
`engine_request` already grants, and only the macOS branch survived review at all:
Debian's `deb.depends` already makes the package manager the installer, and
Windows would ship untested. See M17 in `docs/security-review.md`.

**Every install command names the language data, and a test enforces it.**
`brew install tesseract` ships `eng` and `osd`; this engine asks for nine
languages, and `tessdata_path()` counts a directory holding *any* `.traineddata`
— so an English-only install makes `ocr_available` true while an Italian scan
reads badly, and a value OCR misreads fails its checksum and survives. Two related
gaps were recorded: `ocr_unavailable_reason()` naming *which* languages are
missing would change the single authority's contract, and is still open; the
`deb.depends` shortfall closed when the languages moved into the sidecar.

**Every installer carries the OCR languages, and the Windows ones carry
Tesseract.** Until 13 October 2026 none carried either: the spec bundles whatever
`engine/models/tessdata` holds, no workflow filled it, and `docs/intune.md` said
the MSI had nine languages when it had zero. `engine/packaging/tessdata.py` now
fills it from one pinned commit with a SHA-256 per file, `app.yml` runs it on all
three platforms, and `build.py` fails under `FREEDOCS_REQUIRE_TESSDATA` when a
language is missing from the bundle. On Windows,
`app/packaging/tesseract_windows.py` extracts `tesseract.exe` and its DLLs from
the pinned UB Mannheim installer with 7-Zip — extracted, never run, so the build
machine gains no registry entry — and `tauri.windows.conf.json` ships them as
`bin/`, which `portable_env()` already turned into `FREEDOCS_TESSERACT`. Windows
only, because that build is one self-contained directory; on macOS and Linux the
binary is a platform package linked against system libraries. The cost is size:
169 MB of language data in every sidecar, and 167 MB of Tesseract (uncompressed)
in the Windows installers.

**Python counts code points; JavaScript counts UTF-16 code units.** Inside the
BMP they agree, which is almost every document. With an emoji or a rare CJK
character they diverge by the number of surrogate pairs before the offset — and
then every highlight after it is misplaced *and* every `keep_spans` sent back
describes text the user never saw, so `core/overrides.py` either refuses the
decision as stale or keeps whatever moved into that range. `codePointOffsets`
converts for rendering only: `View.marks` holds UTF-16 offsets for slicing the
string, the engine's own offsets stay in `inspection.findings` at the same index,
and **a kept span is always built from the latter**. Sending a rendering offset
back to Python is the one mistake in this window that would look like nothing at
all. The old window never met this because it displayed `finding.text` and never
sliced by offset.

**A PDF is shown as its pages, and the window draws no geometry.**
`PdfPages.svelte` asks `render_page` for each page as it comes into view and
sends the findings' **engine** offsets; the engine answers with the picture and
the rectangles `write_back` will redact. Offered only when `inspection.pages`
is present — never by reading the format name — and the extracted text stays
one switch away, because OCR mistakes are seen there. The picture is the
unredacted page: a blob URL in memory, revoked when the pane goes, which is the
one reason the CSP gained `img-src 'self' blob:`. The review's keys are
`lib/keys.ts`, shared by both surfaces so the two cannot drift.

**A selection is a value to add, and the window decides only that it is one.**
Both surfaces carry selectable text — the extracted text, and on a PDF page an
invisible layer of the engine's own runs over the picture — and a right-click
on a selection offers one thing: add it to the values to remove, where the
sidebar's switch says (`SelectionMenu`, `addSelected`). `lib/selection.ts`
collapses whitespace and skips a value already being removed; the engine
matches it and reports what it found. Off in the model's view, where a
selection would hold placeholders.

**Text that is not the page is labelled.** The engine's `roles` (a shape's
name, alt text, a link's address, OCR'd picture text) are cut into their own
blocks by `blocks()` and drawn smaller with their name in words; `tidy` folds
stacks of empty lines in untouched text only, never inside a mark.

**A finding grows its block rather than being cut by it.** Half a mark is two
clickable things where the user sees one value, and neither half's offsets
describe it. Overlapping findings are a contract violation — the registry resolves
overlaps before anything reaches the wire — so the later one is dropped rather
than merged, and a test asserts every character is emitted exactly once.

**Roving tabindex, and the first mark is the tab stop when nothing is selected.**
Hundreds of buttons in the tab order makes Tab useless, so the marked text is one
stop and the arrows move inside it. The first version made every mark
`tabindex="-1"` in the empty-selection state, which left the document
unreachable from the keyboard; svelte-check's warning about the group handler is
what led to finding it.

**A mark's state is announced by a hidden prefix, not `aria-label`.** A label on a
button that contains text *replaces* that text, so the value itself would stop
being announced.

**Engine prose stays English, and the window says so.** Warnings, limitations,
caveats, review summaries and error messages are quoted inside an element
carrying `lang="en"`, with one line in the reader's language explaining that.
Translating them in Python was rejected: the test suite asserts on their content
and `Leak.describe()` is safety-critical prose; a locale is a property of a UI
session, not of a pipe that also answers the CLI and a report on disk; four
chances to soften a "not installed" into something that reads as "not required"
is four chances to ship a build that quietly finds less. The rule is **if it came
from an enum, translate it; if it came from an f-string, quote it** — entity
names, actions, stage names and country codes get real words, sentences do not.

**Two sentences became data so the window could say them, and the report did
not change.** On a real document the result screen quoted 31 lines of
`customXml/item3.xml — custom-xml-store: ...` and three copies of "a PERSON value
found by gliner2:person ... still appears 7x inside longer words", which nobody
outside this repository can read. `HiddenItem.kind` is now a closed set
(`HIDDEN_KINDS` in `formats/base.py`, refused at construction) and the window
groups it per kind with real words, the per-part English behind a toggle. The
inside-a-word case reaches the pipe as `inside_words` — the value, each whole
word it was left in, and a `Region` — and the matching English sentence is
dropped from the response's `warnings` so it is not said twice; `report.py`
still counts and still names no word. `Region` (`FormatHandler.region_of`) names
a part the way a reader would and carries a number only where the reader can
find it: a PDF page, a slide by its position in `sldIdLst` (a moved slide keeps
its file name), a sheet by its tab. **Never a Word page** — the file has none
until Word lays it out. The key map's "N placeholder(s) stood for a value
written more than one way" became `key_respelled` / `respelled` the same way,
found again by `respelled_note`. `tests/test_readable.py` pins both vocabularies
against the four catalogues, because nothing on the TypeScript side can see the
engine's list.

**Plurals go through `Intl.PluralRules`.** French puts zero in the singular and
the other three do not, which is measured in `plural.test.ts` — that single fact
is why the `(s)` suffix the old window used was wrong rather than merely ugly.

**The frontend tests are Node-only, and that is a scope decision.** Vitest covers
`highlight.ts`, `added.ts`, the plural rules, the display names and the catalogues,
plus the view models against a fake engine (above); there are
no component tests, because rendering a `Chip` to assert `aria-pressed="true"`
tests that Svelte writes an attribute we wrote. The discipline that replaces them
is to push logic out of components until they are too dumb to be worth testing —
the review screen's keyboard map is `nextFinding` in `highlight.ts` for exactly
that reason. No browser automation either: `tauri-driver` supports only Linux and
Windows, so a WebDriver suite would run only on the two platforms this app has
been built for and never launched on, and synthetic clicks are refused on this
machine anyway (`-25208`).

What is verified by hand and stated as such: dark-mode appearance, the entity
palette's distinguishability, that the highlight layer is actually smooth in the
webview (Node can only prove `blocks()` is linear), `prefers-reduced-motion`, and
every screen-reader announcement.

**A dead sidecar is noticed, reaped and replaced.** `Engine` holds
`Mutex<Option<Live>>` rather than a `Child` it never waits on. When the reader
thread reaches end of pipe it reaps the child — an unwaited one is a zombie for
the life of the app, and its exit status is the only account of *how* the engine
died — empties the slot, and **fails every request still waiting**. That last
part is the fix: those senders used to sit in the map untouched, so a request in
flight when the sidecar died waited out the full ten-minute `REQUEST_TIMEOUT`
with the window waiting with it. The next request starts a new process, lazily,
because a session that is finished with the engine should not pay for a model
reload it will never use. `MAX_RESTARTS` is 3: the realistic cause is a document
the parser cannot survive, and retrying that is a crash loop paying for a GLiNER2
load every time round.

No new notification. The failed request is how the window hears, because an event
nobody consumes is dead protocol and a fault that heals before the next request
is a fault worth not mentioning.

**Two orderings in there are load-bearing, and one of them was got wrong first.**
The process must be installed in the slot *before* its reader starts: the other
way round leaves a window where the sidecar dies, the reader reports it against
an empty slot, and the dead process is then written into that slot by the code
that started it — after which a request writes into a pipe nobody reads, no
reader remains to notice the end of it, and the call waits out the whole timeout.
That is the exact bug this work removes, reintroduced by the fix for it, and a
fake sidecar exiting on its first line is what found it. The other is the lock
order: `pending` is never held while taking `live`, and vice versa.

`Engine` knows nothing about Tauri any more — it is handed an executable, an
environment and a closure to notify through — which is what makes the above
testable at all: a `/bin/sh` script speaking two lines of JSON-RPC stands in for
the engine. **Unix only**, and stated as a gap: the behaviour under test has no
platform-specific code in it, but the fixture does. The executable and the
environment are resolved **once**, at startup, so a restart cannot silently
continue against a different engine than the session began with.

### Decisions, text mode and restore in the window

**The window gained controls, not rules.** `lib/vm/decisions.svelte.ts` collects spans and
strings and sends them; every judgement about what happens to them is in Python,
the same reason `app/src/lib/engine.ts` carries messages and nothing else. The two
`keep` controls are deliberately separate in the UI and on the wire: `keep` names
entity *types* to leave alone everywhere, `keep_spans` names single occurrences,
and one control for both would make "this Zurich is fine" mean "no location is
confidential". They are two visibly different controls in the detail panel for the
same reason.

That rule is also why two things in the window are read from the engine rather
than worked out locally. Which layer found a value comes from `Finding.layer`, not
from the shape of the detector string — the window used to read a colon as "the
model", which was the app holding a rule about the engine's naming and would have
started lying the moment a backend was renamed. And the example placeholder in the
advanced panel is composed by the engine's own `SurrogateAllocator`, so a preview
cannot promise `[PERSONA_1]` and produce `[PERSON_1]`.

Verified through `tests/test_rpc.py` rather than by driving the window, for the
reason at the top of that file — and note what could *not* be verified that way:
synthetic clicks are refused on this machine without accessibility permission
(`-25208`), so the in-window click-through has been seen to render but not seen to
be clicked.

**A kept span is built from the engine's offsets, never from the rendering
copy.** This is the frontend half of the same invariant and it has its own trap:
see "Python counts code points" under *The desktop app*. The offsets the
highlighter slices with are UTF-16 and the ones the engine indexes with are code
points, and they differ the moment a document contains an emoji.

**In the window, text mode borrows the review screen rather than copying it.**
The paste is `documents.files = ['pasted.txt']`, so `ReviewStep`, `DocumentText`
and every decision control are the scrub's own, and `documents.loadInspection` is the one
place that branches. The scrub mode's files are stashed on the way in and put
back on the way out. Reachability moved to `lib/steps.ts` so it is tested, and a
kept span is built by `keptSpanFor` from the engine's offsets, because pasted
text is where an emoji before a value is most likely.

**The window gained a mode, not a fourth step, and still holds no rules.** A
returned document arrives days after the scrub, so there is nothing to continue
from; each mode owns its own step order in `ORDER` and reachability stays derived.
The key-file controls sit with the *scrub* options because the engine writes the
file inside the `scrub` request — which is what keeps the mapping from ever
crossing the pipe into the window. Neither passphrase touches `localStorage`: they
live in private fields of `run` and `restore` for one call and are cleared in a `finally`, mode changes
included. The passphrase floor is **read from `capabilities`**
(`passphrase_min_characters`) and exists in the window only so the engine's
refusal is not the first the user hears of it; the engine wins. It used to be a
`const MIN_PASSPHRASE = 8` in the session module, which was the one rule this window
held: raising the floor in `core/mapping.py` left the window accepting eight
characters, the engine refusing inside the `scrub` request, and the failure
arriving after the scrubbed copies were written. With no capabilities answer yet
the window treats *no* passphrase as long enough, which disables the button rather
than restating the number.

**The term list's passphrase is the exception, and it is bounded by the unlock.**
The passphrase held by `TermsViewModel` (`lib/vm/terms.svelte.ts`) outlives a
single call because `terms_update` and `terms_import` re-open the file with it
before every save; dropping it would mean retyping it per entry. It is a private
field: the panel types into it through `typePassphrase`, never a binding, and
`app/scripts/layers.mjs` refuses a `bind:` into `terms.` so that stays true.
`forgetSecrets()` deliberately leaves it alone, since a scrub finishing is not
the list closing, and `terms.lock()` is the one place it is cleared — Lock,
Close, another file and a mode change all go through it, and
`lib/vm/session.test.ts` pins each of those against a fake engine. The
path is in `localStorage` and comes back locked; the entries never leave the
engine beyond the slice the editor shows. A finding from the list is told apart
by `detector === 'terms'` (`isFromTerms`), not by its layer, which is `H` like
the person's own.

**A refused scrub is no longer a dead end, and the value still never rides the
error.** Each leak in the refusal's `data.detail` and in the report carries
`start`/`end` — one occurrence in the *source* extraction, in code points — and
`lib/leaks.ts` names the value from the preview findings the window already holds
at those offsets. Both sides are the engine's numbers, so the UTF-16 trap does not
arise: nothing is sliced, two integers are compared. The result card lists what is
left with "Remove everywhere" (feeds the same `decisions.extraValues` as the "also remove"
box) and offers "Write this file anyway", which re-runs that one file with
`allow_leaks` and the options of the run it follows (`run.optionsFor`), and is then
badged "Not verified" — never the green line. It is disabled when a key file was
asked for and its passphrase has already been forgotten, because writing without
the key file would be a different run than the one chosen. The default is
unchanged: a survivor still writes nothing until somebody asks.

### Packaging

**Intune gets the MSI as a Win32 app, never the NSIS installer.** NSIS installs
per user by default and Intune installs as SYSTEM, so the app would land in a
profile nobody logs into. `app/packaging/intune.py` wraps the `.msi` and refuses
three things that would upload fine and fail later: a development version, an
MSI whose `ProductVersion` or `UpgradeCode` disagrees with this tree, and a
staging folder holding anything but the MSI. `bundle.windows.wix.upgradeCode` is
pinned to the exact value Tauri used to derive from `productName`, so a rename
cannot fork every installation and a pre-pin `v0.2.0` MSI is the same product.
The MSI path reaches PowerShell through an environment variable because
`-Command` appends trailing arguments to the script text — `$args` is empty and
the path becomes code, measured with `pwsh`. Nothing past the script's checks
has run on Windows; `docs/intune.md` holds the pilot table.

**The Store gets an MSIX made from the MSI, and the Store signs it.**
`app/packaging/msix.py` unpacks the `.msi` with `msiexec /a` (the installed
layout, nothing run) and packs it with the identity Partner Center assigned —
`MarcoTribuzio.FreeDocs`, `CN=B64CE17E-…`, display name `Marco Tribuzio` —
copied into constants and pinned by `test_msix.py`, because a typo is an upload
refused after a 26-minute build. The package for the Store stays unsigned; a
separate `-test.msix` is signed with a self-signed certificate whose subject is
that publisher, since Windows installs a package only when signer and
`Publisher` match, and the private key is deleted the moment it has signed.
`app.yml` installs that copy on the runner and removes it. It replaced
`msix_spike.ps1`, whose deeper checks (the engine run inside the package
context, the window spawning its sidecar) passed on 13 October 2026 and live in
the history. The Store listing, the submission and `runFullTrust`'s
justification happen in Partner Center, not in this repository.

**The Mac app is Developer ID signed and notarized, and the engine is signed
before Tauri sees it.** Tauri signs what it builds; the sidecar is a resource
directory of ~140 Mach-O files that PyInstaller signs only ad hoc, and
notarization refuses the app over any one of them. `app/packaging/sign_macos.py`
signs them inside-out (no `--deep`), found by header rather than extension
because torch ships `protoc` with none, and does nothing without an identity, so
a local unsigned build is unchanged. No entitlements: the hardened-runtime engine
passed the whole smoke test without one, and each one would be a protection
switched off. Details and the six secrets in `docs/packaging.md`.

One-dir, not one-file: a one-file bundle unpacks half a gigabyte of torch to a
temp directory on every launch. `tauri.conf.json` ships it as a resource and
`src-tauri/src/engine.rs` spawns the executable inside it, falling back to the
repository virtualenv so `tauri dev` works before any bundle exists.

**`packaging/build.py` must exercise the model, not just `capabilities`.** Every
format handler and detector backend imports lazily, and `NerDetector` is
constructed without touching gliner2 — so `capabilities` cheerfully reported the
NER layer present in a bundle that had no model stack in it at all, and the first
real document failed. The smoke test now inspects a sentence with a name in it and
demands a `PERSON` finding. Anything imported inside a function needs
`collect_submodules` in the spec; PyInstaller cannot see call-time imports.

**`tauri build` refuses Tauri crates and `@tauri-apps/*` packages a minor apart, and `tauri dev` does not check.** Dependabot moves the cargo and npm groups separately, so after a `tauri-safe` bump `Cargo.lock` was on `tauri` 2.13 and `tauri-plugin-dialog` 2.9 while npm held 2.12 and 2.8: the window ran fine in development and all three bundle jobs of the 2.0.0 release failed. Align the npm packages in the same branch as the crate bump, and dispatch `app.yml` before tagging.

**`CI=true` is required for `tauri build`.** The `.dmg` step runs AppleScript to
arrange icons in a Finder window; without Finder automation permission it fails
with `AppleEvent timed out (-1712)` after minutes of bundling. Tauri passes
`--skip-jenkins` when `CI` is set. The `.app` is unaffected.

**Multi-platform is built, not run.** `.github/workflows/app.yml` bundles macOS
arm64 (`macos-15`), Linux (`.deb`) and Windows on their own runners, because
neither PyInstaller nor Tauri cross-compiles, and all three are green. That means
the sidecar builds, the smoke test loads the model and the installer is produced
— it does not mean anyone has launched the result anywhere but macOS. Say "builds"
and not "works" for Linux and Windows.

Two platforms are absent and the reasons differ. **Linux ships a `.deb` and no
AppImage**: the `.deb` bundles fine and the run then dies in `failed to run
linuxdeploy` with no diagnostic of its own. **Intel macOS is not built at all**:
`macos-13` was retired and the job simply queued forever with no runner assigned
— which looks exactly like a slow build — while the replacement `macos-15-intel`
is a billed larger runner. Cross-compiling from arm64 would cover the Rust half
and not the sidecar, so an Intel bundle needs an Intel machine. Both are gaps
rather than decisions about who to support.

`macos-14` was working when it was replaced by `macos-15`. It is *deprecated*,
which is the state `macos-13` was in shortly before it stopped being assigned
anything, so a deprecated runner label is worth moving off before it becomes a
job that hangs instead of failing.

## The portable bundle

A fourth artifact per platform: unzip and run, no installer, no network. Built by
`app/packaging/portable.py` with `src-tauri/tauri.portable.conf.json` merged in,
run locally — **the CI steps are gated on a `BUILD_PORTABLE` repository variable
and off by default**, because a second bundling pass over a 2.3 GB tree on three
runners (macOS billed at 10x) emptied this repository's Actions allowance while it was private
the first time it ran. Gated rather than deleted, so a portable release is one
variable away. The feature is **additive by construction** — `tauri.conf.json` is untouched, `env.BUNDLES`
is untouched, and the portable CI steps are appended after the installer upload so
a failure here cannot cost installers that already succeeded. Verify that claim by
checking the `.dmg` is still a few hundred MB and not 1.5 GB, and that its
`Contents/Resources` holds no `ner-model`; if it grew, the model resource leaked
into the shared config. Verified after this landed: 366 MB, no `ner-model`. See `docs/portable.md`.

**The whole design follows from one fact: `GLiNER2.from_pretrained` accepts a local
directory.** Its `download_or_local` branches on `os.path.isdir`, so a portable
copy ships the weights as five plain files and points at them — no HF cache, no
redirected `HF_HOME`, no symlink farm (`snapshots/` is entirely symlinks into
`blobs/`, which `upload-artifact` drops and Windows zip either fails on or
duplicates). Because nothing is fetched, **the portable build needs no writable
state at all**, which is what makes a read-only AppImage mount and a macOS `.app`
non-problems. "Portable" reduces to resources resolved relative to the executable,
which `resource_dir()` already does in all three shapes.

**The engine is told, never asked.** `portable_env()` in `engine.rs` sets
`FREEDOCS_NER_MODEL`, `FREEDOCS_TESSDATA`, `FREEDOCS_TESSERACT` and — only
alongside a bundled model — `HF_HUB_OFFLINE`/`TRANSFORMERS_OFFLINE`. Only paths
that exist are passed and an already-set variable is never overwritten, matching
`FREEDOCS_ENGINE`. So an installer build's sidecar environment is unchanged. The
offline pair is not belt-and-braces: without it an air-gapped machine spends a DNS
timeout inside `from_pretrained` before reading weights it already has.

**`model_source()` raises on a path it cannot load.** Falling back to the pinned
repo id would be a silent 1.2 GB download on a networked machine and a 404 about a
repository nobody named on an offline one. It is resolved per call, not at import:
`load_backend` is `@cache`d, so a module-level `os.environ` read is taken once by
whichever caller was first — the same trap `DEFAULT_LABELS` carries.

**`FREEDOCS_TESSERACT` must also put its directory on `PATH`.** Nothing in the
engine runs Tesseract; PyMuPDF does, by shelling out, and it resolves the binary
through `PATH` with no argument for it — only for the language data. An override
that merely satisfied `tesseract_binary()` would make `capabilities` promise OCR
and then fail on the first scan, which is the bug that made
`ocr_unavailable_reason()` the single authority. Outside the Windows installers
the binary is not bundled — there it is a platform package — and the
`.traineddata` always are. The same rule governs `_SYSTEM_BINARIES`, which
is why both routes go through one `_adopt()`.

**`PATH` says how the process was started, not what is installed.** A macOS
`.app` opened from Finder inherits launchd's environment — `PATH` is
`/usr/bin:/bin:/usr/sbin:/sbin`, and `/opt/homebrew/bin` cannot get onto it
whatever the user installs next. So the bundle reported "the Tesseract executable
is not on PATH" on a machine where `brew install tesseract` had already succeeded,
and the same bundle worked from a terminal, which reads as a broken build. The
tessdata half was immune because `_SYSTEM_TESSDATA` was already a list of
locations; `_SYSTEM_BINARIES` is the binary half's, tried after
`FREEDOCS_TESSERACT` and after `PATH` so a build somebody chose still wins.
Reproduce a Finder launch without rebuilding:
`env -i PATH=/usr/bin:/bin:/usr/sbin:/sbin engine/.venv/bin/freedocs doctor`.
Fixed in Python rather than in `portable_env()` because the engine is the process
that needs the binary, one change covers CLI, sidecar, installer and portable
zip, and `set()` in `engine.rs` skips any variable already in the parent
environment — which `PATH` always is.

**A bundled payload can be incomplete in a way a downloaded one cannot** — a full
disk, a stick pulled mid-write. `core/model_manifest.py` owns the format because
`packaging/model.py` writes it and `diagnostics._weights()` reads it; sizes on
every `doctor`, hashes on `doctor --hashes` and on every **load**.

The load is the one that matters and it is hashes, not sizes. A truncated copy
fails deep inside `from_pretrained` and looks broken, which is bad but loud; a
payload whose bytes changed while its length did not **loads perfectly and detects
less**, and silently detecting less is this tool's defining failure. Measured: one
flipped bit in `model.safetensors` leaves `doctor` reporting `ok` and
`doctor --hashes` reporting the mismatch, and a scrub now refuses before loading.
0.7 seconds on the real 1.2 GB payload, once, beside a load that already takes
several. `verify_bundled` sits in `gliner_backend` next to that load rather than in
`model_source()`, which answers "where are the weights" and runs once per
`Scrubber`. Two things it does **not** refuse: a repository id, since the hub
checks its own blobs and the installer route must stay untouched; and a directory
with no manifest, since `FREEDOCS_NER_MODEL` is also how a developer points at a
checkout — no manifest means nobody claimed anything, not that the copy is damaged.

**`doctor`'s fixes are `sys.frozen`-aware and become absent, not rewritten.** What
a packaged user should do about a missing extra depends on which build they have —
a portable zip is replaced, an installer reinstalled — and the engine does not know
which it is inside. This closes the defect `rpc.doctor` used to admit in its own
docstring.

**The AppImage failure was probably FUSE, and that is still unverified.**
`linuxdeploy` is itself an AppImage and must mount itself; `ubuntu-22.04` ships
FUSE 3 only. But the first CI run with these fixes never reached `linuxdeploy` —
it died in `No space left on device` while copying resources, because the
artifact fits in the runner's 14 GB and the peak working set does not (a torch
venv, the sidecar, a cargo release tree, the `.deb`, and the model copied twice).
The cleanup step addresses the disk; whether FUSE was ever the problem remains
untested. `APPIMAGE_EXTRACT_AND_RUN=1` is the
fix that needs no FUSE and survives a runner image change, so it comes before
installing `libfuse2`. `NO_STRIP=true` is not caution: the spec sets `strip=False`
because the engine speaks on stdout, and a `linuxdeploy` strip would undo that
silently. The `.deb` step is left exactly as it was.

**Windows WebView2 has no stable download URL.** The fixed-version package is
published only under a per-version unguessable GUID and de-listed outside the two
newest releases, so CI reads `WEBVIEW2_FIXED_RUNTIME_URL` (a repository variable)
and skips when unset, with the build script saying so out loud. Hardcoding a URL is
a 404 waiting to happen; the evergreen installer is no use because it installs.
`adopt_bundled_webview()` runs at the top of `run()` and resolves `current_exe()`
rather than `resource_dir()`, because the loader reads the variable when the
builder creates the webview and `resource_dir()` needs a built `App`.

**Theme and locale are deliberately not portable.** They live in `localStorage`,
so in the webview profile under OS app-data. Redirecting that on macOS and Linux
would mean replacing `localStorage` with a file, reintroducing the async read at
boot that `theme.svelte.ts` exists to avoid — and with it the flash of the wrong
theme. Two enum values are not worth that.

**Licence: the model is Apache 2.0 and ungated**, so redistribution is permitted
and one-way compatible with AGPL-3.0. `packaging/model.py` writes the licence text
and a `NOTICE` beside the weights, generated by the script that produces the
payload so the two cannot drift.
