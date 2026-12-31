"""Sparkle for the macOS release: the framework before the build, the feed after.

    python3 app/packaging/sparkle.py stage
    python3 app/packaging/sparkle.py feed --tag v2.4.0

`stage` fetches the pinned Sparkle distribution and leaves
`app/src-tauri/sparkle/Sparkle.framework` ready for `tauri build --config
app/src-tauri/tauri.updater.conf.json`. `feed` runs once the release holds the
new `.app.tar.gz`: it builds the small updates from earlier versions, signs them
and attaches them with `appcast.xml`.

**Why the framework is signed here and not by Tauri.** Tauri signs a framework
and the bundles in the folders it knows (`XPCServices`, `Helpers`, ...). Sparkle
keeps `Autoupdate` and `Updater.app` beside those folders, so both would keep
their ad-hoc signature and notarization refuses the whole app for one of them.

**Why `XPCServices` is removed.** They exist for sandboxed apps, which this one
is not; Sparkle's documentation says to drop them. Two fewer programs that can
reach the network from inside the bundle.

**Why the feed is an asset of the release.** `releases/latest/download/` follows
the release marked Latest and never a draft, so publishing the draft is what
offers the update, everywhere at once, and no server is involved.

**Why the private key reaches one job.** It signs what every installed copy will
run. The job that holds it runs this file and Sparkle's own tool, never npm or
PyPI code.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import plistlib
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, os.path.dirname(__file__))

import sign_macos

ROOT = Path(__file__).resolve().parents[2]
TAURI = ROOT / "app" / "src-tauri"
STAGE = TAURI / "sparkle"
PLIST = TAURI / "updater.Info.plist"
CACHE = Path(__file__).resolve().parent / ".cache"
REPO = "MarcoTribuz/FreeDocs"

VERSION = "2.11.2"
SHA256 = "5bf1bedbee125ed4de7fa2499969976ba5bd8e2a5bd0c2e3a6ad8757178ac528"
URL = (
    "https://github.com/sparkle-project/Sparkle/releases/download/"
    f"{VERSION}/Sparkle-{VERSION}.tar.xz"
)

KEY_VARIABLE = "SPARKLE_PRIVATE_KEY"
FEED = "appcast.xml"
#: How many earlier versions get a small update. Older ones download the whole
#: app, which always works. Each costs a 437 MB download and about 7 GB of
#: memory for a minute.
DELTAS = 3

SPARKLE_NS = "{http://www.andymatuschak.org/xml-namespaces/sparkle}"


def public_key(plist: Path = PLIST) -> str:
    key = plistlib.loads(plist.read_bytes()).get("SUPublicEDKey", "").strip()
    if not key:
        raise SystemExit(
            f"SUPublicEDKey is empty in {plist}. Generate the pair once and paste the "
            "public half there; docs/updates.md says how."
        )
    return key


def distribution() -> Path:
    """The pinned Sparkle archive, unpacked, with its hash checked every time."""
    archive = CACHE / f"Sparkle-{VERSION}.tar.xz"
    if not archive.is_file():
        CACHE.mkdir(exist_ok=True)
        partial = archive.with_suffix(".part")
        with urllib.request.urlopen(URL) as response, partial.open("wb") as out:
            shutil.copyfileobj(response, out)
        partial.replace(archive)
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    if digest != SHA256:
        archive.unlink()
        raise SystemExit(f"{archive.name}: expected {SHA256}, got {digest}; deleted")
    unpacked = CACHE / f"Sparkle-{VERSION}"
    shutil.rmtree(unpacked, ignore_errors=True)
    # The system tar: `tarfile` has no `filter` argument on every 3.10, and the
    # archive has just matched its pin.
    unpacked.mkdir()
    subprocess.run(["tar", "-xf", str(archive), "-C", str(unpacked)], check=True)
    return unpacked


def signing_order(framework: Path) -> list[Path]:
    """Inside out: what is contained is sealed before what contains it."""
    inside = framework / "Versions" / "B"
    order = [inside / "Autoupdate", inside / "Updater.app", framework]
    for path in order:
        if not path.exists():
            raise SystemExit(f"{path} is missing: Sparkle's layout changed, look before signing")
    return order


def stage(identity: str) -> Path:
    public_key()
    framework = STAGE / "Sparkle.framework"
    shutil.rmtree(STAGE, ignore_errors=True)
    STAGE.mkdir()
    # Its `Versions/Current` links are part of what a framework is.
    shutil.copytree(distribution() / "Sparkle.framework", framework, symlinks=True)
    shutil.rmtree(framework / "Versions" / "B" / "XPCServices")
    (framework / "XPCServices").unlink()
    for path in signing_order(framework):
        if identity:
            sign_macos.codesign(path, identity)
        else:
            # Removing the services broke the seal, so an unsigned build still
            # needs a signature that matches what is there.
            subprocess.run(["codesign", "--force", "--sign", "-", str(path)], check=True)
    sign_macos.verify(framework)
    return framework


def gh(*args: str) -> str:
    return subprocess.run(["gh", *args], check=True, capture_output=True, text=True).stdout


def number(tag: str) -> tuple[int, int, int] | None:
    match = re.fullmatch(r"v(\d+)\.(\d+)\.(\d+)", tag)
    return tuple(int(part) for part in match.groups()) if match else None


def archive_of(release: dict) -> str | None:
    names = [a["name"] for a in release["assets"] if a["name"].endswith(".app.tar.gz")]
    return names[0] if len(names) == 1 else None


def earlier(releases: list[dict], tag: str) -> list[dict]:
    """The published versions to build small updates from, newest first.

    Only one that carried a feed: a version from before the updater cannot ask
    for an update, so a delta from it is a file nobody can ever request.
    """
    current = number(tag)
    if current is None:
        raise SystemExit(f"{tag} is not a release tag")
    found = [
        release
        for release in releases
        if not release["draft"]
        and not release["prerelease"]
        and (number(release["tag_name"]) or current) < current
        and archive_of(release)
        and any(asset["name"] == FEED for asset in release["assets"])
    ]
    return sorted(found, key=lambda r: number(r["tag_name"]), reverse=True)[:DELTAS]


def release_notes(changelog: str, version: str) -> str:
    """This version's section of CHANGELOG.md, which Sparkle shows in its window."""
    match = re.search(
        rf"^## {re.escape(version)}\b[^\n]*\n(.*?)(?=^## |\Z)", changelog, re.MULTILINE | re.DOTALL
    )
    if not match or not match.group(1).strip():
        raise SystemExit(f"CHANGELOG.md has no section for {version}")
    return match.group(1).strip() + "\n"


