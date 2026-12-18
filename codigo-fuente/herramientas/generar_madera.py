"""Regenera las dos muestras de madera originales con Playwright y Pillow.
Se distribuyen con el código fuente: build.py no necesita un navegador.
"""
import base64
from io import BytesIO
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

DESTINO = Path(__file__).resolve().parents[1] / 'texturas'
# El margen de 16 evita que el desplazamiento tome muestras transparentes.
VETA = """<svg xmlns="http://www.w3.org/2000/svg" width="320" height="224" viewBox="16 16 320 224" preserveAspectRatio="none">
  <filter id="v" color-interpolation-filters="sRGB" x="0" y="0" width="1" height="1">
    <feTurbulence type="fractalNoise" baseFrequency=".005 .073" numOctaves="4" seed="31" result="anillos"/>
    <feTurbulence type="fractalNoise" baseFrequency=".056 .48" numOctaves="2" seed="9"/>
    <feComposite in2="anillos" operator="arithmetic" k2=".46" k3=".54" result="fibra"/>
    <feTurbulence type="fractalNoise" baseFrequency=".006 .017" numOctaves="2" seed="14" result="onda"/>
    <feDisplacementMap in="fibra" in2="onda" scale="28" xChannelSelector="G" yChannelSelector="R"/>
    <feColorMatrix values=".65 0 0 0 .175 .65 0 0 0 .175 .65 0 0 0 .175 0 0 0 0 1"/>
  </filter><path filter="url(#v)" d="M0 0h352v256H0z"/>
</svg>"""
FIBRA = """<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48">
  <filter id="f" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency=".47 .048" numOctaves="2" seed="17"/>
    <feColorMatrix values="0 0 0 0 .66 0 0 0 0 .42 0 0 0 0 .21 .78 0 0 0 -.405"/>
  </filter><path filter="url(#f)" d="M0 0h48v48H0z"/>
</svg>"""

if __name__ == '__main__':
    DESTINO.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        for name, svg in [('veta', VETA), ('fibra', FIBRA)]:
            data = page.evaluate("""async svg => {
                const img = new Image(), c = document.createElement('canvas');
                img.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
                await img.decode();
                c.width = img.width; c.height = img.height;
                c.getContext('2d').drawImage(img, 0, 0);
                return c.toDataURL().split(',')[1];
            }""", svg)
            im = Image.open(BytesIO(base64.b64decode(data)))
            im.save(DESTINO / (name + '.webp'), lossless=True, method=6)
        browser.close()
