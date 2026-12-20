"""Sign the engine sidecar for Developer ID, from the inside out.

    APPLE_SIGNING_IDENTITY="Developer ID Application: Name (TEAMID)" \\
        python app/packaging/sign_macos.py

Runs after `engine/packaging/build.py` and before `tauri build`. Without an
identity it prints why and does nothing, so an unsigned local build is exactly
what it was before this file existed.

**Why this exists and Tauri does not do it.** Tauri signs the executable it
builds and the bundle around it. The engine is a PyInstaller directory shipped
as a *resource* - `Contents/Resources/freedocs-engine/`, 1.2 GB, about 140 Mach-O
files (`.so`, `.dylib`, `Python.framework`, torch's helper executables) - and
notarization refuses the whole app if any one of them lacks a Developer ID
signature, the hardened runtime or a secure timestamp. PyInstaller signs them
ad hoc, which is enough to run on the machine that built them and nothing else.

**Why before `tauri build`.** A Mach-O signature is written into the file
itself, so the copy Tauri puts into the `.app` keeps it, and Tauri's own signing
of the outer bundle then seals these files as they are. Signing afterwards
would mean re-signing the bundle by hand, which is Tauri's job.

**Why not `codesign --deep`.** Apple's own advice: `--deep` applies one set of
options to everything it reaches and decides the order itself. Each file here is
signed on its own, deepest first, a framework after the binaries inside it and
the engine's executable last, which is the order a nested signature needs.

**No entitlements unless the hardened runtime breaks something.** Each one is a
protection switched off. `engine.entitlements` is applied to the engine's own
executable only if the file exists; the first signed build ran its smoke test
without one, so it does not.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ENGINE = ROOT / "engine" / "dist" / "freedocs-engine"
ENTITLEMENTS = ROOT / "app" / "src-tauri" / "engine.entitlements"
EXECUTABLE = "freedocs-engine"

#: Mach-O and universal ("fat") headers, both byte orders.
_THIN = {
    b"\xfe\xed\xfa\xce",
    b"\xce\xfa\xed\xfe",
    b"\xfe\xed\xfa\xcf",
    b"\xcf\xfa\xed\xfe",
}
_FAT = {b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca"}

#: Signing contacts Apple's timestamp server once per file, and that server
#: refuses the odd request under load. A retry is cheaper than a failed release.
ATTEMPTS = 3
#: Parallel `codesign` calls. The work is waiting on the timestamp server, not
#: CPU; eight keeps 140 files to well under a minute.
WORKERS = 8


def is_macho(path: Path) -> bool:
    """Whether a file is a Mach-O binary, read from its header.

    Not by extension: torch ships `protoc` and `torch_shm_manager` with none,
    and a list of extensions would miss exactly the files notarization reports.
    `0xcafebabe` is also a Java class file's magic; a universal binary is told
    apart by its second word, an architecture count, which is small, where a
    class file has its version there.
    """
    try:
        with path.open("rb") as handle:
            head = handle.read(8)
    except OSError:
        return False
    if len(head) < 8:
        return False
    magic = head[:4]
    if magic in _THIN:
        return True
    if magic in _FAT:
        order = "big" if magic == b"\xca\xfe\xba\xbe" else "little"
        return 0 < int.from_bytes(head[4:], order) < 30
    return False


def plan(root: Path) -> list[list[Path]]:
    """The files and bundles to sign, as waves that must run in order.

    Within a wave nothing contains anything else, so a wave can be signed in
    parallel. Symlinks are skipped: `_internal/Python` points into the
    framework, and signing through it would sign the target twice.
    """
    binaries: list[Path] = []
    frameworks: list[Path] = []
    executable = root / EXECUTABLE
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            continue
        if path.is_dir() and path.suffix == ".framework":
            frameworks.append(path)
        elif path.is_file() and path != executable and is_macho(path):
            binaries.append(path)
    if not (executable.is_file() and is_macho(executable)):
        raise SystemExit(f"no engine executable at {executable}: build the sidecar first")
    # Deepest frameworks first, in case one is ever nested in another.
    frameworks.sort(key=lambda p: len(p.parts), reverse=True)
    waves = [binaries, *([f] for f in frameworks), [executable]]
    return [wave for wave in waves if wave]


def codesign(path: Path, identity: str, entitlements: Path | None = None) -> None:
    command = [
        "codesign",
        "--force",
        "--timestamp",
        "--options",
        "runtime",
        "--sign",
        identity,
    ]
    if entitlements is not None:
        command += ["--entitlements", str(entitlements)]
    command.append(str(path))
    for attempt in range(1, ATTEMPTS + 1):
        result = subprocess.run(command, capture_output=True, text=True)
        if result.returncode == 0:
            return
        if attempt == ATTEMPTS:
            raise SystemExit(f"codesign failed on {path}:\n{result.stderr.strip()}")


def verify(path: Path) -> None:
    result = subprocess.run(
        ["codesign", "--verify", "--strict", "--verbose=1", str(path)],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise SystemExit(f"signature does not verify on {path}:\n{result.stderr.strip()}")


def sign(root: Path, identity: str) -> int:
    entitlements = ENTITLEMENTS if ENTITLEMENTS.is_file() else None
    waves = plan(root)
    executable = root / EXECUTABLE
    total = 0
    for wave in waves:
        with ThreadPoolExecutor(WORKERS) as pool:
            list(
                pool.map(
                    lambda p: codesign(p, identity, entitlements if p == executable else None),
                    wave,
                )
            )
        total += len(wave)
    # Checked after everything is signed, not file by file: signing a framework
    # re-signs the binary inside it, and only the final state is what ships.
    with ThreadPoolExecutor(WORKERS) as pool:
        list(pool.map(verify, [p for wave in waves for p in wave]))
    return total


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--engine", type=Path, default=ENGINE)
    parser.add_argument(
        "--identity",
        default=os.environ.get("APPLE_SIGNING_IDENTITY", ""),
        help="defaults to $APPLE_SIGNING_IDENTITY",
    )
    args = parser.parse_args(argv)
    if sys.platform != "darwin":
        raise SystemExit("codesign exists only on macOS")
    if not args.identity.strip():
        print("no signing identity: the engine stays ad-hoc signed, as before")
        return 0
    count = sign(args.engine, args.identity)
    print(f"signed and verified {count} items under {args.engine}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
