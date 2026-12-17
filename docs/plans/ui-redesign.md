# Redesigning the window

Status: proposed, 16 December 2026. Nothing here is implemented.

**Decided:** direction B, "Sheet", from the three explored on 16 December. The
document is a white page on a deep-green ground, the findings are grouped by type
beside it, and one switch shows the page the way the model will read it, with the
placeholders in place. A and C are not pursued.

**Decided:** the window must work at every size it can be given. Today it does
not: made smaller, the layout falls apart. That is a defect of the redesign's
scope, not a later polish item.

## Why

Two audits ran on 16 December against `app/src`, read-only: the Web Interface
Guidelines (vercel-labs, pinned snapshot) and the Impeccable critique rubric for an
"operate" surface. They scored the window 24/40 on Nielsen's heuristics and found
about 60 line-level problems. The ones that shape this plan:

1. The review side column is `position: sticky` and taller than the viewport, so
   the key file and the term list cannot be reached until the document ends
   (`ReviewStep.svelte:346`). P0.
2. Scrub is only in the header, scrolls away, and is disabled without a reason.
3. The result screen has no primary action. "Verified", the trust moment, is the
   smallest text on it. The caveats are a wall of blue that reads as an alarm.
4. On a refused scrub, "Write anyway" is the only filled button, and there is no
   "remove these and scrub again".
5. `clearFiles()` behind "Clear", the file ✕ and "Start again" discards every
   decision with no undo.
6. The keyboard model (j/k/x/a/f, 1/2/3) exists and is invisible: it is only in
   `sr-only` text (`DocumentText.svelte:296`).
7. Engine vocabulary reaches the reader: `gliner2:organization`,
   `word/document.xml`, `L1 + L2`, `0.97`, bare country codes.
8. The drop zone is the fourth thing on the file step, under badges and callouts.
9. `--text-3` on `--bg-subtle` is 4.43:1. The dark `--danger` with a white label
   is 3.8:1. Kept marks lose their focus ring. Table rows cannot be selected from
   the keyboard.
10. The mode switch overflows in German and French (`StepRail.svelte:65`).
11. Systemic: 12 uppercase micro-label rules, `--text-xs` used 43 times and
    `--text-3` 44 times, boxes inside boxes, three hand-made segmented controls,
    `.hint` redefined in 11 files.

Worth keeping, named by both audits: the document view with entity marks, the
measured entity palette, roving-tabindex review, the refused-scrub path that names
the survivors, quoted engine prose, the first-run screen.

## The window at every size

`tauri.conf.json:16-19` opens the window at 1100×760 and allows it down to
720×520. Every layout below is designed at three widths, and a preview of each is
approved before code: **720** (the minimum), **1100** (the default) and **1440**.

What breaks today. Measured in R0 on 16 December with the real frontend,
replaying recorded engine responses for two corpus documents (`engine/corpus/it.txt`
and `de.txt` with their labels stripped: 111 and 150 findings), at exact viewport
sizes, in Italian:

| Viewport | What happens |
|---|---|
| 1100×760 (default) | The document column is **460px** wide, and the side column is 320px. The side column is **1101px** tall and sticky in a 760px viewport, so its lower half (key file, term list) is out of reach until the document ends. In the rail, "Rimettere" is clipped and "Incolla testo" wraps onto two lines. In French the three mode buttons grow to 53px tall. |
| 900×760 | The pane drops to one column (`ReviewStep.svelte:340`). With a value selected, its decision panel begins at **y = 5801px**, after the entire 6300px document. Nothing on screen says where it went. |
| 720×520 (minimum) | The rail stacks above the content (`+page.svelte:274`). The main area begins at **y = 359px** and the document at **y = 497px**, so 23px of document is visible in a 520px window. The result screen's heading starts at y = 364. |

Also seen in R0:
- The result says "137 valori rimossi" and, one line below, "tutti i 121 valori
  non ci sono più". These are probably occurrences against distinct values, but
  the screen does not say so. To check against the engine's fields before
  rewording, not by guessing in the window.
- A mark followed by a full stop can leave the stop alone at the start of the next
  line (`CHE-116.281.710` then "."). The page view must not break between a mark
  and its trailing punctuation.

The method is repeatable and touches nothing in the repository. Record the
responses once over the pipe (never a socket: `rpc.py`). Serve the frontend with
a scratch Vite config whose middleware adds a stub for `__TAURI_INTERNALS__`.
Load it in a same-origin iframe of exact size, because a browser window cannot
be trusted to resize. R1 previews and every later phase are checked the same way
at 720, 900, 1100 and 1440.

