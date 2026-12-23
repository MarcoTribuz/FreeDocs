# The desktop app

```bash
cd app && npm install
npm run check          # svelte-check; also proves the four message catalogues complete
npm test               # vitest: offset arithmetic, plural rules, display names
npm run tauri dev
CI=true npm run tauri build   # needs engine/dist/freedocs-engine to exist first
```

Three steps — File, Review, Result — with the extracted document shown and every
finding marked in place. That is what makes the per-occurrence decision usable:
the sentence *around* a value is what says whether a city is a party's address or
a jurisdiction clause, which is the distinction the engine keeps `keep` and
`keep_spans` apart for. The marks are walkable from the keyboard, `x` excuses one,
and every decision goes back to Python to be judged there.

## The window as of 2.0

2.0 rebuilt the window; the engine underneath gained answers and no rules.

- **One bar across the top** replaced the side rail, which cost a fifth of a
  720px window. It carries the steps and the switch between removing values and
  putting them back. Pasting text is offered on the file step, as a way into
  the scrub, not as a third direction.
- **The file step is a page to drop documents onto.** Clearing the list can
  be undone.
- **The review is three panes that scroll on their own**: what was found,
  grouped by type, on the left; the document in the middle; the selected
  value's detail on the right. A PDF is shown as its pages, each finding
  outlined where the redaction will go (`render_page`), with the extracted
  text one switch away. A slide's shape names, alt text and OCR'd picture text
  are labelled as what they are rather than run into the body.
- **A selection is a value to add.** Right-click a stretch of the text, or of a
  PDF page, and add it to the values to remove. The engine matches it and
  reports what it found.
- **The term list lives in the review's sidebar** once one exists, and an
  entry can change type there.
- **Reading a file is shown as the engine's stages** — framing the format,
  reading the text, finding values — on a page in the middle pane while the
  side panes wait in place. A PDF shows its pages turning, counted from the
  engine's own `stage` notification. Nothing there is a percentage.
- **The result leads with the outcome**, and the safe action is the filled one.
- **Output never takes its source's name.** A scrubbed copy is written as
  `NAME (scrubbed).EXT` and a restored one as `NAME (restored).EXT` (the
  `(scrubbed)` is dropped first), so choosing the source's own folder as the
  destination can no longer overwrite the original. The CLI names its output
  the same way; this is the change that made the release a major version.

## The app holds no rules

Every judgement about what is confidential, what gets removed and what the user is
warned about lives in Python. Two places deciding what an IBAN looks like is two
answers that can disagree, so `app/src/lib/engine.ts` carries messages and nothing
else.

That rule is why two things in the window are read from the engine rather than
worked out locally. Which layer found a value comes from `Finding.layer`, not from
the shape of the detector string — the window used to read a colon as "the model",
which was the app holding a rule about the engine's naming and would have started
lying the moment a backend was renamed. And the example placeholder in the
advanced panel is composed by the engine's own `SurrogateAllocator`, so a preview
cannot promise `[PERSONA_1]` and produce `[PERSON_1]`.

The two `keep` controls are deliberately separate in the UI and on the wire:
`keep` names entity *types* to leave alone everywhere, `keep_spans` names single
occurrences. One control for both would make "this Zurich is fine" mean "no
location is confidential".

## What the window shows, deliberately

The detection layers actually loaded; whether OCR is available *and which half of
Tesseract is missing when it is not*; whether this build can write a key file at
all; what each country actually gets (the United
States has no check digit behind its numbers, and its chip says so); which rules a
raised threshold has silenced; every warning the engine raised; the hidden content
that was removed; and whether stage 6 re-opened the output and found nothing. A
build that quietly finds less has to say so.

