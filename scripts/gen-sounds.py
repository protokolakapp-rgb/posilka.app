"""Zvuky Posilky – syntéza (žádné cizí nahrávky, žádné licence). Spuštění: python3 scripts/gen-sounds.py → assets/sounds/*.wav
Mono 22 050 Hz, 16 bit. Hlasitost: signály časovače naplno (−1 dBFS), oslavy −4 dB, rozhraní tiše (−16 dB)."""
import math, os, struct, wave
import numpy as np

SR = 22050
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sounds')

def t(sec): return np.arange(int(SR * sec)) / SR

def env(n, attack=0.005, decay=None, release=0.02):
    e = np.ones(n)
    a = max(1, int(SR * attack)); e[:a] = np.linspace(0, 1, a)
    if decay: e *= np.exp(-np.arange(n) / (SR * decay))
    r = max(1, int(SR * release)); e[-r:] *= np.linspace(1, 0, r)
    return e

def bell(f0, sec, decay, partials=((1, 1), (2.0, .55), (2.76, .4), (5.4, .22), (8.93, .12))):
    x = t(sec); s = np.zeros_like(x)
    for ratio, amp in partials:
        s += amp * np.sin(2 * math.pi * f0 * ratio * x) * np.exp(-x / (decay / max(1, ratio ** .5)))
    return s * env(len(x), .003, None, .05)

def tone(f, sec, shape='sine', decay=None, attack=.005):
    x = t(sec); ph = 2 * math.pi * f * x
    s = np.sin(ph) if shape == 'sine' else (np.sin(ph) + .3 * np.sin(2 * ph) + .12 * np.sin(3 * ph))
    return s * env(len(x), attack, decay)

def pad(s, sec): return np.concatenate([s, np.zeros(int(SR * sec))])

def mix(parts, total):
    out = np.zeros(int(SR * total))
    for at, s in parts:
        i = int(SR * at); out[i:i + len(s)] += s[:len(out) - i]
    return out

def echo(s, delay=.09, fb=.3, n=3):
    out = s.copy()
    for k in range(1, n + 1):
        d = int(SR * delay * k); out[d:] += s[:len(s) - d] * fb ** k
    return out

def save(name, s, db):
    s = s / (np.max(np.abs(s)) or 1) * 10 ** (db / 20)
    with wave.open(os.path.join(OUT, name + '.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b''.join(struct.pack('<h', int(v * 32767)) for v in s))

os.makedirs(OUT, exist_ok=True)
# začátek kola: hluboký gong
save('gong', bell(196, 2.2, 1.1), -1)
# konec kola: boxerský zvonec ding-ding-ding
ding = bell(1046, .5, .35, ((1, 1), (2.76, .35), (5.4, .15)))
save('bell', mix([(0, ding), (.2, ding), (.4, ding)], 1.1), -1)
# odpočet 3-2-1 a „teď“
save('beep', tone(880, .12), -3)
save('go', tone(1320, .35, decay=.25), -1)
# konec pauzy v živém tréninku: dvě stoupající pípnutí
save('rest', mix([(0, tone(660, .14)), (.18, tone(990, .22, decay=.2))], .45), -2)
# oslava: arpeggio C-E-G-C s ozvěnou
notes = [(0, 523.25, .13), (.11, 659.25, .13), (.22, 783.99, .13), (.33, 1046.5, .6)]
save('fanfare', echo(mix([(a, tone(f, d, 'rich', decay=.35 if d > .2 else None)) for a, f, d in notes], 1.2)), -4)
# rozhraní: jemné cvaknutí (odškrtnutá série) a „pop“ (uloženo / přidáno)
x = t(.03); save('tick', np.sin(2 * math.pi * 1800 * x) * np.exp(-x / .006) * env(len(x), .001), -16)
x = t(.09); f = np.linspace(520, 940, len(x)); save('pop', np.sin(2 * math.pi * np.cumsum(f) / SR) * env(len(x), .003, .04), -14)
print('hotovo:', sorted(os.listdir(OUT)))
