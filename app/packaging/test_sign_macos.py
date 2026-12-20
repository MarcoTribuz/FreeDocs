"""What can be checked about the signing script without a certificate.

The signing itself needs a Developer ID and Apple's timestamp server, so it is
proved by the macOS job in `app.yml` and by notarization accepting the result.
What is pinned here is what decides *which* files get signed and in which order,
because a file missed is a notarization refused after a full bundle.
"""

from __future__ import annotations

import os
import subprocess
import sys

import pytest

sys.path.insert(0, os.path.dirname(__file__))

import sign_macos as S

THIN_64 = b"\xcf\xfa\xed\xfe" + b"\x00" * 28
FAT_TWO = b"\xca\xfe\xba\xbe" + (2).to_bytes(4, "big") + b"\x00" * 24
JAVA_CLASS = b"\xca\xfe\xba\xbe" + b"\x00\x00\x00\x41" + b"\x00" * 24


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return path


@pytest.mark.parametrize(
    ("data", "expected"),
    [
        (THIN_64, True),
        (FAT_TWO, True),
        (JAVA_CLASS, False),
        (b"#!/bin/sh\necho hi\n", False),
        (b"\xcf\xfa", False),
    ],
)
def test_macho_is_read_from_the_header(tmp_path, data, expected):
    assert S.is_macho(write(tmp_path / "f", data)) is expected


def engine(tmp_path):
    root = tmp_path / "freedocs-engine"
    write(root / S.EXECUTABLE, THIN_64)
    write(root / "_internal" / "lib.dylib", THIN_64)
    write(root / "_internal" / "pkg" / "mod.cpython-312-darwin.so", THIN_64)
    # Extensionless, like torch's helpers: found by header, not by name.
    write(root / "_internal" / "torch" / "bin" / "protoc", THIN_64)
    write(root / "_internal" / "base_library.zip", b"PK\x03\x04" + b"\x00" * 28)
    framework = root / "_internal" / "Python.framework"
    write(framework / "Versions" / "3.12" / "Python", THIN_64)
    (framework / "Versions" / "Current").symlink_to("3.12")
    (framework / "Python").symlink_to("Versions/Current/Python")
    (root / "_internal" / "Python").symlink_to("Python.framework/Versions/3.12/Python")
    return root


def test_flatten_turns_the_framework_into_one_plain_library(tmp_path):
    root = engine(tmp_path)
    S.flatten(root)
    library = root / "_internal" / "Python"
    assert library.is_file() and not library.is_symlink()
    assert library.read_bytes() == THIN_64
    assert not (root / "_internal" / "Python.framework").exists()
    assert not [p for p in root.rglob("*") if p.is_symlink()]


def test_flatten_refuses_a_framework_nothing_uses(tmp_path):
    root = engine(tmp_path)
    write(root / "_internal" / "Other.framework" / "Versions" / "A" / "Other", THIN_64)
    with pytest.raises(SystemExit, match="nothing outside it uses"):
        S.flatten(root)


def test_flatten_refuses_a_link_to_a_directory(tmp_path):
    root = engine(tmp_path)
    (root / "_internal" / "data").mkdir()
    (root / "_internal" / "alias").symlink_to("data")
    with pytest.raises(SystemExit, match="links to a directory"):
        S.flatten(root)


def test_plan_signs_the_executable_last(tmp_path):
    root = engine(tmp_path)
    S.flatten(root)
    names = [[p.relative_to(root).as_posix() for p in wave] for wave in S.plan(root)]
    assert names[-1] == [S.EXECUTABLE]
    assert sorted(names[0]) == [
        "_internal/Python",
        "_internal/lib.dylib",
        "_internal/pkg/mod.cpython-312-darwin.so",
        "_internal/torch/bin/protoc",
    ]


def test_plan_refuses_a_tree_that_was_not_flattened(tmp_path):
    with pytest.raises(SystemExit, match="flatten the engine"):
        S.plan(engine(tmp_path))


def test_plan_refuses_a_missing_engine(tmp_path):
    with pytest.raises(SystemExit, match="build the sidecar first"):
        S.plan(tmp_path)


def test_no_identity_signs_nothing(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(S.sys, "platform", "darwin")
    monkeypatch.setattr(subprocess, "run", lambda *a, **k: pytest.fail("codesign ran"))
    assert S.main(["--engine", str(tmp_path), "--identity", " "]) == 0
    assert "no signing identity" in capsys.readouterr().out


def test_only_the_engine_executable_gets_entitlements(tmp_path, monkeypatch):
    root = engine(tmp_path)
    entitlements = write(tmp_path / "engine.entitlements", b"<plist/>")
    monkeypatch.setattr(S, "ENTITLEMENTS", entitlements)
    calls = []

    def fake_run(command, **kwargs):
        calls.append(command)
        return subprocess.CompletedProcess(command, 0, "", "")

    monkeypatch.setattr(S.subprocess, "run", fake_run)
    S.sign(root, "Developer ID Application: Test (TEAMID0000)")
    signed = [c for c in calls if "--sign" in c]
    with_entitlements = [c[-1] for c in signed if "--entitlements" in c]
    assert with_entitlements == [str(root / S.EXECUTABLE)]
    for command in signed:
        assert command[:5] == ["codesign", "--force", "--timestamp", "--options", "runtime"]
    assert all("--deep" not in c for c in calls)
