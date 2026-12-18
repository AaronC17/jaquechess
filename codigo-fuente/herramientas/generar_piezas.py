#!/usr/bin/env python3
"""Genera piezas.svg: el dibujo original de Casilla con un sombreado más fino.

Las siluetas, el contorno negro y los colores son los del juego original. Cambia
cómo se dibujan las líneas de detalle y el sombreado:
  - las líneas de los anillos siguen la curva de la pieza y se afinan en las puntas;
  - ninguna línea de detalle toca el contorno negro: se calcula su largo para que
    quede siempre un espacio libre (GAP) entre la punta y el contorno;
  - bajo cada saliente (cuello del peón, corona de la dama...) hay una sombra suave
    en forma de media luna, y cada anillo lleva un filo de luz;
  - el borde derecho e inferior de cada parte tiene una sombra suave y el borde
    superior izquierdo un filo de luz (luz desde arriba a la izquierda).
Lo nuevo usa variables CSS (--pz-*) que solo definen las piezas del tablero; el logo
y los iconos siguen viéndose como antes.

Uso: python3 generar_piezas.py piezas.svg
"""
import math
import re
import sys

import numpy as np

OUTLINE = 0.8    # mitad del grosor del contorno negro (stroke-width 1.6)
GAP = 1.15       # espacio libre entre la punta de una línea y el contorno
CLEAR = OUTLINE + GAP


def f(v):
    s = ('%.2f' % v).rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


def P(p):
    return f(p[0]) + ' ' + f(p[1])


TOK = re.compile(r'[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?')
NP = {'M': 2, 'L': 2, 'T': 2, 'H': 1, 'V': 1, 'C': 6, 'S': 4, 'Q': 4, 'A': 7, 'Z': 0}


# ---------------------------------------------------------------- trazados ----
def translate(d, dx, dy):
    """Desplaza un trazado; el primer punto queda siempre en absoluto (M)."""
    t = TOK.findall(d)
    out, i, cmd, first = [], 0, None, True
    while i < len(t):
        if t[i].isalpha():
            cmd = t[i]
            out.append(cmd)
            i += 1
            continue
        C = cmd.upper()
        n = NP[C]
        v = [float(x) for x in t[i:i + n]]
        i += n
        initial_rel_m = cmd == 'm' and first
        if cmd.isupper() or initial_rel_m:
            if C in 'MLT':
                v[0] += dx; v[1] += dy
            elif C == 'H':
                v[0] += dx
            elif C == 'V':
                v[0] += dy
            elif C == 'C':
                for k in (0, 2, 4):
                    v[k] += dx; v[k + 1] += dy
            elif C in 'SQ':
                for k in (0, 2):
                    v[k] += dx; v[k + 1] += dy
            elif C == 'A':
                v[5] += dx; v[6] += dy
        if initial_rel_m:
            out[-1] = 'M'
        first = False
        out.append(' '.join(f(x) for x in v))
        if cmd == 'M':
            cmd = 'L'
        elif cmd == 'm':
            cmd = 'l'
            if initial_rel_m and i < len(t) and not t[i].isalpha():
                out.append('l')
    return re.sub(r' ?([A-Za-z]) ?', r'\1', ' '.join(out))


def bez(pts, t):
    pts = [np.asarray(p, float) for p in pts]
    while len(pts) > 1:
        pts = [(1 - t) * pts[k] + t * pts[k + 1] for k in range(len(pts) - 1)]
    return pts[0]


def arc_points(p0, rx, ry, phi, fa, fs, p1, seg):
    (x1, y1), (x2, y2) = p0, p1
    cp, sp = math.cos(math.radians(phi)), math.sin(math.radians(phi))
    dx2, dy2 = (x1 - x2) / 2, (y1 - y2) / 2
    x1p, y1p = cp * dx2 + sp * dy2, -sp * dx2 + cp * dy2
    rx, ry = abs(rx), abs(ry)
    lam = x1p ** 2 / rx ** 2 + y1p ** 2 / ry ** 2
    if lam > 1:
        rx, ry = rx * math.sqrt(lam), ry * math.sqrt(lam)
    num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
    den = rx * rx * y1p * y1p + ry * ry * x1p * x1p
    co = math.sqrt(max(0.0, num / den)) * (-1 if fa == fs else 1)
    cxp, cyp = co * rx * y1p / ry, -co * ry * x1p / rx
    cx, cy = cp * cxp - sp * cyp + (x1 + x2) / 2, sp * cxp + cp * cyp + (y1 + y2) / 2
    ang = lambda ux, uy, vx, vy: math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
    dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
    if not fs and dth > 0:
        dth -= 2 * math.pi
    elif fs and dth < 0:
        dth += 2 * math.pi
    n = max(8, int(abs(dth) * max(rx, ry) / seg))
    out = []
    for k in range(1, n + 1):
        th = th1 + dth * k / n
        out.append(np.array([cx + rx * math.cos(th) * cp - ry * math.sin(th) * sp,
                             cy + rx * math.cos(th) * sp + ry * math.sin(th) * cp]))
    return out