The rules the new layout follows:

| Width | Rail | Findings list | Page | Detail |
|---|---|---|---|---|
| ≥ 1180px | column | column | centred, max 680px | column |
| 900–1180px | column | becomes the filter row above the page | fluid | column |
| 720–900px | collapses to a top bar with a menu | filter row | fluid, full width | a panel that slides over the page from the right; Esc closes it and focus returns to the mark |

- Nothing is ever placed *after* the document that the user needs *while* reading
  it.
- Scrub stays reachable at every size: in the top bar, never only at the end of a
  scroll.
- Each pane scrolls on its own (`overflow: auto` inside a viewport-high shell). The
  page does not scroll as a whole, so nothing sticky can grow past the viewport.
- At 520px tall, the header is one line.
- Media queries on the viewport only: `@container` is unavailable in Safari 14,
  the oldest webview the app supports.
- Long names (file names, the de/fr mode labels, a 40-character company) are
  tested at 720px in all four languages. Truncation always comes with the full
  text in `title`.

## Rules this work must obey

These come from `CLAUDE.md`, `app/CLAUDE.md` and the code. A redesign is exactly
when they get broken without anyone noticing.

1. **The window holds no rules.** Restyling a decision control must not move any
   judgement into TypeScript. `app/src/lib/engine.ts` carries messages and nothing
   else. The "as the model will read it" view shows placeholders **the engine
   composed**: it either asks the engine for them or shows nothing. It never builds
   `[PERSON_1]` itself. That mistake was already made once and fixed:
   `SurrogateAllocator` composes the advanced panel's example for this reason.
2. **Offsets are code points, rendering is UTF-16.** Any new mark, placeholder or
   selection rendering goes through `codePointOffsets` (`lib/highlight.ts:48`).
   Any span sent back is built by `keptSpanFor` (`lib/steps.ts:58`) from the
   engine's offsets. A placeholder view that replaces text changes every later
   rendering offset, so it is a **separate rendering**. It is never a mutation of
   the marks the decisions are taken on.
3. **Safari 14.** `minimumSystemVersion: 11.0` (`tauri.conf.json:48`) means no
   `oklch()`, `color-mix()` or `@container`. Colours stay hand-tuned hex.
4. **CSP** (`tauri.conf.json:24`). `default-src 'self'` permits a font file
   shipped inside the app and forbids any fetched one. Direction B's two typefaces
   (IBM Plex Sans and Source Serif 4, both OFL) are vendored as `.woff2` under
   `app/static/fonts/`, with their licences beside them. They are never linked
   from Google Fonts: that would be a network call from an app whose premise is
   that it makes none.
5. **Tokens carry measured contrast.** Every new colour in `app.css` gets its
   ratio as a comment, measured, not estimated. Direction B's ground (`#0f2a22`)
   and its secondary text (`#8fb3a6`) are measured before they are committed.
6. **The brand is the tokens, and its sources are SVG** (`assets/brand/README.md`).
   A new ground colour is a brand change: the mark, the icons and the social
   preview are regenerated from the SVG sources. The mark is never recoloured in a
   component.
7. **Dark mode is one attribute and two blocks** (`lib/theme.svelte.ts`). B's
   ground is already dark, so the question is what the *page* does in dark mode
   (see Open questions). Both themes are designed. The dark theme is never left
   for later.
8. **Engine prose stays English, quoted with `lang="en"`.** Moving the caveats into
   a quieter "what this does not guarantee" section changes their weight, never
   their words.
9. **Secondary text is a colour, not `opacity`** (`app/CLAUDE.md`). The audit found
   `opacity: 0.85` in `Callout.svelte:95`, and it goes.
10. **Frontend tests stay Node-only, and logic leaves components.** New behaviour
    with a decision in it (breakpoint state, the undo window for `clearFiles`,
    keyboard maps) goes into a pure, tested module, as `nextFinding` did.
11. **Additive where it ships.** The redesign changes the look, never what is
    written to disk or sent over the pipe. `tests/test_rpc.py` passes unchanged.

Do not unify:

