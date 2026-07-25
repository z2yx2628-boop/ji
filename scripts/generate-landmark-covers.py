# -*- coding: utf-8 -*-
"""Generate distinct landmark cover placeholders for the mini program."""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "assets" / "images" / "landmarks"
WIDTH, HEIGHT = 640, 400

# Unified warm palette (#F5F0E6 / #8B4513 family) with per-landmark accent.
LANDMARKS = [
    ("zhongguancun", "中关村", "中", (92, 118, 140), (210, 196, 176), "blocks"),
    ("tsinghua", "清华", "清", (102, 78, 128), (232, 220, 208), "gate"),
    ("pku", "北大", "北", (148, 62, 62), (236, 220, 208), "lake"),
    ("forbidden-city", "故宫", "故", (168, 96, 42), (240, 226, 196), "palace"),
    ("shichahai", "什刹海", "什", (62, 112, 118), (220, 230, 224), "water"),
    ("wudaokou", "五道口", "五", (118, 92, 68), (230, 218, 200), "rail"),
    ("798", "798", "7", (88, 88, 96), (220, 214, 204), "factory"),
    ("shougang", "首钢园", "首", (120, 72, 56), (226, 210, 196), "tower"),
    ("tiantan", "天坛", "天", (140, 86, 48), (238, 228, 208), "temple"),
    ("nanluoguxiang", "南锣鼓巷", "南", (124, 90, 64), (232, 220, 204), "hutong"),
    ("wangfujing", "王府井", "王", (156, 104, 56), (240, 228, 208), "street"),
    ("qianmen", "前门大街", "前", (132, 78, 48), (234, 220, 200), "gate"),
    ("yiheyuan", "颐和园", "颐", (72, 118, 96), (224, 232, 220), "garden"),
    ("yuanmingyuan", "圆明园", "圆", (96, 86, 72), (222, 214, 200), "ruin"),
    ("beihai", "北海公园", "北", (70, 108, 128), (220, 228, 232), "water"),
    ("yonghegong", "雍和宫", "雍", (148, 84, 48), (236, 222, 200), "temple"),
    ("guomao", "国贸", "国", (76, 96, 120), (218, 224, 230), "skyline"),
    ("jinrongjie", "金融街", "金", (128, 104, 56), (236, 228, 208), "skyline"),
    ("aolinpike", "奥林匹克", "奥", (56, 96, 132), (216, 226, 234), "arena"),
    ("beijingzhan", "北京站", "站", (112, 72, 56), (230, 216, 200), "station"),
]


def font(size: int) -> ImageFont.ImageFont:
    candidates = [
        r"C:\Windows\Fonts\simkai.ttf",
        r"C:\Windows\Fonts\simhei.ttf",
        r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\simsun.ttc",
    ]
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    return ImageFont.load_default()


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def paint_bg(draw: ImageDraw.ImageDraw, accent, paper):
    for y in range(HEIGHT):
        t = y / (HEIGHT - 1)
        color = lerp(paper, accent, 0.18 + 0.22 * t)
        draw.line([(0, y), (WIDTH, y)], fill=color)
    # soft vignette corners
    draw.rectangle([0, 0, WIDTH - 1, HEIGHT - 1], outline=(139, 69, 19), width=8)
    draw.rectangle([10, 10, WIDTH - 11, HEIGHT - 11], outline=(245, 240, 230), width=3)


