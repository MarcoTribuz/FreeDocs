"""Repackage the Windows installer as an MSIX for the Microsoft Store.

    python app/packaging/msix.py                    # the package to upload
    python app/packaging/msix.py --test-sign        # ... plus a copy to install here
    python app/packaging/msix.py --test-sign --verify   # ... and install it, check, remove

Additive, like `intune.py` and `portable.py`: it reads the `.msi` that
`tauri build` already produced and changes nothing beside it. The MSI and the
NSIS installer are the same files whether or not this runs.

**Why an MSIX at all.** The Store signs the package with Microsoft's own
certificate after certification and delivers updates itself, so a Store install
needs no code-signing certificate from us, shows no SmartScreen warning, and
updates without the app making a network call of its own. The spike this
replaced (`msix_spike.ps1`, in the history before this file) proved the route on
a runner on 2026-10-13 and on a real PC the next day: the engine and the bundled
Tesseract both work inside the package context, and an engine started directly
from `WindowsApps` outside it is refused with `Access is denied`.

**Why from the MSI.** An administrative install (`msiexec /a`) writes exactly
the layout an installed copy has - `FreeDocs.exe`, `freedocs-engine\\`, `bin\\` -
without running anything or touching the registry. Building the layout a second
way would be a second thing to keep in step with `tauri.conf.json`.

**The identity is the Store's, not ours.** Partner Center assigned the three
values below to the reserved name, and a package that does not carry them
exactly is refused at upload. They are not secrets: every copy of the package
carries them in its manifest.

**The package for the Store is left unsigned.** The Store signs it. `--test-sign`
writes a *separate* copy signed with a throwaway certificate whose subject is the
Store publisher, because Windows installs a package only if its signer matches
`Publisher`; the private key is deleted from the certificate store as soon as the
copy is signed, so the `.cer` beside it can make that one file installable and
nothing else can ever be signed with it.

Two things are refused rather than worked around:

* **A development version.** The Store reserves the fourth version field and
  wants it 0, and every submission must carry a higher version than the last, so
  `2.1.0-dev.3` has no faithful spelling. WiX refuses one anyway.
* **A path the installed package cannot hold.** A Store install lands under
  `C:\\Program Files\\WindowsApps\\<name>_<version>_x64__<hash>\\`, and the
  PyInstaller tree under it is deep. Past 260 characters some file would not
  open on a machine without long paths enabled.

`makeappx.exe` and `signtool.exe` come from the Windows SDK, which
`windows-latest` carries; this script does not fetch them.
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from xml.sax.saxutils import quoteattr

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import intune as I  # noqa: E402

V = I.V

OUTPUT = I.APP / "dist-msix"
ICONS = I.APP / "src-tauri" / "icons"

#: From Partner Center -> FreeDocs -> Product identity. Copied, never derived.
IDENTITY_NAME = "MarcoTribuzio.FreeDocs"
PUBLISHER = "CN=B64CE17E-F0F5-4146-9706-4A0F95D12AD7"
PUBLISHER_DISPLAY_NAME = "Marco Tribuzio"

#: The `Application Id` in the manifest. `shell:AppsFolder\\<PFN>!FreeDocs`
#: launches it, and the spike's checks were written against this value.
APPLICATION_ID = "FreeDocs"

#: The assets the manifest names, all already in `src-tauri/icons/` because
#: `tauri icon` writes the Windows tile sizes too.
ASSETS = ("StoreLogo.png", "Square150x150Logo.png", "Square44x44Logo.png")

#: `C:\\Program Files\\WindowsApps\\` plus the separators and the 13-character
#: publisher hash of a package full name `<name>_<version>_x64__<hash>`.
WINDOWSAPPS = "C:\\Program Files\\WindowsApps\\"
PUBLISHER_HASH_LENGTH = 13
MAX_PATH = 260


def msix_version(version: V.Version) -> str:
    """`X.Y.Z.0`: four numeric parts, the fourth reserved by the Store."""
    if version.dev is not None:
        raise SystemExit(f"{version} is a development version; the Store needs a release")
    return f"{version.major}.{version.minor}.{version.patch}.0"


def install_prefix(version: str) -> str:
    """Where Windows puts the package, as long as it will really be."""
    hash_ = "x" * PUBLISHER_HASH_LENGTH
    return f"{WINDOWSAPPS}{IDENTITY_NAME}_{version}_x64__{hash_}\\"


def longest_installed_path(stage: Path, version: str) -> tuple[int, str]:
    prefix = install_prefix(version)
    longest = max(
        (str(path.relative_to(stage)) for path in stage.rglob("*") if path.is_file()),
        key=len,
        default="",
    )
    return len(prefix) + len(longest), longest


def check_path_length(stage: Path, version: str) -> None:
    length, longest = longest_installed_path(stage, version)
    if length >= MAX_PATH:
        raise SystemExit(
            f"{longest} would be {length} characters once installed under WindowsApps, "
            f"over the {MAX_PATH} a machine without long paths can open"
        )
    print(f"longest installed path: {length} characters ({longest})")


def manifest(version: str, executable: str) -> str:
    """The AppxManifest.xml, with the Store's identity and the spike's body.

    `runFullTrust` because this is a desktop app that starts a local process,
    the engine; the submission has to say so, and the Store asks why. The
    minimum is Windows 10 1809, the first release `Invoke-CommandInDesktopPackage`
    and the package-context redirection the spike measured both exist on.
    """
    return f"""<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
         xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
         xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
         IgnorableNamespaces="uap rescap">
  <Identity Name={quoteattr(IDENTITY_NAME)}
            Publisher={quoteattr(PUBLISHER)}
            Version={quoteattr(version)}
            ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>FreeDocs</DisplayName>
    <PublisherDisplayName>{PUBLISHER_DISPLAY_NAME}</PublisherDisplayName>
    <Logo>Assets\\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop"
                        MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="en-us" />
    <Resource Language="it-it" />
    <Resource Language="de-de" />
    <Resource Language="fr-fr" />
  </Resources>
  <Applications>
    <Application Id={quoteattr(APPLICATION_ID)}
                 Executable={quoteattr(executable)}
                 EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="FreeDocs"
                          Description="Remove confidential data from documents, locally"
                          BackgroundColor="transparent"
                          Square150x150Logo="Assets\\Square150x150Logo.png"
                          Square44x44Logo="Assets\\Square44x44Logo.png" />
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
"""


def unpack(msi: Path, work: Path) -> Path:
    """The directory holding `FreeDocs.exe` after an administrative install."""
    admin = work / "admin"
    # One string, not a list: msiexec wants `TARGETDIR="C:\path"` with the quotes
    # around the value, and a list would quote the whole `TARGETDIR=...` token,
    # which it reads as a property name it does not know.
    subprocess.run(f'msiexec.exe /a "{msi}" /qn TARGETDIR="{admin}"', check=True)
    found = sorted(admin.rglob("FreeDocs.exe"))
    if len(found) != 1:
        raise SystemExit(f"expected one FreeDocs.exe in the unpacked MSI, found {len(found)}")
    return found[0].parent


def stage(installed: Path, staging: Path, version: str) -> Path:
    """The package's contents: the installed layout, its assets, its manifest.

    The administrative install leaves a copy of the `.msi` beside the program,
    and the package would carry it into every install, so it is removed.
    """
    if staging.exists():
        shutil.rmtree(staging)
    shutil.copytree(installed, staging)
    for leftover in staging.glob("*.msi"):
        leftover.unlink()
    assets = staging / "Assets"
    assets.mkdir()
    for name in ASSETS:
        shutil.copy2(ICONS / name, assets / name)
    (staging / "AppxManifest.xml").write_text(
        manifest(version, "FreeDocs.exe"), encoding="utf-8", newline="\n"
    )
    return staging


def sdk_tool(name: str) -> Path:
    """The newest x64 copy of a Windows SDK tool."""
    root = Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)"))
    found = sorted((root / "Windows Kits" / "10" / "bin").glob(f"*/x64/{name}"))
    if not found:
        raise SystemExit(f"{name} not found: install the Windows SDK")
    return found[-1]


def pack(staging: Path, package: Path) -> Path:
    package.unlink(missing_ok=True)
    subprocess.run(
        [str(sdk_tool("makeappx.exe")), "pack", "/o", "/d", str(staging), "/p", str(package)],
        check=True,
    )
    if not package.is_file():
        raise SystemExit(f"makeappx reported success and wrote no {package.name}")
    return package


def powershell(script: str, **env: str) -> str:
    """Run a PowerShell script; values arrive in the environment, never as code.

    Same reason as `intune.read_msi_properties`: with `-Command`, arguments
    after the script are joined into the script text, so a path with a space
    would become code.

    `PSModulePath` is dropped. A GitHub runner step runs in PowerShell 7, which
    puts its own module directories first in that variable, and the Windows
    PowerShell 5.1 started here inherits them, loads 7's modules, and has no
    `Cert:` drive: `New-SelfSignedCertificate` failed with "Cannot find drive"
    on the first release build. Without the variable 5.1 uses its own defaults.
    """
    inherited = {k: v for k, v in os.environ.items() if k.upper() != "PSMODULEPATH"}
    result = subprocess.run(
        ["powershell", "-NoProfile", "-NonInteractive", "-Command", script],
        capture_output=True,
        text=True,
        env={**inherited, **env},
        check=False,
    )
    if result.returncode != 0:
        raise SystemExit(f"PowerShell failed:\n{result.stderr.strip()}")
    return result.stdout.strip()


# Creates the certificate, signs, exports the public half, and deletes the
# private key before returning, so it never outlives this one signature.
_TEST_SIGN = r"""
$ErrorActionPreference = 'Stop'
$cert = New-SelfSignedCertificate -Type Custom -Subject $env:FD_PUBLISHER `
  -KeyUsage DigitalSignature -FriendlyName 'FreeDocs MSIX test signature' `
  -CertStoreLocation 'Cert:\CurrentUser\My' `
  -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
try {
  & $env:FD_SIGNTOOL sign /fd SHA256 /sha1 $cert.Thumbprint $env:FD_PACKAGE | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "signtool exited $LASTEXITCODE" }
  Export-Certificate -Cert $cert -FilePath $env:FD_CER | Out-Null
} finally {
  Remove-Item -Path "Cert:\CurrentUser\My\$($cert.Thumbprint)" -DeleteKey
}
"""

INSTALL_TEST = f"""\
# Installs the test-signed FreeDocs package on this PC. Not the Store package.
# Run in an elevated PowerShell, from the folder holding these files.
# 1. Trust the certificate this one package was signed with. Its private key
#    was deleted right after signing, so nothing else can carry this signature.
Import-Certificate -FilePath .\\FreeDocs-test.cer `
  -CertStoreLocation Cert:\\LocalMachine\\TrustedPeople
