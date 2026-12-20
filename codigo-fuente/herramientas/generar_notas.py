#!/usr/bin/env python3
"""Genera notas.svg: las insignias de JaqueChess para las notas de cada jugada.

Estilo «chapa»: cara plana de color con un canto inferior del mismo tono (sin bordes de otro
color) y signo blanco grande con sombra del mismo color. Excelente lleva una estrella propia de
puntas redondeadas; la brillante es morada con rayos que giran despacio. Los signos «!!», «?!»,
«?» y «??» salen de Inter Display Black (licencia OFL).

Uso (desde codigo-fuente/):
  python3 herramientas/generar_notas.py [ruta de InterDisplay-Black.otf]
Necesita fontTools (pip install fonttools). Escribe notas.svg; después ejecuta build.py."""
import math
import os
import sys

from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

AQUI = os.path.dirname(os.path.abspath(__file__))
FUENTES = sys.argv[1:2] + ['/usr/share/fonts/opentype/inter/InterDisplay-Black.otf',
                           os.path.join(AQUI, 'InterDisplay-Black.otf')]
RUTA = next((r for r in FUENTES if os.path.exists(r)), None)
if not RUTA:
    sys.exit('No encuentro InterDisplay-Black.otf: indica su ruta como argumento.')
_FONT = TTFont(RUTA)
_GS = _FONT.getGlyphSet()
_CMAP = _FONT.getBestCmap()


def f(v):
    s = ('%.2f' % v).rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s

def letra(ch, cx, cy, h):
    g = _GS[_CMAP[ord(ch)]]
    bp = BoundsPen(_GS); g.draw(bp)
    x0, y0, x1, y1 = bp.bounds
    s = h / (y1 - y0)
    pen = SVGPathPen(_GS, ntos=f)
    g.draw(TransformPen(pen, (s, 0, 0, -s, cx - s * (x0 + x1) / 2, cy + s * (y0 + y1) / 2)))
    return pen.getCommands(), s * (x1 - x0)

