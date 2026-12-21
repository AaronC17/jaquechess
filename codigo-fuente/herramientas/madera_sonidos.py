#!/usr/bin/env python3
"""Vuelve más cálidos los golpes de sonidos/original/ y los escribe en sonidos/.

La grabación original deja resonar el tablero unos 200 ms con un tono fijo
(~180 y ~380 Hz), que en altavoces pequeños suena metálico. Aquí cada golpe
conserva su ataque, se amortigua como madera maciza sobre fieltro y recibe un
chasquido seco y breve de madera. Uso: python3 herramientas/madera_sonidos.py
"""
import os, wave
import numpy as np

SR = 24000
AQUI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sonidos')

# nombre: (amortiguación en s, nivel del chasquido, centro del chasquido en Hz)
AJUSTES = {
    'peon1': (.026, .16, 1700), 'peon2': (.026, .16, 1800), 'peon3': (.026, .16, 1650),
    'pieza1': (.032, .18, 1450), 'pieza2': (.032, .18, 1500), 'pieza3': (.032, .18, 1400),
    'jaque': (.040, .22, 1300),
    'roce1': (.018, .10, 2100), 'roce2': (.018, .10, 2000),
}


def banda(x, lo, hi, suave=1.0):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = 1 / (1 + (lo / np.maximum(f, 1)) ** (4 * suave)) / (1 + (f / hi) ** (4 * suave))
    return np.fft.irfft(X * g, len(x))


def procesar(nombre, tau, chasquido, centro):
    with wave.open(os.path.join(AQUI, 'original', nombre + '.wav')) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(float) / 32768
    t = np.arange(len(x)) / SR
    pico = int(np.argmax(np.abs(x)))
    t0 = pico / SR + .004
    # Amortiguación: el ataque queda intacto y la cola cae como madera, sin zumbido.
    env = np.where(t < t0, 1.0, np.exp(-(t - t0) / tau))
    y = x * env
    # Chasquido seco: ruido de banda media con caída de 2 ms, justo en el ataque.
    rng = np.random.default_rng(sum(map(ord, nombre)))
    ruido = rng.standard_normal(len(x))
    inicio = max(0, pico - int(.0015 * SR))
    tt = np.maximum(0, t - inicio / SR)
    ruido *= np.where(t >= inicio / SR, np.exp(-tt / .0022), 0)
    ruido = banda(ruido, centro * .55, centro * 1.9)
    y += ruido / (np.abs(ruido).max() + 1e-9) * chasquido * np.abs(x).max()
    # Un poco más de cuerpo de madera (200–700 Hz) y menos medios nasales.
    y = y + .35 * banda(y, 200, 700) - .25 * banda(y, 900, 1400)
    # Recorte a la parte audible y fundido final de 15 ms.
    fin = min(len(y), int((t0 + 6 * tau) * SR))
    y = y[:fin]
    n = int(.015 * SR)
    y[-n:] *= np.linspace(1, 0, n) ** 2
    y *= .8 / np.abs(y).max() * min(1, np.abs(x).max() / .8)
    with wave.open(os.path.join(AQUI, nombre + '.wav'), 'w') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype('<i2').tobytes())
    return len(y) / SR


if __name__ == '__main__':
    for nombre, args in AJUSTES.items():
        print(nombre, round(procesar(nombre, *args) * 1000), 'ms')
