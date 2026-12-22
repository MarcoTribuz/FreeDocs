# Bringing the window back to MVVM

Status: done on 20 December 2026. Steps 1 to 3 on `feature/frontend-mvvm`
(PR #51), steps 4 to 9 on `feature/frontend-mvvm-2`. `lib/app.svelte.ts` went
from 2118 lines and one `session` object of about 90 fields to 369 lines holding
`start()`, the actions that cross view models and their wiring; nine view models
in `lib/vm/`; no binding into a view model field; `ReviewStep.svelte` from 971
lines to 508. The window does and sends what it did: the safety-net tests kept
every assertion and every recorded request body through each step.
`app/CLAUDE.md` (*How the window is put together*) is the description that
stays current; this file is the record of how it got there.

What differs from what is written below, each decided while doing it:

- Clipboard stays in `clipboard.ts`: it is a web API, not Tauri, so it does not
  belong behind `platform.ts`.
- The view models read the platform through the module rather than a
  constructor argument: vitest swaps the module, and a captured reference would
  keep the first test's fake. They reach each other the same way where the
  dependency points down, and through `attach(host)` where it would point up.
- `engine-status` is called `machine`: `engineStatus` is already the gateway
  call it starts with.
- `run` was split in two. The detection options became `options`, because an
  inspection is asked with them too, and `documents` reading `run` is the cycle
  this plan calls a wrong split.
- `documents` moved from step 6 to step 7, so step 6 stayed about the offsets.
- Step 7 was one commit rather than two: `run`, `wizard` and `documents` each
  needed the others' fields to exist first.
- `app.svelte.ts` is not deleted. Clearing with Undo and changing mode each
  touch four view models, and they belong to none of them.
- Step 8 split `ReviewStep` into views (`AddValues`, `TypeFilters`) and a pure
  module (`lib/added.ts`) rather than a view model: what it worked out was
  arithmetic on the inspection, which is a pure function's job and this repo's
  testing discipline. 508 lines with its stylesheet, about 330 without.
- `settingsOpen` moved as it was and is still dead: written at startup, read by
  nothing, since the advanced panel keeps its own open state.

The window was meant to be Model-View-ViewModel, which suits Svelte 5: runes
make a plain TypeScript class reactive without a store library. The three layers
still exist, but four drifts have opened between them. This plan closes those
gaps in small steps, each one shippable on its own, without changing what the
window does or what it sends to the engine.

## Where it stands

Measured on `develop` at `2.2.0-dev.0`:

| Layer | Today | Verdict |
|---|---|---|
| Model | The Python engine, reached only through `lib/engine.ts` (1155 lines of message types and calls, no rules) | Holds |
| ViewModel | `lib/app.svelte.ts` (2118 lines, 95 exports, one global `session` object of roughly 90 fields), plus `review.svelte.ts`, `model.svelte.ts`, `ui.svelte.ts`, `theme.svelte.ts` | One god object |
| Pure logic | `highlight.ts`, `steps.ts`, `leaks.ts`, `selection.ts`, `keys.ts`, `setup.ts`, `readable.ts`, all tested | Holds |
| View | 49 files in `screens/` and `components/`; none reaches the engine directly | Mostly holds |

**The four drifts:**

1. **One ViewModel for everything.** `session` mixes engine identity and
   diagnostics, the file list, per-file decisions, run options, the key file,
   restore, the term list, text mode and UI flags (`settingsOpen`). 24 modules
   import `$lib/app.svelte`, and any of them can change any of it. Nothing says
   which screen owns which field.
2. **Views write state directly.** There are 23 `bind:` expressions pointing into
   stores (`bind:value={session.termsPassphrase}`, `bind:value={session.pending[path]}`)
   and four plain assignments (`session.termsOffer = null` in `ReviewStep.svelte`).
   A write that skips the ViewModel also skips any invariant the ViewModel would
   enforce. `lockTerms()` being the one place the term passphrase is cleared only
   holds while nothing else writes `termsPassphrase`, and today a `bind:` can.
3. **Views call the platform.** `revealItemInDir` from `@tauri-apps/plugin-opener`
   is imported in `ResultStep.svelte`, `RestoreResult.svelte` and
   `routes/+page.svelte`.
4. **A fat view.** `ReviewStep.svelte` is 979 lines with 19 `$derived`/`$effect`.
   That is presentation logic which cannot be tested, because the frontend has no
   component tests on purpose (see *The rules this must obey*).

And one gap that follows from the first: **no ViewModel has a test.** The pure
functions do; the code that sequences engine calls, clears secrets in `finally`
and stashes the scrub's files during text mode does not.

## The rules this must obey

These are existing decisions, argued in `app/CLAUDE.md` and `engine/CLAUDE.md`.
The refactor works inside them and changes none.

- **The window holds no rules.** A ViewModel collects what the user chose and
  sends it. It never decides what is confidential, never restates an engine
  constant (the passphrase floor stays read from `capabilities`), and never reads
  meaning into an engine string.
- **Engine offsets go back, rendering offsets never do.** `View.marks` keeps
  UTF-16 for slicing, and a kept or removed span is built from
  `inspection.findings` (`keptSpanFor`). Moving that code must not route a
  rendering offset into a request.
- **Secrets have one way out.** The key and restore passphrases live for one call
  and are cleared in a `finally`. The term passphrase lives until `lockTerms()`.
  After the split, each of these is a private field with a method that clears it,
  so no view can hold or set one except through that method.
- **Reachability is derived, never stored** (`lib/steps.ts`). A ViewModel exposes
  it as a getter, not a field.
- **One route.** The wizard state is not addressable, and a route change would
  drop the in-memory `Inspection`. The ViewModels are module-level singletons for
  the session, not per-route instances.
- **The theme is stamped before the first render.** `theme.svelte.ts` stays a
  module that runs at import. It is already a small, focused ViewModel and is not
  part of this work.
- **No component tests, no browser automation.** Tests target ViewModels and pure
  functions with a fake engine, under Node, the way `steps.test.ts` already works.
- **Behaviour and wire format are unchanged.** Every step is a refactor. A
  request body that differs before and after is a bug in the step.

## The target shape

```
lib/engine.ts              Model gateway: messages, nothing else (unchanged)
lib/platform.ts            NEW: dialogs, reveal in folder, clipboard; the only Tauri imports outside engine.ts
lib/vm/
  engine-status.svelte.ts  caps, identity, diagnostics, OCR repair, coverage
  documents.svelte.ts      files, inspections, placeholders, undo, busy/progress
  decisions.svelte.ts      kept, keptSpans, removedSpans, extraValues, pending, addScope
  run.svelte.ts            options, scrub, results, survivors, write anyway, key file
  restore.svelte.ts        restore mode
  terms.svelte.ts          the term list and its passphrase
  text.svelte.ts           paste mode
  review.svelte.ts         moved from lib/: selection, filter, caches, plus ReviewStep's derived state
  wizard.svelte.ts         mode, step, activePath, reachability (wraps steps.ts)
lib/app.svelte.ts          shrinks to start() and the wiring between ViewModels, then disappears
```

Each ViewModel is a class with `$state` fields, `$derived` getters and methods,
exported as one instance:

```ts
class TermsViewModel {
  path = $state<string | null>(null);
  #passphrase = $state('');
  get unlocked() { ... }
  setPassphrase(value: string) { this.#passphrase = value; }
  lock() { this.#passphrase = ''; ... }   // the one way out
}
export const terms = new TermsViewModel(engine);
```

The constructor takes the engine gateway and the platform module, so a test
passes fakes. Views use `value={terms.passphraseInput}` plus
`oninput={(e) => terms.setPassphrase(e.currentTarget.value)}`, or a Svelte 5
function binding (`bind:value={() => terms.passphraseInput, (v) => terms.setPassphrase(v)}`),
never a binding into a field.

Cross-ViewModel dependencies go one way: `run` reads `documents` and `decisions`;
`decisions` reads `documents`; nothing reads `run`. A cycle is a sign the split
is wrong.

## Steps

Each step ends with `npm run check`, `npm test`, and a `tauri dev` pass over the
three steps in both themes. Each is its own `feature/` branch and its own merge.

1. **`lib/platform.ts`.** Move `revealItemInDir`, the dialog calls and the
   clipboard behind one module. Views and ViewModels import it. Closes drift 3.
   Smallest step, and it proves the injection seam the later tests need.
2. **A fake engine for tests.** `lib/vm/testing.ts`: an in-memory gateway that
   records requests and answers from fixtures. Add the first ViewModel tests
   against today's `app.svelte.ts` functions (`runScrub` clearing passphrases in
   `finally`, `lockTerms` clearing `termsPassphrase`, `keptSpanFor` past an
   emoji). These tests are the safety net for every later step and must pass
   unchanged after each one.