Two things it deliberately does not do. **It never invents a percentage:**
progress counts files, stages and pages, because how long detection takes next to
extraction on an unseen document is not a fact the engine has. And **it does not
translate the engine's own sentences** — warnings, caveats, review summaries and
errors are quoted in English inside a window that is otherwise Italian, German,
French or English, with one line saying so. Translating them in Python was
rejected: the test suite asserts on their content, `Leak.describe()` is
safety-critical prose, a locale is a property of a UI session rather than of a
pipe that also answers the CLI, and four chances to soften a "not installed" into
something that reads as "not required" is four chances to ship a build that
quietly finds less. The rule is **if it came from an enum, translate it; if it
came from an f-string, quote it.**

## What this machine can do, and what the window can do about it

The pane lists every `Check` the engine reports and, until recently, could only
render them. It now carries three controls, and each is a control rather than a
rule.

**Which engine is answering, shown always.** The version comes from the engine;
the route it was found by, the path and its build date come from the shell that
started it. That split is not tidiness: in a checkout the shell spawns
`freedocs-rpc` while the engine's own `sys.executable` is the interpreter, so a
build date asked of Python would be the modification time of Python. The launcher
owns the identity of the thing it launched.

It exists because of a failure this window could not express. A sidecar built
before a fix reports the missing capability *perfectly correctly*, so it reads as
a broken machine rather than an old engine — and both builds call themselves
`0.1.0`, which is why the version alone could not tell them apart. Nothing here
calls a build stale: there is no reference point to compare against, and acquiring
one would mean the network call this tool refuses to make. It states the facts and
the reader draws the conclusion.

**Check again**, which re-asks `capabilities` and `doctor`. Both, because the
window shows both — the first drives the OCR badge, the second the pane. It works
with no restart because the engine resolves Tesseract on every call, so installing
it in a terminal and pressing the button is enough. Before this the only way to
see a machine that had gained Tesseract was to relaunch the app, and a stale
sidecar looked identical to a machine that never had it.

**Install**, on a Mac with Homebrew and only there. Where the engine publishes
`ocr_installable`, the file step and the first-run list show the exact
`ocr_install_command` with an Install button beside it, and `install_tesseract`
runs those words. Everywhere else the line needs `sudo` or UAC and gets Copy
instead. The window decides neither: `ocrAction` in `lib/setup.ts` maps the
engine's three fields to a control, and it never offers Install without a line to
show. M17 in `docs/security-review.md` has the bounds.

**Copy**, beside each fix. The command is quoted English in a `<code>` and copied,
not run from the pane — see `docs/scanned-pdfs.md` for why the window spawns no
package manager but Homebrew. No clipboard plugin: the Web Clipboard API needs no permission and no CSP
change, `execCommand` is the fallback for the two platforms this app has been
built for and never launched on, and the element was always selectable text
anyway.

**Locate Tesseract…** appears only when the engine says OCR is unavailable — on
`caps.ocr_available`, never on a name match against a check, because reading
`check.name === 'OCR'` would be the window holding a rule about the engine's
wording. The dialog carries no file filter: what counts as runnable differs by
platform and the engine already owns that question.

The engine judges the choice and answers with a **refusal in the response, not a
thrown error**. That shape is load-bearing. An error would mean the window
rendered one message and then separately re-asked capabilities, and those two
answers could disagree — one payload carrying the refusal *and* the resulting
state makes that impossible. The refusal is an enum, so it is said in the reader's
language; the reason OCR is unavailable stays an English sentence, quoted.

The remembered path lives in `localStorage` beside the theme and the locale, with
the same limit: it does not travel. It is re-applied at startup **only when the
engine says OCR is unavailable**, so a `FREEDOCS_TESSERACT` from the launcher, a
binary on `PATH`, or one of the usual install locations all win — a current
statement beats a memory. And it is validated again every time, because what is
remembered is the user's choice and never the engine's verdict.

The same **Locate** control appears under a refused scan. That is the moment the
user cares about OCR, and it used to be a dead end with the fix behind a
disclosure on another screen. The engine's sentence is still passed through
untouched; the error's code decides which controls appear beneath it, never what
it says.

### The first-run list

The first-run screen also lists what else this computer has: reading scanned PDFs
(Tesseract) and the optional local review (Ollama), each with the engine's answer
as its state. The OCR row carries the same `OcrRepair` component as the file step —
Install or Copy, Check again, Locate — so the two places cannot offer different
repairs. The review row has no action: it is optional and gigabytes, and the
window never installs it.

