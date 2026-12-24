"""Draws every WORFIX app icon from the vector logo (web/public/worfix-logo.svg): crisp flat mark, no glow.
Android adaptive layers (all five picker variants + monochrome), legacy PNGs, iOS 1024, PWA icons.
Needs: rsvg-convert, Pillow. Run from mobile/: python3 scripts/gen-app-icons.py"""
import io, re, pathlib, subprocess
from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parents[1]
WEB = ROOT.parent / "web/public"
RES = ROOT / "android/app/src/main/res"
PATHS = re.findall(r'<path[^>]*d="([^"]*)"', (WEB / "worfix-logo.svg").read_text())
VB = (704, 366)  # viewBox of the mark

# name: (background top-right, background bottom-left, mark body, mark leaf)
VARIANTS = {
    "":      ("#1F5C45", "#1F5C45", "#FFFFFF", "#A9D3B5"),
    "night": ("#13231C", "#13231C", "#FFFFFF", "#8CC7A2"),
    "light": ("#FFFFFF", "#FFFFFF", "#13231C", "#1F5C45"),
    "sun":   ("#E0B13C", "#E0B13C", "#13231C", "#1F5C45"),
    "sky":   ("#2F6A8F", "#2F6A8F", "#FFFFFF", "#BCD9EA"),
}
hexrgb = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

def mark(width, body, leaf):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="416 347 704 366">'
           f'<path fill-rule="evenodd" fill="{body}" d="{PATHS[0]}"/><path fill-rule="evenodd" fill="{leaf}" d="{PATHS[1]}"/></svg>')
    png = subprocess.run(["rsvg-convert", "-w", str(width)], input=svg.encode(), capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(png)).convert("RGBA")

def gradient(size, tr, bl):
    """Diagonal from the bottom-left colour to the top-right colour."""
    a, b = hexrgb(bl), hexrgb(tr)
    g = Image.linear_gradient("L").resize((size, size)).rotate(-45, resample=Image.BICUBIC, expand=False)
    # rotate the vertical ramp to a diagonal, then stretch levels so both corners reach the full colours
    g = g.point(lambda v: max(0, min(255, int((v - 64) * 255 / 127))))
    return Image.composite(Image.new("RGB", (size, size), a), Image.new("RGB", (size, size), b), g).convert("RGBA")

def place(canvas, m):
    canvas.alpha_composite(m, ((canvas.width - m.width) // 2, (canvas.height - m.height) // 2))
    return canvas

def full(size, v, frac, shape=None):
    tr, bl, body, leaf = VARIANTS[v]
    img = place(gradient(size, tr, bl), mark(round(size * frac), body, leaf))
    if shape:
        mask = Image.new("L", (size * 4, size * 4), 0)
        d = ImageDraw.Draw(mask)
        if shape == "round": d.ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
        else: d.rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), radius=int(size * 4 * 0.2), fill=255)
        img.putalpha(mask.resize((size, size), Image.LANCZOS))
    return img

def save(img, path):
    path.parent.mkdir(parents=True, exist_ok=True); img.save(path, optimize=False)

ADAPTIVE = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
LEGACY = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
for v in VARIANTS:
    s = f"_{v}" if v else ""
    for d, px in ADAPTIVE.items():
        out = RES / f"mipmap-{d}"
        save(gradient(px, *VARIANTS[v][:2]).convert("RGB"), out / f"ic_launcher{s}_background.png")
        fg = Image.new("RGBA", (px, px), (0, 0, 0, 0))
        save(place(fg, mark(round(px * 0.54), VARIANTS[v][2], VARIANTS[v][3])), out / f"ic_launcher{s}_foreground.png")
        if not v:
            mono = Image.new("RGBA", (px, px), (0, 0, 0, 0))
            save(place(mono, mark(round(px * 0.54), "#FFFFFF", "#FFFFFF")), out / "ic_launcher_monochrome.png")
    for d, px in LEGACY.items():
        out = RES / f"mipmap-{d}"
        save(full(px, v, 0.62, "square"), out / f"ic_launcher{s}.png")
        save(full(px, v, 0.58, "round"), out / f"ic_launcher{s}_round.png")
    # adaptive icons: full-bleed background, foreground inside the safe zone, no inset on the background
    mono = '\n    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />' if not v else ""
    xml = f'''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher{s}_background" />
    <foreground android:drawable="@mipmap/ic_launcher{s}_foreground" />{mono}
</adaptive-icon>
'''
    for suffix in ("", "_round"):
        (RES / "mipmap-anydpi-v26" / f"ic_launcher{s}{suffix}.xml").write_text(xml)

# iOS / store / capacitor-assets sources: full-bleed 1024 (the OS rounds it)
big = full(1024, "", 0.60)
save(big.convert("RGB"), ROOT / "assets/icon-only.png")
save(gradient(1024, *VARIANTS[""][:2]).convert("RGB"), ROOT / "assets/icon-background.png")
save(place(Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)), mark(round(1024 * 0.54), "#FFFFFF", "#FFFFFF")), ROOT / "assets/icon-foreground.png")
for ap in (ROOT / "ios/App/App/Assets.xcassets/AppIcon.appiconset").glob("*.png"):
    save(big.convert("RGB"), ap)
# PWA / web icons
save(full(512, "", 0.60, "square").convert("RGBA"), WEB / "icons/icon-512.png")
save(full(192, "", 0.60, "square"), WEB / "icons/icon-192.png")
save(full(512, "", 0.46), WEB / "icons/icon-maskable-512.png")
save(full(180, "", 0.62).convert("RGB"), WEB / "icons/apple-touch-icon.png")
for v in VARIANTS:
    save(full(256, v, 0.60, "square"), WEB / "icons/variants" / f"{v or 'default'}.png")
print("icons written")

# launch screens: the mark on the app's own ground, day and night
def splash(path):
    w, h = Image.open(path).size
    dark = "night" in str(path) or "dark" in str(path)
    img = Image.new("RGBA", (w, h), hexrgb("#0F1814" if dark else "#ECEFEC") + (255,))
    big_square = w == h
    m = mark(round(min(w, h) * (0.2 if big_square else 0.36)), *(("#FFFFFF", "#A9D3B5") if dark else ("#13231C", "#1F5C45")))
    save(place(img, m).convert("RGB"), path)
for f in [*RES.glob("drawable*/splash.png"), *(ROOT / "assets").glob("splash*.png"), *(ROOT / "ios/App/App/Assets.xcassets/Splash.imageset").glob("*.png")]:
    splash(f)
print("launch screens written")
