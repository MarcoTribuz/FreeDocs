# In-app updates

From the release after 2.3.0, the macOS app can update itself. The Windows app is
updated by the Microsoft Store, the `.deb` by hand, the portable copy never.

## What the person sees

On the second launch Sparkle asks, once and in the system's language, whether to
look for new versions automatically. Nothing is requested before the answer.
Settings then holds the same switch and **Check now**, and the FreeDocs menu has
**Check for Updates…**. When there is a new
version, Sparkle shows what changed and offers to install it; it can also be told
to download and install on its own.

A version older than the first one with the updater has to be replaced by hand,
one last time. macOS 12 is the minimum, because it is Sparkle's.

## What it costs to download

Measured on the published 2.2.0 and 2.3.0, with Sparkle 2.11.2:

| From | To | Whole app | Small update |
|---|---|---|---|
| 2.2.0 | 2.3.0 | 436.7 MB | 1.97 MB |
| 2.1.0 | 2.3.0 | 436.7 MB | 2.14 MB |

Applied, both gave an app identical to the published 2.3.0, still signed and
notarized. Between those versions the PyTorch libraries differ only in their
signatures. A release that upgrades PyTorch will have a much larger update.

The last three versions that carry the updater get a small update. Anything older,
or a small update that does not apply, falls back to the whole app.

## How it is built

- `app/packaging/sparkle.py stage` fetches Sparkle pinned by SHA-256, removes the
  XPC services only a sandboxed app needs, and signs what is left from the inside
  out. Tauri does not sign `Autoupdate` and `Updater.app`, and notarization would
  refuse the app over either.
- `tauri.updater.conf.json` adds the framework and `updater.Info.plist` to the
  macOS build in `app.yml`. No other build passes it, so a checkout, a fork and
  the portable bundle have no updater. `src/updater.rs` loads the framework if it
  is there.
- On a tag, the `updates` job runs `sparkle.py feed`: it builds the small updates,
  signs them, and attaches them to the draft release with `appcast.xml`. The notes
  are that version's `CHANGELOG.md` section.
- The app reads `releases/latest/download/appcast.xml`. GitHub serves that from
  the release marked **Latest**, never from a draft. **Publishing the draft as
  Latest is what offers the update to everybody.** A Latest release with no
  `appcast.xml` stops updates until the next one that has it.

## The key, once

An update has to be signed with a key only the maintainer holds, as well as
notarized by Apple.

```bash
python3 app/packaging/sparkle.py tools          # prints where Sparkle's tools are
<tools>/generate_keys                           # prints the public key
<tools>/generate_keys -x ~/sparkle-private-key  # exports the private one
gh secret set SPARKLE_PRIVATE_KEY < ~/sparkle-private-key
```

Paste the public key into `SUPublicEDKey` in `app/src-tauri/updater.Info.plist`
and commit it. Put the exported file in a password manager or on an offline disk,
then delete it from the home folder. The `updates` job is the only one that is
given the secret.

If the key is lost, Sparkle accepts a new one as long as the same update is still
signed with the same Developer ID. Never replace both in one release.

## Before a release

A tag cannot be moved, so try the build first: dispatch `app.yml` on the release
branch. The feed itself runs only on a tag. To build it locally without uploading:

```bash
SPARKLE_PRIVATE_KEY="$(cat key-file)" python3 app/packaging/sparkle.py feed --tag vX.Y.Z --dry-run
```

Each small update needs about 7 GB of memory. If the runner cannot do it, run the
same command without `--dry-run` on a Mac while the release is still a draft, then
re-run `scripts/publish_provenance.py`.