The screen opens for the model, as before, and now also once for the list alone:
when the model is present and OCR is not, a `setup` phase opens on first launch
and Continue records it as seen (`freedocs.setup-seen` in `localStorage`). Seen
once is enough — a machine that never reads scans is a normal machine, and a
screen that reopened every launch would be closed unread. While an install runs
the screen's other buttons are disabled: the engine serves one request at a time,
so a model download pressed meanwhile would only queue behind it.

## Two directions, as a mode rather than a fourth step

The bar across the top carries a switch — remove values, or put them back —
beside the steps rather than inside them. Restoring is not the continuation of a scrub: the document
comes back from the model days later, and there is nothing in the session to
continue from.

Each mode owns its own step order (`ORDER` in `lib/app.svelte.ts`), which is what
keeps the rule below intact. Restoring has **two** steps, not three with one greyed
out: there is no review step because the decisions were made in the scrub that
produced the key file, and a locked third step would promise one. So "step 2 of 2"
is announced when restoring, and `3` addresses nothing there.

The key-file controls live with the **scrub** options, before the run, not on the
result screen after it. The engine writes the key file inside the `scrub` request,
which is what keeps the placeholder-to-value mapping from ever crossing the pipe
into this window — so the choice has to exist before the request is sent. The
result screen then says where the file went; the warning about what it is stays
where the decision was made, because a warning that arrives after the file exists
is a warning about something already done.

Three details worth not undoing:

- **The control is disabled, not offered and then refused**, when
  `capabilities.mapping_available` is false, with the engine's own sentence beside
  it. That is the `ocr_unavailable_reason()` bug one feature over.
- **Neither passphrase touches `localStorage`.** They live in `session` for one
  call and are cleared in a `finally`, including when the mode changes. The theme
  and the locale are two enum values and are persisted; this is the key to every
  value in the document and is not.
- **The window re-checks nothing it can be told.** `MIN_PASSPHRASE` exists here
  only so the engine's refusal is not the first the user hears of it; the engine
  refuses a short passphrase either way, and it wins. What was matched, what was
  left alone and what did not come back are all the engine's answer, rendered.

## How it is put together

One route, under one bar across the top — because the wizard state is not addressable and a route
change would drop the in-memory `Inspection`, which cost a PDF extraction to
obtain. Reachability is **derived, never stored**: a step the user cannot be on
cannot be the current one, and two sources for that fact is a window showing
Review with nothing to review.

```
app.css                 the only global stylesheet: tokens, reset, focus ring
routes/+layout.svelte   chrome (theme, language), skip link, the two live regions
routes/+page.svelte     orchestrator: which step, what is reachable, terminal failure
lib/app.svelte.ts       the session: caps, files, inspections, results, options, actions
lib/review.svelte.ts    per-file review state: selection, filter, block and segment caches
lib/highlight.ts        PURE: blocks(), segment(), rebucket(), codePointOffsets()
lib/i18n/               a typed message contract plus en, it, de, fr
lib/components/         the primitives; lib/screens/ the three steps and their panes
```

**Tokens carry their measured contrast ratio as a comment.** There is no contrast
checker in this pipeline, so a number beside the token is the cheapest thing an
edit can violate. Three tokens were rejected by that measurement rather than by
taste (while the brand was green): white on `#2f9e79` was 3.34:1, below what a
button label needs, so the fill became `#22785c`; `--text-3` was 4.26:1 and moved;
the `place` underline was 2.77:1 against its own tint. The petrol and lime that
replaced the green in December 2026 were measured the same way before any of
them was written down: the lime is 1.2:1 on white, so it is confined to dark
grounds, and the dark theme's accent label is dark (11.5:1).

**Secondary text is a colour, not an `opacity`.** Opacity cannot be measured for
contrast and dims a border along with the text inside it.