def flatten(d, seg=0.1):
    """Convierte un trazado en polilíneas (una por subtrazado)."""
    t = TOK.findall(d)
    i, cmd = 0, None
    cur = np.zeros(2)
    start = cur.copy()
    polys, pts = [], []
    while i < len(t):
        if t[i].isalpha():
            cmd = t[i]
            i += 1
            if cmd in 'Zz':
                if pts:
                    pts.append(start.copy())
                    polys.append(np.array(pts))
                    pts = []
                cur = start.copy()
            continue
        C, rel = cmd.upper(), cmd.islower()
        v = [float(x) for x in t[i:i + NP[C]]]
        i += NP[C]
        base = cur.copy() if rel else np.zeros(2)
        if C == 'M':
            if len(pts) > 1:
                polys.append(np.array(pts))
            cur = base + v[0:2]
            start = cur.copy()
            pts = [cur.copy()]
            cmd = 'l' if rel else 'L'
        elif C == 'L':
            cur = base + v[0:2]
            pts.append(cur.copy())
        elif C == 'H':
            cur = np.array([v[0] + base[0], cur[1]])
            pts.append(cur.copy())
        elif C == 'V':
            cur = np.array([cur[0], v[0] + base[1]])
            pts.append(cur.copy())
        elif C in 'CQ':
            ctrl = [cur.copy()] + [base + v[k:k + 2] for k in range(0, len(v), 2)]
            n = max(6, int(sum(np.linalg.norm(ctrl[k + 1] - ctrl[k]) for k in range(len(ctrl) - 1)) / seg))
            pts += [bez(ctrl, k / n) for k in range(1, n + 1)]
            cur = ctrl[-1]
        elif C == 'A':
            p1 = base + v[5:7]
            pts += arc_points(cur, v[0], v[1], v[2], int(v[3]), int(v[4]), p1, seg)
            cur = p1
        else:
            raise ValueError('comando no soportado: ' + cmd)
    if len(pts) > 1:
        polys.append(np.array(pts))
    return polys


def dist_to(points, polys):
    A = np.concatenate([p[:-1] for p in polys])
    B = np.concatenate([p[1:] for p in polys])
    AB = B - A
    L2 = np.maximum((AB ** 2).sum(1), 1e-12)
    Pp = points[:, None, :]
    tt = np.clip(((Pp - A[None]) * AB[None]).sum(2) / L2[None], 0, 1)
    proj = A[None] + tt[..., None] * AB[None]
    return np.sqrt(((Pp - proj) ** 2).sum(2)).min(1)


def circ(cx, cy, r):
    return 'M%s %sa%s %s 0 1 0 %s 0a%s %s 0 1 0 %s 0Z' % (f(cx - r), f(cy), f(r), f(r), f(2 * r), f(r), f(r), f(-2 * r))


# ------------------------------------------------------- líneas afinadas ----
def split(pts, t):
    left, right, cur = [pts[0]], [pts[-1]], list(pts)
    while len(cur) > 1:
        cur = [(1 - t) * cur[k] + t * cur[k + 1] for k in range(len(cur) - 1)]
        left.append(cur[0])
        right.append(cur[-1])
    return left, right[::-1]


def sub(pts, ta, tb):
    left, _ = split(pts, tb)
    _, right = split(left, ta / tb)
    return right