- `keep` and `keep_spans`. They stay two visibly different controls ("leave
  here" and "leave every organisation") even after the restyle.
- The term list's passphrase lifetime and the key file's. They have different
  owners on purpose (`forgetSecrets()` versus `lockTerms()`).

## The work

In order. Each phase ends with the gate (`python3 scripts/ci.py check`),
`npm run check` and a look at 720, 1100 and 1440 in both themes.

**R0: measure.** Done, 16 December. The results are in the table under *The
window at every size*.

**R1: previews.** In direction B, at 720, 1100 and 1440, light and dark: File,
Review, Result (verified), Result (refused), the text mode, restore, first run.
Approved before any code.

**R2: foundation.**
- New tokens: B's ground, its text tiers and the page.
- Vendored fonts and a widened type scale: 12/14/16/20/26, plus a serif size for
  the page.
- One `SegmentedControl` and one `Toggle` replace the three hand-made controls.
- Badges stop looking like chips.
- Fix the contrast failures from the audit.
- `.hint`, `.mono` and `.head` become shared primitives, not 12 local copies.

**R3: shell and responsive layout.** The viewport-high shell with panes that
scroll themselves, and the three-width layout table above. Language and theme
move into a settings menu in the rail; the 3rem bar goes.

**R4: review.**
- The page view, and the "as the model will read it" view, which needs the engine
  to return its placeholders (rule 1).
- The findings grouped by type, which also act as filters.
- The detail panel holds only the decision and "also remove".
- The key file and the term list move out of the side column. The term list gets
  one home instead of three.
- A visible shortcut line and a `?` sheet.

**R5: result.**
- "Verified" becomes the headline.
- Open the folder is the primary action.
- The caveats move into a quiet section with the same words (rule 8).
- On a refusal: "Remove these and scrub again" is primary, and "Write anyway" is
  demoted.

**R6: file step.** The drop zone comes first, with a drag-over state. One trust
line. Machine status goes into one line that opens Diagnostics.

**R7: safety and polish.**
- An undo window for `clearFiles`, and for deleting a term.
- A visible busy state on `Button`.
- Copy confirmations visible to sighted users.
- Raw enums and country codes get real words.
- Numbers use the locale's decimal separator.

## Decided on 16 December, after the R1 previews

- **R1 is approved.** The previews are on the design canvas "FreeDocs redesign
  directions", pages B · Revisione, B · Risultato and B · File e altro.
- **Light theme is option 1.** The top bar stays deep green in both themes. Below
  it, the light theme is a pale green-grey ground with white panes. Dark mode
  darkens the ground and panes, and the page stays white in both.
- **No rail.** Steps, the file switcher, the mode and settings (language, theme)
  live in one top bar. The width table below reads "rail" as that bar: at
  720–900 it collapses to "Passo N di 3", a file menu, a menu button and the
  primary action.
- **Pasting text is a way in, not a mode.** There are two modes, Remove and Put
  back. "Paste text" sits next to "Choose files" on the file step. The text flow
  itself (`lib/steps.ts` `ORDER`) is unchanged: only where it is entered from
  moves.
- **Branch:** `feature/ui-redesign` from `develop`.
- **Placeholders come from a new `preview` request**, not a field on `inspect`:
  it answers with the text the scrub would write under the current options and
  decisions, writing nothing, so the view follows every excused occurrence and
  every added value. A field on `inspect` would number placeholders before any
  decision and could promise a `[PERSON_2]` the scrub then writes as `[PERSON_1]`.
- **Fonts are vendored**: IBM Plex Sans and Source Serif 4, seven static woff2
  files from pinned commits, in `app/static/fonts/` with licences and hashes.
- **The icon's tile takes the deep green** as well as the social preview; the
  mark keeps its accent green.

## Decided on 16 December

- **The page stays white in dark mode.** It is a document, and Word shows it
  white. Dark mode darkens the ground and the chrome around the page, never the
  page. The entity tints on the page therefore use the *light* palette in both
  themes, while the chrome uses the dark one.
- **The "as the model will read it" view gets its placeholders from the engine.**
  The engine composes them inside `scrub` today, so it needs a way to compose
  them before the scrub: a field on `inspect`, or a preview request. This is an
  engine change with a contract, designed in Python under `engine/CLAUDE.md`, and
  it lands before R4.
- **The deep green becomes the brand.** The SVG sources in `assets/brand/` change
  first. Every icon, the favicon and the social preview are regenerated from
  them, and `Logo.svelte` follows through the tokens. This lands in R2, with the
  tokens, so the mark and the window never disagree.