**Dark mode is one attribute and two blocks.** `ssr = false` means nothing paints
before JavaScript, so `lib/theme.svelte.ts` resolves the preference and stamps
`data-theme` while it is being imported. That is also what lets a manual choice
beat the OS in *both* directions, which a `prefers-color-scheme` block cannot do
without a second copy of the palette. `system` stays a real third state.

**Plurals go through `Intl.PluralRules`.** French puts zero in the singular and
the other three do not, which is measured in `plural.test.ts` — that single fact
is why the `(s)` suffix the old window used was wrong rather than merely ugly.

## The one silent trap: two coordinate systems

**Python counts code points; JavaScript counts UTF-16 code units.** Inside the BMP
they agree, which is almost every document. With an emoji or a rare CJK character
they diverge by the number of surrogate pairs before the offset — and then every
highlight after it is misplaced *and* every `keep_spans` sent back describes text
the user never saw, so `core/overrides.py` either refuses the decision as stale or
keeps whatever moved into that range.

`codePointOffsets` converts for rendering only: `View.marks` holds UTF-16 offsets
for slicing the string, the engine's own offsets stay in `inspection.findings` at
the same index, and **a kept span is always built from the latter**. Sending a
rendering offset back to Python is the one mistake in this window that would look
like nothing at all.

## Two smaller decisions in the marked text

**A finding grows its block rather than being cut by it.** Half a mark is two
clickable things where the user sees one value, and neither half's offsets
describe it. Overlapping findings are a contract violation — the registry resolves
overlaps before anything reaches the wire — so the later one is dropped rather
than merged, and a test asserts every character is emitted exactly once.

**Roving tabindex, and the first mark is the tab stop when nothing is selected.**
Hundreds of buttons in the tab order makes Tab useless. The first version made
every mark `tabindex="-1"` in the empty-selection state, which left the document
unreachable from the keyboard. And a mark's state is announced by a hidden prefix,
not `aria-label`: a label on a button that contains text *replaces* that text, so
the value itself would stop being announced.

## The protocol

`freedocs/rpc.py` is the contract: newline-delimited JSON on stdin/stdout, one
object per line, requests carrying an `id` and progress arriving as notifications
without one. It is tested by `tests/test_rpc.py` because the protocol is all the
app can see, and it is far cheaper to test than the app.

**The engine is a pipe, never a socket.** It reads and writes files named by
whoever is on the other end, so its only safe caller is a parent process that
already has the user's permission. One process serves the whole session: loading
GLiNER2 takes seconds and running it takes milliseconds.

**The channel carries values; the disk must not.** `inspect` returns the matched
text, because a preview that cannot show what is about to be removed is not a
preview, and that is fine down a local pipe. The JSON report, which does reach
disk, carries counts and positions only.

**The preview text is opt-in, one blob, and capped.** `include_text` makes
`inspect` return the whole extracted document, which is a *superset* of the
matched values: it contains the confidential text no layer detected. So a caller
that renders no preview never receives a document, and the text must never reach a
report, a warning or an error's `data` block. `MAX_PREVIEW_CHARS` truncates and the
response says so; **the finding list is never truncated with it**, because a
finding hidden to make the numbers agree is the failure this feature must not
introduce.

**The document as the model will read it comes from `preview`.** `preview` and
`preview_text` take `inspect`'s parameters, run its stages, then the scrub's own
`_decide` through `Scrubber.placeholders`, and answer with each rewritten
finding's span and placeholder — no value, no write. The window shows that view
without composing a placeholder, which would be a rule: its numbering is the
allocator's, and a preview that numbered on its own would promise `[PERSON_2]`
where the file says `[PERSON_1]`. A separate request rather than an `inspect`
field because most inspections are never shown that way. `tests/test_preview.py`
pins the one property that makes it honest: the placeholders put in at their
spans give exactly the text the scrub writes.

**Extractions are cached per `(path, mtime, size)`, four at a time.** Every kept
occurrence re-inspects, because propagation means one decision can change other
findings and the window is not allowed to guess the new answer — and without the
cache that re-OCRs every page of a scan for a file that has not changed. A file
whose size or modification time moved is read again: serving old text would show a
preview of a document that no longer exists.

