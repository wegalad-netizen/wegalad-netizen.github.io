#!/usr/bin/env python3
"""Generate VOX Owner / Admin launcher icons (adaptive foreground + legacy PNGs)."""
import argparse
import os
from PIL import Image, ImageDraw, ImageFont

FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
BG = (12, 14, 18, 255)  # #0c0e12 matches Studio background
WHITE = (255, 255, 255, 255)

DENSITIES = {
    "mdpi": (48, 108),
    "hdpi": (72, 162),
    "xhdpi": (96, 216),
    "xxhdpi": (144, 324),
    "xxxhdpi": (192, 432),
}


def hex_rgb(value):
    v = value.strip().lstrip("#")
    return tuple(int(v[i:i + 2], 16) for i in (0, 2, 4))


def tracked_text(draw, cx, cy, text, font, fill, tracking):
    widths = [draw.textlength(ch, font=font) for ch in text]
    total = sum(widths) + tracking * (len(text) - 1)
    x = cx - total / 2.0
    for ch, w in zip(text, widths):
        draw.text((x, cy), ch, font=font, fill=fill, anchor="lm")
        x += w + tracking


def draw_art(size, accent, label, logo):
    """Draw foreground art on a transparent RGBA canvas of `size` px (108dp scale)."""
    s = size / 108.0
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    # VOX wordmark (white, cropped transparent padding) — centred in the safe zone
    lw = max(1, int(round(54 * s)))
    lh = max(1, int(round(lw * logo.height / logo.width)))
    mark = logo.resize((lw, lh), Image.LANCZOS)
    mx = (size - lw) // 2
    my = int(round(46 * s - lh / 2.0))
    canvas.alpha_composite(mark, (mx, my))

    # Role accent rule
    bar_w, bar_h = int(round(18 * s)), max(2, int(round(2.3 * s)))
    bx = (size - bar_w) // 2
    by = int(round(63 * s))
    draw.rounded_rectangle([bx, by, bx + bar_w, by + bar_h], radius=bar_h // 2, fill=accent + (255,))

    # Role caption
    font_size = max(8, int(round(8.6 * s)))
    font = ImageFont.truetype(FONT_BOLD, font_size)
    tracked_text(draw, size / 2.0, 75.5 * s, label, font, accent + (255,), tracking=max(1.0, 1.15 * s))
    return canvas


def legacy_icon(size, accent, label, logo):
    """Full launcher PNG with rounded dark tile + role border."""
    ss = 4
    big = size * ss
    canvas = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    radius = int(big * 0.235)
    draw.rounded_rectangle([0, 0, big - 1, big - 1], radius=radius, fill=BG)
    inset = int(big * 0.022)
    stroke = max(2, int(big * 0.014))
    draw.rounded_rectangle(
        [inset, inset, big - 1 - inset, big - 1 - inset],
        radius=max(1, radius - inset),
        outline=accent + (150,),
        width=stroke,
    )
    art = draw_art(big, accent, label, logo)
    canvas.alpha_composite(art)
    return canvas.resize((size, size), Image.LANCZOS)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--res", required=True, help="staged res/ directory")
    ap.add_argument("--accent", required=True, help="hex accent color")
    ap.add_argument("--label", required=True, help="OWNER or ADMIN")
    ap.add_argument("--logo", required=True, help="VOX logo png")
    ap.add_argument("--preview", default="", help="optional preview output path")
    args = ap.parse_args()

    accent = hex_rgb(args.accent)
    label = args.label.strip().upper()
    raw = Image.open(args.logo).convert("RGBA")
    bbox = raw.split()[3].getbbox()
    logo = raw.crop(bbox) if bbox else raw
    # Ensure the wordmark is white
    white = Image.new("RGBA", logo.size, WHITE)
    alpha = logo.split()[3]
    logo = Image.merge("RGBA", (white.split()[0], white.split()[1], white.split()[2], alpha))

    for density, (legacy_px, fg_px) in DENSITIES.items():
        mipmap_dir = os.path.join(args.res, "mipmap-" + density)
        drawable_dir = os.path.join(args.res, "drawable-" + density)
        os.makedirs(mipmap_dir, exist_ok=True)
        os.makedirs(drawable_dir, exist_ok=True)
        legacy = legacy_icon(legacy_px, accent, label, logo)
        legacy.save(os.path.join(mipmap_dir, "ic_launcher.png"), "PNG", optimize=True)
        legacy.save(os.path.join(mipmap_dir, "ic_launcher_round.png"), "PNG", optimize=True)
        fg = draw_art(fg_px, accent, label, logo)
        fg.save(os.path.join(drawable_dir, "ic_launcher_foreground.png"), "PNG", optimize=True)

    if args.preview:
        os.makedirs(os.path.dirname(os.path.abspath(args.preview)), exist_ok=True)
        preview = Image.new("RGBA", (640, 320), (30, 33, 40, 255))
        preview.alpha_composite(legacy_icon(256, accent, label, logo), (24, 32))
        # circle-masked adaptive preview
        fg = draw_art(432, accent, label, logo)
        bg = Image.new("RGBA", (432, 432), BG)
        bg.alpha_composite(fg)
        bg = bg.resize((288, 288), Image.LANCZOS)
        mask = Image.new("L", (288, 288), 0)
        ImageDraw.Draw(mask).ellipse([0, 0, 287, 287], fill=255)
        preview.paste(bg, (330, 16), mask)
        preview.save(args.preview, "PNG")
        print("preview ->", args.preview)


if __name__ == "__main__":
    main()
