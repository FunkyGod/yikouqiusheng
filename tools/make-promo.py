#!/usr/bin/env python3
"""Compose TapTap developer platform promo images from full-bleed in-game 3D scene + game title logo.
No phone frames, no nested screenshots, no blurry padding, title never covers faces.
Usage: python tools/make-promo.py
"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAT = os.path.join(ROOT, 'dist', 'taptap-platform', 'materials')
logo = Image.open(os.path.join(MAT, 'logo.png')).convert('RGBA')


def grade(im, brightness=1.12, contrast=1.08, color=1.12):
    im = ImageEnhance.Brightness(im).enhance(brightness)
    im = ImageEnhance.Contrast(im).enhance(contrast)
    im = ImageEnhance.Color(im).enhance(color)
    return im


def radial_glow(size, center, radius, color=(255, 168, 72), alpha=110):
    w, h = size
    ov = Image.new('RGBA', size, (0, 0, 0, 0))
    px = ov.load()
    cx, cy = center
    for y in range(max(0, int(cy - radius)), min(h, int(cy + radius))):
        for x in range(max(0, int(cx - radius)), min(w, int(cx + radius))):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5 / radius
            if d < 1:
                a = int(alpha * (1 - d) ** 2.2)
                px[x, y] = (color[0], color[1], color[2], a)
    return ov


def add_logo(canvas, xy, width, shadow=True):
    lw = width
    lh = int(round(logo.height * lw / logo.width))
    lg = logo.resize((lw, lh), Image.LANCZOS)
    if shadow:
        sh = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
        a = lg.split()[3].point(lambda v: int(v * 0.72))
        dark = Image.new('RGBA', lg.size, (10, 6, 3, 255))
        dark.putalpha(a)
        sh.paste(dark, (xy[0], xy[1] + int(lw * 0.028)), dark)
        sh = sh.filter(ImageFilter.GaussianBlur(max(4, lw // 45)))
        canvas.alpha_composite(sh)
    canvas.alpha_composite(lg, xy)
    return (lw, lh)


def vignette(size, strength=120):
    w, h = size
    ov = Image.new('RGBA', size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    for i in range(60):
        a = int(strength * (i / 60) ** 2)
        d.rectangle([i * 3, i * 3, w - 1 - i * 3, h - 1 - i * 3], outline=(4, 10, 12, a), width=4)
    return ov.filter(ImageFilter.GaussianBlur(18))


# ---------- 1920x1080 横版 ----------
W, H = 1920, 1080
bg = grade(Image.open(os.path.join(MAT, 'base-1920x1080.png')).convert('RGB')).convert('RGBA')
# 暖色环境光 + 暗角
bg = Image.alpha_composite(bg, radial_glow((W, H), (520, 520), 760, (255, 156, 64), 70))
bg = Image.alpha_composite(bg, vignette((W, H), 150))
# 左侧文字区渐变压暗（保留场景，不遮挡角色）
ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
od = ImageDraw.Draw(ov)
for x in range(900):
    a = int(120 * (1 - x / 900) ** 1.5)
    od.line([(x, 0), (x, H)], fill=(5, 16, 19, a))
bg = Image.alpha_composite(bg, ov)
lw, lh = add_logo(bg, (74, 330), 640)
# 金色装饰星点
d = ImageDraw.Draw(bg)
for (x, y, r, a) in [(820, 300, 4, 190), (860, 760, 3, 150), (760, 250, 2, 160), (700, 820, 3, 130), (90, 760, 3, 120), (60, 250, 2, 130)]:
    d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 226, 150, a))
bg.convert('RGB').save(os.path.join(MAT, 'banner-1920x1080.jpg'), quality=92, optimize=True)

# ---------- 1440x1440 方图 ----------
S = 1440
sq = grade(Image.open(os.path.join(MAT, 'base-1440x1440.png')).convert('RGB')).convert('RGBA')
sq = Image.alpha_composite(sq, radial_glow((S, S), (S // 2, 170), 620, (255, 160, 70), 85))
sq = Image.alpha_composite(sq, vignette((S, S), 140))
# 顶部轻微压暗，保证标题清晰且不压脸（标题在 y=24..350，老周头顶约 y=385）
ov = Image.new('RGBA', (S, S), (0, 0, 0, 0))
od = ImageDraw.Draw(ov)
for y in range(420):
    a = int(130 * (1 - y / 420) ** 1.4)
    od.line([(0, y), (S, y)], fill=(5, 16, 19, a))
sq = Image.alpha_composite(sq, ov)
lw = 720
lw = min(lw, 760)
add_logo(sq, ((S - lw) // 2, 26), lw)
d = ImageDraw.Draw(sq)
for (x, y, r, a) in [(300, 120, 4, 170), (1150, 150, 3, 150), (250, 300, 2, 140), (1200, 320, 3, 130)]:
    d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 226, 150, a))
sq.convert('RGB').save(os.path.join(MAT, 'square-1440x1440.jpg'), quality=92, optimize=True)
print('promo done')
