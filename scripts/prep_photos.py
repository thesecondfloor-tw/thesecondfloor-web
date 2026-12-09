#!/usr/bin/env python3
"""Strip EXIF/GPS metadata, auto-orient, resize, and convert raw_photos/ to assets/img/*.webp."""
import sys
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError:
    print("缺少 Pillow 套件，請先執行：python3 -m pip install pillow")
    sys.exit(1)

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "raw_photos"
OUT_DIR = ROOT / "assets" / "img"
OUT_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
TARGETS = {
    "hero-main": 1600,
    "room-twin": 1200,
    "room-deluxe": 1200,
    "room-double": 1200,
}

def main() -> None:
    files = [p for p in sorted(RAW_DIR.iterdir()) if p.is_file() and p.suffix.lower() in ALLOWED_EXTS]
    if not files:
        print(f"在 {RAW_DIR} 找不到可處理的照片（支援 .jpg / .jpeg / .png / .webp）。")
        return

    converted = 0
    for src in files:
        stem = src.stem.lower()
        max_w = TARGETS.get(stem, 1200)
        dst = OUT_DIR / f"{stem}.webp"
        with Image.open(src) as im:
            im = ImageOps.exif_transpose(im).convert("RGB")
            if im.width > max_w:
                new_h = int(im.height * (max_w / im.width))
                im = im.resize((max_w, new_h), Image.Resampling.LANCZOS)
            # Saving via a fresh RGB image drops all EXIF / GPS / camera metadata
            clean = Image.new("RGB", im.size)
            clean.paste(im)
            clean.save(dst, "WEBP", quality=82, method=6)
        size_kb = dst.stat().st_size / 1024
        print(f"OK: {src.name} -> assets/img/{dst.name} ({clean.width}x{clean.height}, {size_kb:.1f} KB, EXIF stripped)")
        converted += 1

    print(f"完成，共轉換 {converted} 張照片。")

if __name__ == "__main__":
    main()