def lens(ctrl, tm, te):
    """Trazo que se afina en las puntas: grueso 2·tm al centro y 2·te en las puntas.
    ctrl: puntos de control de la línea central (3 = cuadrática, 4 = cúbica).
    Devuelve el trazado SVG y puntos del borde con su posición (0..1) en la línea."""
    ctrl = [np.asarray(p, float) for p in ctrl]
    p0, p1 = ctrl[0], ctrl[-1]
    d = (p1 - p0) / np.linalg.norm(p1 - p0)
    n = np.array([-d[1], d[0]])
    k = (2 * tm - te) if len(ctrl) == 3 else (tm - 0.25 * te) / 0.75
    off = lambda s: [ctrl[0] + n * s * te / abs(s)] + [c + n * s for c in ctrl[1:-1]] + [ctrl[-1] + n * s * te / abs(s)]
    top, bot = off(-k), off(k)
    e1, e0 = p1 + d * te * 1.4, p0 - d * te * 1.4
    letter = 'Q' if len(ctrl) == 3 else 'C'
    path = ('M' + P(top[0]) + letter + ' '.join(P(c) for c in top[1:]) + 'Q' + P(e1) + ' ' + P(bot[-1]) +
            letter + ' '.join(P(c) for c in bot[-2:0:-1] + [bot[0]]) + 'Q' + P(e0) + ' ' + P(top[0]) + 'Z')
    us = np.linspace(0, 1, 60)
    pts = [bez(top, u) for u in us] + [bez(bot, u) for u in us]
    pars = list(us) + list(us)
    for u, (a, e, b) in ((1.0, (top[-1], e1, bot[-1])), (0.0, (bot[0], e0, top[0]))):
        for s in np.linspace(0, 1, 12):
            pts.append(bez([a, e, b], s))
            pars.append(u)
    return path, np.array(pts), np.array(pars)


def fitted(ctrl, tm, te, polys, clear=CLEAR, step=0.005):
    """Acorta la línea por cada punta hasta que quede a `clear` del contorno."""
    ctrl = [np.asarray(p, float) for p in ctrl]
    ta, tb = 0.0, 1.0
    while True:
        path, pts, pars = lens(sub(ctrl, ta, tb) if (ta, tb) != (0.0, 1.0) else ctrl, tm, te)
        bad = dist_to(pts, polys) < clear
        if not bad.any():
            return path
        if (pars[bad] < 0.5).any():
            ta += step
        if (pars[bad] >= 0.5).any():
            tb -= step
        if tb - ta < 0.25:
            raise ValueError('línea demasiado cerca del contorno: %r' % (ctrl,))


def arc(x0, x1, y, sag):
    """Línea central de un anillo: curva hacia abajo como el borde de un cilindro."""
    return [(x0, y), ((x0 + x1) / 2, y + 2 * sag), (x1, y)]


def crescent(x0, x1, y, sag, depth):
    """Sombra en media luna bajo un saliente: nula en los lados, más honda al centro."""
    xm = (x0 + x1) / 2
    return 'M%s %sQ%s %s %s %sQ%s %s %s %sZ' % (f(x0), f(y), f(xm), f(y + 2 * sag), f(x1), f(y),
                                                f(xm), f(y + 2 * (sag + depth)), f(x0), f(y))


def band(x0, x1, y, sag, h, sag2):
    """Cara inclinada en sombra (falda de la torre): de la curva del anillo hasta h más abajo."""
    xm = (x0 + x1) / 2
    return 'M%s %sQ%s %s %s %sL%s %sQ%s %s %s %sZ' % (f(x0), f(y), f(xm), f(y + 2 * sag), f(x1), f(y),
                                                      f(x1), f(y + h), f(xm), f(y + h + 2 * sag2), f(x0), f(y + h))


# ------------------------------------------------------------ sombreado ----
REPORT = []
RIM_SHADE = [(-0.9, -0.6), (-1.7, -1.1), (-2.5, -1.6)]
RIM_LIGHT = [(1.0, 1.0), (1.8, 1.7)]


class Solid:
    def __init__(self, cid, d):
        self.cid, self.d = cid, d
        self.polys = flatten(d)

    def clip(self):
        return '<clipPath id="%s"><path d="%s"/></clipPath>' % (self.cid, self.d)

    def layers(self, inner=()):
        out = ['<path d="%s" stroke="none"/>' % self.d]
        for dx, dy in RIM_SHADE:
            out.append('<path d="%s %s" fill-rule="evenodd" clip-path="url(#%s)" fill="var(--pz-rs, none)" stroke="none"/>'
                       % (self.d, translate(self.d, dx, dy), self.cid))
        for dx, dy in RIM_LIGHT:
            out.append('<path d="%s %s" fill-rule="evenodd" clip-path="url(#%s)" fill="var(--pz-rl, none)" stroke="none"/>'
                       % (self.d, translate(self.d, dx, dy), self.cid))
        out += list(inner)
        out.append('<path d="%s" fill="none"/>' % self.d)
        return out

    # Capas interiores --------------------------------------------------
    def shade(self, d, var='--pz-sd'):
        return '<path d="%s" clip-path="url(#%s)" fill="var(%s, none)" stroke="none"/>' % (d, self.cid, var)

    def _fit(self, ctrl, tm, te):
        d = fitted(ctrl, tm, te, self.polys)
        # Comprobación independiente sobre el trazado ya escrito.
        gap = min(dist_to(p, self.polys).min() for p in flatten(d, 0.02)) - OUTLINE
        assert gap >= GAP - 0.03, (ctrl, gap)
        REPORT.append((self.cid, [tuple(round(float(v), 1) for v in c) for c in (ctrl[0], ctrl[-1])], round(gap, 2)))
        return d

    def groove(self, ctrl, tm=0.84, te=0.52):
        return '<path d="%s" fill="var(--piece-detail, currentColor)" stroke="none"/>' % self._fit(ctrl, tm, te)

    def light(self, ctrl, tm=0.35, te=0.1):
        return '<path d="%s" fill="var(--pz-hl, none)" stroke="none"/>' % self._fit(ctrl, tm, te)


