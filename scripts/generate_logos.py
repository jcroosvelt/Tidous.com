"""Génère les déclinaisons du logo officiel (assets/brand) pour l'application."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
app = root / 'apps/tidous_flutter'
PINK = (245, 8, 122)

def light(img):
    """Fond sombre : le bleu nuit devient blanc, le rose et les formes sont inchangés."""
    out = img.convert('RGBA')
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            t = min(max((r - 11) / (PINK[0] - 11), 0), 1)  # 0 = bleu, 1 = rose
            px[x, y] = tuple(round(255 + (p - 255) * t) for p in PINK) + (a,)
    return out

def trim(img, width):
    img = img.crop(img.getchannel('A').getbbox())
    return img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)

vertical = Image.open(root / 'assets/brand/tidous-vertical.png').convert('RGBA')
horizontal = Image.open(root / 'assets/brand/tidous-horizontal.png').convert('RGBA')
# La silhouette et son anneau s'arrêtent à 66 % de la hauteur, le nom commence à 71 %.
CUT = int(vertical.height * 0.69)
emblem = vertical.crop((0, 0, vertical.width, CUT))
emblem = emblem.crop(emblem.getchannel('A').getbbox())

assets = app / 'assets/images'
light(trim(horizontal, 720)).save(assets / 'logo-horizontal-clair.webp', lossless=True, method=6, exact=True)
light(trim(vertical, 640)).save(assets / 'logo-vertical-clair.webp', lossless=True, method=6, exact=True)

# Silhouette seule (elle tourne pendant les chargements) et nom seul, pour l'écran d'ouverture.
light(trim(emblem, 240)).save(assets / 'silhouette.webp', lossless=True, method=6, exact=True)
name = vertical.crop((0, CUT, vertical.width, vertical.height))
light(trim(name, 560)).save(assets / 'nom-clair.webp', lossless=True, method=6, exact=True)

def icon(size, fill=0.8):
    canvas = Image.new('RGBA', (size, size), (255, 255, 255, 255))
    k = size * fill / max(emblem.size)
    e = emblem.resize((round(emblem.width * k), round(emblem.height * k)), Image.LANCZOS)
    canvas.alpha_composite(e, ((size - e.width) // 2, (size - e.height) // 2))
    return canvas.convert('RGB')

for name, size in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
    icon(size, 0.86).save(app / f'android/app/src/main/res/mipmap-{name}/ic_launcher.png', optimize=True)
icon(48, 0.95).save(app / 'web/favicon.png')
for size in (192, 512):
    icon(size).save(app / f'web/icons/Icon-{size}.png', optimize=True)
    icon(size, 0.62).save(app / f'web/icons/Icon-maskable-{size}.png', optimize=True)
# L'icône d'origine, telle qu'elle est proposée dans le choix des icônes.
icon(192, 0.86).save(app / 'assets/icons/tidous.png', optimize=True)