def check_feed(feed: Path, version: str, prefix: str) -> list[Path]:
    """Every file the feed offers, once each is known to be here, whole and signed.

    A feed naming a file that was never uploaded is an update that fails on
    every Mac, and it would be found there.
    """
    items = ET.parse(feed).getroot().findall("channel/item")
    if len(items) != 1:
        raise SystemExit(f"{feed.name}: expected one version, found {len(items)}")
    if items[0].findtext(f"{SPARKLE_NS}version") != version:
        raise SystemExit(f"{feed.name}: does not offer {version}")
    offered = []
    for enclosure in items[0].iter("enclosure"):
        url = enclosure.get("url", "")
        path = feed.parent / url.removeprefix(prefix)
        if not url.startswith(prefix) or not path.is_file():
            raise SystemExit(f"{feed.name}: offers {url}, which is not among the files built")
        if int(enclosure.get("length", "0")) != path.stat().st_size:
            raise SystemExit(f"{feed.name}: wrong length for {path.name}")
        if not enclosure.get(f"{SPARKLE_NS}edSignature"):
            raise SystemExit(f"{feed.name}: {path.name} is not signed")
        offered.append(path)
    return offered


def app_plist(archive: Path) -> dict:
    with tarfile.open(archive) as tar:
        for member in tar:
            if re.fullmatch(r"(\./)?[^/]+\.app/Contents/Info\.plist", member.name):
                return plistlib.loads(tar.extractfile(member).read())
    raise SystemExit(f"{archive.name}: no app inside")


