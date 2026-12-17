# Fonts

Two OFL-1.1 families, shipped inside the app and loaded from `'self'`. The CSP
(`default-src 'self'`) forbids fetching a face from a font service, and an app
whose premise is that it makes no network call must not need one.

| File | Family | Source (pinned commit) | SHA-256 |
|---|---|---|---|
| `IBMPlexSans-Regular.woff2` | IBM Plex Sans 400 | `IBM/plex@ba3013d` `packages/plex-sans/fonts/complete/woff2/` | `78efbe80177406a1b80d5925e706e3366290bf0d5309d7b0bd2d7f0d607f3c4c` |
| `IBMPlexSans-Italic.woff2` | IBM Plex Sans 400 italic | same | `5eeffbe5e6de923ce1ae2d1fa4d3986cfeb2433770b3cb44ad31fdbaf6443c62` |
| `IBMPlexSans-Medium.woff2` | IBM Plex Sans 500 | same | `0497fab52b9c10f9efbec00be509b16d449a1e277098f03af929ef1e7cbddb54` |
| `IBMPlexSans-SemiBold.woff2` | IBM Plex Sans 600 | same | `0fe2655c3c88b0b4c578b0046333fde7fb60d18419b9d07b4a1e115ac893e7f6` |
| `SourceSerif4-Regular.woff2` | Source Serif 4 400 | `adobe-fonts/source-serif@80d3f88` `WOFF2/TTF/SourceSerif4-Regular.ttf.woff2` | `6b053e98f0838afe81f3e784727be4583a7c13bb42f198dc5202ecffee0aaee0` |
| `SourceSerif4-It.woff2` | Source Serif 4 400 italic | same folder, `SourceSerif4-It.ttf.woff2` | `ca3b17ed1e3e668ffd9e03385cfd46e1b095df783de53710d25d41241496026b` |
| `SourceSerif4-Semibold.woff2` | Source Serif 4 600 | same folder, `SourceSerif4-Semibold.ttf.woff2` | `457a13ac92e977d82e376038a2daac7fdb5433610910bf5787bdf6c1c3781865` |

The licences are beside them: `IBMPlexSans-LICENSE.txt`, `SourceSerif4-LICENSE.md`.

Static weights rather than the variable fonts: the variable Source Serif 4 is
430 KB for the roman alone, and the window uses three weights. Plex Sans is the
window; Source Serif 4 is the page, so a document reads as a document and not as
another control. The window uses no bold, so none is shipped.

To verify: `shasum -a 256 app/static/fonts/*.woff2`.
