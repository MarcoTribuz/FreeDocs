"""Photograph the released app on Windows, for the Microsoft Store listing.

    python app/packaging/store_screenshots.py --app FreeDocs.exe --output shots

The Store refused the first submission because its screenshots showed a macOS
window (policy 10.1.1.3). So these are pictures of the real window on a real
Windows desktop, frame included, and never a page rendered in a browser.

Windows only. The window is driven through WebView2's debugging port, which is
open only because this script sets the variable for the process it starts.
"""

from __future__ import annotations

import argparse
import ctypes
import os
import re
import shutil
import socket
import subprocess
import sys
import time
from ctypes import wintypes
from pathlib import Path

from PIL import ImageGrab
from playwright.sync_api import Page, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
SAMPLE = ROOT / "examples" / "offerta-esempio.docx"
#: The result step prints where it wrote, so the folder must name nobody.
WORK = Path(r"C:\Users\Public\Documents\FreeDocs")
PORT = 9333
SIZE = (1600, 1000)
#: Downloading the 1.2 GB model, or loading it for the first document.
MODEL = 4 * 60 * 1000


def window(pid: int) -> int:
    user = ctypes.windll.user32
    found: list[int] = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def look(handle, _):
        owner = wintypes.DWORD()
        user.GetWindowThreadProcessId(handle, ctypes.byref(owner))
        if (
            owner.value == pid
            and user.IsWindowVisible(handle)
            and user.GetWindowTextLengthW(handle)
        ):
            found.append(handle)
        return True

    user.EnumWindows(look, 0)
    if not found:
        raise SystemExit("the app has no visible window")
    return found[0]


def shoot(handle: int, path: Path) -> None:
    ctypes.windll.user32.SetForegroundWindow(handle)
    time.sleep(1)
    # The frame Windows draws, without the invisible resize border around it, and
    # without its outermost pixel, which the desktop shows through.
    box = wintypes.RECT()
    ctypes.windll.dwmapi.DwmGetWindowAttribute(
        wintypes.HWND(handle), 9, ctypes.byref(box), ctypes.sizeof(box)
    )
    picture = ImageGrab.grab((box.left + 1, box.top + 1, box.right - 1, box.bottom - 1))
    picture.save(path)
    print(f"{path.name} {picture.size}", flush=True)


def wait_for_port(handle: int, output: Path) -> None:
    for _ in range(60):
        with socket.socket() as probe:
            probe.settimeout(1)
            if probe.connect_ex(("127.0.0.1", PORT)) == 0:
                return
        time.sleep(1)
    shoot(handle, output / "debug-no-port.png")
    query = (
        "Get-CimInstance Win32_Process -Filter \"Name like 'msedgewebview2%'\" |"
        " Select-Object -First 1 -ExpandProperty CommandLine"
    )
    subprocess.run(["powershell", "-NoProfile", "-Command", query], check=False)
    raise SystemExit(f"WebView2 did not open port {PORT}")


def drop(page: Page, path: Path) -> None:
    """Hand the window a file the way Explorer does, without a file dialog."""
    page.evaluate(
        """(path) => window.__TAURI_INTERNALS__.invoke('plugin:event|emit_to', {
            target: { kind: 'Webview', label: 'main' },
            event: 'tauri://drag-drop',
            payload: { paths: [path], position: { x: 10, y: 10 } }
        })""",
        str(path),
    )


def choose_folder(folder: Path) -> None:
    """Answer the native "where to write" dialog, which the page cannot reach."""
    user = ctypes.windll.user32
    user.FindWindowW.restype = user.GetDlgItem.restype = wintypes.HWND
    user.GetDlgItem.argtypes = [wintypes.HWND, ctypes.c_int]
    user.SendMessageW.argtypes = [wintypes.HWND, wintypes.UINT, ctypes.c_size_t, ctypes.c_wchar_p]
    user.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, ctypes.c_size_t, ctypes.c_ssize_t]
    for _ in range(30):
        time.sleep(1)
        dialog = user.FindWindowW("#32770", "Where to write the scrubbed copies")
        field = dialog and user.GetDlgItem(dialog, 1152)
        if field:
            time.sleep(1)
            user.SendMessageW(field, 0x000C, 0, str(folder))  # WM_SETTEXT
            user.PostMessageW(user.GetDlgItem(dialog, 1), 0x00F5, 0, 0)  # BM_CLICK
            return
    raise SystemExit("the folder dialog did not open")


def theme(page: Page, name: str) -> None:
    page.emulate_media(color_scheme=name)
    page.evaluate("document.activeElement?.blur()")
    page.mouse.move(5, 5)


def drive(page: Page, handle: int, output: Path) -> None:
    # A new installation asks for the model first.
    page.get_by_role("button", name=re.compile("Download the model")).click(timeout=120_000)
    page.get_by_role("button", name="Choose a document").click(timeout=MODEL)
    page.get_by_role("button", name="Choose files").wait_for()
    # Closed: it prints the engine's path, which holds the account's name.
    page.get_by_text("What this machine can do").first.click()
    for name in ("light", "dark"):
        theme(page, name)
        shoot(handle, output / f"1-file-{name}.png")

    drop(page, WORK / SAMPLE.name)
    page.get_by_text("Laura Esposito", exact=True).first.click(timeout=MODEL)
    page.get_by_text("As the AI will see it").first.evaluate(
        # Not scrollIntoView: that moves every ancestor, the window's frame included.
        """(tab) => {
            let pane = tab.parentElement;
            while (!/auto|scroll/.test(getComputedStyle(pane).overflowY)) pane = pane.parentElement;
            pane.scrollTop += tab.getBoundingClientRect().top - pane.getBoundingClientRect().top - 16;
        }"""
    )
    for name in ("light", "dark"):
        theme(page, name)
        shoot(handle, output / f"2-review-{name}.png")
    page.get_by_text("As the AI will see it").first.click()
    for name in ("light", "dark"):
        theme(page, name)
        shoot(handle, output / f"2-review-ai-{name}.png")

    page.get_by_role("button", name="Scrub one file").click()
    choose_folder(WORK)
    page.get_by_text("Verified", exact=True).first.wait_for(timeout=60_000)
    for name in ("light", "dark"):
        theme(page, name)
        shoot(handle, output / f"3-result-{name}.png")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--app", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    args.output.mkdir(parents=True, exist_ok=True)
    ctypes.windll.shcore.SetProcessDpiAwareness(2)
    WORK.mkdir(parents=True, exist_ok=True)
    shutil.copy(SAMPLE, WORK)

    arguments = f"--remote-debugging-port={PORT}"
    env = {**os.environ, "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS": arguments}
    app = subprocess.Popen([str(args.app)], env=env)
    try:
        time.sleep(15)
        handle = window(app.pid)
        ctypes.windll.user32.MoveWindow(handle, 40, 20, *SIZE, True)
        wait_for_port(handle, args.output)
        with sync_playwright() as playwright:
            browser = playwright.chromium.connect_over_cdp(f"http://127.0.0.1:{PORT}")
            page = browser.contexts[0].pages[0]
            try:
                drive(page, handle, args.output)
            except Exception:
                shoot(handle, args.output / "debug-failure.png")
                print(page.locator("body").inner_text()[:3000], flush=True)
                raise
    finally:
        app.terminate()
    return 0


if __name__ == "__main__":
    sys.exit(main())