**Progress is two notifications, and neither claims a percentage.** `progress`
counts files; `stage` says where inside one file the run is. `index`/`count`
counts *stages*, and `done`/`of` appear only where a stage has a real unit (pages,
so far). `count` comes from the plan the run is executing — six stages, seven with
a reviewer, three for an inspection — which is also why `capabilities` publishes no
stage list: a stepper drawn from one would be wrong for two of those cases. Stage
names are a closed vocabulary pinned by a test, because the window translates them
by key.

**A cancel button needs a reader thread, and is out of scope.** `serve()` is
`for line in source:`, so while a request runs nobody reads stdin and a `cancel`
sits in the pipe buffer until the request it named has finished. Doing it properly
means a daemon reader thread, a cancel that names the request id, writes staying on
the main thread, and `test_stdin_closing_still_ends_the_session` written *first*.
Until then the way out is killing the sidecar — and the extraction cache removes
most of the wait that made the button feel necessary.

## Tests: Node-only, and that is a scope decision

Vitest covers `highlight.ts`, the plural rules, the display names and the
catalogues. There are no component tests, because rendering a `Chip` to assert
`aria-pressed="true"` tests that Svelte writes an attribute we wrote. The
discipline that replaces them is to push logic out of components until they are
too dumb to be worth testing — the review screen's keyboard map is `nextFinding` in
`highlight.ts` for exactly that reason.

No browser automation either: `tauri-driver` supports only Linux and Windows, so a
WebDriver suite would run only on the two platforms this app has been built for and
never launched on, and synthetic clicks are refused on this machine anyway
(`-25208`).

What is verified by hand and stated as such: dark-mode appearance, the entity
palette's distinguishability, that the highlight layer is smooth in the webview
(Node can only prove `blocks()` is linear), `prefers-reduced-motion`, and every
screen-reader announcement.

## Two things that cost time during development

**`tauri dev` does not necessarily run the engine you just edited.** `locate()` in
`src-tauri/src/engine.rs` prefers a bundled resource over the repository venv, and
a bundle left in `target/debug/freedocs-engine/` from an earlier
`packaging/build.py` wins. Symptom: the window is missing a feature the Python
gained after that bundle was built, which looks like a frontend bug and is not
one. Either delete that directory or set `FREEDOCS_ENGINE`:

```bash
cd app && FREEDOCS_ENGINE=../engine/.venv/bin/freedocs-rpc npm run tauri dev
```

**The engine is one long-lived process.** After editing `rpc.py` the running
sidecar still has the old code, so restart the app rather than reloading the
webview. And `cargo` is often absent from a non-interactive shell's PATH.

## What the app tells the engine

`locate()` is not the only thing `src-tauri/src/engine.rs` resolves from the
resource directory. `portable_env()` builds the sidecar's environment from what is
actually beside the app — `FREEDOCS_NER_MODEL`, `FREEDOCS_TESSDATA`,
`FREEDOCS_TESSERACT`, and the offline pair `HF_HUB_OFFLINE` /
`TRANSFORMERS_OFFLINE` — so a portable copy reads bundled weights instead of
downloading them.

This is not the app growing a rule. It holds no opinion about being portable and
never works it out: it passes paths that exist and withholds paths that do not,
which is the rule `_tessdata_candidates()` in the engine already followed. Every
judgement about what those paths mean stays in Python. An already-set variable is
never overwritten, so the `FREEDOCS_ENGINE` trick above has siblings — pointing
`FREEDOCS_NER_MODEL` at a checkout's `engine/models/ner` works in `tauri dev`
without building anything.

Full layout, per platform, in [portable](portable.md).

## The reverse path in the window

Picking the returned document, its key file and the passphrase, then a result
screen listing what came back, what the key file knew and the document did not, and
what looked like a placeholder and was left alone. `ok: false` does **not** empty
that screen: the engine wrote the restored file either way, so the path is always
shown and the failure is stated beside it rather than instead of it. See
[the reverse path](restore.md).

