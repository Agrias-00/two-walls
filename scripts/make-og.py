#!/usr/bin/env python3
"""Generate distinct 1200x630 architectural drafting-paper OG PNG images for every route."""
import json
import os
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

FONT_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf",
    "/usr/share/fonts/truetype/nanum/NanumGothic.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]

def pick_font(size, bold=True):
    for p in FONT_CANDIDATES:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                continue
    return ImageFont.load_default()

def wrap_text(draw, text, font, max_w):
    lines = []
    cur = ""
    for ch in text:
        cand = cur + ch
        if draw.textlength(cand, font=font) > max_w and cur:
            lines.append(cur)
            cur = ch
        else:
            cur = cand
    if cur:
        lines.append(cur)
    return lines

def make_card(item, out_path, f_eyebrow, f_title, f_sub, f_num, f_foot):
    W, H = 1200, 630
    img = Image.new("RGB", (W, H), "#f4f1ea")
    d = ImageDraw.Draw(img)

    # Drafting grid
    for x in range(0, W + 1, 48):
        d.line([(x, 0), (x, H)], fill="#e6e0d4", width=1)
    for y in range(0, H + 1, 48):
        d.line([(0, y), (W, y)], fill="#e6e0d4", width=1)

    # Outer architectural border
    d.rectangle([32, 32, W - 32, H - 32], outline="#1e242b", width=3, fill="#fffdf8")

    accent = item.get("accent", "#c2410c")
    d.rectangle([32, 32, W - 32, 46], fill=accent)

    # Eyebrow
    d.text((72, 76), item.get("eyebrow", "벽 두 개 건너면 · Wi-Fi 벽 통과 실측"), fill="#59626b", font=f_eyebrow)

    # Title (wrapped max 2 lines)
    t_lines = wrap_text(d, item["title"], f_title, W - 144)[:2]
    y = 126
    for ln in t_lines:
        d.text((72, y), ln, fill="#1e242b", font=f_title)
        y += 68

    # Wall schematic bar
    bar_y = 310
    d.rectangle([72, bar_y, W - 72, bar_y + 132], fill="#f4f1ea", outline="#1e242b", width=2)
    # Living router
    d.rectangle([104, bar_y + 34, 260, bar_y + 98], fill="#0f766e")
    d.text((130, bar_y + 50), item.get("leftLabel", "거실 공유기"), fill="#ffffff", font=f_sub)
    # Walls
    walls = int(item.get("walls", 2))
    for i in range(walls):
        wx = 390 + i * (260 // max(1, walls))
        d.rectangle([wx, bar_y + 14, wx + 24, bar_y + 118], fill="#1e242b")
    # Signal line
    d.line([(260, bar_y + 66), (820, bar_y + 66)], fill=accent, width=5)
    # Bedroom box
    d.rectangle([820, bar_y + 34, W - 104, bar_y + 98], fill=accent)
    d.text((842, bar_y + 50), item.get("rightLabel", "안방 침대"), fill="#ffffff", font=f_sub)

    # Subtitle / big stat
    d.text((72, 476), item.get("stat", ""), fill=accent, font=f_num)
    d.text((72, 536), item.get("footer", "출처: GenRank.com · ITU-R P.2040-3 벽 감쇠 모델"), fill="#59626b", font=f_foot)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, "PNG", optimize=True)

def main():
    if len(sys.argv) < 2:
        print("usage: make-og.py <manifest.json>", file=sys.stderr)
        sys.exit(2)
    manifest = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    f_eyebrow = pick_font(22)
    f_title = pick_font(52)
    f_sub = pick_font(26)
    f_num = pick_font(36)
    f_foot = pick_font(22)

    count = 0
    for item in manifest:
        make_card(item, Path(item["out"]), f_eyebrow, f_title, f_sub, f_num, f_foot)
        count += 1
    print(f"Generated {count} unique OG PNG images")

if __name__ == "__main__":
    main()
