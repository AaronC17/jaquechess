#!/usr/bin/env python3
"""Genera pwa/compartir.jpg (1200 x 630), la imagen que se ve al compartir jaquechess.com en WhatsApp,
Facebook o X. Sale de la propia app: el tablero con una jugada brillante, la marca, el lema y las notas.

Uso (desde codigo-fuente/, con la app servida):
  python3 build.py --prueba
  node ../servidor.js 8080        (en otra ventana)
  python3 herramientas/generar_compartir.py [http://127.0.0.1:8080/]        -> pwa/compartir.jpg
  python3 herramientas/generar_compartir.py --en [http://127.0.0.1:8080/]   -> pwa/compartir-en.jpg (inglés)
Necesita Playwright (pip install playwright; playwright install chromium) y Pillow.
Con la variable CHROME puedes indicar otro navegador Chromium. Después ejecuta build.py."""
import os
import sys
import base64
from PIL import Image
from playwright.sync_api import sync_playwright

AQUI = os.path.dirname(os.path.abspath(__file__))
ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
BASE = ARGS[0] if ARGS else 'http://127.0.0.1:8080/'
EN = '--en' in sys.argv
OUT = os.path.join(AQUI, '..', 'pwa', 'compartir-en.jpg' if EN else 'compartir.jpg')
TEXTOS = {
    'lema': 'Chess that explains every move' if EN else 'Ajedrez que te explica cada jugada',
    'claim': ('Play, learn and analyze your games <b style="color:#f2c276">for&nbsp;free</b>. <b style="color:#f2c276">No limits.</b>' if EN else
              'Juega, aprende y analiza tus partidas <b style="color:#f2c276">gratis</b>. <b style="color:#f2c276">Sin límites.</b>')}
TMP = OUT + '.png'
PGN = '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#'
with sync_playwright() as p:
    opts = {'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}
    if hasattr(os, 'geteuid') and os.geteuid() == 0:
        opts['args'] = ['--no-sandbox']  # Chromium no arranca como root sin esto (contenedores Linux).
    b = p.chromium.launch(**opts)
    ctx = b.new_context(viewport={'width': 1500, 'height': 1000}, device_scale_factor=2)
    ctx.add_init_script("localStorage.setItem('ajz-set', JSON.stringify({appearance:'dark', bar:false, coords:true}))")
    pg = ctx.new_page()
    pg.goto(BASE + ('codigo-fuente/prueba-en.html#analizar' if EN else 'codigo-fuente/prueba.html#analizar')); pg.wait_for_timeout(1500)
    pg.fill('#impTxt', PGN); pg.click('#bImp')
    for _ in range(90):
        pg.wait_for_timeout(1000)
        if pg.evaluate("(() => { const G = window.__ajz.G; for (let i = 0; i <= G.ucis.length; i++) if (!G.an[i]) return false; return true })()"): break
    pg.evaluate("window.__ajz.setView(9)"); pg.wait_for_timeout(1500)
    pg.evaluate("for (const s of document.querySelectorAll('svg')) { try { s.pauseAnimations(); s.setCurrentTime(3.9); } catch (e) {} }")
    board = base64.b64encode(pg.locator('#frame').screenshot()).decode()
    # Tarjeta 1200x630 encima de la app, con sus fuentes y símbolos.
    pg.set_viewport_size({'width': 1200, 'height': 630})
    pg.evaluate("""([img, T]) => {
      const d = document.createElement('div');
      d.id = 'shareCard';
      d.innerHTML = `
      <div style="position:absolute;inset:0;background:radial-gradient(ellipse 90% 120% at 12% 0%,#3a2617 0%,#1f150e 46%,#120c08 100%)"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(circle at 78% 52%,#f2c2761f,transparent 46%)"></div>
      <div style="position:absolute;left:72px;top:66px;width:520px;display:flex;flex-direction:column;gap:22px">
        <div style="display:flex;align-items:center;gap:16px">
          <svg viewBox="0 0 96 96" width="66" height="66"><use href="#jcActual"/></svg>
          <svg viewBox="0 0 262 49" width="236" height="44" style="color:#fff3dc;translate:0 10%"><use href="#jcNombre"/></svg>
        </div>
        <div style="font:700 56px/1.05 'Space Grotesk',Inter,sans-serif;letter-spacing:-.025em;color:#fff3dc;margin-top:18px">${T.lema}</div>
        <div style="font:500 25px/1.38 Inter,sans-serif;color:#d8c4a8">${T.claim}</div>
        <div style="display:flex;gap:10px;margin-top:6px">${['maestra','excelente','muybueno','bueno','malo','grave'].map(i => '<svg viewBox="0 0 48 48" width="40" height="40"><use href="#nota-' + i + '"/></svg>').join('')}</div>
      </div>
      <div style="position:absolute;left:72px;bottom:54px;font:700 26px Inter,sans-serif;color:#f2c276;letter-spacing:.01em">jaquechess.com</div>
      <img src="data:image/png;base64,${img}" style="position:absolute;right:64px;top:50%;width:486px;height:486px;transform:translateY(-50%);border-radius:12px;box-shadow:0 24px 60px #000a,0 6px 18px #0008">`;
      Object.assign(d.style, { position: 'fixed', left: '0', top: '0', width: '1200px', height: '630px', zIndex: 99999, overflow: 'hidden' });
      document.body.append(d);
    }""", [board, TEXTOS])
    pg.wait_for_timeout(700)
    pg.evaluate("for (const s of document.querySelectorAll('#shareCard svg')) { try { s.pauseAnimations(); s.setCurrentTime(3.9); } catch (e) {} }")
    pg.locator('#shareCard').screenshot(path=TMP, type='png')
    b.close()
Image.open(TMP).convert('RGB').resize((1200, 630), Image.LANCZOS).save(OUT, quality=86, optimize=True, progressive=True)
os.remove(TMP)
print('Imagen para compartir lista:', OUT)
