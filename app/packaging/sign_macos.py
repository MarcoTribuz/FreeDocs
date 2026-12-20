"""Sign the engine sidecar for Developer ID, from the inside out.

    APPLE_SIGNING_IDENTITY="Developer ID Application: Name (TEAMID)" \\
        python app/packaging/sign_macos.py

Runs after `engine/packaging/build.py` and before `tauri build`. Without an
identity it prints why and does nothing, so an unsigned local build is exactly
what it was before this file existed.

**Why this exists and Tauri does not do it.** Tauri signs the executable it
builds and the bundle around it. The engine is a PyInstaller directory shipped
as a *resource* - `Contents/Resources/freedocs-engine/`, 1.2 GB, about 140 Mach-O
files (`.so`, `.dylib`, the Python library, torch's helper executables) - and
notarization refuses the whole app if any one of them lacks a Developer ID
signature, the hardened runtime or a secure timestamp. PyInstaller signs them
ad hoc, which is enough to run on the machine that built them and nothing else.

**Why before `tauri build`.** A Mach-O signature is written into the file
itself, so the copy Tauri puts into the `.app` keeps it, and Tauri's own signing
of the outer bundle then seals these files as they are. Signing afterwards
would mean re-signing the bundle by hand, which is Tauri's job.

**Why not `codesign --deep`.** Apple's own advice: `--deep` applies one set of
options to everything it reaches and decides the order itself. Each file here is
signed on its own, and the engine's executable last.

**`Python.framework` is taken apart first, and every symlink with it.** Tauri
copies a resource directory with its symlinks dereferenced, so the app holds the
Python library four times as plain files: `_internal/Python`, the framework's
`Python`, `Versions/Current/Python` and `Versions/3.12/Python`. A binary inside a
framework is signed *as the framework* - its signature binds the framework's
Info.plist - and every loose copy of it then fails notarization with "The
signature of the binary is invalid"; signed as a plain file instead, the copy
inside the framework fails with "code has no resources but signature indicates
they must be present". No one signature satisfies both, which is what the first
notarized run found. Nothing needs the framework: the library's install name is
`@rpath/Python`, no binary links the framework path, and the bootloader opens
`_internal/Python`. So that symlink becomes the file, the framework goes, and the
smoke test runs on the result. Doing here what Tauri would otherwise do also
means what is signed is exactly what ships.

**No entitlements unless the hardened runtime breaks something.** Each one is a
protection switched off. `engine.entitlements` is applied to the engine's own
executable only if the file exists; the first signed build ran its smoke test
without one, so it does not.
"""

from __future__ import annotations

import argparse
import os
import shutil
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


def flatten(root: Path) -> None:
    """Replace symlinks with the files they name, and drop framework bundles.

    See the module docstring for why. Only a framework that a symlink outside it
    pointed into is dropped, because that is the shape whose library is now a
    plain file elsewhere; any other framework, and a symlink to a directory, is
    refused rather than guessed at.
    """
    frameworks = [p for p in root.rglob("*.framework") if p.is_dir() and not p.is_symlink()]
    replaced: set[Path] = set()
    for link in sorted(p for p in root.rglob("*") if p.is_symlink()):
        if any(fw in link.parents for fw in frameworks):
            continue
        target = link.resolve()
        if not target.is_file():
            raise SystemExit(f"{link} links to a directory; decide what to ship there")
        replaced.update(fw for fw in frameworks if fw.resolve() in target.parents)
        link.unlink()
        shutil.copy2(target, link)
    for framework in frameworks:
        if framework not in replaced:
            raise SystemExit(f"{framework}: nothing outside it uses its library; decide")
        shutil.rmtree(framework)


def plan(root: Path) -> list[list[Path]]:
    """The files to sign, as waves that must run in order.

    Within a wave nothing contains anything else, so a wave can be signed in
    parallel. Run after :func:`flatten`; a symlink or a framework still present
    means the tree is not what Tauri will ship, and is refused.
    """
    binaries: list[Path] = []
    executable = root / EXECUTABLE
    for path in sorted(root.rglob("*")):
        if path.is_symlink() or (path.is_dir() and path.suffix == ".framework"):
            raise SystemExit(f"{path}: flatten the engine before signing it")
        if path.is_file() and path != executable and is_macho(path):
            binaries.append(path)
    if not (executable.is_file() and is_macho(executable)):
        raise SystemExit(f"no engine executable at {executable}: build the sidecar first")
    return [wave for wave in (binaries, [executable]) if wave]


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
    flatten(root)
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
    # Checked after everything is signed: only the final state is what ships.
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
