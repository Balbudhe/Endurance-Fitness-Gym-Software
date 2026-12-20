from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "scripts" / "brand-source" / "endurance-source.jpg"
PUBLIC = ROOT / "public"
BRAND = PUBLIC / "brand"
ICONS = PUBLIC / "icons"
ASSETS = ROOT / "src" / "assets"

BRAND.mkdir(parents=True, exist_ok=True)
ICONS.mkdir(parents=True, exist_ok=True)
ASSETS.mkdir(parents=True, exist_ok=True)

im = Image.open(SRC).convert("RGB")
w, h = im.size
px = im.load()


def is_ink(x, y, threshold=40):
    r, g, b = px[x, y]
    return r + g + b > threshold


minx, miny, maxx, maxy = w, h, 0, 0
for y in range(h):
    for x in range(w):
        if is_ink(x, y):
            minx = min(minx, x)
            miny = min(miny, y)
            maxx = max(maxx, x)
            maxy = max(maxy, y)

# The wordmark sits in a dense gold band below the circular emblem.
wordmark_top = None
for y in range(miny, maxy + 1):
    gold = 0
    for x in range(w):
        r, g, b = px[x, y]
        if r > 140 and g > 90 and b < 120 and r > b + 40:
            gold += 1
    if gold > 180 and y > miny + int((maxy - miny) * 0.55):
        wordmark_top = y
        break

if wordmark_top is None:
    wordmark_top = miny + int((maxy - miny) * 0.78)

pad = 16
full = im.crop(
    (
        max(0, minx - pad),
        max(0, miny - pad),
        min(w, maxx + pad + 1),
        min(h, maxy + pad + 1),
    )
)
full.save(BRAND / "endurance-logo.jpg", quality=93)
full.save(ASSETS / "endurance-logo.jpg", quality=93)

emblem_bottom = max(miny + 1, wordmark_top - 4)
emblem = im.crop((minx, miny, maxx + 1, emblem_bottom))


def fit_on_square(source, size, pad_ratio=0.08, background=(0, 0, 0)):
    canvas = Image.new("RGB", (size, size), background)
    inner = max(1, int(size * (1 - (pad_ratio * 2))))
    fitted = source.copy()
    fitted.thumbnail((inner, inner), Image.Resampling.LANCZOS)
    canvas.paste(fitted, ((size - fitted.width) // 2, (size - fitted.height) // 2))
    return canvas


mark = fit_on_square(emblem, 768, pad_ratio=0.06)
mark.save(BRAND / "endurance-mark.jpg", quality=93)
mark.save(ASSETS / "endurance-mark.jpg", quality=93)

# Keep the full barbell on app icons so the plates are never clipped.
icon_master = fit_on_square(emblem, 1024, pad_ratio=0.08)


def save_icon(size, path):
    icon_master.resize((size, size), Image.Resampling.LANCZOS).save(path)


save_icon(64, PUBLIC / "favicon.png")
save_icon(180, ICONS / "apple-touch-icon.png")
save_icon(192, ICONS / "pwa-192x192.png")
save_icon(512, ICONS / "pwa-512x512.png")

print("full", full.size)
print("emblem", emblem.size, "wordmark_top", wordmark_top)
print("bbox", minx, miny, maxx, maxy)
