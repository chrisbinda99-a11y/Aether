#!/usr/bin/env python3
"""
AETHER — Windows EXE Builder (Single-File Desktop Packager)
===========================================================
Verpackt `aether_hygiene_engine.html` (oder `index.html`) in eine eigenständige,
portable Windows-Anwendung (`dist/AETHER-Hygiene-Engine.exe`).

Funktionen:
  - Generiert automatisch ein scharfes Multi-Resolution-Windows-Icon (.ico)
    mit 16, 32, 48, 64 und 256 px ohne Pillow/Zusatzpakete.
  - Bundelt die HTML-Anwendung mit einem lokalen 127.0.0.1-Microserver, sodass
    Web Crypto (SHA-256 Time-Machine) im Secure Context läuft und alle Exporte
    (JSON, CSV, MD, aether-mv3-extension.zip, aether-exe-builder.zip) funktionieren.
  - Unterstützt zwei Modi:
      1) `webview` (Standard): Natives Desktop-Fenster über Edge WebView2 (`pywebview`),
         mit automatischem Fallback auf Edge/Chrome App-Mode und `--windowed`-sicherem Dialog.
      2) `app`: Extra-kompakte EXE (~7 MB) ohne `pywebview`, startet direkt im
         rahmenlosen Edge-/Chrome-/Brave-App-Fenster.

Verwendung (Windows PowerShell / CMD):
    BUILD_AETHER_EXE.bat
    python build_aether_exe.py --install
    python build_aether_exe.py --mode app --install
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import textwrap
import zlib
from pathlib import Path
from typing import Iterable


ICON_SIZES: tuple[int, ...] = (16, 32, 48, 64, 256)


# =============================================================================
# 1. PURE-PYTHON MULTI-SIZE AETHER ICON GENERATOR (PNG + WINDOWS ICO)
# =============================================================================
def _dist_point_to_segment(px: float, py: float, x1: float, y1: float, x2: float, y2: float) -> float:
    """Berechnet den euklidischen Abstand eines Punktes zu einer Strecke."""
    dx = x2 - x1
    dy = y2 - y1
    len_sq = dx * dx + dy * dy
    if len_sq == 0:
        return math.hypot(px - x1, py - y1)
    t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / len_sq))
    proj_x = x1 + t * dx
    proj_y = y1 + t * dy
    return math.hypot(px - proj_x, py - proj_y)


def _png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    """Erstellt einen gültigen PNG-Chunk inkl. IEEE-802.3-CRC-32 Prüfsumme."""
    crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)


def render_aether_png(size: int) -> bytes:
    """Erzeugt ein RGBA-PNG des AETHER-Symbols in beliebiger Kantenlänge."""
    radius = size * 0.20
    p_top = (size * 0.50, size * 0.17)
    p_right = (size * 0.82, size * 0.79)
    p_left = (size * 0.18, size * 0.79)
    dot_center = (size * 0.50, size * 0.59)
    dot_radius = max(1.2, size * 0.085)
    stroke_w = max(1.1, size * 0.045)
    border_band = max(1.2, size * 0.04)

    scanlines = bytearray()

    for y in range(size):
        scanlines.append(0)  # PNG Filter-Byte (0 = None)
        for x in range(size):
            qx = abs(x - (size - 1) / 2.0) - (size / 2.0 - radius)
            qy = abs(y - (size - 1) / 2.0) - (size / 2.0 - radius)
            sdf_box = math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - radius

            if sdf_box > 0.5:
                scanlines.extend((0, 0, 0, 0))
                continue

            r, g, b, a = 7, 9, 14, 255

            if sdf_box > -border_band:
                r, g, b = 8, 145, 178

            d_tri = min(
                _dist_point_to_segment(x, y, *p_top, *p_right),
                _dist_point_to_segment(x, y, *p_right, *p_left),
                _dist_point_to_segment(x, y, *p_left, *p_top),
            )
            if d_tri <= stroke_w:
                r, g, b = 34, 211, 238

            if math.hypot(x - dot_center[0], y - dot_center[1]) <= dot_radius:
                r, g, b = 52, 211, 153

            scanlines.extend((r, g, b, a))

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    compress_level = 6 if size >= 256 else 9
    return (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", zlib.compress(bytes(scanlines), level=compress_level))
        + _png_chunk(b"IEND", b"")
    )


def generate_aether_ico(output_path: Path, sizes: Iterable[int] = ICON_SIZES) -> Path:
    """
    Erzeugt eine Multi-Resolution-Windows-ICO-Datei (16, 32, 48, 64, 256 px PNG-in-ICO)
    mit dem AETHER-Dreiecks-Logo ohne Pillow oder externe Bibliotheken.
    """
    frames: list[tuple[int, bytes]] = [(s, render_aether_png(s)) for s in sizes]
    count = len(frames)
    icondir = struct.pack("<HHH", 0, 1, count)

    entries = bytearray()
    offset = 6 + 16 * count
    payload = bytearray()

    for size, png_bytes in frames:
        dim_byte = 0 if size >= 256 else size
        entries.extend(
            struct.pack("<BBBBHHII", dim_byte, dim_byte, 0, 0, 1, 32, len(png_bytes), offset)
        )
        payload.extend(png_bytes)
        offset += len(png_bytes)

    output_path.write_bytes(icondir + bytes(entries) + bytes(payload))
    return output_path


# =============================================================================
# 2. GENERIERTER DESKTOP-LAUNCHER (WIRD IN DIE .EXE KOMPILIERT)
# =============================================================================
def create_launcher_script(target_path: Path, html_filename: str, mode: str) -> Path:
    """
    Schreibt das Einstiegsskript für PyInstaller (--onefile --windowed):
      - Windows Single-Instance-Mutex (kein doppeltes Tray-Icon / Port-Kollision)
      - Natives Win32 System-Tray-Icon via Shell_NotifyIconW (Klick -> Fenster zeigen,
        Rechtsklick -> Kontextmenü mit Öffnen, Quick-Clean, Panic, Autostart, Beenden)
      - Minimieren in den System-Tray beim Klick auf Schließen (X)
      - In-App Windows-11-Autostart (Classic HKCU Run + StartupApproved + MSIX StartupTask)
      - Persistente Einstellungen in %LOCALAPPDATA%\\AETHER\\settings.json
      - Lokaler 127.0.0.1-Microserver mit pro-Session X-AETHER-Token Desktop-Bridge
    """
    template = textwrap.dedent(
        r"""
        import ctypes
        from ctypes import wintypes
        import http.server
        import json
        import os
        import secrets
        import shutil
        import socketserver
        import subprocess
        import sys
        import tempfile
        import threading
        import time
        import urllib.request
        import webbrowser
        from pathlib import Path

        HTML_FILENAME = __AETHER_HTML_FILENAME__
        DEFAULT_MODE = __AETHER_DEFAULT_MODE__
        APP_TITLE = "AETHER — Scientific Browser Hygiene Engine"
        APP_VERSION = "1.1.0"
        MUTEX_NAME = "Local\\AETHER_Scientific_Browser_Hygiene_SingleInstance"
        AUTOSTART_REG_NAME = "AETHERHygieneEngine"
        MSIX_STARTUP_TASK_ID = "AETHERStartupTask"

        SESSION_TOKEN = secrets.token_hex(32)
        RESTORE_TOKEN = secrets.token_hex(24)

        START_MINIMIZED_FLAG = any(a.lower() == "--minimized" for a in sys.argv[1:])


        def get_settings_dir() -> Path:
            if os.name == "nt":
                base = os.environ.get("LOCALAPPDATA") or os.environ.get("APPDATA")
                if base:
                    return Path(base) / "AETHER"
            xdg = os.environ.get("XDG_CONFIG_HOME")
            if xdg:
                return Path(xdg) / "AETHER"
            return Path(tempfile.gettempdir()) / "AETHER"


        def get_settings_file() -> Path:
            return get_settings_dir() / "settings.json"


        def get_instance_file() -> Path:
            return get_settings_dir() / "instance.json"


        def resolve_resource_path(filename: str) -> Path | None:
            base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
            candidate = base / filename
            if candidate.exists():
                return candidate
            cwd_candidate = Path.cwd() / filename
            if cwd_candidate.exists():
                return cwd_candidate
            return None


        def is_msix_packaged() -> bool:
            if os.name != "nt":
                return False
            try:
                kernel32 = ctypes.windll.kernel32
                length = wintypes.UINT(0)
                res = kernel32.GetCurrentPackageFullName(ctypes.byref(length), None)
                # 122 = ERROR_INSUFFICIENT_BUFFER -> läuft innerhalb eines MSIX-Pakets
                return res == 122 or res == 0
            except Exception:
                return False


        def load_persisted_settings() -> dict:
            defaults = {
                "autostartEnabled": False,
                "startMinimized": False,
                "minimizeToTrayOnClose": True,
                "panicActive": False,
            }
            settings_path = get_settings_file()
            try:
                if settings_path.is_file():
                    loaded = json.loads(settings_path.read_text(encoding="utf-8"))
                    if isinstance(loaded, dict):
                        for key in defaults:
                            if isinstance(loaded.get(key), bool):
                                defaults[key] = loaded[key]
            except Exception:
                pass
            return defaults


        def save_persisted_settings(settings: dict) -> None:
            settings_dir = get_settings_dir()
            settings_dir.mkdir(parents=True, exist_ok=True)
            payload = {
                "autostartEnabled": bool(settings.get("autostartEnabled", False)),
                "startMinimized": bool(settings.get("startMinimized", False)),
                "minimizeToTrayOnClose": bool(settings.get("minimizeToTrayOnClose", True)),
                "panicActive": bool(settings.get("panicActive", False)),
            }
            get_settings_file().write_text(json.dumps(payload, indent=2), encoding="utf-8")


        def build_autostart_command(start_minimized: bool) -> str:
            if getattr(sys, "frozen", False):
                exe = str(Path(sys.executable).resolve())
                return f'"{exe}" --minimized' if start_minimized else f'"{exe}"'
            py = str(Path(sys.executable).resolve())
            script = str(Path(__file__).resolve())
            return f'"{py}" "{script}" --minimized' if start_minimized else f'"{py}" "{script}"'


        def query_msix_startup_state() -> tuple[bool, bool]:
            if os.name != "nt":
                return False, False
            ps_script = (
                f"$t = [Windows.ApplicationModel.StartupTask, Windows.ApplicationModel, ContentType=WindowsRuntime]"
                f"::GetAsync('{MSIX_STARTUP_TASK_ID}').GetAwaiter().GetResult(); "
                "Write-Output $t.State"
            )
            try:
                proc = subprocess.run(
                    ["powershell", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps_script],
                    capture_output=True,
                    text=True,
                    timeout=5,
                )
                state = (proc.stdout or "").strip()
                enabled = state in ("Enabled", "EnabledByPolicy")
                blocked = state in ("DisabledByUser", "DisabledByPolicy")
                return enabled, blocked
            except Exception:
                return False, False


        def set_msix_startup_state(enable: bool) -> tuple[bool, bool]:
            if os.name != "nt":
                return False, False
            ps_script = (
                f"$t = [Windows.ApplicationModel.StartupTask, Windows.ApplicationModel, ContentType=WindowsRuntime]"
                f"::GetAsync('{MSIX_STARTUP_TASK_ID}').GetAwaiter().GetResult(); "
                + (
                    "$s = $t.RequestEnableAsync().GetAwaiter().GetResult(); Write-Output $s"
                    if enable
                    else "$t.Disable(); Write-Output $t.State"
                )
            )
            try:
                proc = subprocess.run(
                    ["powershell", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps_script],
                    capture_output=True,
                    text=True,
                    timeout=6,
                )
                state = (proc.stdout or "").strip()
                enabled = state in ("Enabled", "EnabledByPolicy")
                blocked = state in ("DisabledByUser", "DisabledByPolicy")
                return enabled, blocked
            except Exception:
                return False, False


        def query_win32_autostart() -> tuple[bool, bool]:
            if os.name != "nt":
                return False, False
            try:
                import winreg

                enabled = False
                blocked = False
                try:
                    with winreg.OpenKey(
                        winreg.HKEY_CURRENT_USER,
                        r"Software\Microsoft\Windows\CurrentVersion\Run",
                        0,
                        winreg.KEY_READ,
                    ) as key:
                        val, _ = winreg.QueryValueEx(key, AUTOSTART_REG_NAME)
                        enabled = bool(val)
                except OSError:
                    enabled = False

                try:
                    with winreg.OpenKey(
                        winreg.HKEY_CURRENT_USER,
                        r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run",
                        0,
                        winreg.KEY_READ,
                    ) as app_key:
                        raw, _ = winreg.QueryValueEx(app_key, AUTOSTART_REG_NAME)
                        if isinstance(raw, (bytes, bytearray)) and len(raw) > 0:
                            # Erstes Byte ungerade (z. B. 0x03/0x05) => im Task-Manager deaktiviert
                            blocked = (raw[0] & 0x01) == 1 and raw[0] != 0x02
                except OSError:
                    blocked = False

                return enabled, blocked
            except Exception:
                return False, False


        def apply_win32_autostart(enabled: bool, start_minimized: bool) -> tuple[bool, bool]:
            if os.name != "nt":
                return False, False
            try:
                import winreg

                run_path = r"Software\Microsoft\Windows\CurrentVersion\Run"
                with winreg.CreateKey(winreg.HKEY_CURRENT_USER, run_path) as key:
                    if enabled:
                        cmd = build_autostart_command(start_minimized)
                        winreg.SetValueEx(key, AUTOSTART_REG_NAME, 0, winreg.REG_SZ, cmd)
                    else:
                        try:
                            winreg.DeleteValue(key, AUTOSTART_REG_NAME)
                        except OSError:
                            pass
                return query_win32_autostart()
            except Exception:
                return False, False


        class DesktopRuntimeController:
            def __init__(self) -> None:
                self.lock = threading.Lock()
                self.is_msix = is_msix_packaged()
                self.settings = load_persisted_settings()
                self.blocked_by_windows = False
                self.sync_autostart_from_os()
                self.window = None
                self.server = None
                self.tray = None
                self.force_quit = False
                self.shown_tray_hint = False
                self.pending_commands: list[str] = []
                self.tray_available = os.name == "nt"

            def sync_autostart_from_os(self) -> None:
                if os.name != "nt":
                    return
                if self.is_msix:
                    enabled, blocked = query_msix_startup_state()
                else:
                    enabled, blocked = query_win32_autostart()
                self.settings["autostartEnabled"] = enabled
                self.blocked_by_windows = blocked

            def get_status_payload(self, consume_commands: bool = False) -> dict:
                with self.lock:
                    cmds = list(self.pending_commands)
                    if consume_commands:
                        self.pending_commands.clear()
                    return {
                        "isDesktop": True,
                        "isMsixPackaged": self.is_msix,
                        "autostartEnabled": bool(self.settings["autostartEnabled"]),
                        "autostartBlockedByWindows": bool(self.blocked_by_windows),
                        "startMinimized": bool(self.settings["startMinimized"]),
                        "minimizeToTrayOnClose": bool(self.settings["minimizeToTrayOnClose"]),
                        "panicActive": bool(self.settings["panicActive"]),
                        "trayAvailable": bool(self.tray_available),
                        "appVersion": APP_VERSION,
                        "pendingCommands": cmds,
                    }

            def update_settings(self, patch: dict) -> dict:
                with self.lock:
                    if isinstance(patch.get("startMinimized"), bool):
                        self.settings["startMinimized"] = patch["startMinimized"]
                    if isinstance(patch.get("minimizeToTrayOnClose"), bool):
                        self.settings["minimizeToTrayOnClose"] = patch["minimizeToTrayOnClose"]
                    if isinstance(patch.get("panicActive"), bool):
                        self.settings["panicActive"] = patch["panicActive"]

                    want_autostart = patch.get("autostartEnabled")
                    if isinstance(want_autostart, bool):
                        if self.is_msix:
                            enabled, blocked = set_msix_startup_state(want_autostart)
                        else:
                            enabled, blocked = apply_win32_autostart(
                                want_autostart, self.settings["startMinimized"]
                            )
                        self.settings["autostartEnabled"] = enabled
                        self.blocked_by_windows = blocked
                    elif isinstance(patch.get("startMinimized"), bool) and self.settings["autostartEnabled"] and not self.is_msix:
                        enabled, blocked = apply_win32_autostart(True, self.settings["startMinimized"])
                        self.settings["autostartEnabled"] = enabled
                        self.blocked_by_windows = blocked

                    save_persisted_settings(self.settings)
                return self.get_status_payload(consume_commands=False)

            def queue_ui_command(self, cmd: str) -> None:
                with self.lock:
                    self.pending_commands.append(cmd)

            def show_window(self) -> None:
                win = self.window
                if win is None:
                    return
                try:
                    win.show()
                except Exception:
                    pass
                try:
                    win.restore()
                except Exception:
                    pass
                if os.name == "nt":
                    try:
                        hwnd = ctypes.windll.user32.FindWindowW(None, APP_TITLE)
                        if hwnd:
                            ctypes.windll.user32.ShowWindow(hwnd, 9)  # SW_RESTORE
                            ctypes.windll.user32.SetForegroundWindow(hwnd)
                    except Exception:
                        pass

            def hide_to_tray(self) -> None:
                win = self.window
                if win is not None:
                    try:
                        win.hide()
                    except Exception:
                        pass
                if self.tray is not None and not self.shown_tray_hint:
                    self.shown_tray_hint = True
                    self.tray.show_balloon(
                        "AETHER im Hintergrund aktiv",
                        "AETHER läuft im Hintergrund weiter – Klick auf das Tray-Symbol zum Öffnen.",
                    )

            def trigger_quick_clean(self) -> None:
                self.queue_ui_command("quick_clean")
                self.show_window()

            def toggle_panic_from_tray(self) -> None:
                with self.lock:
                    next_panic = not bool(self.settings["panicActive"])
                    self.settings["panicActive"] = next_panic
                    save_persisted_settings(self.settings)
                self.queue_ui_command("toggle_panic")

            def toggle_autostart_from_tray(self) -> None:
                current = bool(self.settings["autostartEnabled"])
                self.update_settings({"autostartEnabled": not current})

            def quit_app(self) -> None:
                self.force_quit = True
                if self.tray is not None:
                    self.tray.stop()
                win = self.window
                if win is not None:
                    try:
                        win.destroy()
                    except Exception:
                        pass
                if self.server is not None:
                    threading.Thread(target=self._shutdown_server, daemon=True).start()
                try:
                    inst = get_instance_file()
                    if inst.is_file():
                        inst.unlink()
                except Exception:
                    pass

            def _shutdown_server(self) -> None:
                try:
                    self.server.shutdown()
                    self.server.server_close()
                except Exception:
                    pass


        class Win32SystemTray:
            # Natives Win32 System-Tray-Icon ohne Fremdbibliotheken (Shell_NotifyIconW)

            WM_APP = 0x8000
            WM_TRAYICON = WM_APP + 20
            WM_DESTROY = 0x0002
            WM_COMMAND = 0x0111
            WM_LBUTTONUP = 0x0202
            WM_LBUTTONDBLCLK = 0x0203
            WM_RBUTTONUP = 0x0205
            WM_CONTEXTMENU = 0x007B

            NIM_ADD = 0x00000000
            NIM_MODIFY = 0x00000001
            NIM_DELETE = 0x00000002
            NIF_MESSAGE = 0x00000001
            NIF_ICON = 0x00000002
            NIF_TIP = 0x00000004
            NIF_INFO = 0x00000010
            NIIF_INFO = 0x00000001

            IMAGE_ICON = 1
            LR_LOADFROMFILE = 0x00000010
            LR_DEFAULTSIZE = 0x00000040

            TPM_LEFTALIGN = 0x0000
            TPM_BOTTOMALIGN = 0x0020
            TPM_RIGHTBUTTON = 0x0002
            TPM_RETURNCMD = 0x0100

            MF_STRING = 0x0000
            MF_SEPARATOR = 0x0800
            MF_CHECKED = 0x0008
            MF_UNCHECKED = 0x0000

            CMD_OPEN = 1001
            CMD_QUICK_CLEAN = 1002
            CMD_PANIC = 1003
            CMD_AUTOSTART = 1004
            CMD_QUIT = 1005

            def __init__(self, controller: DesktopRuntimeController, ico_path: Path | None) -> None:
                self.controller = controller
                self.ico_path = ico_path
                self.hwnd = None
                self.hicon = None
                self._thread: threading.Thread | None = None
                self._started = threading.Event()
                self._wndproc_ref = None
                self._nid = None

            def start(self) -> None:
                if os.name != "nt":
                    return
                self._thread = threading.Thread(target=self._run_loop, daemon=True)
                self._thread.start()
                self._started.wait(timeout=2.0)

            def show_balloon(self, title: str, message: str) -> None:
                if os.name != "nt" or not self.hwnd or not self._nid:
                    return
                try:
                    self._nid.uFlags = self.NIF_INFO
                    self._nid.szInfoTitle = title[:63]
                    self._nid.szInfo = message[:255]
                    self._nid.dwInfoFlags = self.NIIF_INFO
                    ctypes.windll.shell32.Shell_NotifyIconW(self.NIM_MODIFY, ctypes.byref(self._nid))
                except Exception:
                    pass

            def stop(self) -> None:
                if os.name != "nt":
                    return
                try:
                    if self.hwnd and self._nid:
                        ctypes.windll.shell32.Shell_NotifyIconW(self.NIM_DELETE, ctypes.byref(self._nid))
                    if self.hwnd:
                        ctypes.windll.user32.PostMessageW(self.hwnd, self.WM_DESTROY, 0, 0)
                except Exception:
                    pass

            def _run_loop(self) -> None:
                user32 = ctypes.windll.user32
                shell32 = ctypes.windll.shell32
                kernel32 = ctypes.windll.kernel32

                LRESULT = ctypes.c_ssize_t
                WPARAM = ctypes.c_size_t
                LPARAM = ctypes.c_ssize_t
                WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wintypes.HWND, wintypes.UINT, WPARAM, LPARAM)

                class WNDCLASSEXW(ctypes.Structure):
                    _fields_ = [
                        ("cbSize", wintypes.UINT),
                        ("style", wintypes.UINT),
                        ("lpfnWndProc", WNDPROC),
                        ("cbClsExtra", ctypes.c_int),
                        ("cbWndExtra", ctypes.c_int),
                        ("hInstance", wintypes.HINSTANCE),
                        ("hIcon", wintypes.HICON),
                        ("hCursor", wintypes.HANDLE),
                        ("hbrBackground", wintypes.HBRUSH),
                        ("lpszMenuName", wintypes.LPCWSTR),
                        ("lpszClassName", wintypes.LPCWSTR),
                        ("hIconSm", wintypes.HICON),
                    ]

                class NOTIFYICONDATAW(ctypes.Structure):
                    _fields_ = [
                        ("cbSize", wintypes.DWORD),
                        ("hWnd", wintypes.HWND),
                        ("uID", wintypes.UINT),
                        ("uFlags", wintypes.UINT),
                        ("uCallbackMessage", wintypes.UINT),
                        ("hIcon", wintypes.HICON),
                        ("szTip", wintypes.WCHAR * 128),
                        ("dwState", wintypes.DWORD),
                        ("dwStateMask", wintypes.DWORD),
                        ("szInfo", wintypes.WCHAR * 256),
                        ("uTimeoutOrVersion", wintypes.UINT),
                        ("szInfoTitle", wintypes.WCHAR * 64),
                        ("dwInfoFlags", wintypes.DWORD),
                        ("guidItem", ctypes.c_byte * 16),
                        ("hBalloonIcon", wintypes.HICON),
                    ]

                class POINT(ctypes.Structure):
                    _fields_ = [("x", wintypes.LONG), ("y", wintypes.LONG)]

                user32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, WPARAM, LPARAM]
                user32.DefWindowProcW.restype = LRESULT

                def show_context_menu(hwnd: wintypes.HWND) -> None:
                    hmenu = user32.CreatePopupMenu()
                    status = self.controller.get_status_payload(consume_commands=False)
                    panic_flags = self.MF_STRING | (self.MF_CHECKED if status["panicActive"] else self.MF_UNCHECKED)
                    auto_flags = self.MF_STRING | (self.MF_CHECKED if status["autostartEnabled"] else self.MF_UNCHECKED)

                    user32.AppendMenuW(hmenu, self.MF_STRING, self.CMD_OPEN, "AETHER öffnen / anzeigen")
                    user32.AppendMenuW(hmenu, self.MF_SEPARATOR, 0, None)
                    user32.AppendMenuW(hmenu, self.MF_STRING, self.CMD_QUICK_CLEAN, "Quick K3+K4 Safe-Clean ausführen")
                    user32.AppendMenuW(hmenu, panic_flags, self.CMD_PANIC, "Emergency Panic Circuit Breaker (Pass-Through)")
                    user32.AppendMenuW(hmenu, auto_flags, self.CMD_AUTOSTART, "Autostart mit Windows 11")
                    user32.AppendMenuW(hmenu, self.MF_SEPARATOR, 0, None)
                    user32.AppendMenuW(hmenu, self.MF_STRING, self.CMD_QUIT, "Vollständig beenden (Quit)")
                    user32.SetMenuDefaultItem(hmenu, self.CMD_OPEN, 0)

                    pt = POINT()
                    user32.GetCursorPos(ctypes.byref(pt))
                    user32.SetForegroundWindow(hwnd)
                    cmd = user32.TrackPopupMenu(
                        hmenu,
                        self.TPM_LEFTALIGN | self.TPM_BOTTOMALIGN | self.TPM_RIGHTBUTTON | self.TPM_RETURNCMD,
                        pt.x,
                        pt.y,
                        0,
                        hwnd,
                        None,
                    )
                    user32.DestroyMenu(hmenu)
                    if cmd == self.CMD_OPEN:
                        self.controller.show_window()
                    elif cmd == self.CMD_QUICK_CLEAN:
                        self.controller.trigger_quick_clean()
                    elif cmd == self.CMD_PANIC:
                        self.controller.toggle_panic_from_tray()
                    elif cmd == self.CMD_AUTOSTART:
                        self.controller.toggle_autostart_from_tray()
                    elif cmd == self.CMD_QUIT:
                        self.controller.quit_app()

                def wnd_proc(hwnd, msg, wparam, lparam):
                    if msg == self.WM_TRAYICON:
                        event = lparam & 0xFFFF
                        if event in (self.WM_LBUTTONUP, self.WM_LBUTTONDBLCLK):
                            self.controller.show_window()
                        elif event in (self.WM_RBUTTONUP, self.WM_CONTEXTMENU):
                            show_context_menu(hwnd)
                        return 0
                    if msg == self.WM_DESTROY:
                        user32.PostQuitMessage(0)
                        return 0
                    return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

                hinst = kernel32.GetModuleHandleW(None)
                class_name = "AETHERTrayWindowClass"
                self._wndproc_ref = WNDPROC(wnd_proc)

                wc = WNDCLASSEXW()
                wc.cbSize = ctypes.sizeof(WNDCLASSEXW)
                wc.lpfnWndProc = self._wndproc_ref
                wc.hInstance = hinst
                wc.lpszClassName = class_name
                user32.RegisterClassExW(ctypes.byref(wc))

                self.hwnd = user32.CreateWindowExW(
                    0, class_name, "AETHER_Tray_Host", 0, 0, 0, 0, 0, 0, None, hinst, None
                )

                if self.ico_path and self.ico_path.is_file():
                    self.hicon = user32.LoadImageW(
                        None, str(self.ico_path), self.IMAGE_ICON, 32, 32, self.LR_LOADFROMFILE
                    )
                if not self.hicon:
                    self.hicon = user32.LoadIconW(None, ctypes.cast(32512, wintypes.LPCWSTR))

                nid = NOTIFYICONDATAW()
                nid.cbSize = ctypes.sizeof(NOTIFYICONDATAW)
                nid.hWnd = self.hwnd
                nid.uID = 1
                nid.uFlags = self.NIF_MESSAGE | self.NIF_ICON | self.NIF_TIP
                nid.uCallbackMessage = self.WM_TRAYICON
                nid.hIcon = self.hicon
                nid.szTip = APP_TITLE[:127]
                self._nid = nid
                shell32.Shell_NotifyIconW(self.NIM_ADD, ctypes.byref(nid))
                self._started.set()

                msg = wintypes.MSG()
                while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
                    user32.TranslateMessage(ctypes.byref(msg))
                    user32.DispatchMessageW(ctypes.byref(msg))


        def inject_bridge_meta(html_bytes: bytes) -> bytes:
            text = html_bytes.decode("utf-8", errors="replace")
            meta_tag = f'<meta name="aether-desktop-token" content="{SESSION_TOKEN}" />'
            if "</head>" in text:
                text = text.replace("</head>", f"  {meta_tag}\n  </head>", 1)
            else:
                text = meta_tag + "\n" + text
            return text.encode("utf-8")


        def start_local_server(html_bytes: bytes, controller: DesktopRuntimeController):
            served_bytes = inject_bridge_meta(html_bytes)

            class AetherHandler(http.server.BaseHTTPRequestHandler):
                def _verify_loopback_origin(self) -> bool:
                    host = (self.headers.get("Host") or "").split(":", 1)[0].lower()
                    if host not in ("127.0.0.1", "localhost", ""):
                        return False
                    origin = self.headers.get("Origin")
                    if origin and not (
                        origin.startswith("http://127.0.0.1:") or origin.startswith("http://localhost:")
                    ):
                        return False
                    return True

                def _verify_token(self) -> bool:
                    if not self._verify_loopback_origin():
                        return False
                    token = (self.headers.get("X-AETHER-Token") or "").strip()
                    return secrets.compare_digest(token, SESSION_TOKEN)

                def _send_json(self, code: int, payload: dict) -> None:
                    raw = json.dumps(payload).encode("utf-8")
                    self.send_response(code)
                    self.send_header("Content-Type", "application/json; charset=utf-8")
                    self.send_header("Content-Length", str(len(raw)))
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    self.wfile.write(raw)

                def do_GET(self):
                    clean_path = self.path.split("?", 1)[0]
                    if clean_path in ("/", "/index.html", "/" + HTML_FILENAME):
                        self.send_response(200)
                        self.send_header("Content-Type", "text/html; charset=utf-8")
                        self.send_header("Content-Length", str(len(served_bytes)))
                        self.send_header("Cache-Control", "no-store")
                        self.end_headers()
                        self.wfile.write(served_bytes)
                        return

                    if clean_path == "/api/desktop/status":
                        if not self._verify_token():
                            self._send_json(403, {"error": "forbidden"})
                            return
                        self._send_json(200, controller.get_status_payload(consume_commands=True))
                        return

                    self.send_response(404)
                    self.end_headers()

                def do_POST(self):
                    clean_path = self.path.split("?", 1)[0]
                    if clean_path == "/api/desktop/restore":
                        rtok = (self.headers.get("X-AETHER-Restore-Token") or "").strip()
                        if not self._verify_loopback_origin() or not secrets.compare_digest(rtok, RESTORE_TOKEN):
                            self._send_json(403, {"error": "forbidden"})
                            return
                        controller.show_window()
                        self._send_json(200, {"restored": True})
                        return

                    if not self._verify_token():
                        self._send_json(403, {"error": "forbidden"})
                        return

                    length = int(self.headers.get("Content-Length") or "0")
                    if length > 65536:
                        self._send_json(413, {"error": "payload too large"})
                        return

                    if clean_path == "/api/desktop/settings":
                        raw = self.rfile.read(length) if length > 0 else b"{}"
                        try:
                            patch = json.loads(raw.decode("utf-8"))
                            if not isinstance(patch, dict):
                                raise ValueError("invalid JSON object")
                        except Exception:
                            self._send_json(400, {"error": "invalid json"})
                            return
                        self._send_json(200, controller.update_settings(patch))
                        return

                    if clean_path == "/api/desktop/quit":
                        self._send_json(200, {"quitting": True})
                        threading.Timer(0.1, controller.quit_app).start()
                        return

                    self.send_response(404)
                    self.end_headers()

                def log_message(self, format, *args):
                    return

            class ThreadedServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
                daemon_threads = True
                allow_reuse_address = True

            server = ThreadedServer(("127.0.0.1", 0), AetherHandler)
            port = server.server_address[1]
            controller.server = server

            try:
                settings_dir = get_settings_dir()
                settings_dir.mkdir(parents=True, exist_ok=True)
                get_instance_file().write_text(
                    json.dumps({"port": port, "restoreToken": RESTORE_TOKEN}),
                    encoding="utf-8",
                )
            except Exception:
                pass

            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            return server, f"http://127.0.0.1:{port}/"


        def try_acquire_single_instance() -> object | None:
            if os.name != "nt":
                return True
            try:
                kernel32 = ctypes.windll.kernel32
                handle = kernel32.CreateMutexW(None, True, MUTEX_NAME)
                last_err = kernel32.GetLastError()
                if last_err == 183:  # ERROR_ALREADY_EXISTS
                    try:
                        inst = json.loads(get_instance_file().read_text(encoding="utf-8"))
                        port = int(inst.get("port", 0))
                        rtok = str(inst.get("restoreToken", ""))
                        if port > 0 and rtok:
                            req = urllib.request.Request(
                                f"http://127.0.0.1:{port}/api/desktop/restore",
                                data=b"{}",
                                method="POST",
                                headers={"X-AETHER-Restore-Token": rtok},
                            )
                            urllib.request.urlopen(req, timeout=1.5).read()
                    except Exception:
                        pass
                    return None
                return handle
            except Exception:
                return True


        def find_chromium_browser() -> str | None:
            candidates = [
                shutil.which("msedge"),
                shutil.which("chrome"),
                shutil.which("brave"),
                r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
                os.path.expandvars(r"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"),
                r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe",
            ]
            for path in candidates:
                if path and os.path.isfile(path):
                    return path
            return None


        def wait_headless_fallback(url: str) -> None:
            if os.name == "nt":
                try:
                    msg = (
                        f"AETHER läuft im Standardbrowser unter:\n{url}\n\n"
                        "Klicken Sie erst auf OK, wenn Sie Ihre Sitzung in AETHER beenden möchten."
                    )
                    ctypes.windll.user32.MessageBoxW(0, msg, APP_TITLE, 0x00000040)
                    return
                except Exception:
                    pass
            stop_event = threading.Event()
            try:
                if sys.stdin is not None and hasattr(sys.stdin, "isatty") and sys.stdin.isatty():
                    sys.stdin.readline()
                else:
                    stop_event.wait(timeout=3600)
            except Exception:
                stop_event.wait(timeout=3600)


        def launch_app_mode(url: str, controller: DesktopRuntimeController) -> None:
            browser = find_chromium_browser()
            if browser:
                profile_dir = tempfile.mkdtemp(prefix="aether_profile_")
                try:
                    proc = subprocess.Popen([
                        browser,
                        f"--app={url}",
                        f"--user-data-dir={profile_dir}",
                        "--window-size=1360,860",
                        "--no-first-run",
                        "--no-default-browser-check",
                    ])
                    while proc.poll() is None and not controller.force_quit:
                        time.sleep(0.25)
                finally:
                    shutil.rmtree(profile_dir, ignore_errors=True)
            else:
                webbrowser.open(url)
                wait_headless_fallback(url)


        def launch_webview(url: str, controller: DesktopRuntimeController, start_hidden: bool) -> bool:
            try:
                import webview  # type: ignore

                if hasattr(webview, "settings"):
                    webview.settings["ALLOW_DOWNLOADS"] = True

                win = webview.create_window(
                    APP_TITLE,
                    url,
                    width=1360,
                    height=860,
                    min_size=(960, 640),
                    background_color="#07090E",
                    hidden=start_hidden,
                )
                controller.window = win

                def on_closing():
                    if not controller.force_quit and controller.settings.get("minimizeToTrayOnClose", True):
                        controller.hide_to_tray()
                        return False
                    controller.force_quit = True
                    if controller.tray is not None:
                        controller.tray.stop()
                    return True

                win.events.closing += on_closing
                gui_backend = "edgechromium" if os.name == "nt" else None
                webview.start(gui=gui_backend)
                return True
            except Exception:
                return False


        def main() -> None:
            mutex = try_acquire_single_instance()
            if mutex is None:
                return

            html_path = resolve_resource_path(HTML_FILENAME)
            if html_path is None:
                raise FileNotFoundError(f"Bundled HTML nicht gefunden: {HTML_FILENAME}")
            html_bytes = html_path.read_bytes()

            controller = DesktopRuntimeController()
            ico_path = resolve_resource_path("aether.ico")
            tray = Win32SystemTray(controller, ico_path)
            controller.tray = tray
            tray.start()

            server, url = start_local_server(html_bytes, controller)
            start_hidden = START_MINIMIZED_FLAG or (
                bool(controller.settings.get("startMinimized", False)) and os.name == "nt"
            )
            try:
                if DEFAULT_MODE == "webview":
                    if not launch_webview(url, controller, start_hidden):
                        launch_app_mode(url, controller)
                else:
                    launch_app_mode(url, controller)
            finally:
                tray.stop()
                server.shutdown()
                server.server_close()
                try:
                    inst = get_instance_file()
                    if inst.is_file():
                        inst.unlink()
                except Exception:
                    pass
                if os.name == "nt" and mutex not in (None, True):
                    try:
                        ctypes.windll.kernel32.CloseHandle(mutex)
                    except Exception:
                        pass


        if __name__ == "__main__":
            main()
        """
    ).lstrip("\n")
    code = template.replace("__AETHER_HTML_FILENAME__", repr(html_filename)).replace(
        "__AETHER_DEFAULT_MODE__", repr(mode)
    )
    target_path.write_text(code, encoding="utf-8")
    return target_path


# =============================================================================
# 3. DEPENDENCY CHECK, BUILD PIPELINE & SHA-256 VERIFIKATION
# =============================================================================
def is_module_installed(module_name: str) -> bool:
    return importlib.util.find_spec(module_name) is not None


def ensure_dependencies(mode: str, auto_install: bool) -> None:
    """Prüft PyInstaller (und optional pywebview) und installiert sie bei --install."""
    missing: list[str] = []
    if not is_module_installed("PyInstaller"):
        missing.append("pyinstaller")
    if mode == "webview" and not is_module_installed("webview"):
        missing.append("pywebview")

    if not missing:
        return

    if not auto_install:
        pkgs = " ".join(missing)
        print(f"[FEHLER] Fehlende Build-Pakete: {pkgs}")
        print(f"         Installieren mit:  pip install {pkgs}")
        print("         Oder direkt starten mit:  python build_aether_exe.py --install")
        sys.exit(1)

    print(f"[INFO] Installiere fehlende Build-Abhängigkeiten: {', '.join(missing)} ...")
    subprocess.check_call([sys.executable, "-m", "pip", "install", *missing])


def find_source_html(explicit_path: str | None) -> Path:
    """Sucht automatisch nach aether_hygiene_engine.html oder index.html."""
    if explicit_path:
        p = Path(explicit_path).resolve()
        if not p.is_file():
            raise FileNotFoundError(f"HTML-Quelldatei nicht gefunden: {p}")
        return p

    for candidate in ("aether_hygiene_engine.html", "index.html"):
        p = Path.cwd() / candidate
        if p.is_file():
            return p.resolve()

    raise FileNotFoundError(
        "Keine Quelldatei gefunden. Bitte `aether_hygiene_engine.html` oder `index.html` "
        "im aktuellen Ordner ablegen oder per --source angeben."
    )


def compute_file_sha256(path: Path) -> str:
    """Berechnet die SHA-256-Prüfsumme der fertigen EXE-Datei."""
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build_exe(args: argparse.Namespace) -> None:
    if os.name != "nt":
        print("[HINWEIS] Du befindest dich nicht auf Windows. PyInstaller erzeugt immer ein")
        print("          Binary für das aktuelle OS. Für eine .exe bitte unter Windows ausführen.")

    source_html = find_source_html(args.source)
    ensure_dependencies(args.mode, args.install)

    dist_dir = Path(args.out_dir).resolve()
    dist_dir.mkdir(parents=True, exist_ok=True)

    temp_root = Path(tempfile.mkdtemp(prefix="aether_exe_build_"))
    try:
        print(f"[1/4] Quelle erkannt: {source_html.name} ({source_html.stat().st_size / 1024:.1f} KB)")

        icon_path = generate_aether_ico(temp_root / "aether.ico", sizes=ICON_SIZES)
        print(f"[2/4] Multi-Size Windows-Icon generiert: {icon_path.name} ({', '.join(map(str, ICON_SIZES))} px)")

        launcher_path = create_launcher_script(
            temp_root / "_aether_launcher.py",
            html_filename=source_html.name,
            mode=args.mode,
        )
        print(f"[3/4] Desktop-Launcher erstellt (Modus: {args.mode}, System-Tray & Win11-Autostart)")

        add_data_html = f"{source_html}{os.pathsep}."
        add_data_ico = f"{icon_path}{os.pathsep}."
        cmd = [
            sys.executable,
            "-m",
            "PyInstaller",
            "--noconfirm",
            "--clean",
            "--onefile",
            "--windowed",
            "--name",
            args.name,
            "--icon",
            str(icon_path),
            "--distpath",
            str(dist_dir),
            "--workpath",
            str(temp_root / "work"),
            "--specpath",
            str(temp_root / "spec"),
            "--add-data",
            add_data_html,
            "--add-data",
            add_data_ico,
        ]

        version_info_candidate = Path.cwd() / "packaging" / "version_info.txt"
        if version_info_candidate.is_file():
            cmd.extend(["--version-file", str(version_info_candidate)])

        if args.mode == "webview":
            cmd.extend(["--collect-all", "webview"])

        cmd.append(str(launcher_path))

        print("[4/4] Starte PyInstaller Build (kann 20–60 Sekunden dauern)...")
        subprocess.check_call(cmd)

        ext = ".exe" if os.name == "nt" else ""
        artifact = dist_dir / f"{args.name}{ext}"
        if not artifact.is_file():
            raise RuntimeError(f"Erwartetes Build-Artefakt nicht gefunden: {artifact}")

        size_mb = artifact.stat().st_size / (1024 * 1024)
        sha256 = compute_file_sha256(artifact)
        sha_file = dist_dir / f"{args.name}{ext}.sha256"
        sha_file.write_text(f"{sha256}  {artifact.name}\n", encoding="utf-8")

        print("\n" + "=" * 68)
        print("  BUILD ERFOLGREICH — AETHER DESKTOP EXECUTABLE BEREIT")
        print("=" * 68)
        print(f"  Datei:   {artifact}")
        print(f"  Größe:   {size_mb:.2f} MB")
        print(f"  Modus:   {args.mode}")
        print(f"  SHA-256: {sha256}")
        print(f"  Prüfsumme gespeichert: {sha_file}")
        print("=" * 68)
    finally:
        if args.keep_temp:
            print(f"[INFO] Temporäres Build-Verzeichnis behalten: {temp_root}")
        else:
            shutil.rmtree(temp_root, ignore_errors=True)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Baut eine eigenständige Windows-.exe für die AETHER Scientific Browser Hygiene Engine."
    )
    parser.add_argument(
        "--source",
        default=None,
        help="Pfad zur HTML-Datei (Standard: aether_hygiene_engine.html oder index.html)",
    )
    parser.add_argument(
        "--name",
        default="AETHER-Hygiene-Engine",
        help="Name der erzeugten .exe (Standard: AETHER-Hygiene-Engine)",
    )
    parser.add_argument(
        "--mode",
        choices=("webview", "app"),
        default="webview",
        help="'webview' = natives Edge-WebView2-Fenster (Standard), 'app' = kompakte EXE im Edge/Chrome-App-Mode",
    )
    parser.add_argument(
        "--out-dir",
        default="dist",
        help="Zielordner für die fertige .exe (Standard: dist)",
    )
    parser.add_argument(
        "--install",
        action="store_true",
        help="Installiert fehlende Pakete (pyinstaller / pywebview) automatisch via pip",
    )
    parser.add_argument(
        "--keep-temp",
        action="store_true",
        help="Behält temporäre Build-Dateien zur Diagnose",
    )
    return parser.parse_args()


if __name__ == "__main__":
    try:
        build_exe(parse_args())
    except KeyboardInterrupt:
        print("\n[ABGEBROCHEN] Build durch Benutzer gestoppt.")
        sys.exit(130)
    except Exception as exc:
        print(f"\n[FEHLER] Build fehlgeschlagen: {exc}")
        sys.exit(1)