def mix(a, b, t):
    a = [int(a[i:i + 2], 16) for i in (1, 3, 5)]; b = [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return '#' + ''.join('%02x' % round(x + (y - x) * t) for x, y in zip(a, b))

#            claro      cara       canto      sombra del signo
GRADES = {
    'maestra':   ('#c58fff', '#8b45ea', '#5b1fb3', '#3a0f7c'),
    'excelente': ('#7ce8a2', '#22b35e', '#14803f', '#0a4f26'),
    'muybueno':  ('#78e0ee', '#13a3b9', '#0b7384', '#06464f'),
    'bueno':     ('#a9bfdd', '#5677a4', '#37547a', '#1f3149'),
    'impreciso': ('#ffe58a', '#e8b416', '#b8860b', '#6b4b02'),
    'malo':      ('#ffb35f', '#f27a22', '#c0550f', '#7d3307'),
    'grave':     ('#ff7d6d', '#de3326', '#a31d16', '#66110d'),
    'forzada':   ('#bcb5ad', '#857c74', '#5e564f', '#38322e'),
}
ORDER = ('maestra', 'excelente', 'muybueno', 'bueno', 'impreciso', 'malo', 'grave', 'forzada')
CY = 22.9   # centro de la cara (el canto asoma abajo)
FR = 21.2   # radio de la cara

def _glyphs():
    q1, _ = letra('?', 24, CY + .1, 25.5)
    wq = letra('?', 0, 0, 21.5)[1]
    q2 = letra('?', 24 - wq / 2 - .3, CY + .1, 21.5)[0] + letra('?', 24 + wq / 2 + .3, CY + .1, 21.5)[0]
    e1, _ = letra('!', 24, CY, 25.5)
    we = letra('!', 0, 0, 22)[1]
    e2 = letra('!', 24 - we / 2 - 1.9, CY, 22)[0] + letra('!', 24 + we / 2 + 1.9, CY, 22)[0]
    # «?!» (imprecisión): los dos signos a la altura del doble, centrados como pareja.
    wi = letra('!', 0, 0, 21.5)[1]
    izq = 24 - (wq + 1.2 + wi) / 2
    qe = letra('?', izq + wq / 2, CY + .1, 21.5)[0] + letra('!', izq + wq + 1.2 + wi / 2, CY, 21.5)[0]
    return {
        'excelente': ('f', e1), 'maestra': ('f', e2), 'malo': ('f', q1), 'grave': ('f', q2), 'impreciso': ('f', qe),
        'bueno':   ('s', 'M14.2 %sl6.3 6.3 13-13.2' % f(CY + .9), 5.8),
        'forzada': ('s', 'M12.4 %sh20.4M25.4 %sl7.4 7.4-7.4 7.4' % (f(CY), f(CY - 7.4)), 5.3),
    }
def estrella(cx, cy, R, k=.48):
    """Estrella de cinco puntas (radio exterior R, interior R*k) con su caja centrada en (cx, cy)."""
    cy += .0955 * R
    pts = []
    for i in range(10):
        r = R if i % 2 == 0 else R * k
        a = math.radians(-90 + i * 36)
        pts.append('%s %s' % (f(cx + r * math.cos(a)), f(cy + r * math.sin(a))))
    return 'M' + 'L'.join(pts) + 'Z'


GLYPHS = _glyphs()
GLYPHS['excelente'] = ('r', estrella(24, CY - .2, 11.9), 2.8)
DOBLE_A = 'M10.8 %sl5.4 5.6L28.2 %s' % (f(CY + .7), f(CY - 6))
DOBLE_B = 'M19.8 %sl5.4 5.6 12-12.4' % f(CY + .7)

def glyph_layers(key):
    deep = GRADES[key][3]
    sh = ' transform="translate(0 1.6)" opacity=".5"'
    if key == 'muybueno':
        st = ' fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="4.5"'
        a = '<path d="%s"/>' % DOBLE_A; b = '<path d="%s"/>' % DOBLE_B
        # Bicolor: el visto de atrás va en turquesa claro y el de delante en blanco.
        return ('<g mask="url(#nt-corte)"><g stroke="%s"%s%s>%s</g><g stroke="#bff0f7"%s>%s</g></g>' % (deep, st, sh, a, st, a)
                + '<g stroke="%s"%s%s>%s</g><g stroke="#fff"%s>%s</g>' % (deep, st, sh, b, st, b))
    kind, d, *w = GLYPHS[key]
    p = '<path d="%s"/>' % d
    if kind == 'r':
        # Relleno y trazo del mismo color: puntas redondeadas.
        st = ' stroke-linejoin="round" stroke-width="%s"' % f(w[0])
        return '<g fill="%s" stroke="%s"%s%s>%s</g><g fill="#fff" stroke="#fff"%s>%s</g>' % (deep, deep, st, sh, p, st, p)
    if kind == 's':
        st = ' fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="%s"' % f(w[0])
        return '<g stroke="%s"%s%s>%s</g><g stroke="#fff"%s>%s</g>' % (deep, st, sh, p, st, p)
    return '<g fill="%s"%s>%s</g><g fill="#fff">%s</g>' % (deep, sh, p, p)

def rayos():
    w = []
    for i in range(14):
        a0, a1 = math.radians(i * 360 / 14 - 90 - 5.5), math.radians(i * 360 / 14 - 90 + 5.5)
        w.append('M24 %sL%s %sL%s %sZ' % (f(CY), f(24 + 30 * math.cos(a0)), f(CY + 30 * math.sin(a0)), f(24 + 30 * math.cos(a1)), f(CY + 30 * math.sin(a1))))
    return ('<g clip-path="url(#nt-cara)"><circle cx="24" cy="%s" r="%s" fill="url(#nt-centro)"/>'
            '<path class="ntRays" d="%s" fill="url(#nt-haz)"/></g>') % (f(CY), f(FR), ''.join(w))

def seal(key):
    light, face, edge, deep = GRADES[key]
    grad = ('<linearGradient id="nt-%s" x2="0" y2="1"><stop stop-color="%s"/><stop offset=".55" stop-color="%s"/>'
            '<stop offset="1" stop-color="%s"/></linearGradient>') % (key, mix(face, light, .38), face, mix(face, edge, .25))
    body = ['<circle cx="24" cy="24" r="22.5" fill="%s"/>' % edge,
            '<circle cx="24" cy="%s" r="%s" fill="url(#nt-%s)"/>' % (f(CY), f(FR), key)]
    if key == 'maestra':
        body.append(rayos())
    body.append('<circle cx="24" cy="%s" r="%s" fill="url(#nt-luz)"/>' % (f(CY), f(FR)))
    g = glyph_layers(key)
    if key == 'maestra':
        g = '<g transform="translate(24 %s) scale(.95) translate(-24 -%s)">%s</g>' % (f(CY), f(CY), g)
    body.append(g)
    return grad, body

def build():
    defs = [
        '<!-- Calificaciones de JaqueChess: insignias tipo chapa, cara plana de color con canto del mismo tono',
        '     y signo blanco con sombra del mismo color. La brillante es morada con rayos que giran despacio. -->',
        '<mask id="nt-corte" maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48"><rect width="48" height="48" fill="#fff"/>'
        '<path d="%s" fill="none" stroke="#000" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></mask>' % DOBLE_B,
        '<clipPath id="nt-cara"><circle cx="24" cy="%s" r="%s"/></clipPath>' % (f(CY), f(FR)),
        '<radialGradient id="nt-luz" cx="24" cy="6" r="22" gradientUnits="userSpaceOnUse" gradientTransform="translate(24 6) scale(1 .6) translate(-24 -6)">'
        '<stop stop-color="#fff" stop-opacity=".26"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>',
        '<radialGradient id="nt-centro" cx="24" cy="%s" r="%s" gradientUnits="userSpaceOnUse"><stop stop-color="#4c1599" stop-opacity=".55"/>'
        '<stop offset=".45" stop-color="#7a35d8" stop-opacity=".16"/><stop offset="1" stop-color="#c88cff" stop-opacity="0"/></radialGradient>' % (f(CY), f(FR)),
        '<radialGradient id="nt-haz" cx="24" cy="%s" r="23" gradientUnits="userSpaceOnUse"><stop offset=".3" stop-color="#fff6ff" stop-opacity="0"/>'
        '<stop offset=".64" stop-color="#f3e2ff" stop-opacity=".4"/><stop offset="1" stop-color="#e7c6ff" stop-opacity=".16"/></radialGradient>' % f(CY),
    ]
    syms = []
    for key in ORDER:
        g, body = seal(key); defs.append(g)
        syms.append('<symbol id="nota-%s" viewBox="0 0 48 48">\n  %s\n</symbol>' % (key, '\n  '.join(body)))
    return '\n'.join(defs) + '\n' + '\n'.join(syms) + '\n'

if __name__ == '__main__':
    salida = os.path.join(AQUI, '..', 'notas.svg')
    open(salida, 'w', encoding='utf-8', newline='\n').write(build())
    print('notas.svg listo')