## The term list in the window

One card, `TermListPanel.svelte`, on the file step and on the review step: before
a file is loaded so the first preview can already use it, and in the review's
sidebar once a list is open, beside the preview where its effect shows. Open… or New…, a passphrase, then an editor: search,
add a value with an entity type, remove, Import… and Export…. The entries stay
in the engine; the window holds only the slice on screen, and a search asks the
engine again rather than filtering a copy. See [the term list](terms.md).

**The passphrase is kept for the life of the unlock**, and it is the one secret
this window keeps past a single call. Every save re-opens the file with it,
because a save under a mistyped passphrase would re-key the list and succeed, so
dropping it after the unlock would mean retyping it for every entry added. It is
cleared by `lockTerms()`, which Lock, Close, choosing another file and a mode
change all go through, and it is never in `localStorage`. The *path* is, beside
the Tesseract path, and it comes back locked: the unlock is what validates it.

**The toggle is on as soon as a list is unlocked**, and unlocking, locking,
toggling and every edit re-inspect the open documents, because a preview
computed without the list is a preview of a different scrub. A finding the list
put there says so ("your firm's term list", detector `terms`), and the preview
and the result both show `M of N entries` from the engine's counts and nothing
about the entries that did not match.

**Export is two clicks with the cost between them.** The first names what an
unencrypted file means; the second opens the save dialog. The engine's own
warning is quoted beside the path afterwards. Import shows the "delete the source
file" notice until dismissed, translated from the `delete_source` flag; neither
the window nor the engine deletes the file.

`dialog:allow-save` came back into the capability for this: a new list and an
export both name a file that does not exist yet.

**Change passphrase… asks for the current one again**, rather than using the one
the window holds: an unlocked window left on a desk should not be enough to lock
its owner out of the list. The held passphrase is replaced only when the engine
says the re-seal worked, since every later save re-opens the file with it.

One gap, stated. **A restarted sidecar has locked the list** while the window
still shows it unlocked, and the next preview fails with the engine's
"the term list is locked" rather than the window noticing first; Lock and unlock
again.

## Pasted text, as a third mode

Paste text → review it → scrubbed text to copy → paste the reply → values back.
A mode, `'text'`, with the scrub's three steps. Only the first screen is new
(`TextStep.svelte`, a text area); the review screen is `ReviewStep.svelte`
unchanged, because the paste is its one "file" under the engine's own name
`pasted.txt` and `loadInspection` asks `inspect_text` instead of `inspect`.
Kept spans are built from the engine's offsets by `keptSpanFor` in `steps.ts`,
which is tested with an emoji in front of the value — pasted text is where emoji
are.

**The scrub mode's files are set aside, not cleared.** Borrowing `files`,
`inspections` and the decisions is what lets the review screen be reused, and
putting them back on the way out is what keeps a loaded batch from vanishing
because somebody pasted a paragraph in between. A file dropped on the window in
text mode is ignored.

**Where the mapping goes is chosen per text, beside the preview**, in place of
the key-file card: nothing (the default), kept until FreeDocs closes (the engine
holds it under a handle), or a key file. Not remembered, because a remembered
"keep" is a default nobody chose. The handle is released on New text, on a new
inspection of the paste, on a mode change and when the sidecar ends. The result
step shows the scrubbed text read-only with Copy — a failed copy is announced,
because it pastes the previous clipboard into a model — and, when there is a way
back, a text area for the reply. A key file asks its passphrase again at restore
time and drops it afterwards; a failed scrub shows no text at all.

**Steps are pure now.** `ORDER` and the reachability rule moved to `steps.ts` so
`vitest` covers them; `+page.svelte` and the top bar read from there. The term list
stays unlocked across scrub and text mode and is locked on entering restore mode,
which uses none.

Stated gaps: a reply to a text sealed into a key file on another day is restored
in restore mode from a saved file, not pasted; the window close does not send a
`forget`, because the sidecar ends with the window.

