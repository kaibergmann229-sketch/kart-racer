# Erzeugt docs/kart/trackdata.js. Vorher die GeoJSON-Dateien von github.com/bacinger/f1-circuits nach /tmp/geo laden.
import json, math, os, io, urllib.request
from PIL import Image
U = 6.5       # Welt-Einheiten pro Meter
Z = 13
TD = '/tmp/geo/tiles'
tiles = {}
def tile(tx, ty):
    k = (tx, ty)
    if k not in tiles:
        p = f'{TD}/{Z}_{tx}_{ty}.png'
        if not os.path.exists(p):
            url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{tx}/{ty}.png'
            open(p, 'wb').write(urllib.request.urlopen(url, timeout=30).read())
        im = Image.open(p).convert('RGB')
        tiles[k] = im.load()
    return tiles[k]
def merc(lon, lat):
    n = 2 ** Z
    x = (lon + 180) / 360 * n * 256
    r = math.radians(lat)
    y = (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n * 256
    return x, y
def px(X, Y):
    tx, ty = int(X // 256), int(Y // 256)
    r, g, b = tile(tx, ty)[int(X % 256), int(Y % 256)]
    return r * 256 + g + b / 256 - 32768
def elev(lon, lat):
    X, Y = merc(lon, lat)
    X -= 0.5; Y -= 0.5
    ix, iy = math.floor(X), math.floor(Y)
    fx, fy = X - ix, Y - iy
    a, b, c, d = px(ix, iy), px(ix + 1, iy), px(ix, iy + 1), px(ix + 1, iy + 1)
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy

def smooth_ring(vals, rad, it=1):
    n = len(vals)
    for _ in range(it):
        pre = [0]
        for v in vals + vals[:2 * rad + 1]: pre.append(pre[-1] + v)
        out = []
        for i in range(n):
            # Fenster i-rad .. i+rad (ringfoermig)
            s = 0
            for o in range(-rad, rad + 1): s += vals[(i + o) % n]
            out.append(s / (2 * rad + 1))
        vals = out
    return vals

out = {}
for tid, f in [('monza', 'it-1922'), ('spa', 'be-1925'), ('silverstone', 'gb-1948')]:
    d = json.load(open(f'/tmp/geo/{f}.geojson'))
    co = d['features'][0]['geometry']['coordinates']
    if co[0] == co[-1]: co = co[:-1]
    lon0 = sum(c[0] for c in co) / len(co); lat0 = sum(c[1] for c in co) / len(co)
    kx = math.cos(math.radians(lat0)) * 111320; ky = 110574
    toM = lambda lon, lat: ((lon - lon0) * kx, -(lat - lat0) * ky)
    toLL = lambda x, y: (x / kx + lon0, -y / ky + lat0)
    P = [toM(*c) for c in co]
    # Umlaufsinn (y nach unten): Flaeche
    area = sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P))) / 2
    # verdichten auf 2 m
    dense = []
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        L = math.hypot(b[0] - a[0], b[1] - a[1]); k = max(1, int(L / 2))
        for j in range(k): dense.append((a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k))
    xs = smooth_ring([p[0] for p in dense], 4, 2); ys = smooth_ring([p[1] for p in dense], 4, 2)
    zs = [elev(*toLL(x, y)) for x, y in zip(xs, ys)]
    zs = smooth_ring(zs, 12, 3)   # ca. +-25 m
    base = min(zs)
    length = sum(math.hypot(xs[(i + 1) % len(xs)] - xs[i], ys[(i + 1) % len(ys)] - ys[i]) for i in range(len(xs)))
    step = 10  # alle ca. 20 m ein Kontrollpunkt
    pts = [[round(xs[i] * U), round(ys[i] * U), round((zs[i] - base) * U)] for i in range(0, len(xs), step)]
    # Hoehenraster (Meter-Raster 20 m), Rand 450 m
    minx, maxx, miny, maxy = min(xs) - 450, max(xs) + 450, min(ys) - 450, max(ys) + 450
    cell = 20
    gw = int((maxx - minx) / cell) + 2; gh = int((maxy - miny) / cell) + 2
    hs = []
    for gy in range(gh):
        for gx in range(gw):
            hs.append(round((elev(*toLL(minx + gx * cell, miny + gy * cell)) - base) * U))
    out[tid] = {'points': pts, 'dem': {'x0': round(minx * U), 'y0': round(miny * U), 'cell': cell * U, 'gw': gw, 'gh': gh, 'h': hs}}
    print(tid, 'len m', round(length), 'area', round(area), 'pts', len(pts), 'z range m', round(max(zs) - base, 1), 'dem', gw, gh,
          'start dir', round(math.degrees(math.atan2(-(ys[20]-ys[0]), xs[20]-xs[0]))))
js = '// Echte Streckenverlaeufe (OpenStreetMap-basiert, github.com/bacinger/f1-circuits, MIT) und Hoehen\n// (Terrain Tiles, AWS Open Data / SRTM u.a.). Einheiten: 6.5 pro Meter. Erzeugt per Skript.\nwindow.KART_TRACKDATA = ' + json.dumps(out, separators=(',', ':')) + ';\n'
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'docs', 'kart', 'trackdata.js'), 'w').write(js)
print('bytes', len(js))
