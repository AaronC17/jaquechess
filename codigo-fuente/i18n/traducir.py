"""Traducción durante la compilación: build.py genera la versión en inglés (/en/) con el mismo código.

i18n/en.json tiene cuatro partes:
  "textos":   {"texto en español": "texto en inglés"}. Se aplica a cada literal de JavaScript
              ('…', "…", trozos fijos de `…`) y a cada texto o atributo visible de page.html
              (aria-label, title, placeholder…) cuyo contenido coincida exactamente.
  "archivos": {"interfaz.js": {" de ": " of "}}. Igual que "textos", pero solo para ese archivo
              y con prioridad: sirve para trozos cortos que cambian según el sitio (" de " = of/on).
  "parches":  [{"archivo": "app.js", "buscar": "…", "poner": "…", "veces": 1}]. Cambios de código
              que se hacen antes de traducir, cuando el inglés necesita otro orden de palabras.
  "saltar":   [{"archivo": "app.js", "desde": "const COUNTRIES = [", "hasta": "];"}]. Zonas cuyos textos
              no se tocan: datos que se guardan en español (países) o claves de un diccionario.
  "cabecera": nombre del archivo con el bloque <head> en inglés (título, descripción, hreflang…).

Si un parche ya no encaja (alguien cambió esa línea), la compilación avisa y sigue: la versión
en español nunca se bloquea por la traducción. El informe lista también los textos sin traducir.
"""
import html as _html
import json, os, re

AQUI = os.path.dirname(os.path.abspath(__file__))

