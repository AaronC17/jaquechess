"""Genera ../index.html (español) y ../en/index.html (inglés) a partir del código fuente.

Uso:  python build.py          -> páginas de producción (en la carpeta de arriba)
      python build.py --prueba -> además, prueba.html y prueba-en.html con el gancho window.__ajz para pruebas automáticas

La versión en inglés sale del mismo código: i18n/traducir.py cambia los textos según i18n/en.json
(ver DESARROLLO.md, «Idiomas»). Si falta una traducción, la página en inglés muestra ese texto en
español y la compilación lo avisa; la página en español nunca depende de la traducción.
"""
import base64, hashlib, json, os, re, shutil, sys, wave

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.join(AQUI, '..')
leer = lambda n: open(os.path.join(AQUI, n), encoding='utf-8').read()
PAGINAS_HTML = []   # páginas escritas: al final reciben la versión de la compilación (__JC_BUILD__)
def escribir(ruta, texto):
    if ruta.endswith('.html') and ruta not in PAGINAS_HTML:
        PAGINAS_HTML.append(ruta)
    open(ruta, 'w', encoding='utf-8', newline='\n').write(texto)

# Audio PCM corto: sin peticiones de red ni espera de un decodificador al jugar.
sonidos = {}
for nombre in ('peon1', 'peon2', 'peon3', 'pieza1', 'pieza2', 'pieza3', 'roce1', 'roce2', 'jaque'):
    with wave.open(os.path.join(AQUI, 'sonidos', nombre + '.wav')) as wav:
        if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, 24000):
            raise ValueError(nombre + ': se espera PCM mono de 16 bits a 24000 Hz')
        sonidos[nombre] = base64.b64encode(wav.readframes(wav.getnframes())).decode()
SONIDOS = json.dumps(sonidos)[1:-1]
APERTURAS = leer('aperturas.json').strip()[1:-1]
with open(os.path.join(AQUI, 'finales.dtm'), 'rb') as f:
    FINALES = leer('finales.js').replace('/*FINALES_DTM*/', base64.b64encode(f.read()).decode())
# Fuentes y muestras de madera dentro del HTML, también sin internet.
def recurso(m):
    nombre = m.group(1)
    tipo = 'image/webp' if nombre.endswith('.webp') else 'font/woff2'
    with open(os.path.join(AQUI, nombre), 'rb') as f:
        return 'url(data:' + tipo + ';base64,' + base64.b64encode(f.read()).decode() + ')'

css = '\n'.join(leer(f) for f in ('estudio.css', 'archivo.css', 'tablero.css', 'final.css', 'partida-movil.css', 'equipos.css'))
css = re.sub(r'url\((fuentes/[^)]+\.woff2|texturas/[^)]+\.webp)\)', recurso, css)
marca = leer('pwa/icono.svg')
GANCHO = "  window.__ajz = { get G() { return G; }, E, setView, render, startPuzzle, um: u => userMove(findUci(u)), get RT() { return RT; }, get PROF() { return PROF; } };\n"

# Traductor al inglés (i18n/). Sin él, solo se genera la versión en español.
TR = None
if os.path.exists(os.path.join(AQUI, 'i18n', 'en.json')):
    sys.path.insert(0, os.path.join(AQUI, 'i18n'))
    sys.dont_write_bytecode = True  # sin carpeta __pycache__ junto al código
    import traducir
    TR = traducir.Traductor('en')

def otro_idioma(idioma):
    """Nombres de aperturas del otro idioma -> los de este (el historial guarda el nombre con que se jugó)."""
    if not TR:
        return {}
    fuente = leer('app.js')
    a = fuente.index('const OPEN = ['); b = fuente.index('\n];', a)
    pares = {}
    for es in set(re.findall(r"\['[^']*', '([^']*)'\]", fuente[a:b])):
        en = TR.buscar('app.js', es)
        if en and en != es:
            pares[en if idioma == 'es' else es] = es if idioma == 'es' else en
    return dict(sorted(pares.items()))

def redes(page):
    """Iconos de Instagram y YouTube del pie: si en redes/ están los oficiales (instagram.svg, youtube.svg),
    se usan en lugar de los genéricos de page.html."""
    for red in ('instagram', 'youtube'):
        ruta = os.path.join(AQUI, 'redes', red + '.svg')
        if not os.path.exists(ruta):
            continue
        svg = open(ruta, encoding='utf-8').read()
        caja, dentro = re.search(r'<svg\b[^>]*viewBox="([^"]+)"', svg), re.search(r'<svg\b[^>]*>(.*)</svg>', svg, re.S)
        if not caja or not dentro:
            print('AVISO: redes/' + red + '.svg no tiene viewBox; se usa el icono genérico.')
            continue
        simbolo = '<symbol id="red-%s" viewBox="%s"><g fill="currentColor" stroke="none">%s</g></symbol>' % (red, caja.group(1), dentro.group(1).strip())
        page = re.sub(r'<symbol id="red-%s".*?</symbol>' % red, lambda m: simbolo, page, count=1, flags=re.S)
    return page