# 2. Install.
Add-AppxPackage -Path (Get-ChildItem .\\FreeDocs_*_x64-test.msix | Select-Object -First 1).FullName
# Afterwards, to undo both:
#   Get-AppxPackage {IDENTITY_NAME} | Remove-AppxPackage
#   Get-ChildItem Cert:\\LocalMachine\\TrustedPeople |
#     Where-Object Subject -eq '{PUBLISHER}' | Remove-Item
"""


def test_sign(package: Path, output: Path) -> Path:
    """A signed copy beside the Store package, its .cer, and how to install it."""
    signed = package.with_name(f"{package.stem}-test.msix")
    shutil.copy2(package, signed)
    cer = output / "FreeDocs-test.cer"
    powershell(
        _TEST_SIGN,
        FD_PUBLISHER=PUBLISHER,
        FD_SIGNTOOL=str(sdk_tool("signtool.exe")),
        FD_PACKAGE=str(signed),
        FD_CER=str(cer),
    )
    (output / "install-test.ps1").write_text(INSTALL_TEST, encoding="utf-8", newline="\r\n")
    return signed


# Installs, reports where, and always removes both the package and the trust it
# needed, so a runner or a developer's PC is left as it was found.
_VERIFY = r"""
$ErrorActionPreference = 'Stop'
$trusted = Import-Certificate -FilePath $env:FD_CER `
  -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople'
try {
  Add-AppxPackage -Path $env:FD_PACKAGE
  $pkg = Get-AppxPackage -Name $env:FD_NAME
  if (-not $pkg) { throw 'installed, and Get-AppxPackage does not find it' }
  $engine = Join-Path $pkg.InstallLocation 'freedocs-engine\freedocs-engine.exe'
  if (-not (Test-Path $engine)) { throw "no engine at $engine" }
  Write-Output "$($pkg.PackageFamilyName)"
  Remove-AppxPackage -Package $pkg.PackageFullName
} finally {
  Remove-Item -Path "Cert:\LocalMachine\TrustedPeople\$($trusted.Thumbprint)"
}
"""


def verify(signed: Path, output: Path) -> None:
    family = powershell(
        _VERIFY,
        FD_CER=str(output / "FreeDocs-test.cer"),
        FD_PACKAGE=str(signed),
        FD_NAME=IDENTITY_NAME,
    )
    print(f"installed and removed: {family}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--msi", type=Path, help="the .msi to repackage (default: this version's)")
    parser.add_argument("--output", type=Path, default=OUTPUT, help=f"default: {OUTPUT}")
    parser.add_argument(
        "--test-sign",
        action="store_true",
        help="also write a copy signed with a throwaway certificate, installable on a test PC",
    )
    parser.add_argument(
        "--verify",
        action="store_true",
        help="install the test-signed copy here, check it, remove it (needs --test-sign, admin)",
    )
    args = parser.parse_args(argv)
    if args.verify and not args.test_sign:
        parser.error("--verify installs the test-signed copy, so it needs --test-sign")

    if sys.platform != "win32":
        raise SystemExit("msiexec, makeappx and signtool are Windows only")

    config = I.conf()
    release = I.release_version()
    version = msix_version(release)
    msi = args.msi or I.find_msi(I.msi_name(config, release))

    output = args.output
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="freedocs-msix-") as work:
        work_dir = Path(work)
        staging = stage(unpack(msi, work_dir), work_dir / "stage", version)
        check_path_length(staging, version)
        package = pack(staging, output / f"FreeDocs_{release.semver()}_x64.msix")
    print(f"{package} ({package.stat().st_size / 1024 / 1024:.0f} MB), for the Store")

    if args.test_sign:
        signed = test_sign(package, output)
        print(f"{signed}, test-signed, with FreeDocs-test.cer and install-test.ps1")
        if args.verify:
            verify(signed, output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