# ── Literales de JavaScript ───────────────────────────────────────────────────────────────
PUNCT_BEFORE_REGEX = set('(,=:[!&|?{};+-*%<>~^')
KW_BEFORE_REGEX = {'return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'yield', 'await', 'instanceof'}
IDENT = re.compile(r'[A-Za-z_$][\w$]*')
NUM = re.compile(r'\d[\d._eExXa-fA-Fn]*')

def literales(src):
    """(inicio, fin, comilla, crudo) de cada literal de texto y de cada trozo fijo de plantilla."""
    out, i, n, last, stack, brace = [], 0, len(src), '', [], 0
    while i < n:
        c = src[i]
        if c in ' \t\r\n':
            i += 1; continue
        if src.startswith('//', i):
            j = src.find('\n', i); i = n if j < 0 else j; continue
        if src.startswith('/*', i):
            j = src.find('*/', i + 2); i = n if j < 0 else j + 2; continue
        if c in '\'"':
            j = i + 1
            while j < n and src[j] != c:
                j += 2 if src[j] == '\\' else 1
            out.append((i + 1, j, c, src[i + 1:j])); i = j + 1; last = 'str'; continue
        if c == '`' or (c == '}' and stack and stack[-1] == brace):
            if c == '}':
                stack.pop(); brace -= 1
            j = start = i + 1
            while j < n:
                if src[j] == '\\': j += 2; continue
                if src[j] == '`':
                    out.append((start, j, '`', src[start:j])); i = j + 1; last = 'str'; break
                if src.startswith('${', j):
                    out.append((start, j, '`', src[start:j])); brace += 1; stack.append(brace); i = j + 2; last = '('; break
                j += 1
            else:
                i = n
            continue
        if c == '/' and (not last or last in PUNCT_BEFORE_REGEX or last in KW_BEFORE_REGEX):
            j, cls = i + 1, False
            while j < n:
                if src[j] == '\\': j += 2; continue
                if src[j] == '[': cls = True
                elif src[j] == ']': cls = False
                elif src[j] == '/' and not cls: break
                elif src[j] == '\n': break
                j += 1
            j += 1
            while j < n and src[j].isalpha(): j += 1
            i = j; last = 'regex'; continue
        if c == '{':
            brace += 1; last = '{'; i += 1; continue
        if c == '}':
            brace -= 1; last = '}'; i += 1; continue
        m = IDENT.match(src, i)
        if m:
            last = m.group(); i = m.end(); continue
        m = NUM.match(src, i)
        if m:
            last = 'num'; i = m.end(); continue
        last = c; i += 1
    return out

def cocinar(raw):
    out, i, n = [], 0, len(raw)
    while i < n:
        c = raw[i]
        if c == '\\' and i + 1 < n:
            d = raw[i + 1]
            if d in 'ntr': out.append({'n': '\n', 't': '\t', 'r': '\r'}[d]); i += 2
            elif d == 'u' and raw[i + 2:i + 3] == '{':
                j = raw.index('}', i); out.append(chr(int(raw[i + 3:j], 16))); i = j + 1
            elif d == 'u': out.append(chr(int(raw[i + 2:i + 6], 16))); i += 6
            elif d == 'x': out.append(chr(int(raw[i + 2:i + 4], 16))); i += 4
            elif d == '\n': i += 2
            else: out.append(d); i += 2
        else:
            out.append(c); i += 1
    return ''.join(out)

def crudo(s, q):
    s = s.replace('\\', '\\\\').replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t')
    if q == '`':
        return s.replace('`', '\\`').replace('${', '\\${')
    return s.replace(q, '\\' + q)

# ── Textos de HTML ────────────────────────────────────────────────────────────────────────
ATRIBUTOS = ('aria-label', 'title', 'placeholder', 'alt', 'aria-description', 'data-tip', 'data-label', 'label', 'aria-roledescription', 'aria-valuetext')
ETIQUETA = re.compile(r'<(/?)([a-zA-Z][\w:-]*)([^>]*)>|<!--.*?-->', re.S)
ATRIBUTO = re.compile(r'(\s)(' + '|'.join(re.escape(a) for a in ATRIBUTOS) + r')="([^"]*)"')

def trozos_html(doc):
    """(inicio, fin, tipo, texto) del texto entre etiquetas (salvo script y style) y de los atributos visibles."""
    out, pos, skip = [], 0, None
    for m in ETIQUETA.finditer(doc):
        if skip is None and m.start() > pos:
            out.append((pos, m.start(), 'texto', doc[pos:m.start()]))
        pos = m.end()
        if m.group(0).startswith('<!--'):
            continue
        cierre, nombre = m.group(1), m.group(2).lower()
        if not cierre and skip is None:
            for a in ATRIBUTO.finditer(m.group(0)):
                s = m.start() + a.start(3); out.append((s, s + len(a.group(3)), 'atributo', a.group(3)))
        if skip is None and not cierre and nombre in ('script', 'style') and not m.group(0).endswith('/>'):
            skip = nombre
        elif skip == nombre and cierre:
            skip = None
    if skip is None and pos < len(doc):
        out.append((pos, len(doc), 'texto', doc[pos:]))
    return out

# ── Traductor ─────────────────────────────────────────────────────────────────────────────
class Traductor:
    def __init__(self, idioma='en'):
        self.idioma = idioma
        datos = json.load(open(os.path.join(AQUI, idioma + '.json'), encoding='utf-8'))
        self.textos = datos.get('textos', {})
        self.archivos = datos.get('archivos', {})
        self.parches = datos.get('parches', [])
        self.cabecera = datos.get('cabecera')
        self.saltar = datos.get('saltar', [])
        self.avisos = []
        self.pendientes = {}   # texto sin traducir -> archivo (solo para el informe)

    def buscar(self, archivo, texto):
        propio = self.archivos.get(archivo, {})
        if texto in propio:
            return propio[texto]
        return self.textos.get(texto)

    def parchear(self, archivo, src):
        for p in self.parches:
            if p['archivo'] != archivo:
                continue
            veces = p.get('veces', 1)
            hay = src.count(p['buscar'])
            if hay != veces:
                self.avisos.append('%s: el parche «%s…» aparece %d veces (se esperaban %d); no se aplicó.' % (archivo, p['buscar'][:50], hay, veces))
                continue
            src = src.replace(p['buscar'], p['poner'])
        return src

    def zonas(self, archivo, src):
        """Trozos de código que no se traducen (datos guardados en español, como los países)."""
        out = []
        for z in self.saltar:
            if z['archivo'] != archivo:
                continue
            a = src.find(z['desde'])
            b = src.find(z['hasta'], a) if a >= 0 else -1
            if a < 0 or b < 0:
                self.avisos.append('%s: no se encontró la zona «%s» que no se traduce.' % (archivo, z['desde']))
                continue
            out.append((a, b + len(z['hasta'])))
        return out

    def js(self, archivo, src):
        src = self.parchear(archivo, src)
        partes, pos, quietas = [], 0, self.zonas(archivo, src)
        for ini, fin, q, raw in literales(src):
            if any(a <= ini < b for a, b in quietas):
                continue
            try:
                texto = cocinar(raw)
            except (ValueError, IndexError):
                continue
            nuevo = self.buscar(archivo, texto)
            if nuevo is None:
                if parece_texto(texto):
                    self.pendientes.setdefault(texto, archivo)
                continue
            if nuevo != texto:
                partes.append(src[pos:ini]); partes.append(crudo(nuevo, q)); pos = fin
        partes.append(src[pos:])
        return ''.join(partes)

    def html(self, archivo, doc):
        doc = self.parchear(archivo, doc)
        partes, pos = [], 0
        for ini, fin, tipo, crudo_html in trozos_html(doc):
            limpio = crudo_html.strip()
            if not limpio:
                continue
            texto = _html.unescape(re.sub(r'\s+', ' ', limpio))
            nuevo = self.buscar(archivo, texto)
            if nuevo is None:
                if parece_texto(texto):
                    self.pendientes.setdefault(texto, archivo)
                continue
            if nuevo == texto:
                continue
            escapado = _html.escape(nuevo, quote=(tipo == 'atributo'))
            a = ini + (len(crudo_html) - len(crudo_html.lstrip()))
            b = fin - (len(crudo_html) - len(crudo_html.rstrip()))
            partes.append(doc[pos:a]); partes.append(escapado); pos = b
        partes.append(doc[pos:])
        return ''.join(partes)

    def informe(self):
        return self.avisos, sorted(self.pendientes.items(), key=lambda kv: (kv[1], kv[0]))

ESPANOL = re.compile(r'\b(el|la|los|las|de|del|que|en|un|una|unos|con|por|para|tu|tus|su|sus|sin|ya|más|se|es|al|y|o|te|ti|mi|lo|le|'
                     r'partida|partidas|jugada|jugadas|pieza|piezas|blancas|negras|rival|reto|nivel|ritmo|tablas|jaque|casilla|tablero|'
                     r'elige|toca|pulsa|juega|juegas|ver|todas|todos|mejor|reloj|cancelar|aceptar|amistosa|computadora|ejercicio|ejercicios)\b', re.I)
def parece_texto(t):
    """Heurística para el informe: textos en español que una persona leería (no etiquetas, clases ni claves)."""
    visibles = re.findall(r'\b(?:' + '|'.join(ATRIBUTOS) + r')="([^"]*)', t)   # los atributos visibles cuentan
    s = re.sub(r'<[^>]*>', ' ', t)
    s = re.sub(r'[\w:-]+="[^"]*"?', ' ', s) + ' ' + ' '.join(visibles)
    s = re.sub(r'&[a-z#0-9]+;|var\([^)]*\)|calc\([^)]*\)', ' ', s)
    if not re.search(r'[A-Za-zÁÉÍÓÚÑáéíóúñ]{2,}', s):
        return False
    return bool(re.search(r'[áéíóúñ¿¡]', s)) or bool(ESPANOL.search(s))