def motor_local(eng, hnd):
    """Copia reanudable de la misma búsqueda, sin generadores en el camino rápido.
    Las dos versiones comparten las reglas, las tablas y el orden de exploración.
    Un yield dentro de la recursión conserva incluso el nodo a medio evaluar.
    """
    inicio = eng.index('  function qs(')
    fin = eng.index('  function san(', inicio)
    codigo = eng[inicio:fin]
    # En el adaptador local las llamadas se resuelven en el mismo cierre del motor.
    codigo += hnd.replace('function engineHandle(E, q)', 'function* run(E, q)').replace('E.think(', 'think(').replace('E.analyze(', 'analyze(')
    codigo = codigo.replace('    const lm = E.legal();', '    if (i && !(i & 7)) yield;\n    const lm = E.legal();', 1)
    nombres = 'qs|search|think|idSearch|analyze'
    codigo, n = re.subn(r'function (' + nombres + r')\(', r'function* \1(', codigo)
    if n != 5 or eng.count('/*BUSQUEDA_LOCAL*/') != 1:
        raise ValueError('Revisa la búsqueda reanudable del motor en build.py')
    # Los argumentos de las llamadas recursivas son sumas y referencias simples.
    codigo = re.sub(r'(?<!function\* )\b(' + nombres + r')\(([^()\n]*)\)', r'(yield* \1(\2))', codigo)
    codigo, n = re.subn(r'(function\* (?:qs|search)\([^\n]+\{)', r'\1\n    if (!(nodes & 127)) yield;', codigo)
    if n != 2:
        raise ValueError('Faltan puntos de pausa en la búsqueda local')
    return eng.replace('/*BUSQUEDA_LOCAL*/', 'steps() {\n' + codigo + '\n    return run;\n    },')

def montar(idioma):
    """Página y código de la app en un idioma: 'es' (el código tal cual) o 'en' (traducido)."""
    js = (lambda n: leer(n)) if idioma == 'es' else (lambda n: TR.js(n, leer(n)))
    eng, hnd, app = leer('engine.js'), js('handle.js'), js('app.js')
    eng = motor_local(eng, hnd)
    interfaz = '\n'.join(js(f) for f in ('estudios.js', 'interfaz.js', 'archivo.js', 'foto.js', 'cuenta.js'))
    app = app.replace('/*INTERFAZ*/', interfaz).replace('/*EN_LINEA*/', js('relevo.js') + '\n' + js('enlinea.js') + '\n' + js('equipos.js'))
    supa = json.loads(leer('supabase-web.json')) if os.path.isfile(os.path.join(AQUI, 'supabase-web.json')) else None
    app = app.replace('/*SUPABASE_WEB*/ null', json.dumps(supa).replace('<', '\\u003c'))
    cuenta = json.loads(leer('firebase-web.json')) if os.path.isfile(os.path.join(AQUI, 'firebase-web.json')) else None
    app = app.replace('/*FIREBASE_WEB*/ null', json.dumps(cuenta).replace('<', '\\u003c'))
    app = app.replace('/*SONIDOS*/', SONIDOS).replace('/*APERTURAS*/', APERTURAS)
    app = app.replace('/*FINALES*/', FINALES).replace('/*NOTAS*/', leer('notas.js'))
    app = app.replace('/*APERTURAS_OTRO_IDIOMA*/', json.dumps(otro_idioma(idioma), ensure_ascii=False)[1:-1])
    page = leer('page.html')
    if idioma == 'es':
        page = re.sub(r'<!--/?SEO-->\n', '', page)
    else:
        cabecera = leer(os.path.join('i18n', TR.cabecera))
        page, n = re.subn(r'<!--SEO-->\n.*?<!--/SEO-->\n', lambda m: cabecera, page, flags=re.S)
        if n != 1:
            raise ValueError('page.html: faltan las marcas <!--SEO--> y <!--/SEO--> del bloque que cambia por idioma.')
        page = TR.html('page.html', page)
    page = redes(page)
    page = page.replace('<!--ESTILOS-->', '<style>\n' + css + '\n</style>')
    page = page.replace('<!--MARCA-->', re.search(r'<symbol id="jcMarca".*?</symbol>', marca, re.S).group())
    page = page.replace('<!--FAVICON-->', '<link rel="icon" href="data:image/svg+xml;base64,' + base64.b64encode(marca.encode()).decode() + '">')
    page = page.replace('<!--PIEZAS-->', leer('piezas.svg'))
    page = page.replace('<!--NOTAS-->', leer('notas.svg'))
    page = page.replace('<!--RETRATOS-->', leer('retratos.svg'))
    if GANCHO not in app:
        raise ValueError('Revisa el gancho de pruebas antes de generar la página de producción.')
    armar = lambda codigo: page.replace('<!--SCRIPTS-->', '<script>\n' + eng + '\n' + hnd + '\n</script>\n<script>\n' + codigo + '\n</script>')
    # La página en inglés vive en /en/: Stockfish está una carpeta más arriba.
    prod = app.replace(GANCHO, '').replace('/*STOCKFISH_PATH*/', '' if idioma == 'es' else '../')
    if 'window.__ajz' in prod:
        raise ValueError('Revisa el gancho de pruebas antes de generar la página de producción.')
    return armar(prod), armar(app.replace('/*STOCKFISH_PATH*/', '../'))