def generate(
    folder: Path, new: Path, version: str, prefix: str, key: str, tool: Path
) -> list[Path]:
    """Run Sparkle's own generator over `folder`; return the files to upload."""
    subprocess.run(
        [
            str(tool),
            "--ed-key-file",
            "-",
            "--download-url-prefix",
            prefix,
            "--maximum-versions",
            "1",
            "--maximum-deltas",
            str(DELTAS),
            "--embed-release-notes",
            "--link",
            f"https://github.com/{REPO}/releases",
            str(folder),
        ],
        # On standard input, so the key is in no argument list and in no file.
        input=key,
        text=True,
        check=True,
    )
    feed = folder / FEED
    offered = check_feed(feed, version, prefix)
    if new not in offered:
        raise SystemExit(f"{FEED}: does not offer the whole app")
    return [path for path in offered if path != new] + [feed]


def feed(tag: str, repo: str, dry_run: bool) -> None:
    key = os.environ.get(KEY_VARIABLE, "").strip()
    if not key:
        raise SystemExit(f"{KEY_VARIABLE} is not set; see docs/updates.md")
    pages = json.loads(gh("api", "--paginate", "--slurp", f"repos/{repo}/releases"))
    releases = [release for page in pages for release in page]
    # By listing: `releases/tags/<tag>` does not answer for a draft.
    current = next((r for r in releases if r["tag_name"] == tag), None)
    if current is None or archive_of(current) is None:
        raise SystemExit(f"no release {tag} with one .app.tar.gz in {repo}")
    version = tag.removeprefix("v")
    notes = release_notes((ROOT / "CHANGELOG.md").read_text(encoding="utf-8"), version)
    tool = distribution() / "bin" / "generate_appcast"

    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        for release in [current, *earlier(releases, tag)]:
            name = archive_of(release)
            print(f"fetching {name}", flush=True)
            gh("release", "download", release["tag_name"], "-R", repo, "-p", name, "-D", tmp)
        new = folder / archive_of(current)
        # Read from the app and not from this checkout: what it was built with is
        # what every installed copy will hold the next update to.
        built = app_plist(new)
        if built.get("CFBundleVersion") != version or not built.get("SUPublicEDKey"):
            raise SystemExit(f"{new.name}: not a {version} build with the updater in it")
        (folder / f"{new.name.removesuffix('.tar.gz')}.md").write_text(notes, encoding="utf-8")
        files = generate(
            folder, new, version, f"https://github.com/{repo}/releases/download/{tag}/", key, tool
        )
        for path in files:
            print(f"  {path.name}  {path.stat().st_size / 1e6:.1f} MB")
        if dry_run:
            print("dry run: nothing uploaded")
            return
        # The feed last, so it never names a file that is not there yet.
        for path in files:
            gh("release", "upload", tag, str(path), "-R", repo, "--clobber")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    staging = commands.add_parser("stage", help="prepare Sparkle.framework for the build")
    staging.add_argument("--identity", default=os.environ.get("APPLE_SIGNING_IDENTITY", ""))
    commands.add_parser("tools", help="print where Sparkle's own tools are, fetched and checked")
    feeding = commands.add_parser("feed", help="build, sign and attach the update feed")
    feeding.add_argument("--tag", required=True)
    feeding.add_argument("--repo", default=REPO)
    feeding.add_argument("--dry-run", action="store_true", help="build it, upload nothing")
    args = parser.parse_args(argv)
    if sys.platform != "darwin":
        raise SystemExit("Sparkle's tools exist only on macOS")
    if args.command == "stage":
        print(f"staged {stage(args.identity.strip())}")
    elif args.command == "tools":
        print(distribution() / "bin")
    else:
        feed(args.tag, args.repo, args.dry_run)
    return 0


if __name__ == "__main__":
    sys.exit(main())
