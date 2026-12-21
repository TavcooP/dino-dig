"""Generates the game's tileable ground textures and alpha-cut plant textures (all original, procedural).
Usage: python3 tools/make-textures.py   (writes into assets/textures/)
"""
import math, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'textures')
os.makedirs(OUT, exist_ok=True)
rs = np.random.RandomState(20261220)
random.seed(1220)

def spectral(n, beta=2.0, seed=0, lo=1.0):
    """Periodic fractal noise via FFT (tiles seamlessly). Returns [0,1]."""
    r = np.random.RandomState(seed)
    fx = np.fft.fftfreq(n)[:, None]
    fy = np.fft.fftfreq(n)[None, :]
    f = np.sqrt(fx * fx + fy * fy) * n
    f[0, 0] = 1
    amp = 1.0 / np.power(np.maximum(f, lo), beta / 2.0)
    amp[0, 0] = 0
    phase = r.uniform(0, 2 * np.pi, (n, n))
    spec = amp * np.exp(1j * phase)
    img = np.real(np.fft.ifft2(spec))
    img = (img - img.min()) / (img.max() - img.min())
    return img

def band(n, lowf, highf, seed):
    """Periodic noise limited to a frequency band (in cycles per tile)."""
    r = np.random.RandomState(seed)
    fx = np.fft.fftfreq(n)[:, None] * n
    fy = np.fft.fftfreq(n)[None, :] * n
    f = np.sqrt(fx * fx + fy * fy)
    mask = ((f >= lowf) & (f <= highf)).astype(float) / np.maximum(f, 1)
    spec = mask * np.exp(1j * r.uniform(0, 2 * np.pi, (n, n)))
    img = np.real(np.fft.ifft2(spec))
    return (img - img.min()) / (img.max() - img.min())

def lerp(a, b, t):
    return a + (b - a) * t

def to_img(rgb):
    return Image.fromarray(np.clip(rgb * 255, 0, 255).astype(np.uint8))

def normal_from_height(h, strength=4.0):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    nz = np.ones_like(h)
    l = np.sqrt(dx * dx + dy * dy + nz * nz)
    # OpenGL-style normal map (Y up), what three.js expects.
    return np.stack([(-dx / l) * 0.5 + 0.5, (dy / l) * 0.5 + 0.5, (nz / l) * 0.5 + 0.5], -1)

def wrap_draw(draw_fn, size, x, y, margin):
    for ox in (-size, 0, size):
        for oy in (-size, 0, size):
            if -margin < x + ox < size + margin and -margin < y + oy < size + margin:
                draw_fn(x + ox, y + oy)