# ── Una página por sección (/ejercicios/, /en/puzzles/…): la misma app con su título, descripción,
#    dirección canónica y enlaces de idioma, para que los buscadores indexen cada una por separado.
#    Los datos salen de paginas.json (ver DESARROLLO.md, «Páginas por sección»).
PAGINAS = json.loads(leer('paginas.json'))
SITIO_WEB = PAGINAS['sitio']
IDIOMAS = ('es', 'en') if TR else ('es',)
BASE = {'es': '/', 'en': '/en/'}
SECCIONES = [r for r in PAGINAS['rutas'] if r != 'inicio']
def url_seccion(idioma, ruta):
    slug = PAGINAS['rutas'][ruta][idioma]['slug']
    return BASE[idioma] + (slug + '/' if slug else '')

def inyectar_paginas(idioma, html):
    """Tabla de direcciones del script de idioma, datos de las vistas para la app y, en inglés, enlaces a /en/…"""
    from html import unescape
    titulo = unescape(re.search(r'<title>(.*?)</title>', html).group(1))
    descripcion = unescape(re.search(r'<meta name="description" content="([^"]*)">', html).group(1))
    rutas = {r: [PAGINAS['rutas'][r]['es']['slug'], PAGINAS['rutas'][r]['en']['slug']] for r in SECCIONES}
    datos = {'base': BASE[idioma], 'sitio': SITIO_WEB,
             'slugs': {r: PAGINAS['rutas'][r][idioma]['slug'] for r in SECCIONES},
             'titulos': dict([('inicio', titulo)] + [(r, PAGINAS['rutas'][r][idioma]['titulo']) for r in SECCIONES]),
             'descripciones': dict([('inicio', descripcion)] + [(r, PAGINAS['rutas'][r][idioma]['descripcion']) for r in SECCIONES])}
    for marca, valor in (('/*RUTAS*/{}', rutas), ('/*PAGINAS*/{}', datos)):
        if html.count(marca) != 1:
            raise ValueError('Falta ' + marca + ' (script de idioma de page.html o interfaz.js).')
        html = html.replace(marca, json.dumps(valor, ensure_ascii=False).replace('<', '\\u003c'))
    if idioma != 'es':
        # Enlaces a las secciones en inglés; los de idioma (con hreflang) se quedan como están.
        cambio = dict([('', '')] + [(PAGINAS['rutas'][r]['es']['slug'], PAGINAS['rutas'][r][idioma]['slug'] + '/') for r in SECCIONES])
        def enlace(m):
            if 'hreflang=' in m.group(0):
                return m.group(0)
            return re.sub(r'href="/([a-z]*)/?"', lambda h: 'href="' + BASE[idioma] + cambio[h.group(1)] + '"' if h.group(1) in cambio else h.group(0), m.group(0))
        html = re.sub(r'<a\b[^>]*>', enlace, html)
    return html