3. **Extract `terms`.** It is the most self-contained block (about 20 fields,
   20 functions) and carries the secret invariant. Replace its 4 `bind:`s and the
   4 `termsOffer` assignments. Closes drift 2 for the term list.
4. **Extract `restore` and `text`.** Both are separate modes with their own
   fields and one run each.
5. **Extract `engine-status`.** Capabilities, identity, diagnostics, OCR repair.
   `start()` stays in `app.svelte.ts` and calls into it.
6. **Extract `documents` and `decisions`.** The largest step and the one that
   touches the offset invariant. It goes after the tests exist and after the
   smaller extractions have settled the pattern.
7. **Extract `run` and `wizard`.** What is left of `session` becomes these two.
   `app.svelte.ts` keeps `start()` and nothing else, or is deleted.
8. **Slim `ReviewStep.svelte`.** Move its derived state and effects into
   `vm/review.svelte.ts`, with tests. The goal is a view under about 400 lines
   that only lays out and forwards events. Closes drift 4.
9. **Record it.** Update *How the window is put together* in `app/CLAUDE.md`
   with the new layout and the rule that views never bind into a ViewModel
   field. Add a check to `npm run check` (a grep is enough) that fails on
   `bind:[a-z]+={(session|terms|run|...)\.` and on a `@tauri-apps` import
   outside `engine.ts` and `platform.ts`, so the drift cannot return silently.

## Not in scope

- Any change to what the window shows or how it behaves.
- Component tests or browser automation (decided against in `app/CLAUDE.md`).
- A store library. Runes are enough.
- The UI/UX findings of 20 December (badges on the file screen, the format list,
  double brackets in the bar). Those are a design change and come separately.

## Risks

- **Step 6 can move a rendering offset onto the wire.** Mitigation: the emoji
  test from step 2, plus comparing recorded request bodies before and after.
- **Reactivity lost across module boundaries.** A `$state` field read through a
  destructured copy stops updating. Mitigation: views always read through the
  instance (`terms.unlocked`), never `const { unlocked } = terms`. Svelte-check
  does not catch this, so the `tauri dev` pass after each step is part of done.
- **A long-lived branch.** Avoided by merging each step on its own; the old
  `session` and the new ViewModels coexist until step 7.
