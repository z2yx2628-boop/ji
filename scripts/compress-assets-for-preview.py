# -*- coding: utf-8 -*-
"""Compress mini program images so WeChat preview QR can generate."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
IMAGES = ROOT / "assets" / "images"

UNUSED = [
    "onboarding-landmark.png",
    "onboarding-story.png",
    "onboarding-card.png",
    "onboarding-landmark.jpg",
    "onboarding-story.jpg",
    "onboarding-card.jpg",
]


def compress_jpeg(path: Path, max_side: int = 960, quality: int = 68) -> None:
    img = Image.open(path)
    if img.mode != "RGB":
        img = img.convert("RGB")

    width, height = img.size
    scale = min(1.0, max_side / max(width, height))
    if scale < 1.0:
        img = img.resize(
            (max(1, int(width * scale)), max(1, int(height * scale))),
            Image.Resampling.LANCZOS,
        )

    # Write outside the project so WeChat DevTools never indexes *.tmp.jpg
    fd, tmp_name = tempfile.mkstemp(suffix=".jpg", prefix="jycz-compress-")
    os.close(fd)
    tmp = Path(tmp_name)
    try:
        img.save(tmp, format="JPEG", quality=quality, optimize=True, progressive=True)
        before = path.stat().st_size
        after = tmp.stat().st_size
        if after < before:
            os.replace(tmp, path)
            print(f"ok {path.name}: {before // 1024}KB -> {after // 1024}KB")
        else:
            print(f"skip {path.name}: already smaller ({before // 1024}KB)")
    finally:
        if tmp.exists():
            tmp.unlink(missing_ok=True)


def main() -> None:
    for name in UNUSED:
        path = IMAGES / name
        if path.exists():
            path.unlink()
            print(f"deleted {name}")

    for path in sorted((IMAGES / "landmarks").glob("*.jpg")):
        compress_jpeg(path, max_side=720, quality=62)

    for name in [
        "splash-cover.jpg",
        "background-create.jpg",
        "background-onboarding.jpg",
        "background-square.jpg",
        "background-profile.jpg",
    ]:
        path = IMAGES / name
        if path.exists():
            compress_jpeg(path, max_side=1280, quality=70)

    total = sum(f.stat().st_size for f in IMAGES.rglob("*") if f.is_file())
    print(f"assets/images total: {total / 1024 / 1024:.2f} MB")


if __name__ == "__main__":
    main()