def save_jpg(img, name, q=88):
    img.save(os.path.join(OUT, name), quality=q, optimize=True, progressive=True)
    print('wrote', name, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB')

def save_png(img, name):
    img.save(os.path.join(OUT, name), optimize=True)
    print('wrote', name, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB')

N = 1024

# ---------- Grass (meadow ground seen from above) ----------
def grass():
    S = N * 2
    low = spectral(N, 2.6, 1)
    mid = band(N, 8, 40, 2)
    base = np.stack([lerp(0.20, 0.30, low), lerp(0.30, 0.38, low), lerp(0.09, 0.12, low)], -1)
    base *= (0.85 + 0.3 * mid)[..., None]
    img = to_img(base).resize((S, S), Image.BILINEAR)
    d = ImageDraw.Draw(img)
    for i in range(52000):
        x, y = random.uniform(0, S), random.uniform(0, S)
        L = random.uniform(10, 34)
        a = random.uniform(0, math.tau)
        t = random.random()
        if t < 0.55: col = (random.randint(55, 85), random.randint(85, 120), random.randint(25, 40))
        elif t < 0.85: col = (random.randint(95, 130), random.randint(110, 140), random.randint(35, 55))
        else: col = (random.randint(120, 150), random.randint(105, 125), random.randint(50, 70))
        w = random.choice([2, 2, 3])
        def f(px, py, L=L, a=a, col=col, w=w):
            d.line([(px, py), (px + math.cos(a) * L, py + math.sin(a) * L)], fill=col, width=w)
        wrap_draw(f, S, x, y, 40)
    img = img.resize((N, N), Image.LANCZOS)
    arr = np.asarray(img).astype(np.float32) / 255
    shade = 0.82 + 0.36 * band(N, 30, 120, 3)
    arr = arr * shade[..., None]
    save_jpg(to_img(arr), 'grass.jpg')
    return arr

# ---------- Dirt / trail ----------
def dirt():
    S = N * 2
    low = spectral(N, 2.4, 11)
    mid = band(N, 12, 60, 12)
    base = np.stack([lerp(0.33, 0.45, low), lerp(0.25, 0.34, low), lerp(0.16, 0.22, low)], -1)
    base *= (0.8 + 0.4 * mid)[..., None]
    img = to_img(base).resize((S, S), Image.BILINEAR)
    d = ImageDraw.Draw(img)
    for i in range(5200):
        x, y = random.uniform(0, S), random.uniform(0, S)
        r = random.uniform(3, 14) if random.random() < 0.9 else random.uniform(14, 28)
        g = random.randint(95, 165)
        col = (g, int(g * 0.9), int(g * 0.78))
        sh = (int(g * 0.45), int(g * 0.38), int(g * 0.3))
        def f(px, py, r=r, col=col, sh=sh):
            d.ellipse([px - r + 2, py - r * 0.75 + 3, px + r + 2, py + r * 0.75 + 3], fill=sh)
            d.ellipse([px - r, py - r * 0.75, px + r, py + r * 0.75], fill=col)
            d.ellipse([px - r * 0.5, py - r * 0.55, px + r * 0.2, py - r * 0.05], fill=tuple(min(255, c + 25) for c in col))
        wrap_draw(f, S, x, y, 40)
    img = img.filter(ImageFilter.GaussianBlur(0.8)).resize((N, N), Image.LANCZOS)
    arr = np.asarray(img).astype(np.float32) / 255
    save_jpg(to_img(arr), 'dirt.jpg')
    return arr

# ---------- Rock (layered sandstone / basalt cliff) ----------
def rock():
    y = np.linspace(0, 1, N, endpoint=False)[:, None]
    warp = band(N, 2, 10, 21) * 2 - 1
    strata = np.sin((y * 14 + warp * 0.6) * math.tau) * 0.5 + 0.5
    fine = band(N, 20, 200, 22)
    low = spectral(N, 2.2, 23)
    cracks = band(N, 6, 30, 24)
    cr = np.clip(1 - np.abs(cracks - 0.5) * 40, 0, 1) * (band(N, 1, 6, 26) > 0.55)
    v = 0.5 * strata + 0.3 * low + 0.2 * fine
    rgb = np.stack([lerp(0.32, 0.58, v), lerp(0.28, 0.5, v), lerp(0.24, 0.42, v)], -1)
    rgb *= (1 - 0.55 * cr)[..., None]
    lichen = np.clip((band(N, 10, 40, 25) - 0.68) * 5, 0, 1)
    rgb = lerp(rgb, np.array([0.42, 0.45, 0.25]), lichen[..., None] * 0.55)
    save_jpg(to_img(rgb), 'rock.jpg')
    return v, cr

# ---------- Jungle floor (leaf litter) ----------
def litter():
    S = N * 2
    low = spectral(N, 2.3, 31)
    base = np.stack([lerp(0.13, 0.2, low), lerp(0.11, 0.16, low), lerp(0.06, 0.09, low)], -1)
    img = to_img(base).resize((S, S), Image.BILINEAR)
    d = ImageDraw.Draw(img)
    palette = [(120, 70, 30), (150, 95, 40), (95, 60, 28), (70, 85, 35), (170, 120, 55), (60, 48, 26), (85, 100, 40)]
    for i in range(9000):
        x, y = random.uniform(0, S), random.uniform(0, S)
        L = random.uniform(16, 46); W = L * random.uniform(0.3, 0.5); a = random.uniform(0, math.tau)
        col = random.choice(palette)
        k = random.uniform(0.7, 1.15)
        col = tuple(int(min(255, c * k)) for c in col)
        def f(px, py, L=L, W=W, a=a, col=col):
            pts = []
            for j in range(12):
                t = j / 11
                w = math.sin(t * math.pi) * W * 0.5
                pts.append((t * L - L / 2, w))
            for j in range(11, -1, -1):
                t = j / 11
                w = math.sin(t * math.pi) * W * 0.5
                pts.append((t * L - L / 2, -w))
            ca, sa = math.cos(a), math.sin(a)
            poly = [(px + u * ca - v * sa, py + u * sa + v * ca) for u, v in pts]
            shadow = [(p[0] + 3, p[1] + 3) for p in poly]
            d.polygon(shadow, fill=(25, 18, 10))
            d.polygon(poly, fill=col)
            d.line([(px - L / 2 * ca, py - L / 2 * sa), (px + L / 2 * ca, py + L / 2 * sa)], fill=tuple(int(c * 0.7) for c in col), width=2)
        wrap_draw(f, S, x, y, 60)
    for i in range(500):
        x, y = random.uniform(0, S), random.uniform(0, S)
        L = random.uniform(30, 90); a = random.uniform(0, math.tau)
        def f(px, py, L=L, a=a):
            d.line([(px, py), (px + math.cos(a) * L, py + math.sin(a) * L)], fill=(60, 42, 25), width=random.choice([3, 4, 5]))
        wrap_draw(f, S, x, y, 100)
    img = img.resize((N, N), Image.LANCZOS)
    arr = np.asarray(img).astype(np.float32) / 255
    save_jpg(to_img(arr), 'litter.jpg')
    return arr

g = grass(); dt = dirt(); rv, rc = rock(); lt = litter()

# Shared ground normal map: mixes pebbly, fibrous and cracked detail.
h = 0.5 * band(N, 30, 160, 41) + 0.3 * band(N, 80, 400, 42) + 0.2 * spectral(N, 2.0, 43)
nm = normal_from_height(h, 6.0)
save_jpg(to_img(nm).resize((512, 512), Image.LANCZOS), 'ground_n.jpg', 85)
rn = normal_from_height(rv * 0.7 + 0.3 * band(N, 40, 300, 44) - rc * 0.4, 9.0)
save_jpg(to_img(rn).resize((512, 512), Image.LANCZOS), 'rock_n.jpg', 85)

# ---------- Bark (tileable, vertical fibres) ----------
def bark():
    W, H = 512, 1024
    x = np.linspace(0, 1, W, endpoint=False)[None, :]
    yy = np.linspace(0, 1, H, endpoint=False)[:, None]
    n1 = np.asarray(Image.fromarray((band(1024, 4, 30, 51) * 255).astype(np.uint8)).resize((W, H))).astype(np.float32) / 255
    fib = np.sin((x * 22 + n1 * 1.8) * math.tau) * 0.5 + 0.5
    fib = fib ** 1.6
    n2 = np.asarray(Image.fromarray((band(1024, 10, 120, 52) * 255).astype(np.uint8)).resize((W, H))).astype(np.float32) / 255
    v = 0.6 * fib + 0.4 * n2
    rgb = np.stack([lerp(0.16, 0.42, v), lerp(0.12, 0.33, v), lerp(0.09, 0.24, v)], -1)
    save_jpg(to_img(rgb), 'bark.jpg')
    save_jpg(to_img(normal_from_height(v, 5.0)), 'bark_n.jpg', 92)
bark()

# ---------- Plant cards with alpha ----------
def leaf_poly(cx, cy, L, W, a, curve=0.0, n=16):
    pts = []
    for j in range(n + 1):
        t = j / n
        w = math.sin(t * math.pi) ** 0.8 * W * 0.5
        pts.append((t * L, w, t))
    out = []
    for u, w, t in pts + [(u, -w, t) for u, w, t in reversed(pts)]:
        v = w + curve * (t * t) * L
        ca, sa = math.cos(a), math.sin(a)
        out.append((cx + u * ca - v * sa, cy + u * sa + v * ca))
    return out

def fern():
    W, H = 512, 1024
    img = Image.new('RGBA', (W * 2, H * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx = W
    # rachis from bottom (base) to top (tip)
    for i in range(34):
        t = i / 34
        y = (H * 2 - 30) - t * (H * 2 - 80)
        L = (math.sin(min(1, t * 1.15) * math.pi) ** 0.7) * W * 0.95 * (1 - t * 0.35) + 10
        for s in (-1, 1):
            a = math.radians(-90 + s * (62 - t * 25))
            g = random.randint(0, 25)
            col = (60 + g, 120 + g, 40 + g // 2, 255)
            pinna = leaf_poly(cx, y, L, min(46, L * 0.16), a, curve=s * 0.05)
            d.polygon(pinna, fill=col)
    d.line([(cx, H * 2 - 10), (cx, 60)], fill=(70, 95, 35, 255), width=10)
    img = img.resize((W, H), Image.LANCZOS)
    save_png(img, 'fern.png')

def palm():
    W, H = 512, 1024
    img = Image.new('RGBA', (W * 2, H * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx = W
    for i in range(42):
        t = i / 42
        y = (H * 2 - 40) - t * (H * 2 - 100)
        L = W * 0.95 * (math.sin(min(1, t * 1.05 + 0.08) * math.pi) ** 0.5) * (1 - 0.25 * t) + 20
        for s in (-1, 1):
            a = math.radians(-90 + s * (40 + 15 * (1 - t)))
            g = random.randint(0, 30)
            col = (70 + g, 125 + g, 45 + g // 3, 255)
            d.polygon(leaf_poly(cx, y, L, 20, a, curve=s * 0.12, n=10), fill=col)
    d.line([(cx, H * 2 - 10), (cx, 80)], fill=(120, 120, 60, 255), width=14)
    img = img.resize((W, H), Image.LANCZOS)
    save_png(img, 'palm.png')

def broadleaf():
    S = 512
    img = Image.new('RGBA', (S * 2, S * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    poly = leaf_poly(60, S, S * 2 - 120, S * 1.15, 0, n=40)
    d.polygon(poly, fill=(55, 120, 45, 255))
    # light midrib and veins
    d.line([(60, S), (S * 2 - 60, S)], fill=(140, 180, 90, 255), width=12)
    for k in range(1, 12):
        x0 = 60 + k * (S * 2 - 120) / 12
        for s in (-1, 1):
            d.line([(x0, S), (x0 + 110, S + s * 220 * math.sin(k / 12 * math.pi))], fill=(85, 145, 60, 255), width=6)
    arr = np.asarray(img).astype(np.float32)
    n = np.asarray(Image.fromarray((band(1024, 6, 40, 61) * 255).astype(np.uint8))).astype(np.float32) / 255
    arr[..., :3] *= (0.85 + 0.3 * n)[..., None]
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).resize((S, S), Image.LANCZOS)
    save_png(img, 'broadleaf.png')

def canopy():
    S = 512
    img = Image.new('RGBA', (S * 2, S * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i in range(900):
        ang = random.uniform(0, math.tau)
        r = (random.random() ** 0.6) * S * 0.92
        x, y = S + math.cos(ang) * r, S + math.sin(ang) * r
        L = random.uniform(40, 80)
        g = random.randint(-15, 25)
        col = (45 + g, 95 + g, 35 + g // 2, 255)
        d.polygon(leaf_poly(x, y, L, L * 0.45, random.uniform(0, math.tau)), fill=col)
    img = img.resize((S, S), Image.LANCZOS)
    save_png(img, 'canopy.png')

fern(); palm(); broadleaf(); canopy()
print('done')

# ---------- Water normal map (smooth periodic waves) ----------
def water():
    n = 512
    h = 0.6 * band(n, 3, 9, 71) + 0.3 * band(n, 9, 24, 72) + 0.1 * band(n, 24, 60, 73)
    save_jpg(to_img(normal_from_height(h, 3.0)), 'water_n.jpg', 90)
water()