def symbol(n, layers):
    return '<symbol id="pieza-%d" viewBox="0 0 48 48">\n  %s\n</symbol>' % (n, '\n  '.join(layers))


def build():
    clips, syms = [], []

    # ---- Peón -------------------------------------------------------------
    b = Solid('pzc-1', 'M24 7.5a6.5 6.5 0 0 1 5.1 10.5c2 .9 3.4 2.4 3.4 4.4 0 1.9-1.4 3.5-3.6 4.1.5 3.1 2 5.9 5.1 8.4l2 4.7H12l2-4.7c3.1-2.5 4.6-5.3 5.1-8.4-2.2-.6-3.6-2.2-3.6-4.1 0-2 1.4-3.5 3.4-4.4A6.5 6.5 0 0 1 24 7.5Z')
    clips.append(b.clip())
    syms.append(symbol(1, b.layers([
        b.shade(crescent(19.1, 28.9, 26.45, .7, 2.6)),
        b.groove(arc(19.1, 28.9, 26.45, .7)),
        b.groove(arc(14.0, 34.0, 34.8, .9)),
        b.light(arc(16.6, 31.4, 25.25, .6)),
        b.light(arc(12.4, 35.6, 36.0, .85)),
    ])))

    # ---- Caballo ------------------------------------------------------------
    b = Solid('pzc-2', 'M10 39.6l1.8-5h4.9c.7-4.7 4-9 8-12.6l-5.4 1.7-3.6 3.1-5.1-1.9-1.1-3.3 10-10.3L20 6l5.8 3.5C36 8.2 40.7 16.5 39.6 26.3l-1 8.3 1.8 5Z')
    clips.append(b.clip())
    eye = ('<circle cx="20.3" cy="16.9" r="1.25" fill="currentColor" stroke="none"/>'
           '<circle cx="19.86" cy="16.44" r=".42" fill="var(--pz-gl, none)" stroke="none"/>')
    syms.append(symbol(2, b.layers([
        b.shade('M28.1 12.4C34.4 15.1 36.1 20.1 35.6 26.9L38.6 34.6 42 34 42 8 30 7Z', '--pz-ms'),
        b.groove([(12.2, 22.0), (13.6, 22.2), (13.9, 23.5)], .42, .1),
        b.groove(arc(16.7, 38.6, 34.65, .75)),
        b.groove([(28.1, 12.4), (34.4, 15.1), (36.1, 20.1), (35.6, 26.9)], .95, .16),
        b.groove([(26.4, 15.6), (30.6, 17.6), (32.3, 21.4), (32.4, 26.2)], .55, .1),
        b.light(arc(11.2, 39.2, 35.85, .8)),
        eye,
    ])))

    # ---- Alfil --------------------------------------------------------------
    ball = Solid('pzc-3b', circ(24, 7.2, 2.6))
    b = Solid('pzc-3', 'M24 10c4.5 3.2 9.7 7.9 9.7 12.2 0 3-1.7 5-4.8 6.4l1.6 5.9h4.4l2 5.1H11.1l2-5.1h4.4l1.6-5.9c-3.1-1.4-4.8-3.4-4.8-6.4 0-4.3 5.2-9 9.7-12.2Z')
    clips += [ball.clip(), b.clip()]
    syms.append(symbol(3, ball.layers() + b.layers([
        b.shade(crescent(19.1, 28.9, 28.6, .7, 2.4)),
        b.groove([(23.0, 22.0), (25.85, 18.5), (28.7, 15.0)], .92, .16),
        b.groove(arc(19.1, 28.9, 28.55, .7)),
        b.groove(arc(17.5, 30.5, 34.55, .75)),
        b.light([(24.35, 22.25), (26.75, 19.3), (29.15, 16.35)], .34, .08),
        b.light(arc(18.0, 30.0, 27.4, .55), .32),
        b.light(arc(13.1, 34.9, 35.75, .85)),
    ])))

    # ---- Torre --------------------------------------------------------------
    b = Solid('pzc-4', 'M10.5 9.2h6.1v5.1h4.3V9.2h6.2v5.1h4.3V9.2h6.1v10l-5.1 5.3 1.4 9.4h1.4l2.1 5.7H10.7l2.1-5.7h1.4l1.4-9.4-5.1-5.3Z')
    clips.append(b.clip())
    syms.append(symbol(4, b.layers([
        b.shade(band(10.5, 37.5, 19.25, .8, 5.3, .55)),
        b.groove(arc(10.5, 37.5, 19.2, .8)),
        b.groove(arc(15.6, 32.4, 24.5, .6)),
        b.groove(arc(14.2, 33.8, 33.95, .8)),
        b.light(arc(10.5, 37.5, 18.0, .7), .34),
        b.light(arc(15.6, 32.4, 25.65, .55), .3),
        b.light(arc(12.8, 35.2, 35.1, .8)),
    ])))

    # ---- Dama ---------------------------------------------------------------
    b = Solid('pzc-5', 'M8 14.7l9.3 7.9L24 9.3l6.7 13.3 9.3-7.9-5.6 15.6-2 3.8 3 5.5H12.6l3-5.5-2-3.8Z')
    balls = [Solid('pzc-5a', circ(7.5, 12.9, 2.7)), Solid('pzc-5b', circ(24, 7.4, 2.7)), Solid('pzc-5c', circ(40.5, 12.9, 2.7))]
    clips += [b.clip()] + [x.clip() for x in balls]
    lay = b.layers([
        b.shade(crescent(13.6, 34.4, 30.3, .8, 2.6)),
        b.groove(arc(13.6, 34.4, 30.3, .8)),
        b.groove(arc(15.6, 32.4, 34.15, .7)),
        b.light(arc(13.0, 35.0, 29.1, .7), .32),
        b.light(arc(12.6, 35.4, 35.4, .8)),
    ])
    for x in balls:
        lay += x.layers()
    syms.append(symbol(5, lay))

    # ---- Rey ----------------------------------------------------------------
    cross = '<path d="M24 4.8v11M19.9 8.6h8.2" fill="none" stroke-width="2.4"/>'
    b = Solid('pzc-6', 'M24 17.6c-2.6-3.2-7.4-4.5-10.5-2.5-4.6-.5-7.2 3.2-5.9 6.8 1.1 3.1 4.2 6.3 7.7 9.5l1.3 3.2-3.4 5h21.6l-3.4-5 1.3-3.2c3.5-3.2 6.6-6.4 7.7-9.5 1.3-3.6-1.3-7.3-5.9-6.8-3.1-2-7.9-.7-10.5 2.5Z')
    clips.append(b.clip())
    syms.append(symbol(6, [cross] + b.layers([
        b.shade(crescent(15.3, 32.7, 31.4, .8, 2.6)),
        b.groove([(13.5, 15.1), (15.2, 19.95), (18.0, 24.3)], .82, .16),
        b.groove([(34.5, 15.1), (32.8, 19.95), (30.0, 24.3)], .82, .16),
        b.groove([(24.0, 17.6), (24.0, 20.95), (24.0, 24.3)], .78, .16),
        b.groove(arc(15.3, 32.7, 31.4, .8)),
        b.groove(arc(16.6, 31.4, 34.6, .7)),
        b.light([(14.75, 15.9), (16.4, 20.1), (18.95, 23.8)], .3, .08),
        b.light([(35.55, 16.2), (34.0, 20.3), (31.2, 24.0)], .3, .08),
        b.light([(25.2, 18.6), (25.2, 21.2), (25.2, 23.8)], .3, .08),
        b.light(arc(15.0, 33.0, 30.2, .7), .32),
        b.light(arc(13.2, 34.8, 35.9, .8)),
    ])))

    grads = ('<linearGradient id="pzSdW" x2="0" y2="1"><stop stop-color="#6f4a26" stop-opacity=".46"/><stop offset="1" stop-color="#6f4a26" stop-opacity="0"/></linearGradient>\n'
             '<linearGradient id="pzSdB" x2="0" y2="1"><stop stop-color="#000" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>')
    return grads + '\n' + '\n'.join(clips) + '\n' + '\n'.join(syms) + '\n'


if __name__ == '__main__':
    svg = build()
    open(sys.argv[1], 'w', encoding='utf-8').write(svg)
    if '-v' in sys.argv:
        for r in REPORT:
            print(*r)
