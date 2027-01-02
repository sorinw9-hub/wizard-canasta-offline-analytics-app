"""Eckzeichen der Wizard-Karten: W, Narrenkappe, Ziffern und die Zeichen der vier Farben.

Gezeichnet wie mit einer Breitfeder: Ein schräg gehaltener Strich wird einem Skelett entlang gezogen, die Flächen werden vereinigt.
Ergebnis ist `src/ui/components/wizsigns.ts` mit [Breite, Pfad] je Zeichen bei Höhe 100.

Aufruf: python3 tools/wizard-karten/zeichen.py (braucht das Paket shapely)
"""

import math
import pathlib
import re

from shapely.geometry import Polygon, Point, LineString, MultiPolygon
from shapely.ops import unary_union
from shapely.affinity import translate, scale, rotate


def bez(p0, p1, p2, p3, n=22):
    return [
        tuple((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t**3 * d for a, b, c, d in zip(p0, p1, p2, p3))
        for t in (i / n for i in range(n + 1))
    ]


def path(start, *segs):
    """Kette aus Kurven (3 Punkte) und Geraden (1 Punkt)"""
    pts = [start]
    for s in segs:
        pts += (
            bez(pts[-1], *s)[1:]
            if len(s) == 3
            else [(pts[-1][0] + (s[0][0] - pts[-1][0]) * i / 6, pts[-1][1] + (s[0][1] - pts[-1][1]) * i / 6) for i in range(1, 7)]
        )
    return pts


def nib(pts, w=17, ang=32, rnd=1.1, taper=None):
    """Feder: Breite w, Winkel ang; taper(t) macht den Strich an den Enden schmaler"""
    c, s = math.cos(math.radians(ang)), -math.sin(math.radians(ang))
    n = len(pts) - 1
    out = []
    f = lambda i: (taper(i / n) if taper else 1) * w / 2
    for i in range(n):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        a, b = f(i), f(i + 1)
        q = [(x0 - a * c, y0 - a * s), (x0 + a * c, y0 + a * s), (x1 + b * c, y1 + b * s), (x1 - b * c, y1 - b * s)]
        out.append(Polygon(q).convex_hull.buffer(0.12))
    return unary_union(out).buffer(rnd, join_style=1)


def worm(pts, w0, w1, p=1.0):
    """Strich mit gleichmäßig abnehmender Dicke"""
    n = len(pts) - 1
    return unary_union([LineString([pts[i], pts[i + 1]]).buffer((w0 + (w1 - w0) * ((i + 0.5) / n) ** p) / 2) for i in range(n)])


def dia(x, y, r):
    return Polygon([(x, y - r), (x + r * 0.92, y), (x, y + r), (x - r * 0.92, y)])


def dot(x, y, r):
    return Point(x, y).buffer(r, 24)


def fit(g, h=100.0):
    x0, y0, x1, y1 = g.bounds
    k = h / (y1 - y0)
    g = scale(translate(g, -x0, -y0), k, k, origin=(0, 0))
    return g


def rough(g, k=0.35):
    """Ecken leicht brechen, damit es nach Tusche aussieht"""
    return g.buffer(-k).buffer(2 * k).buffer(-k)


def d(g, tol=0.16):
    g = g.simplify(tol)
    ps = list(g.geoms) if isinstance(g, MultiPolygon) else [g]
    f = lambda v: ('%.1f' % v).rstrip('0').rstrip('.') if v else '0'
    o = ''
    for p in ps:
        for r in [p.exterior, *p.interiors]:
            c = list(r.coords)[:-1]
            X = [(round(a * 10), round(b * 10)) for a, b in c]
            o += 'M%s %s' % (f(X[0][0] / 10), f(X[0][1] / 10)) + 'l'
            prev = X[0]
            seg = []
            for q in X[1:]:
                seg.append('%s %s' % (f((q[0] - prev[0]) / 10), f((q[1] - prev[1]) / 10)))
                prev = q
            o += re.sub(r'(?<![0-9])0\.', '.', ' '.join(seg)).replace(' -', '-') + 'Z'
    return o


G = {}
end = lambda a=0.25, b=0.25: (lambda t: min(1, 0.35 + 0.65 * t / a if a else 1, 0.35 + 0.65 * (1 - t) / b if b else 1))
# Ziffern
G['0'] = unary_union([nib(path((36, 9), ((6, 9), (4, 91), (36, 91)), ((68, 91), (68, 9), (36, 9))), 17, 24), dia(36, 50, 11)])
G['1'] = unary_union(
    [
        nib(path((27, 7), ((27, 50),)) + [(27, 93)], 17, 24),
        nib(path((26, 7), ((18, 16), (10, 22), (0, 24))), 12, 60, taper=end(0, 0.5)),
        nib(path((3, 95), ((16, 92), (34, 92), (51, 95))), 9, 78, taper=end(0.5, 0.5)),
    ]
)
G['2'] = unary_union(
    [
        nib(path((6, 30), ((8, 2), (56, -2), (54, 30)), ((52, 54), (26, 70), (6, 90))), 17, 32),
        nib(path((4, 92), ((22, 86), (40, 92), (62, 88))), 15, 66, taper=end(0, 0.45)),
    ]
)
G['3'] = unary_union(
    [
        nib(path((6, 18), ((16, 2), (52, 0), (50, 25)), ((49, 42), (34, 46), (22, 47))), 16, 30),
        nib(path((24, 46), ((46, 44), (60, 56), (57, 72)), ((53, 98), (18, 100), (4, 82))), 17, 30),
    ]
)
G['4'] = unary_union(
    [
        nib(path((44, 2), ((34, 26), (18, 48), (2, 64))), 13, 12, taper=end(0.3, 0)),
        nib(path((2, 65), ((22, 64), (46, 62), (70, 58))), 13, 62, taper=end(0, 0.4)),
        nib(path((48, 4), ((48, 40), (46, 70), (42, 99))), 15, 22, taper=end(0, 0.35)),
    ]
)
G['5'] = unary_union(
    [
        nib(path((16, 9), ((28, 12), (42, 10), (58, 4))), 13, 66, taper=end(0, 0.5)),
        nib(path((17, 8), ((15, 20), (14, 32), (13, 44))), 12, 20),
        nib(path((13, 44), ((34, 34), (62, 42), (58, 69)), ((54, 96), (20, 100), (2, 84))), 17, 30),
    ]
)
six = nib(
    path(
        (58, 8),
        ((30, 4), (7, 34), (9, 64)),
        ((11, 86), (22, 93), (35, 93)),
        ((52, 93), (61, 80), (60, 66)),
        ((59, 50), (48, 42), (36, 43)),
        ((24, 44), (14, 52), (10, 62)),
    ),
    16,
    28,
)
G['6'] = unary_union([six, dot(80, 91, 7.5)])
G['7'] = unary_union(
    [
        nib(path((5, 9), ((22, 14), (42, 12), (60, 8))), 14, 66),
        nib(path((7, 9), ((6, 16), (4, 20), (2, 27))), 9, 20, taper=end(0, 0.6)),
        nib(path((59, 9), ((46, 34), (32, 60), (26, 97))), 16, 18, taper=end(0, 0.4)),
    ]
)
G['8'] = nib(
    path((33, 46), ((4, 32), (8, 7), (33, 7)), ((58, 7), (62, 32), (33, 46)), ((-2, 62), (4, 93), (33, 93)), ((64, 93), (68, 60), (33, 46))), 15, 30
)
G['9'] = unary_union([rotate(six, 180, origin=(34, 50)), dot(80, 91, 7.5)])
# Zauberer: unziales W mit spitzem Mittelteil
W = Polygon(
    [
        (0, 7),
        (14, 10),
        (30, 10),
        (46, 6),
        (42, 16),
        (33, 20),
        (33, 26),
        (45, 68),
        (61, -2),
        (88, 68),
        (95, 26),
        (94, 20),
        (84, 16),
        (79, 6),
        (94, 10),
        (110, 10),
        (125, 6),
        (118, 17),
        (109, 21),
        (88, 99),
        (82, 99),
        (60, 40),
        (43, 99),
        (37, 99),
        (14, 22),
        (7, 17),
    ]
)
G['W'] = rough(W, 0.8)
# Narrenkappe: drei Zipfel mit Schellen, Spitzbogen in der Mitte, Reif mit Grinsen
m = lambda g: scale(g, -1, 1, origin=(56, 0))
horn = worm(path((39, 76), ((33, 58), (30, 46), (25, 39)), ((18, 29), (5, 36), (8, 57))), 17, 6.5, 0.9)
web = Polygon(path((31, 50), ((40, 50), (48, 44), (52, 34))) + [(52, 78), (38, 78)])
mid = worm(path((59, 66), ((73, 44), (70, 15), (54, 8)), ((43, 4), (34, 10), (35, 21))), 22, 6.5, 0.8)
mid = unary_union([mid, worm(path((56, 78), ((48, 64), (46, 48), (58, 28))), 20, 8)])
base = Polygon(path((31, 68), ((46, 76), (66, 76), (81, 68))) + path((79, 90), ((66, 102), (46, 102), (33, 90))))
cap = unary_union([horn, m(horn), web, m(web), mid, base, dot(8, 61, 7.2), dot(104, 61, 7.2), dot(35, 25.5, 7)])
eye = Polygon(path((57, 33), ((67, 46), (67, 62), (56.5, 74))) + path((56.5, 74), ((46, 62), (47, 46), (57, 33))))
smile = Polygon(path((38.5, 80), ((48, 87.5), (64, 87.5), (73.5, 80))) + path((73.5, 80), ((66, 94), (46, 94), (38.5, 80))))
slot = Polygon(path((40, 50), ((44, 54), (47, 62), (48, 70))) + [(43.5, 69.5)])
G['N'] = rough(cap.difference(unary_union([eye, smile, slot, m(slot)])), 0.7)
# Zeichen der Farben
ring = nib(path((27, 6), ((6, 6), (6, 44), (27, 44)), ((48, 44), (48, 6), (27, 6))), 9.5, 30)
G['yellow'] = unary_union(
    [
        ring,
        dia(27, 25, 7.5),
        nib(path((27, 44), ((28, 60),)) + [(27, 90)], 10, 20),
        nib(path((11, 95), ((20, 90), (34, 90), (45, 95))), 8, 78, taper=end(0.5, 0.5)),
    ]
)
loop = nib(path((25, 14), ((2, 8), (0, 46), (25, 47))), 9.5, 26)
G['red'] = unary_union(
    [
        loop,
        scale(loop, -1, 1, origin=(25, 0)),
        Polygon([(25, -4), (30, 12), (29.5, 88), (20.5, 88), (20, 12)]),
        nib(path((8, 95), ((18, 89), (32, 89), (43, 95))), 8.5, 78, taper=end(0.5, 0.5)),
    ]
)
G['green'] = unary_union(
    [
        nib(path((50, 13), ((34, 0), (22, 12), (22, 34)), ((22, 74), (26, 100), (54, 86))), 11, 28),
        nib(path((3, 48), ((16, 46), (30, 46), (48, 42))), 11, 66, taper=end(0.45, 0.45)),
    ]
)
G['blue'] = unary_union(
    [
        Polygon([(17.5, 5), (28.5, 5), (27.5, 60), (23, 103), (18.5, 60)]),
        nib(path((5, 3), ((15, 7), (31, 7), (41, 3))), 8.5, 78, taper=end(0.4, 0.4)),
        nib(path((1, 27), ((14, 31), (32, 31), (45, 27))), 8.5, 78, taper=end(0.45, 0.45)),
    ]
)

if __name__ == '__main__':
    ziel = pathlib.Path(__file__).resolve().parents[2] / 'src/ui/components/wizsigns.ts'
    rows = {k: (round(fit(g).bounds[2], 1), d(fit(g))) for k, g in G.items()}
    text = '/** Eckzeichen der Wizard-Karten, erzeugt von `tools/wizard-karten/zeichen.py`: je Zeichen [Breite, Pfad] bei Höhe 100. W = Zauberer, N = Narr, sonst Ziffern und die Zeichen der vier Farben. */\n'
    text += 'export const WIZ_SIGN = {\n' + ''.join("  %s: [%s, '%s'],\n" % (k, str(w).removesuffix('.0'), p) for k, (w, p) in rows.items())
    text += '} as const satisfies Record<string, readonly [number, string]>;\nexport type WizSign = keyof typeof WIZ_SIGN;\n'
    ziel.write_text(text)
    print({k: (w, len(p)) for k, (w, p) in rows.items()})