def pagina_seccion(idioma, ruta, html):
    """La página de una sección a partir de la de inicio de su idioma: solo cambia la cabecera."""
    from html import escape
    d = PAGINAS['rutas'][ruta]
    titulo, descripcion = escape(d[idioma]['titulo']), escape(d[idioma]['descripcion'])
    url = SITIO_WEB + url_seccion(idioma, ruta)
    alterna = {l: SITIO_WEB + url_seccion(l, ruta) for l in IDIOMAS}
    migas = {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': 1, 'name': 'JaqueChess', 'item': SITIO_WEB + BASE[idioma]},
        {'@type': 'ListItem', 'position': 2, 'name': d[idioma]['nombre'], 'item': url}]}
    cambios = [
        (r'<title>.*?</title>', '<title>' + titulo + '</title>'),
        (r'<meta name="description" content="[^"]*">', '<meta name="description" content="' + descripcion + '">' + ('' if d['indexar'] else '\n<meta name="robots" content="noindex, follow">')),
        (r'<link rel="canonical" href="[^"]*">', '<link rel="canonical" href="' + url + '">'),
        (r'<meta property="og:url" content="[^"]*">', '<meta property="og:url" content="' + url + '">'),
        (r'<meta property="og:title" content="[^"]*">', '<meta property="og:title" content="' + titulo + '">'),
        (r'<meta property="og:description" content="[^"]*">', '<meta property="og:description" content="' + descripcion + '">'),
        (r'<meta name="twitter:title" content="[^"]*">', '<meta name="twitter:title" content="' + titulo + '">'),
        (r'<meta name="twitter:description" content="[^"]*">', '<meta name="twitter:description" content="' + descripcion + '">'),
        (r'<script type="application/ld\+json">.*?</script>', '<script type="application/ld+json">\n' + json.dumps(migas, ensure_ascii=False) + '\n</script>')]
    for l, u in list(alterna.items()) + ([('x-default', alterna['en'])] if TR else []):
        cambios.append((r'<link rel="alternate" hreflang="' + l + r'" href="[^"]*">', '<link rel="alternate" hreflang="' + l + '" href="' + u + '">'))
    for patron, poner in cambios:
        html, n = re.subn(patron, lambda m: poner, html, count=1, flags=re.S)
        if n != 1:
            raise ValueError('La cabecera de la página no tiene ' + patron)
    # Los enlaces de idioma llevan a esta misma sección en el otro idioma.
    html, n = re.subn(r'(<a\b[^>]*?\bhref=")[^"]*("[^>]*?\bhreflang="(es|en)")', lambda m: m.group(1) + url_seccion(m.group(3), ruta) + m.group(2), html)
    if n < 2:
        raise ValueError('Faltan los enlaces de idioma de Ajustes y del pie.')
    return html

def secciones(idioma, html):
    for ruta in SECCIONES:
        destino_seccion = os.path.join(RAIZ, *url_seccion(idioma, ruta).strip('/').split('/'), 'index.html')
        os.makedirs(os.path.dirname(destino_seccion), exist_ok=True)
        escribir(destino_seccion, pagina_seccion(idioma, ruta, html))
    print('  y', len(SECCIONES), 'secciones:', ', '.join(url_seccion(idioma, r) for r in SECCIONES))

destino = os.path.join(RAIZ, 'index.html')
pagina, prueba = montar('es')
pagina, prueba = inyectar_paginas('es', pagina), inyectar_paginas('es', prueba)
escribir(destino, pagina)
print('index.html listo:', os.path.getsize(destino), 'bytes')
secciones('es', pagina)
if '--prueba' in sys.argv:
    escribir(os.path.join(AQUI, 'prueba.html'), prueba)
    print('prueba.html listo (incluye window.__ajz)')
destino_en = os.path.join(RAIZ, 'en', 'index.html')
if TR:
    os.makedirs(os.path.dirname(destino_en), exist_ok=True)
    pagina, prueba = montar('en')
    pagina, prueba = inyectar_paginas('en', pagina), inyectar_paginas('en', prueba)
    escribir(destino_en, pagina)
    print('en/index.html listo:', os.path.getsize(destino_en), 'bytes')
    secciones('en', pagina)
    if '--prueba' in sys.argv:
        escribir(os.path.join(AQUI, 'prueba-en.html'), prueba)
        print('prueba-en.html listo (incluye window.__ajz)')
    avisos, pendientes = TR.informe()
    for a in avisos:
        print('AVISO (traducción):', a)
    if pendientes:
        print('Textos sin traducir en la versión en inglés:', len(pendientes), '(se listan con --pendientes)')
        if '--pendientes' in sys.argv:
            for texto, archivo in pendientes:
                print('  ' + archivo + ': ' + json.dumps(texto, ensure_ascii=False))

# ── App instalable: manifiestos, service worker (con la versión de esta compilación) e iconos.
huella = hashlib.sha256(open(destino, 'rb').read())
if TR:
    huella.update(open(destino_en, 'rb').read())
