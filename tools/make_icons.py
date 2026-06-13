#!/usr/bin/env python3
"""Generate crisp PWA icons for Free Game Loot Tracker.

Draws a premium game-controller glyph filled with a green->cyan gradient on a
near-black AMOLED gradient background. Uses 4x supersampling + LANCZOS downscale
for crisp anti-aliased edges. Pure Pillow (no SVG rasterizer needed).
"""
import os
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), "..", "icons")
os.makedirs(OUT, exist_ok=True)

SS = 4  # supersample factor

BG_TOP = (12, 12, 20)
BG_BOT = (3, 3, 6)
G_LEFT = (57, 255, 154)   # neon green  #39FF9A
G_RIGHT = (31, 168, 255)  # vivid cyan  #1FA8FF
GLOW = (40, 230, 190)


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def vgrad(size, top, bot):
    """Vertical gradient as an RGB image of given pixel size."""
    col = Image.new("RGB", (1, size))
    px = col.load()
    for y in range(size):
        px[0, y] = lerp(top, bot, y / max(1, size - 1))
    return col.resize((size, size))


def hgrad(size, left, right):
    """Horizontal gradient as an RGB image of given pixel size."""
    row = Image.new("RGB", (size, 1))
    px = row.load()
    for x in range(size):
        px[x, 0] = lerp(left, right, x / max(1, size - 1))
    return row.resize((size, size))


def make_icon(path, size, rounded=True, glyph_scale=0.60):
    S = size * SS
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    # --- background (rounded square or full bleed) ---
    bg = vgrad(S, BG_TOP, BG_BOT).convert("RGBA")
    bgmask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(bgmask)
    if rounded:
        md.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.235), fill=255)
    else:
        md.rectangle([0, 0, S - 1, S - 1], fill=255)
    img.paste(bg, (0, 0), bgmask)

    # subtle inner top sheen
    sheen = Image.new("L", (S, S), 0)
    ImageDraw.Draw(sheen).ellipse(
        [int(-S * 0.2), int(-S * 0.55), int(S * 1.2), int(S * 0.45)], fill=26)
    sheen = sheen.filter(ImageFilter.GaussianBlur(S * 0.06))
    sheen = Image.composite(sheen, Image.new("L", (S, S), 0), bgmask)
    img.paste(Image.new("RGBA", (S, S), (255, 255, 255, 255)), (0, 0), sheen)

    # --- controller glyph mask ---
    side = S * glyph_scale
    gx = (S - side) / 2
    gy = (S - side) / 2 + side * 0.02

    def P(nx, ny):
        return (gx + nx * side, gy + ny * side)

    def box(p0, p1):
        return [P(*p0), P(*p1)]

    glyph = Image.new("L", (S, S), 0)
    gd = ImageDraw.Draw(glyph)
    # body: two grips (ellipses) + center connector
    gd.ellipse(box((0.04, 0.34), (0.52, 0.84)), fill=255)   # left grip
    gd.ellipse(box((0.48, 0.34), (0.96, 0.84)), fill=255)   # right grip
    gd.rounded_rectangle(box((0.26, 0.32), (0.74, 0.70)),
                         radius=int(side * 0.10), fill=255)  # top hump
    # negative-space detail (erase to 0)
    # d-pad plus (left)
    gd.rectangle(box((0.290, 0.455), (0.345, 0.655)), fill=0)
    gd.rectangle(box((0.245, 0.500), (0.390, 0.610)), fill=0)
    # action buttons (right) - four dots
    r = side * 0.034
    for cx, cy in [(0.685, 0.49), (0.685, 0.625), (0.620, 0.5575), (0.750, 0.5575)]:
        c = P(cx, cy)
        gd.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], fill=0)

    # --- glow under glyph ---
    glow_mask = glyph.filter(ImageFilter.GaussianBlur(S * 0.012 + side * 0.03))
    glow_layer = Image.new("RGBA", (S, S), GLOW + (0,))
    glow_layer.putalpha(glow_mask.point(lambda v: int(v * 0.55)))
    img = Image.alpha_composite(img, glow_layer)

    # --- gradient-filled glyph ---
    grad = hgrad(S, G_LEFT, G_RIGHT).convert("RGBA")
    img.paste(grad, (0, 0), glyph)

    img = img.resize((size, size), Image.LANCZOS)
    img.save(path)
    print("wrote", path, size)


make_icon(os.path.join(OUT, "icon-192.png"), 192, rounded=True)
make_icon(os.path.join(OUT, "icon-512.png"), 512, rounded=True)
make_icon(os.path.join(OUT, "icon-maskable-512.png"), 512, rounded=False, glyph_scale=0.50)
make_icon(os.path.join(OUT, "apple-touch-icon.png"), 180, rounded=False, glyph_scale=0.62)
make_icon(os.path.join(OUT, "favicon-32.png"), 32, rounded=True, glyph_scale=0.66)
print("done")
