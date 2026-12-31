"""The release page as an apt repository, so Ubuntu updates FreeDocs itself.

    python3 app/packaging/apt.py check               # before the bundle
    python3 app/packaging/apt.py feed --tag v2.4.0   # once the release has the .deb

A flat repository is an index beside the package, and
`releases/latest/download/` serves both: apt follows GitHub's redirects. So the
three index files are assets of the release, publishing it as Latest is what
offers the update, and there is no server. The same rule as the macOS feed.

**Why not Tauri's updater, which can install a `.deb`.** It needs root, and when
the system's own prompt is dismissed it opens a password box of its own and pipes
the answer to `sudo`. An app that handles confidential documents must not teach
people to type their password into it (M17 in docs/security-review.md). Here the
app does nothing: apt fetches, checks the signature and installs, as it does for
the rest of the system.

**Why the source ships switched off.** `linux/postinst` puts it in place with
`Enabled: no`. A package that turned it on would have the machine asking GitHub
every day without anybody agreeing to it.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, os.path.dirname(__file__))

from sparkle import REPO, gh, number

ROOT = Path(__file__).resolve().parents[2]
KEYRING = ROOT / "app" / "src-tauri" / "linux" / "freedocs-archive-keyring.asc"
KEY_VARIABLE = "APT_PRIVATE_KEY"
#: `InRelease` last: it is what names the other, so it is uploaded once that is there.
INDEX = ("Packages.gz", "InRelease")


def check(keyring: Path = KEYRING) -> None:
    """Refuse a package that would carry no key: it could never be updated."""
    text = keyring.read_text(encoding="utf-8") if keyring.is_file() else ""
    if "BEGIN PGP PUBLIC KEY BLOCK" not in text:
        raise SystemExit(f"no public key at {keyring}; docs/updates.md says how to make one")
    if "PRIVATE KEY" in text:
        raise SystemExit(f"{keyring} holds a private key: do not commit it, and replace that key")


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def packages(control: str, name: str, size: int, sha256: str) -> bytes:
    """The one entry of the index: the package's own control file, and where it is."""
    lines = [control.strip(), f"Filename: ./{name}", f"Size: {size}", f"SHA256: {sha256}"]
    return ("\n".join(lines) + "\n").encode()


def release_file(files: dict[str, bytes], now: datetime) -> str:
    """What is signed. No expiry: a project with no server cannot promise to
    re-sign on a schedule, and an expired index breaks `apt update` for everybody."""
    head = [
        "Origin: FreeDocs",
        "Label: FreeDocs",
        "Suite: stable",
        "Architectures: amd64",
        f"Date: {now.astimezone(timezone.utc).strftime('%a, %d %b %Y %H:%M:%S')} UTC",
        "SHA256:",
    ]
    body = [f" {digest(data)} {len(data)} {name}" for name, data in sorted(files.items())]
    return "\n".join(head + body) + "\n"


def sign(text: str, key: str, keyring: Path = KEYRING) -> str:
    """Clear-sign, then verify against the key the package ships.

    The second half is the point. A secret that does not match the public key in
    the repository signs perfectly well, and every machine then refuses it.
    """
    with tempfile.TemporaryDirectory() as home:
        os.chmod(home, 0o700)
        gpg = ["gpg", "--homedir", home, "--batch", "--quiet"]
        subprocess.run([*gpg, "--import"], input=key, text=True, check=True)
        signed = subprocess.run(
            [*gpg, "--pinentry-mode", "loopback", "--digest-algo", "SHA512", "--clearsign"],
            input=text,
            text=True,
            check=True,
            capture_output=True,
        ).stdout
    with tempfile.TemporaryDirectory() as home:
        os.chmod(home, 0o700)
        gpg = ["gpg", "--homedir", home, "--batch", "--quiet"]
        subprocess.run([*gpg, "--import", str(keyring)], check=True)
        verified = subprocess.run([*gpg, "--verify"], input=signed, text=True, capture_output=True)
        if verified.returncode != 0:
            raise SystemExit(f"{KEY_VARIABLE} is not the key in {keyring}:\n{verified.stderr}")
    return signed


def index(deb: Path, folder: Path, key: str, keyring: Path = KEYRING) -> list[Path]:
    control = subprocess.run(
        ["dpkg-deb", "--field", str(deb)], check=True, capture_output=True, text=True
    ).stdout
    sha256 = hashlib.sha256()
    with deb.open("rb") as handle:
        while chunk := handle.read(1 << 20):
            sha256.update(chunk)
    plain = packages(control, deb.name, deb.stat().st_size, sha256.hexdigest())
    # Only the compressed one is published; apt also wants the plain one's hash.
    files = {"Packages": plain, "Packages.gz": gzip.compress(plain, mtime=0)}
    (folder / "Packages.gz").write_bytes(files["Packages.gz"])
    signed = sign(release_file(files, datetime.now(timezone.utc)), key, keyring)
    (folder / "InRelease").write_text(signed, encoding="utf-8")
    return [folder / name for name in INDEX]


def feed(tag: str, repo: str, dry_run: bool) -> None:
    check()
    key = os.environ.get(KEY_VARIABLE, "").strip()
    if not key:
        raise SystemExit(f"{KEY_VARIABLE} is not set; see docs/updates.md")
    if number(tag) is None:
        raise SystemExit(f"{tag} is not a release tag")
    pages = json.loads(gh("api", "--paginate", "--slurp", f"repos/{repo}/releases"))
    names = [
        asset["name"]
        for page in pages
        for release in page
        if release["tag_name"] == tag
        for asset in release["assets"]
        if asset["name"].endswith(".deb")
    ]
    if len(names) != 1:
        raise SystemExit(f"release {tag} should have one .deb, has {names}")
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        gh("release", "download", tag, "-R", repo, "-p", names[0], "-D", tmp)
        deb = folder / names[0]
        fields = ["dpkg-deb", "--field", str(deb), "Version"]
        version = subprocess.run(fields, check=True, capture_output=True, text=True).stdout.strip()
        if version != tag.removeprefix("v"):
            raise SystemExit(f"{deb.name} says it is {version}, not {tag}")
        for path in index(deb, folder, key):
            print(f"  {path.name}  {path.stat().st_size} bytes")
            if not dry_run:
                gh("release", "upload", tag, str(path), "-R", repo, "--clobber")
        if dry_run:
            print("dry run: nothing uploaded")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("check", help="refuse a build that would ship no public key")
    feeding = commands.add_parser("feed", help="index, sign and attach to the release")
    feeding.add_argument("--tag", required=True)
    feeding.add_argument("--repo", default=REPO)
    feeding.add_argument("--dry-run", action="store_true", help="build it, upload nothing")
    args = parser.parse_args(argv)
    if args.command == "check":
        check()
        print("the package will carry its update key")
    else:
        feed(args.tag, args.repo, args.dry_run)
    return 0


if __name__ == "__main__":
    sys.exit(main())
