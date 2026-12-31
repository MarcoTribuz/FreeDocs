# Changelog

Versions follow [Semantic Versioning](https://semver.org). How a version is
reached — branches, the development counter, tags — is in
[docs/gitflow.md](docs/gitflow.md).

## What 1.0 commits to

From 1.0.0 on, a change to any of these is a **major** version:

- **The CLI**: the commands (`inspect`, `scrub`, `restore`, `terms`, `entities`,
  `countries`, `doctor`, `benchmark`), their flags, and their exit codes.
- **The placeholder shape**, `[ENTITY_N]` with the English stems by default,
  because `restore` and anything a user built downstream match it literally.
- **The key file (`.fdmap`) and the term list (`.fdterms`)**: a file written by
  any 1.x opens in every later 1.x. `engine/tests/fixtures/before-sealed.fdmap`
  is the standing proof for the key file.
- **The JSON report**: fields are added, never renamed or removed, and it never
  carries a value — that last part is an invariant, not a compatibility promise.

Not covered: the JSON-RPC pipe between the window and the engine (both ship in
one bundle and move together), the Python API inside `freedocs`, and detection
quality. A new model or rule that finds more is a minor version even though it
changes what a scrub removes; every figure comes from `freedocs benchmark`.

## 2.4.0 — 2026-12-31

- **The macOS app can update itself.** It asks once whether it may look for new
  versions, and does nothing until you answer. Most updates are a few megabytes
  instead of the whole app. The switch and "Check now" are in the settings. This
  version still has to be installed by hand. See [docs/updates.md](docs/updates.md).
- **Ubuntu can update FreeDocs with the rest of the system.** The package adds an
  update source that is off until you switch it on; see
  [docs/updates.md](docs/updates.md#ubuntu-through-apt).
- **macOS 12 or later is now required**; it was macOS 11.
- **IPv4 addresses reserved for documentation are left in place**, such as
  `203.0.113.1`. No machine has one, so they identify nobody.

## 2.3.0 — 2026-12-30

- **IBANs and card numbers written with non-breaking or thin spaces are now
  found.** Word and French typesetting often use them, and those numbers were
  left in the document without a warning.
- **IPv6 addresses are detected and removed.**
- **Fewer false positives.** A version number after a word such as "version" or
  "firmware" is no longer taken for an IP address, and digits inside a UUID are
  no longer taken for a card number.
- **Two libraries the Linux app uses for D-Bus were updated** for three published
  security advisories.
- **An adapter for the Drawerrr data-leakage test cases**, with the commands and
  results in [docs/evaluation.md](docs/evaluation.md).

## 2.2.0 — 2026-12-23

- **A new look.** FreeDocs has a new mark, the initials inside a placeholder's
  brackets, and the name is written the same way, Free[Docs]. The colours are
  petrol and lime, and every colour in the window was checked for contrast in
  both the light and the dark theme. On macOS the title bar now blends into the
  window in either theme.
- **Filtering by type works in the document view.** Choosing a type in the
  sidebar used to change only the list. Now the document view, both the
  extracted text and the PDF pages, fades every other type to a thin line, and
  the arrow keys, Home and End move only among the chosen type.
- **The window was reorganised inside.** Each part of it (the term list,
  restore, text mode, what this machine can do, the decisions on each finding)
  now has its own tested piece of code, and the window reaches the operating
  system through one place. Nothing about how it works should look different;
  it is what makes the next changes safer.
- **Two dependency advisories, one in `transformers` and one in Pillow, do not
  affect FreeDocs**: they are in a web server (`transformers serve`) and an
  image module (`ImageMath`) the app never runs. The dependency check now
  records why. The newer `transformers` would also change the libraries behind
  name detection, so it will come once its effect on detection is measured.
  (This was prepared as 2.1.1, which was never released on its own.)

## 2.1.0 — 2026-12-20

- **The Mac app is signed and notarized.** It is signed with a Developer ID in
  the name of Marco Tribuzio and notarized by Apple, so it opens without the
  "unidentified developer" warning or a trip to System Settings. Every binary of
  the engine inside it is signed too, with the hardened runtime on.
- **Windows gets a Microsoft Store package.** Each release now builds an MSIX
  with the identity the Store assigned, for submission there; the Store signs
  it and keeps it up to date. The `.msi` and the NSIS installer on this page are
  unchanged and stay unsigned: on Windows, the Store is the signed route. The
  package declares English, Italian, German and French, the languages the
  window speaks.
- **FreeDocs names no company.** It is developed by one person: the app
  identifier is now `io.github.marcotribuz.freedocs`, and the sample documents
  use an invented company and an invented company number. Changing the
  identifier moves the app's own settings, so the theme and the language go
  back to their defaults once after updating. Documents, key files and term lists are
  not affected.
- **A privacy policy**, `PRIVACY.md`: nothing is collected, and the two network
  connections the app can make are named.

## 2.0.0 — 2026-12-17

- **A copy never takes its source's name.** `scrub` writes `NAME (scrubbed).EXT`
  and `restore` writes `NAME (restored).EXT`, taking a `(scrubbed)` already in
  the name off first. Choosing the source's own folder as the destination used
  to overwrite the original with the scrubbed copy, without asking. This changes
  what the CLI writes, which is why this is a major version: anything that
  expected the output under the input's name has to look for the new one.
- **The window was rebuilt.** One bar across the top in place of the side rail;
  a file step to drop documents onto, with pasting text offered there; a review
  in three panes, with a PDF shown as its pages and each finding outlined where
  the redaction will go; a right-click on a selection to add it to the values
  to remove; the term list in the review's sidebar, where an entry can change
  type; and a result that leads with the outcome. Reading a file is shown as the
  engine's stages, with a PDF's pages counted. In it/de/fr/en, as before. See
  [docs/desktop-app.md](docs/desktop-app.md).
- **A removed number in a chart stays a number.** A Word, Excel or PowerPoint
  chart keeps its plotted values in a cache that Word reads as numbers; a
  placeholder written there made Word refuse to open the file. A decimal is no
  longer read as an identifier at all, and a whole number long enough to be one
  is replaced by `0`, with a warning giving the count.
- **A removed number in a spreadsheet cell makes the cell text.** A placeholder
  written into a numeric cell made the workbook invalid; the cell is now an
  inline string, and a formula's cached result keeps its formula.
- The scrub's progress shows one bar for a single file instead of two.
- The pipe gained `render_page` (a PDF page as a picture held in memory, with
  the rectangles the redaction will cover) and `preview` (each finding's
  placeholder, written nowhere). The pipe is not covered by the 1.0
  commitments; both ship with the window that asks for them.

## 1.7.0 — 2026-12-16

- **A value on the term list is always removed, whatever type it is filed
  under.** An entry saved as a job title, a date, a postcode or an age came
  back "flagged, not removed": it stayed in the document, and verification
  did not search for it, so nothing said so. Those four types are only
  flagged when a detector finds them on its own; a value a person named, on
  the list or in the "also remove" box, is removed. The type now chooses the
  placeholder and nothing else, and it also wins over "keep every value of
  this type".
- **A flagged finding can be removed from the preview.** It has two controls,
  the mirror of the two a removed finding has: "Remove this occurrence" and
  "Remove everywhere". Removing one of several flagged occurrences does not
  fail verification on the ones left, because each was listed in the preview;
  a copy no detector listed is still refused. On the keyboard, the key that
  used to keep a flagged finding now removes that occurrence.
- The pipe gained `remove_spans`, the mirror of `keep_spans`: one occurrence
  by its offsets and the text it covered. A stale one is refused, and so is a
  keep and a removal on the same characters.

## 1.6.0 — 2026-12-15

- **Text inside pictures in Word, Excel and PowerPoint is redacted.** A table
  pasted into a report as a screenshot used to be copied through untouched,
  and verification, which searches the text a document yields, called the
  file clean. Every picture is now read by OCR, as a scanned PDF page is, and
  a value found in it is redacted in the pixels with its placeholder drawn
  in. The picture keeps its size, format and orientation, and one with
  nothing to redact is not re-encoded. Without Tesseract the pictures are
  named in a warning saying their text was not redacted; EMF, WMF and SVG
  drawings are named as unread.
- **Pictures lose the data they carry about themselves.** EXIF, XMP, IPTC and
  PNG text chunks (camera, owner, date, GPS position) are cut out without
  re-encoding; only the orientation tag is kept. A TIFF becomes a PNG.
- **Alt text, Word charts, SmartArt and Excel text boxes are read.** A
  picture's alt text, a Word chart's title and cached labels with the
  workbook behind it, SmartArt data, and text boxes drawn on an Excel sheet
  were never read before. Any other embedded object, such as a legacy `.doc`
  pasted into a `.docx`, cannot be read by this build and is now named in a
  warning instead of passing in silence.
- **A redacted picture can be restored.** With `--map`, the key file keeps the
  original pixels under each redacted rectangle, encrypted, and `restore`
  pastes them back into a picture that came back byte for byte as the scrub
  wrote it. A picture the model changed is reported as `picture-changed`,
  never pasted by guesswork. Key files written by 1.x still open; a text-only
  key file is unchanged.
- **A picture larger than 200 megapixels is refused** from its header, before
  it is decoded.

## 1.5.1 — 2026-12-15

Dependency updates for published advisories; no change to what a scrub does.

- **`filelock` 4.2.10 → 4.6.1** (engine, through `torch` and
  `huggingface-hub`), for the advisories fixed in 4.3.0. Python 3.10 keeps
  4.1.0, the last release that supports it, which the audit does not flag.
- **`serde_json` 1.0.151 → 1.0.157, `url` 2.5.8 → 2.5.9, `cookie` 0.18.2 →
  0.18.4** (the desktop shell), for RUSTSEC-2026-0649, -0650, -0659, -0592 and
  -0594. Patch releases within the ranges `Cargo.toml` already allows.

## 1.5.0 — 2026-11-13

- **The result screen says what it found in the reader's language.** Hidden
  content used to be listed one line per package part in engine English
  (`customXml/item3.xml — custom-xml-store: ...`); it is now grouped by kind,
  in Italian, German, French or English, with the per-part detail behind a
  toggle. A removed value left inside a longer word is shown as the word and
  where it is — a header, a footnote, a PDF page, a slide, a sheet — instead
  of "a PERSON value found by gliner2:person ... still appears 7x inside longer
  words". The JSON report is unchanged: it still counts and names no word.
- **Every release carries `SHA256SUMS` and a CycloneDX SBOM per platform
  again.** They were built on every tagged run but attached only by hand, so
  1.4.1 shipped without them (they have since been added to it). A workflow
  job now attaches them, after checking every hash the build recorded against
  the digest GitHub computed on the uploaded file.

## 1.4.1 — 2026-11-13

1.4.0 was tagged and never published: this release replaces it, and
everything listed under 1.4.0 below is in it.

- **A username inside an email address or a path fails verification again.**
  1.4.0 stopped failing a scrub when a removed name survived only inside a
  longer ordinary word (`Acteurs` inside `facteurs`). The stated cost was a
  lowercase username such as `mrossi` standing alone. The exemption also
  covered `mrossi@acme.ch`, `/home/mrossi` and `C:\Users\mrossi`, which is
  where a username identifies somebody. An occurrence written inside something
  holding `@`, `/` or `\`, or a dot or colon between two characters, is a leak
  again, and the file is not written. Sentence punctuation does not count, so
  the prose cases are unchanged.

## 1.4.0 — 2026-11-13

Word documents. Every change below was found on one real French document, and
a scrub now removes more from an Office file than under 1.3, so this is a minor
version.

- **A scrubbed Word file no longer opens as "unreadable content".** The scrub
  emptied the metadata fields it cleans instead of removing them, and two of
  them, the total editing time and the last-printed date, must hold a number
  and a date. Word refused the empty ones and offered to repair the file. They
  are now removed, which is valid for every field cleaned. This affected Word,
  Excel and PowerPoint files that carried either field.
- **Hyperlink addresses no longer survive in the file's properties.** Office
  keeps a second copy of every link address in `docProps/app.xml`. On the
  document behind this release, every address removed from the text was still
  there, 35 of them, and the check after the scrub did not look. That copy is
  now dropped (Office rebuilds it on the next save), and the base address
  relative links resolve against is blanked.
- **The check after the scrub reads all of the file's properties.** It used to
  search only what was extracted for detection, so anything else in
  `docProps/` was never compared against the removed values. The program that
  wrote the file (`Microsoft Word`) is not searched, so a document naming
  Microsoft as a party does not fail on its own producer.
- **The title cached for the table of contents is cleared** in Word documents
  and presentations. It repeated the title the metadata cleanup had already
  removed, and in a presentation it lists every slide title.
- **A redacted link still opens.** A placeholder written into a link address
  made it invalid, and Word reported the whole file as damaged. A rewritten
  address now keeps only its placeholders: `mailto:` keeps its scheme, and
  anything else points under `https://redacted.invalid/`. The cost: `restore`
  no longer puts a link's address back.
- **A name inside an ordinary word no longer refuses the scrub.** The model
  sometimes takes an ordinary word for a name (`Acteurs`, `Limité`), and the
  check then found it inside `facteurs` and `limitée` and wrote nothing. Such
  occurrences are now counted in the report and named in a warning, and the
  check line says how many there are. Only names, organisations and places made
  of letters alone qualify, and only where the join reads as one word. Digits,
  `MarioRossi` and `MARIOROSSI` are still leaks. The accepted cost: an
  all-lowercase username such as `mrossi` is a warning rather than a refusal.
- **A refused scrub is no longer a dead end in the window.** The result screen
  lists what was left, with a button to remove it everywhere and run again, or
  to write that one file anyway, marked "Not verified".
- **A value you ask to remove is removed whatever its capitalisation.** Asking
  for `Mario Rossi` left `MARIO ROSSI` in a header, and the check after the
  scrub, which ignores case, then refused the file.
- **Dependencies with open security advisories were updated**: certifi,
  filelock and setuptools in the engine, and Pillow, vite and vitest among the
  development tools. On the Python 3.10 floor, filelock and Pillow stay on the
  previous release, because the fixed versions need Python 3.11. Every bundle is
  built on 3.12.

## 1.3.0 — 2026-10-20

A scrub finds more in PDFs, so this is a minor version: the same document can
come out with more removed than under 1.2.

- **Text inside pictures in an ordinary PDF is now read and redacted.** A logo
  with a name in it, a table pasted as a screenshot, a signature with the
  signatory printed under it. Until now only scanned pages were read by OCR. On
  a page that also had normal text, the pictures were skipped: what was in them
  was never removed, and the check after the scrub noticed only when the same
  value had also been removed from the text. A real activity report failed for
  this reason, on a city name under a partner logo. Pictures are read at 300 dpi,
  because a logo's lettering is small. This adds about a second per page that
  carries pictures, and those pages are named in a warning to check by eye.
- **A PDF with a picture in it no longer fails on a computer without OCR.**
  Every such file was refused after the scrub, with a message claiming the page
  had no text. The text is now scrubbed as usual, and a warning says which
  pages carry pictures that could not be read.
- **The first request after the engine stops is no longer failed by mistake.**
  When the engine stopped, the window failed every request still waiting,
  including one that had arrived a moment later and was already being answered
  by the restarted engine. That request now waits for its own answer.

## 1.2.1 — 2026-10-19

A Windows hotfix. Every fix below was found on, or follows from, one real
install under an accented user name.

- **Files under a path with an accent open on Windows.** The engine read the
  window's requests in the system's legacy encoding (cp1252) instead of UTF-8.
  So `C:\Users\JürgMüller\…\activité.pdf` was refused as "does not exist", while
  the error message quoted the correct path. The engine now sets its standard
  streams to UTF-8 itself. The CLI does the same, so `scrub -` reads a UTF-8 pipe
  correctly, and a redirected output no longer fails on a character outside
  cp1252 after the file is written.
- **OCR works when the app is installed under an accented user name.** MuPDF
  opens Tesseract's language data with a narrow `fopen`, and on Windows that
  could not find `.traineddata` files under `C:\Users\JürgMüller\AppData\…`, where
  the per-user installer puts them. Every scan was then refused, with the reason
  given as "OCR is not available: None". OCR now runs from inside the language
  directory and passes MuPDF a plain-ASCII name. When OCR runs and fails, the
  refusal now says it failed and gives the reason, instead of telling you to
  install Tesseract.
- **UTF-16 text files are scrubbed rather than passed through.** A `.txt` or `.csv`
  with a UTF-16 or UTF-32 byte-order mark used to be decoded as cp1252, so nothing
  in it was detected. It was written back untouched, and verification reported
  no leak. This is what PowerShell's `>` and Excel's "Unicode Text" produce. The
  mark is now read, and kept on write. A text containing NUL characters is refused
  rather than guessed at.
- **One bad byte from the engine no longer ends the session.** The window's
  reader stopped at the first line that was not valid UTF-8 and treated a running
  engine as dead. It then waited for that engine to exit, which it never did. The
  line is now decoded leniently and logged by length only, never by content. An
  engine that has closed its output is stopped, not waited on.
- **A file that cannot be written no longer blames a symbolic link.** Every
  failed write said "a symbolic link where an output file belongs is refused",
  including on Windows, where that check does not exist. The usual cause there
  is the previous output still open in a PDF viewer, and the message now says
  so. The symbolic-link sentence appears only when one was actually refused.
- **The packaging smoke test drives the bundle with an accented path and raw
  UTF-8**, so the Windows build in CI now fails on this class of bug.

## 1.2.0 — 2026-10-19

- **The first screen lists what else this computer needs.** Beside the model
  download it shows reading scanned PDFs (Tesseract) and the optional local
  review (Ollama), each with what the engine found. Where OCR is missing the row
  offers Install on a Mac with Homebrew, the exact command to copy elsewhere, and
  Check again and Locate everywhere; the file step offers the same controls. When
  the model is already present and OCR is not, the screen opens once for the list
  alone. In English, Italian, German and French.
- **On a Mac with Homebrew, the window can install Tesseract.** Where OCR is
  missing and Homebrew is present, `capabilities` publishes the exact line and
  `install_tesseract` runs it: `brew install tesseract`, plus `tesseract-lang` only
  when the nine OCR languages are not already present. No other package manager is
  run, because each needs `sudo` or UAC; those stay Copy-only. This reverses part
  of M17 by decision — a first installation may reach an external source, as the
  model download does — and the bounds are recorded there.
- **Every installer carries the OCR languages, and the Windows ones carry
  Tesseract.** No CI installer had any language data before this: the sidecar
  bundles `engine/models/tessdata` and nothing filled it. `app.yml` now fetches
  the nine languages and `osd` from one pinned commit of `tesseract-ocr/tessdata`,
  each checked against a pinned SHA-256, and the build fails if one is missing.
  The Windows installers (NSIS and MSI) also ship `tesseract.exe` and its DLLs in
  `bin/`, extracted unmodified from the pinned UB Mannheim 5.4.0 installer, so a
  scanned PDF needs nothing installed on Windows and the Intune package needs no
  Tesseract dependency. Installers grow by about 169 MB of language data, and the
  Windows ones by Tesseract as well.
- **Windows finds a Tesseract installed by hand.** The search covered only a
  machine-wide install on drive `C:`, so a "just for me" install under
  `%LOCALAPPDATA%`, a `Program Files` on another drive, or Scoop left OCR reported
  missing. The locations are now read from the environment, and where winget is
  present `doctor` and the window offer its install line to copy. Also corrected:
  `docs/intune.md` said the OCR language data was inside every sidecar, and a
  CI-built installer carries none.
- **`SHA256SUMS` is written with LF on every runner.** On Windows it came out
  with CRLF, and `shasum -c --ignore-missing` then skipped the two Windows lines
  without a word. The v1.0.2 file was replaced with a normalised copy; its
  hashes did not change.
- **A release cannot be pushed without its changelog section.** `pre-push`
  refuses a release version on `main` or a `v*` tag when `CHANGELOG.md` has no
  `## X.Y.Z` section for it, and `version.py release` reminds you.

## 1.1.0 — 2026-10-12

- **A first-run screen fetches the model, with consent and progress.** Before,
  the 1.2 GB of weights were downloaded inside the first document's analysis,
  which sat still for minutes with nothing to say why. The window now says what
  is downloaded, how much and from where, shows the bytes arriving with the time
  left, and offers "Not now"; until the model is here, documents are read by the
  checksum layer only and the file step says that names and addresses are not
  being looked for. New engine methods `model_status` and `model_fetch`.
- **After the first download, the model is loaded with no network call.** A
  cached copy was handed to the loader as a repository id, which made it ask
  Hugging Face whether the copy was current at every launch. It is now loaded
  as a directory.
- **Windows: no console window.** The engine is a console program started by a
  GUI one, so Windows opened a `cmd` window beside the app for the whole
  session, and closing it stopped the engine.
- **The executable is called FreeDocs**, not `app`: the Dock and Activity
  Monitor on macOS, Task Manager on Windows.
- **Every installer carries a build attestation**, verifiable with
  `gh attestation verify`; see `SECURITY.md`.

## 1.0.2 — 2026-10-12

No change to the engine or the window. 1.0.1 fixed the test suite and still
produced no release: its tagged bundle run failed on all three platforms. This
is the first version with installers for macOS, Linux and Windows.

- `tauri-action` will not create a draft release without a release name.
- The checksum and SBOM step ran `npm` by bare name, which Windows cannot
  launch (`npm.cmd`).
- A Rust test that writes a script and runs it raced a parallel test's fork
  on Linux (`Text file busy`).

## 1.0.1 — 2026-10-12

No change to the engine or the window. The first CI run in two months found
the test suite failing on Windows and the bundle workflow failing on every
platform, so 1.0.0 had no Linux or Windows build.

- Four tests built files that meant something else on Windows, where the
  extension decides whether a file runs, and two asserted POSIX permission
  bits. A sealed-file fixture was checked out with CRLF line endings.
- The bundle workflow ran the Rust tests before the engine sidecar existed.
- The dependency audit could not resolve torch on Linux, where the lock takes
  it from the PyTorch CPU index.

## 1.0.0 — 2026-10-12

The first stable release. No engine behaviour changed since 0.2.0; what changed
is what the project is willing to promise, and how it is run.

- **A compatibility promise**, above.
- **An Intune package for Windows.** `app/packaging/intune.py` wraps the MSI as a
  Win32 app and refuses a development version, an MSI whose `ProductVersion` or
  `UpgradeCode` disagrees with the tree, and a staging folder holding anything
  else. `bundle.windows.wix.upgradeCode` is pinned so a rename cannot fork every
  installation. See [docs/intune.md](docs/intune.md); nothing past the script's
  own checks has run on Windows yet.
- **A mark of its own.** The application icon was Tauri's default. The new one —
  a page whose middle line is a bracketed placeholder — and its SVG sources are
  in [assets/brand/](assets/brand/), with the rules for using them.
- **The repository is public and protected.** `main` and `develop` take changes
  only through a pull request with the maintainer's approval, release tags cannot
  be moved, secret scanning and private vulnerability reporting are on. See
  [docs/gitflow.md](docs/gitflow.md#what-the-server-enforces).
- **Dependencies**: torch 2.14.1, phonenumbers 9.0.40, cryptography 50.0.2,
  Tauri 2.12, Svelte 5.57, and `devalue` and `source-map-js` past their
  advisories. The benchmark is unchanged to the last digit: 99.6% of removable
  entities fully removed, 2.2% over-redaction, exact F1 0.929.

## 0.2.0 — 2026-10-05

- **Pasted text.** Scrub text pasted into the window or piped to the CLI, and
  restore the reply the same way, with no file on disk.
- **A firm-wide term list.** An encrypted `.fdterms` file of names and codes
  removed on every scrub that uses it, editable from the window. There is
  deliberately no persistent "never remove" list. See [docs/terms.md](docs/terms.md).
- **Verification knows what was left on purpose.** A correct scrub of a real
  document was refused because the suppression passes had kept a city in a
  jurisdiction clause and a common noun that matched a company name, and stage 6
  counted both as survivors. Those passes now declare what they kept, as a count
  and never a value. Chasing it found six causes, one of them a genuine leak,
  all fixed.
- **The report no longer quotes a value you asked to remove when it was not in
  the document.** It used to, which put a requested client name into the report of
  exactly the documents that did not contain it.
- **The window can repair a missing OCR layer**: locate Tesseract, re-check,
  copy the install command for this machine.
- **Dense documents**: the overlap checks were quadratic; 1 MB of text with an
  IBAN on every line went from 178 s and 14 GB to 8 s and 47 MB, with the
  benchmark byte-identical before and after.
- **One version for the whole tree**, written in nine places by
  `scripts/version.py`, and a gitflow model to advance it.

## 0.1.0 — 2026-08-24

The engine and the window, built milestone by milestone:

- Plain text, born-digital and scanned PDF (OCR, redaction to the pixels), and
  `docx`, `xlsx` and `pptx` written back in their own format, with hidden content
  — thumbnails, pivot and chart caches, tracked changes, speaker notes, embedded
  workbooks, metadata — removed and reported.
- Detection in layers: checksum-confirmed identifiers for twelve countries, a
  multilingual model for names, organisations, places and addresses in
  it/de/fr/en, propagation of confirmed values, address assembly, organisation
  gap fill and suppression of what identifies nobody.
- A verification stage that re-reads the output and refuses to write a file in
  which a removed value survives.
- An opt-in local-LLM review of the output, advisory only.
- An opt-in reverse path: an encrypted key file and `freedocs restore`.
- A Tauri desktop app in four languages, an installer per platform and a portable
  bundle with the model inside.