os.makedirs(os.path.join(RAIZ, 'iconos'), exist_ok=True)
for f in ('icono.svg', 'icono-192.png', 'icono-512.png', 'icono-maskable-512.png', 'apple-touch-icon.png', 'compartir.jpg', 'compartir-en.jpg'):
    if not os.path.exists(os.path.join(AQUI, 'pwa', f)):
        continue
    shutil.copyfile(os.path.join(AQUI, 'pwa', f), os.path.join(RAIZ, 'iconos', f))
    huella.update(open(os.path.join(AQUI, 'pwa', f), 'rb').read())
def manifiesto(idioma):
    arriba = '' if idioma == 'es' else '../'
    textos = {
        'es': ('JaqueChess — Ajedrez que te explica cada jugada', 'JaqueChess: juega al ajedrez contra la computadora o contra personas, con un entrenador que explica cada jugada.'),
        'en': ('JaqueChess — Chess that explains every move', 'JaqueChess: play chess against the computer or other people, with a coach that explains every move.')}[idioma]
    return json.dumps({
        'name': textos[0], 'short_name': 'JaqueChess', 'lang': idioma, 'dir': 'ltr', 'description': textos[1],
        'start_url': './#inicio', 'scope': './', 'display': 'standalone', 'orientation': 'any',
        'background_color': '#14100c', 'theme_color': '#14100c', 'categories': ['games', 'education'],
        'icons': [
            {'src': arriba + 'iconos/icono-192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any'},
            {'src': arriba + 'iconos/icono-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any'},
            {'src': arriba + 'iconos/icono-maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'},
            {'src': arriba + 'iconos/icono.svg', 'sizes': 'any', 'type': 'image/svg+xml', 'purpose': 'any'}]}, ensure_ascii=False, indent=2) + '\n'
escribir(os.path.join(RAIZ, 'manifest.webmanifest'), manifiesto('es'))
huella.update(open(os.path.join(RAIZ, 'manifest.webmanifest'), 'rb').read())
if TR:
    escribir(os.path.join(RAIZ, 'en', 'manifest.webmanifest'), manifiesto('en'))
    huella.update(open(os.path.join(RAIZ, 'en', 'manifest.webmanifest'), 'rb').read())
sw = leer(os.path.join('pwa', 'sw.js'))
huella.update(sw.encode())
version = huella.hexdigest()[:12]
escribir(os.path.join(RAIZ, 'sw.js'), sw.replace('__VERSION__', version))
# La página sabe de qué compilación es (la versión del service worker que la guarda): tras publicar,
# «Hay una versión nueva» solo se avisa si la página abierta vino de la copia vieja (ver pwaInit).
for ruta in PAGINAS_HTML:
    texto = open(ruta, encoding='utf-8').read()
    if texto.count('__JC_BUILD__') != 1:
        raise ValueError(ruta + ': falta la marca __JC_BUILD__ de pwaInit (app.js).')
    escribir(ruta, texto.replace('__JC_BUILD__', version))
# ── Buscadores: qué rastrear y el mapa del sitio, con cada página enlazada a su versión en el otro idioma.
escribir(os.path.join(RAIZ, 'robots.txt'),
    'User-agent: *\nAllow: /\nDisallow: /codigo-fuente/\nDisallow: /datos/\n\nSitemap: https://jaquechess.com/sitemap.xml\n')
# Solo las secciones con contenido para quien llega de un buscador (Clasificación y Progreso son personales).
mapa = []
for ruta, d in PAGINAS['rutas'].items():
    if not d['indexar']:
        continue
    alternas = ''.join('<xhtml:link rel="alternate" hreflang="%s" href="%s"/>' % (l, SITIO_WEB + url_seccion(l, ruta)) for l in IDIOMAS)
    if TR:
        alternas += '<xhtml:link rel="alternate" hreflang="x-default" href="%s"/>' % (SITIO_WEB + url_seccion('en', ruta))
    for l in IDIOMAS:
        prioridad = ('1.0' if l == 'es' else '0.9') if ruta == 'inicio' else ('0.8' if l == 'es' else '0.7')
        mapa.append('  <url><loc>%s</loc>%s<changefreq>weekly</changefreq><priority>%s</priority></url>\n' % (SITIO_WEB + url_seccion(l, ruta), alternas, prioridad))
escribir(os.path.join(RAIZ, 'sitemap.xml'),
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
    ''.join(mapa) + '</urlset>\n')
print('manifiestos, sw.js (versión ' + version + '), iconos, robots.txt y sitemap.xml listos')