def draw_motif(draw: ImageDraw.ImageDraw, kind: str, accent):
    ink = (139, 69, 19)
    soft = (*accent, 180) if False else accent
    cx, cy = WIDTH // 2, HEIGHT // 2 + 10

    if kind == "blocks":
        for i, x in enumerate((120, 220, 320, 420)):
            h = 70 + (i % 3) * 36
            draw.rectangle([x, cy + 40 - h, x + 56, cy + 50], fill=soft, outline=ink, width=3)
    elif kind == "gate":
        draw.polygon([(180, cy + 50), (320, cy - 70), (460, cy + 50)], outline=ink, fill=soft)
        draw.rectangle([250, cy - 10, 390, cy + 50], fill=paperish(soft), outline=ink, width=3)
    elif kind == "lake":
        for i in range(4):
            y = cy - 20 + i * 22
            draw.arc([140, y, 500, y + 60], 200, 340, fill=ink, width=4)
        draw.ellipse([280, cy - 70, 360, cy - 10], outline=ink, width=3)
    elif kind == "palace":
        draw.polygon([(160, cy + 30), (320, cy - 80), (480, cy + 30)], fill=soft, outline=ink, width=3)
        draw.rectangle([210, cy - 10, 430, cy + 55], fill=paperish(soft), outline=ink, width=3)
        draw.rectangle([300, cy + 5, 340, cy + 55], fill=ink)
    elif kind == "water":
        for i in range(5):
            y = cy - 30 + i * 20
            pts = [(40 + x, y + int(10 * math.sin((x + i * 30) / 28))) for x in range(0, 560, 16)]
            draw.line(pts, fill=ink, width=3)
        draw.ellipse([470, 50, 560, 120], outline=ink, width=3)
    elif kind == "rail":
        draw.line([(80, cy + 40), (560, cy + 40)], fill=ink, width=6)
        for x in range(100, 540, 48):
            draw.line([(x, cy + 20), (x + 20, cy + 60)], fill=ink, width=3)
        draw.rectangle([260, cy - 60, 380, cy + 20], outline=ink, width=3)
    elif kind == "factory":
        draw.rectangle([160, cy - 40, 480, cy + 50], fill=soft, outline=ink, width=3)
        draw.rectangle([200, cy - 90, 250, cy - 40], fill=ink)
        draw.rectangle([390, cy - 100, 440, cy - 40], fill=ink)
        draw.rectangle([280, cy - 10, 360, cy + 30], outline=ink, width=3)
    elif kind == "tower":
        draw.polygon([(300, cy - 90), (360, cy + 50), (240, cy + 50)], fill=soft, outline=ink, width=3)
        draw.rectangle([180, cy + 10, 460, cy + 55], outline=ink, width=3)
    elif kind == "temple":
        draw.ellipse([220, cy - 70, 420, cy + 50], outline=ink, width=4)
        draw.polygon([(250, cy - 10), (320, cy - 90), (390, cy - 10)], fill=soft, outline=ink, width=3)
        draw.rectangle([300, cy + 10, 340, cy + 55], fill=ink)
    elif kind == "hutong":
        for x in (150, 250, 350, 450):
            draw.rectangle([x, cy - 30, x + 70, cy + 50], outline=ink, width=3)
            draw.polygon([(x - 8, cy - 30), (x + 35, cy - 70), (x + 78, cy - 30)], fill=soft, outline=ink, width=3)
    elif kind == "street":
        draw.rectangle([120, cy - 20, 520, cy + 50], outline=ink, width=3)
        for x in range(160, 500, 70):
            draw.rectangle([x, cy - 50, x + 40, cy - 20], fill=soft, outline=ink, width=2)
        draw.line([(80, cy + 60), (560, cy + 60)], fill=ink, width=4)
    elif kind == "garden":
        draw.ellipse([180, cy - 20, 460, cy + 70], outline=ink, width=3)
        draw.polygon([(300, cy + 40), (420, cy - 80), (380, cy + 40)], fill=soft, outline=ink, width=3)
    elif kind == "ruin":
        draw.polygon([(180, cy + 50), (220, cy - 60), (280, cy + 50)], outline=ink, width=3)
        draw.polygon([(300, cy + 50), (360, cy - 40), (420, cy + 50)], fill=soft, outline=ink, width=3)
        draw.arc([200, cy - 80, 440, cy + 20], 200, 340, fill=ink, width=4)
    elif kind == "skyline":
        heights = [90, 140, 110, 160, 100, 130]
        x = 140
        for h in heights:
            draw.rectangle([x, cy + 50 - h, x + 50, cy + 50], fill=soft, outline=ink, width=2)
            x += 60
    elif kind == "arena":
        draw.ellipse([170, cy - 70, 470, cy + 60], outline=ink, width=5)
        draw.ellipse([230, cy - 30, 410, cy + 30], outline=ink, width=3)
    elif kind == "station":
        draw.rectangle([180, cy - 40, 460, cy + 50], fill=soft, outline=ink, width=3)
        draw.polygon([(160, cy - 40), (320, cy - 100), (480, cy - 40)], outline=ink, width=3)
        draw.ellipse([300, cy - 20, 340, cy + 20], outline=ink, width=3)
    else:
        draw.rectangle([200, cy - 40, 440, cy + 40], outline=ink, width=3)


def paperish(color):
    return lerp(color, (245, 240, 230), 0.55)


def make_cover(item_id: str, name: str, seal: str, accent, paper, motif: str) -> Image.Image:
    img = Image.new("RGB", (WIDTH, HEIGHT), paper)
    draw = ImageDraw.Draw(img)
    paint_bg(draw, accent, paper)
    draw_motif(draw, motif, accent)

    # seal badge
    badge = [36, 36, 132, 132]
    draw.rounded_rectangle(badge, radius=16, fill=(139, 69, 19), outline=(245, 240, 230), width=4)
    seal_font = font(64)
    bbox = draw.textbbox((0, 0), seal, font=seal_font)
    sw, sh = bbox[2] - bbox[0], bbox[3] - bbox[1]
    draw.text(
        (84 - sw / 2, 84 - sh / 2 - 4),
        seal,
        font=seal_font,
        fill=(255, 253, 248),
    )

    # name
    title_font = font(54)
    tb = draw.textbbox((0, 0), name, font=title_font)
    tw = tb[2] - tb[0]
    tx = (WIDTH - tw) / 2
    ty = HEIGHT - 88
    draw.rounded_rectangle(
        [tx - 24, ty - 10, tx + tw + 24, ty + 62],
        radius=12,
        fill=(255, 253, 248),
        outline=(139, 69, 19),
        width=3,
    )
    draw.text((tx, ty), name, font=title_font, fill=(139, 69, 19))
    return img


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for item_id, name, seal, accent, paper, motif in LANDMARKS:
        image = make_cover(item_id, name, seal, accent, paper, motif)
        path = OUT_DIR / f"{item_id}.jpg"
        image.save(path, format="JPEG", quality=88, optimize=True)
        print(f"wrote {path.relative_to(ROOT)}")
    print(f"done: {len(LANDMARKS)} covers")


if __name__ == "__main__":
    main()
