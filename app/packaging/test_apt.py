"""The index apt is offered, and the source file the package leaves behind.

apt itself was driven against this by hand in Ubuntu 22.04 and 24.04; what is
pinned here is what no build would notice.
"""

from __future__ import annotations

import os
import sys
from datetime import datetime, timezone

import pytest

sys.path.insert(0, os.path.dirname(__file__))

import apt as A

LINUX = A.KEYRING.parent


def test_the_entry_says_where_the_package_is_and_what_it_must_hash_to():
    entry = A.packages("Package: free-docs\nVersion: 2.4.0\n\n", "F.deb", 7, "ab").decode()
    assert entry == ("Package: free-docs\nVersion: 2.4.0\nFilename: ./F.deb\nSize: 7\nSHA256: ab\n")


def test_the_signed_file_covers_every_index_and_never_expires():
    text = A.release_file({"Packages": b"x"}, datetime(2027, 1, 2, tzinfo=timezone.utc))
    assert f" {A.digest(b'x')} 1 Packages\n" in text
    assert "Date: Sat, 02 Jan 2027 00:00:00 UTC\n" in text
    assert "Valid-Until" not in text


def test_the_source_ships_switched_off():
    """On by default would be a daily request nobody agreed to."""
    fields = [
        line
        for line in (LINUX / "freedocs.sources").read_text().splitlines()
        if not line.startswith("#")
    ]
    assert fields[0] == "Enabled: no"
    assert "Signed-By: /usr/share/keyrings/freedocs-archive-keyring.asc" in fields


def test_an_upgrade_leaves_the_answer_alone():
    assert "! -e /etc/apt/sources.list.d/freedocs.sources" in (LINUX / "postinst").read_text()
    assert "upgrade)" not in (LINUX / "postrm").read_text()


def test_a_build_without_its_key_or_with_the_private_one_is_refused(tmp_path):
    key = tmp_path / "key.asc"
    with pytest.raises(SystemExit, match="no public key"):
        A.check(key)
    key.write_text("-----BEGIN PGP PRIVATE KEY BLOCK-----")
    with pytest.raises(SystemExit):
        A.check(key)
    key.write_text("-----BEGIN PGP PUBLIC KEY BLOCK-----")
    A.check(key)
