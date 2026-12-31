# Small offline orchestra: sampler, bell/taiko synthesis, convolution hall, mastering.
import os; WORK = os.environ.get('NY_WORK') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../.work'); PUBLIC = os.environ.get('NY_PUBLIC') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public')
import numpy as np, soundfile as sf, json, re, os, functools
from scipy import signal
S = WORK + '/samples/'
SR = 44100
IDX = json.load(open(S + 'index.json'))
VEL = {'ppp': .1, 'pp': .2, 'p': .32, 'mp': .45, 'mf': .6, 'f': .8, 'ff': .95, 'fff': 1.0, 'v1': .3, 'v2': .7, 'v3': .9, 'v4': 1.0}

def velof(f):
    b = os.path.basename(f).lower()
    m = re.findall(r'_(ppp|pp|p|mp|mf|fff|ff|f|v\d)\d?(?=_|\.|$)', b)
    return VEL.get(m[0], .6) if m else .6

@functools.lru_cache(maxsize=400)
def load(f):
    x, sr = sf.read(f, dtype='float32', always_2d=True)
    if sr != SR: x = signal.resample_poly(x, SR // 300, sr // 300, axis=0).astype(np.float32)
    if x.shape[1] == 1: x = np.repeat(x, 2, 1)
    return x

class Inst:
    """one articulation folder. pitch = label + measured octave offset + measured cents"""
    def __init__(s, folder, pat=None, norm='rms', win=(.15, 1.6)):
        s.e = []
        ents = [r for r in IDX[folder] if r['label'] is not None and (pat is None or re.search(pat, os.path.basename(r['file'])))]
        offs = [r['oct'] for r in ents]; o = max(set(offs), key=offs.count)
        cm = float(np.median([r['cents'] for r in ents]))
        for r in ents:
            c = r['cents'] if abs(r['cents'] - cm) < 26 and r['oct'] == o else cm
            s.e.append(dict(f=r['file'], p=r['label'] + o + c / 100, v=velof(r['file']), on=r['on']))
        s.norm, s.win, s.g = norm, win, {}
    def pick(s, midi, vel, shift=0, skip=0):
        t = midi + shift; d = sorted({round(abs(e['p'] - t), 2) for e in s.e}); d = d[min(skip, len(d) - 1)]
        c = [e for e in s.e if abs(abs(e['p'] - t) - d) < .02]; return min(c, key=lambda e: abs(e['v'] - vel))
    def gain(s, e):
        if e['f'] not in s.g:
            x = load(e['f']); i = int(e['on'] * SR)
            if s.norm == 'rms': y = x[i + int(s.win[0] * SR):i + int(s.win[1] * SR)]; r = np.sqrt((y ** 2).mean()) * 2.2
            else: r = np.abs(x[i:i + int(.5 * SR)]).max()
            s.g[e['f']] = 1 / max(r, 1e-5)
        return s.g[e['f']]
    def raw(s, midi, dur, vel=.7, shift=0, skip=0, lead=.012, bend=None, seek=0.):
        """pitch-shifted, level-normalised stereo note body"""
        e = s.pick(midi, vel, shift, skip); x = load(e['f']); r = 2 ** ((midi - e['p']) / 12)
        n = int(dur * SR); t = np.arange(n) / SR
        inc = np.full(n, r)
        if bend is not None: inc = inc * 2 ** (np.interp(t, *bend) / 12)
        pos = max(0, (e['on'] - lead + seek) * SR) + np.concatenate([[0], np.cumsum(inc)[:-1]])
        k = pos.astype(np.int64); ok = k < len(x) - 3; k = np.where(ok, np.clip(k, 1, len(x) - 4), 1); f = (pos - np.floor(pos))[:, None].astype(np.float32)
        a, b, c, d = x[k - 1], x[k], x[k + 1], x[k + 2]      # cubic hermite
        y = b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
        return y * ok[:, None] * s.gain(e)

class Mix:
    def __init__(s, length): s.n = int(length * SR); s.b = {}
    def bus(s, name): return s.b.setdefault(name, np.zeros((s.n, 2), np.float32))
    def add(s, name, y, t, gain=1., pan=0.):
        i = int(round(t * SR)); y = y[max(0, -i):]; i = max(i, 0); m = min(len(y), s.n - i)
        if m <= 0: return
        L, R = np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414
        s.bus(name)[i:i + m] += (y[:m] * np.array([L, R], np.float32) * gain).astype(np.float32)

def env(n, att, rel, curve=2.):
    e = np.ones(n, np.float32); a = min(int(att * SR), n); r = min(int(rel * SR), n)
    if a: e[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 1.2
    if r: e[-r:] *= np.cos(np.linspace(0, np.pi / 2, r)) ** curve
    return e[:, None]

def auto(n, t0, pts):
    """piecewise automation in absolute time -> per-sample gain"""
    t = t0 + np.arange(n) / SR; return np.interp(t, [p[0] for p in pts], [p[1] for p in pts]).astype(np.float32)[:, None]

def filt(x, kind, fc, order=2):
    return signal.sosfilt(signal.butter(order, fc, kind, fs=SR, output='sos'), x, axis=0).astype(np.float32)

def shelf(x, fc, db, high=True, q=.707):
    A = 10 ** (db / 40); w = 2 * np.pi * fc / SR; c, sn = np.cos(w), np.sin(w); al = sn / (2 * q); k = 2 * np.sqrt(A) * al; s_ = 1 if high else -1
    b = [A * ((A + 1) + s_ * (A - 1) * c + k), -2 * s_ * A * ((A - 1) + s_ * (A + 1) * c), A * ((A + 1) + s_ * (A - 1) * c - k)]
    a = [(A + 1) - s_ * (A - 1) * c + k, 2 * s_ * ((A - 1) - s_ * (A + 1) * c), (A + 1) - s_ * (A - 1) * c - k]
    return signal.lfilter(np.array(b) / a[0], np.array(a) / a[0], x, axis=0).astype(np.float32)

def peq(x, fc, db, q=1.):
    A = 10 ** (db / 40); w = 2 * np.pi * fc / SR; al = np.sin(w) / (2 * q); c = np.cos(w)
    b = np.array([1 + al * A, -2 * c, 1 - al * A]); a = np.array([1 + al / A, -2 * c, 1 - al / A]); return signal.lfilter(b / a[0], a / a[0], x, axis=0).astype(np.float32)

def hall(rt=(3.2, 2.7, 1.9, 1.05), pre=.024, length=5., seed=1, er=.5, width=1.):
    """synthetic concert hall: band-wise decaying noise + sparse early reflections"""
    g = np.random.default_rng(seed); n = int(length * SR); t = np.arange(n) / SR; ir = np.zeros((n, 2), np.float32)
    edges = [(None, 250), (250, 1600), (1600, 5200), (5200, None)]; lv = (1., 1., .72, .34)
    for (lo, hi), r, l in zip(edges, rt, lv):
        w = g.standard_normal((n, 2)); m = w.mean(1, keepdims=True); w = m * (1 - width) + w * width
        w = filt(w, 'lowpass', hi, 4) if lo is None else filt(w, 'highpass', lo, 4) if hi is None else filt(w, 'bandpass', (lo, hi), 3)
        ir += (w * (10 ** (-3 * t / r))[:, None] * l).astype(np.float32)
    ir *= np.minimum(1, t / .035)[:, None] ** .8                     # diffuse build-up
    e = np.zeros((n, 2), np.float32)
    for k in range(22):
        d = .006 + .085 * g.random() ** 1.3; e[int(d * SR), :] += (np.array([1, 1]) * g.uniform(.3, 1, 2) * g.choice([-1, 1]) * np.exp(-d * 18)).astype(np.float32)
    e = filt(e, 'lowpass', 6500, 1); ir = ir / np.sqrt((ir ** 2).sum(0).mean()) + er * e / np.sqrt((e ** 2).sum(0).mean())
    return np.concatenate([np.zeros((int(pre * SR), 2), np.float32), ir]).astype(np.float32)

def conv(x, ir): return np.stack([signal.fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in (0, 1)], 1).astype(np.float32)

def bonsho(f0=73.42, dur=16., strike=1., seed=2, bright=1.):
    """temple bell: near-degenerate mode pairs give the slow 'uwan-uwan' beating"""
    g = np.random.default_rng(seed); n = int(dur * SR); t = np.arange(n) / SR; y = np.zeros((n, 2))
    #        ratio  level decay  beat(Hz)
    modes = [(1.000, .95, 9.5, .62), (2.008, 1.00, 6.8, .95), (2.995, .62, 4.6, 1.35), (4.02, .50, 3.3, 1.7), (5.06, .33, 2.3, 2.2), (6.02, .30, 1.7, 1.9),
             (7.58, .20, 1.15, 2.7), (9.15, .16, .85, 3.1), (11.2, .11, .60, 2.2), (13.6, .08, .42, 3.4), (16.4, .055, .30, 2.6), (20.1, .035, .2, 3.8)]
    for r, l, d, b in modes:
        f = f0 * r; ph = g.uniform(0, 6.283, 4); l = l * (bright if r > 3.5 else 1); e = np.exp(-t * 3.2 / d) * (1 - np.exp(-t / (.0035 + .010 / r)))
        for c in (0, 1): y[:, c] += l * e * (.62 * np.sin(2 * np.pi * (f - b / 2) * t + ph[0]) + .38 * np.sin(2 * np.pi * (f + b / 2) * t + ph[1] + c * .7))
    th = filt(g.standard_normal((n, 2)), 'bandpass', (90, 900), 2) * np.exp(-t / .028)[:, None] * .9        # wooden log
    y = y + th * strike; y[:int(.002 * SR)] *= np.linspace(0, 1, int(.002 * SR))[:, None]
    return (y / np.abs(y).max()).astype(np.float32)

def taiko(f0=62., dur=1.9, hard=.7, seed=0):
    """nagado-daiko: tense skin, pitch drop, stick slap, body"""
    g = np.random.default_rng(seed); n = int(dur * SR); t = np.arange(n) / SR; y = np.zeros(n)
    drop = f0 * (1 + .55 * hard * np.exp(-t / .024) + .06 * np.exp(-t / .16)); ph = 2 * np.pi * np.cumsum(drop) / SR
    for r, l, d in ((1, 1., .44), (1.498, .50, .22), (2.003, .36, .16), (2.44, .22, .10), (2.98, .16, .08), (3.52, .12, .06), (4.1, .08, .05)): y += l * np.exp(-t / d) * np.sin(ph * r + g.uniform(0, 6.28) * (r > 1))
    sl = filt(g.standard_normal((n, 1)), 'bandpass', (420, 2600), 2)[:, 0] * np.exp(-t / .011) * 2.0 * hard + filt(g.standard_normal((n, 1)), 'bandpass', (140, 700), 2)[:, 0] * np.exp(-t / .05) * .9
    y = np.tanh((y * .9 + sl) * (1.1 + .5 * hard)); y *= np.minimum(1, t / .0012); y = np.stack([y, y], 1)
    y[:, 1] = np.roll(y[:, 1], int(.0004 * SR)); return (y / np.abs(y).max()).astype(np.float32)

def lufs(x):
    import pyloudnorm as pyln
    try: return pyln.Meter(SR).integrated_loudness(x.astype(np.float64))
    except Exception: return -99.

def limiter(x, ceil=.89, look=.004, rel=.12):
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    up = signal.resample_poly(x, 4, 1, axis=0); pk = np.abs(up).max(1).reshape(-1, 4).max(1); g = np.minimum(1, ceil / np.maximum(pk, 1e-9)); L = int(look * SR)
    g = minimum_filter1d(g, 2 * L + 1); a = np.exp(-1 / (rel * SR)); out = np.empty_like(g); s = 1.
    for i in range(len(g)): s = g[i] if g[i] < s else g[i] + (s - g[i]) * a; out[i] = s
    return x * uniform_filter1d(out, L)[:, None]

def comp(x, th=-20, ratio=2., att=.03, rel=.25, knee=8):
    p = filt(x, 'highpass', 90, 1); lv = (p ** 2).mean(1); a1, a2 = np.exp(-1 / (att * SR)), np.exp(-1 / (rel * SR)); s = 0.; e = np.empty_like(lv)
    for i in range(len(lv)): c = a1 if lv[i] > s else a2; s = lv[i] + (s - lv[i]) * c; e[i] = s
    db = 10 * np.log10(e + 1e-10); o = db - th; gr = np.where(o < -knee / 2, 0, np.where(o > knee / 2, o, (o + knee / 2) ** 2 / (2 * knee))) * (1 / ratio - 1)
    return x * (10 ** (gr / 20))[:, None].astype(np.float32)
