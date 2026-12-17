#!/usr/bin/env python3
"""
AETHER — Microsoft Store / MSIX Visual Asset Generator
======================================================
Erzeugt alle 6 vom Microsoft Store Partner Center & AppxManifest.xml
geforderten PNG-Visual-Assets rein in Python (ohne Pillow oder Fremd-Assets):
  - Square44x44Logo.png   (44 x 44)
  - StoreLogo.png         (50 x 50)
  - Square150x150Logo.png (150 x 150)
  - Wide310x150Logo.png   (310 x 150)
  - Square310x310Logo.png (310 x 310)
  - SplashScreen.png      (620 x 300)
"""

from __future__ import annotations

import argparse
import math
import struct
import sys
import zlib
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from build_aether_exe import _dist_point_to_segment, _png_chunk, render_aether_png  # noqa: E402


STORE_ASSETS_SPEC: tuple[tuple[str, int, int], ...] = (
    ("Square44x44Logo.png", 44, 44),
    ("StoreLogo.png", 50, 50),
    ("Square150x150Logo.png", 150, 150),
    ("Wide310x150Logo.png", 310, 150),
    ("Square310x310Logo.png", 310, 310),
    ("SplashScreen.png", 620, 300),
)


def render_centered_store_banner(width: int, height: int) -> bytes:
    """Erzeugt ein zentriertes RGBA-PNG (z. B. 310x150 oder 620x300) auf Obsidian-#07090E-Hintergrund."""
    logo_size = int(min(width, height) * 0.72)
    ox = (width - logo_size) / 2.0
    oy = (height - logo_size) / 2.0

    radius = logo_size * 0.20
    p_top = (logo_size * 0.50, logo_size * 0.17)
    p_right = (logo_size * 0.82, logo_size * 0.79)
    p_left = (logo_size * 0.18, logo_size * 0.79)
    dot_center = (logo_size * 0.50, logo_size * 0.59)
    dot_radius = max(1.5, logo_size * 0.085)
    stroke_w = max(1.4, logo_size * 0.045)
    border_band = max(1.4, logo_size * 0.04)

    scanlines = bytearray()
    for y in range(height):
        scanlines.append(0)
        ly = y - oy
        for x in range(width):
            lx = x - ox
            r, g, b, a = 7, 9, 14, 255

            if 0.0 <= lx < logo_size and 0.0 <= ly < logo_size:
                qx = abs(lx - (logo_size - 1) / 2.0) - (logo_size / 2.0 - radius)
                qy = abs(ly - (logo_size - 1) / 2.0) - (logo_size / 2.0 - radius)
                sdf_box = math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - radius

                if sdf_box <= 0.5:
                    r, g, b = 11, 16, 26
                    if sdf_box > -border_band:
                        r, g, b = 8, 145, 178

                    d_tri = min(
                        _dist_point_to_segment(lx, ly, *p_top, *p_right),
                        _dist_point_to_segment(lx, ly, *p_right, *p_left),
                        _dist_point_to_segment(lx, ly, *p_left, *p_top),
                    )
                    if d_tri <= stroke_w:
                        r, g, b = 34, 211, 238

                    if math.hypot(lx - dot_center[0], ly - dot_center[1]) <= dot_radius:
                        r, g, b = 52, 211, 153

            scanlines.extend((r, g, b, a))

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", zlib.compress(bytes(scanlines), level=6))
        + _png_chunk(b"IEND", b"")
    )


def generate_store_assets(out_dir: Path) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    generated: list[Path] = []
    for filename, width, height in STORE_ASSETS_SPEC:
        target = out_dir / filename
        if width == height:
            png_bytes = render_aether_png(width)
        else:
            png_bytes = render_centered_store_banner(width, height)
        target.write_bytes(png_bytes)
        generated.append(target)
    return generated


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generiert alle 6 Microsoft-Store-MSIX-PNG-Visual-Assets für AETHER."
    )
    parser.add_argument(
        "--out-dir",
        default="packaging/msix/Assets",
        help="Zielverzeichnis für die PNG-Assets (Standard: packaging/msix/Assets)",
    )
    args = parser.parse_args()
    out_dir = Path(args.out_dir).resolve()
    files = generate_store_assets(out_dir)
    for path in files:
        data = path.read_bytes()
        w, h = struct.unpack(">II", data[16:24])
        print(f"[store-asset] {path.name}: {w}x{h} px ({len(data)} Bytes)")


if __name__ == "__main__":
    main()
