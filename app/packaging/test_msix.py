"""Tests for the MSIX packaging script.

`msiexec`, `makeappx` and `signtool` are Windows only and run in `app.yml`. What
runs here is everything that would make Partner Center refuse the upload, or make
an install fail on somebody's PC: the identity, the version, the manifest being
XML at all, and what the staged package carries.
"""

from __future__ import annotations

import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

import msix as M

V = M.V
NS = {
    "m": "http://schemas.microsoft.com/appx/manifest/foundation/windows10",
    "uap": "http://schemas.microsoft.com/appx/manifest/uap/windows10",
    "rescap": "http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities",
}


def parsed(version: str = "2.1.0.0") -> ET.Element:
    return ET.fromstring(M.manifest(version, "FreeDocs.exe").encode("utf-8"))


def test_identity_is_partner_centers():
    # Copied from Partner Center. A typo here is an upload refused after a
    # 26-minute build, so the values are pinned rather than merely present.
    identity = parsed().find("m:Identity", NS)
    assert identity.get("Name") == "MarcoTribuzio.FreeDocs"
    assert identity.get("Publisher") == "CN=B64CE17E-F0F5-4146-9706-4A0F95D12AD7"
    assert identity.get("ProcessorArchitecture") == "x64"
    shown = parsed().find("m:Properties/m:PublisherDisplayName", NS).text
    assert shown == "Marco Tribuzio"


def test_manifest_version_and_entry_point():
    root = parsed("3.4.5.0")
    assert root.find("m:Identity", NS).get("Version") == "3.4.5.0"
    app = root.find("m:Applications/m:Application", NS)
    assert app.get("Id") == "FreeDocs"
    assert app.get("Executable") == "FreeDocs.exe"
    assert app.get("EntryPoint") == "Windows.FullTrustApplication"
    capability = root.find("m:Capabilities/rescap:Capability", NS)
    assert capability.get("Name") == "runFullTrust"


def test_manifest_languages_are_the_windows_own():
    # The Store offers a listing only in a language the package declares, and
    # the window speaks exactly the languages it has a message catalogue for.
    # A fifth catalogue without a fifth Resource would be a translation the
    # Store page could not advertise.
    declared = {r.get("Language").split("-")[0] for r in parsed().iter(f"{{{NS['m']}}}Resource")}
    catalogues = Path(__file__).resolve().parents[1] / "src" / "lib" / "i18n"
    locales = {p.stem for p in catalogues.glob("??.ts")}
    assert declared == locales == {"en", "it", "de", "fr"}


def test_manifest_names_only_assets_that_are_staged():
    text = M.manifest("1.0.0.0", "FreeDocs.exe")
    named = set(re.findall(r"Assets\\([\w.]+\.png)", text))
    assert named == set(M.ASSETS)
    for name in M.ASSETS:
        assert (M.ICONS / name).is_file()


def test_release_version_gets_a_zero_fourth_field():
    assert M.msix_version(V.parse("2.0.0")) == "2.0.0.0"
    assert M.msix_version(V.parse("10.20.30")) == "10.20.30.0"


def test_development_version_is_refused():
    with pytest.raises(SystemExit, match="development"):
        M.msix_version(V.parse("2.1.0-dev.3"))


def test_stage_drops_the_admin_install_msi(tmp_path):
    installed = tmp_path / "installed"
    (installed / "freedocs-engine").mkdir(parents=True)
    (installed / "FreeDocs.exe").write_bytes(b"MZ")
    (installed / "freedocs-engine" / "freedocs-engine.exe").write_bytes(b"MZ")
    (installed / "FreeDocs_2.1.0_x64_en-US.msi").write_bytes(b"msi")

    staged = M.stage(installed, tmp_path / "stage", "2.1.0.0")

    assert not list(staged.glob("*.msi"))
    assert (staged / "freedocs-engine" / "freedocs-engine.exe").is_file()
    assert sorted(p.name for p in (staged / "Assets").iterdir()) == sorted(M.ASSETS)
    # Written with LF on every platform, so a Windows build and this test agree.
    assert b"\r\n" not in (staged / "AppxManifest.xml").read_bytes()


def test_installed_path_length_counts_the_windowsapps_prefix(tmp_path):
    deep = tmp_path / "a" / "b"
    deep.mkdir(parents=True)
    (deep / "file.dll").write_bytes(b"")
    length, longest = M.longest_installed_path(tmp_path, "2.1.0.0")
    assert longest == str(Path("a") / "b" / "file.dll")
    assert length == len(M.install_prefix("2.1.0.0")) + len(longest)
    assert M.install_prefix("2.1.0.0").startswith(
        "C:\\Program Files\\WindowsApps\\MarcoTribuzio.FreeDocs_2.1.0.0_x64__"
    )


def test_a_path_too_long_to_open_is_refused(tmp_path):
    room = M.MAX_PATH - len(M.install_prefix("1.0.0.0"))
    (tmp_path / ("x" * room)).write_bytes(b"")
    with pytest.raises(SystemExit, match="WindowsApps"):
        M.check_path_length(tmp_path, "1.0.0.0")


def test_verify_needs_the_test_signed_copy():
    with pytest.raises(SystemExit):
        M.main(["--verify"])


def test_powershell_does_not_inherit_powershell_7s_module_path(monkeypatch):
    seen = {}

    def fake_run(command, **kwargs):
        seen.update(kwargs["env"])
        return M.subprocess.CompletedProcess(command, 0, "ok", "")

    monkeypatch.setenv("PSModulePath", r"C:\Program Files\PowerShell\7\Modules")
    monkeypatch.setattr(M.subprocess, "run", fake_run)
    assert M.powershell("Write-Output ok", FD_VALUE="x") == "ok"
    assert not any(k.upper() == "PSMODULEPATH" for k in seen)
    assert seen["FD_VALUE"] == "x"
