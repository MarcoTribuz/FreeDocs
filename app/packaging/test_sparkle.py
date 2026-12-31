"""What decides which update every installed Mac is offered.

Sparkle's own tools and Apple's signing are proved by the macOS jobs in
`app.yml`. Pinned here are the choices around them: a feed that names a missing
file, or a delta from a version that cannot ask for one, passes every build and
fails on somebody's machine.
"""

from __future__ import annotations

import os
import plistlib
import sys

import pytest

sys.path.insert(0, os.path.dirname(__file__))

import sparkle as S

PREFIX = "https://example.org/v2.6.0/"


def release(tag, *, feed=True, draft=False, prerelease=False, archives=1):
    names = [f"FreeDocs_{tag}_{i}.app.tar.gz" for i in range(archives)]
    return {
        "tag_name": tag,
        "draft": draft,
        "prerelease": prerelease,
        "assets": [{"name": n} for n in names + ([S.FEED] if feed else [])],
    }


def test_only_versions_that_can_ask_get_a_small_update():
    releases = [
        release("v2.6.0", draft=True),
        release("v2.7.0"),
        release("v2.5.0", draft=True),
        release("v2.4.2", prerelease=True),
        release("v2.4.1"),
        release("v2.4.0", archives=0),
        release("v2.3.0", feed=False),
        release("nightly"),
    ]
    assert [r["tag_name"] for r in S.earlier(releases, "v2.6.0")] == ["v2.4.1"]


def test_versions_are_compared_as_numbers_and_bounded():
    releases = [release(f"v2.{minor}.0") for minor in (8, 9, 10, 11)]
    found = [r["tag_name"] for r in S.earlier(releases, "v2.12.0")]
    assert found == ["v2.11.0", "v2.10.0", "v2.9.0"]


def test_a_development_tag_has_no_feed():
    with pytest.raises(SystemExit):
        S.earlier([], "v2.6.0-dev.1")


def test_the_notes_are_one_version_s():
    text = "# Changelog\n\n## 2.6.0 — 2027\n\n- new\n\n## 2.5.0 — 2026\n\n- old\n"
    assert S.release_notes(text, "2.6.0") == "- new\n"
    assert S.release_notes(text, "2.5.0") == "- old\n"
    with pytest.raises(SystemExit):
        S.release_notes(text, "2.7.0")


def feed(tmp_path, *, version="2.6.0", url=PREFIX + "app.tar.gz", length=3, signature="x"):
    (tmp_path / "app.tar.gz").write_bytes(b"app")
    path = tmp_path / S.FEED
    path.write_text(
        '<rss xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle"><channel><item>'
        f"<sparkle:version>{version}</sparkle:version>"
        f'<enclosure url="{url}" length="{length}" sparkle:edSignature="{signature}"/>'
        "</item></channel></rss>"
    )
    return path


def test_a_whole_feed_passes(tmp_path):
    offered = S.check_feed(feed(tmp_path), "2.6.0", PREFIX)
    assert [p.name for p in offered] == ["app.tar.gz"]


@pytest.mark.parametrize(
    "broken",
    [
        {"version": "2.5.0"},
        {"url": PREFIX + "missing.delta"},
        {"url": "https://elsewhere.example/app.tar.gz"},
        {"length": 4},
        {"signature": ""},
    ],
)
def test_a_feed_that_would_fail_on_a_mac_is_refused(tmp_path, broken):
    with pytest.raises(SystemExit):
        S.check_feed(feed(tmp_path, **broken), "2.6.0", PREFIX)


def test_no_public_key_means_no_build(tmp_path):
    path = tmp_path / "Info.plist"
    path.write_bytes(plistlib.dumps({"SUPublicEDKey": " "}))
    with pytest.raises(SystemExit, match="SUPublicEDKey"):
        S.public_key(path)


def test_the_person_is_asked_before_anything_is_checked():
    """Either key present would answer for them; see src/updater.rs."""
    plist = plistlib.loads(S.PLIST.read_bytes())
    assert "SUEnableAutomaticChecks" not in plist
    assert "SUEnableSystemProfiling" not in plist
    assert plist["SUFeedURL"].startswith("https://")
