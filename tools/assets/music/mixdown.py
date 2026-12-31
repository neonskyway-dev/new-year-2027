# Mixdown of the rendered buses. Every parameter that matters is in P so variants can be compared.
import numpy as np, sys, json, os, time, copy
from engine import *
LEN = 37.0; N_ = int(LEN * SR)
HALL = hall(); LONG = hall((5.2, 4.6, 3.2, 1.6), .03, 7., 4, .2)
P0 = dict(fader={'koto': 3.0, 'str': -2.5, 'lead': -4.2, 'harp': -3, 'piano': -1.5, 'flute': 2.5, 'taiko': -1.2, 'brass': 1.5, 'bell': 0, 'low': 0, 'cym': 3, 'spark': 3},
          leadeq=[('hp', 170), ('pk', 420, -1.5, .8), ('pk', 2700, -3.0, .8), ('hs', 6000, 1.5)], shelf=3.0, air=2.5, pres=0., wet=8., name=-11.2, final=-13.2, ratio=1.25, mud=-1.6)
def bus_table(p):
    return {
 'bell':  (1.00, [('hp', 45), ('pk', 330, 1.5, .8)], .10, .34), 'fx': (1., [], .3, .2), 'glass': (1.0, [('hp', 250)], .25, .55), 'low': (1.0, [('hp', 34), ('pk', 220, 2, .8)], .30, 0),
 'koto':  (1.00, [('hp', 120), ('pk', 260, 2.0, .9), ('pk', 3300, -2.5, .8), ('hs', 7200, -2.5)], .20, .10), 'piano': (1.0, [('hp', 38), ('pk', 300, -3.0, .8), ('hs', 5000, 1.5)], .22, .04), 'harp': (1., [('hp', 110)], .32, .05),
 'str':   (1.00, [('hp', 34), ('pk', 300, -2.6, .7), ('hs', 5200, 2.0)], .40, 0), 'lead': (1.0, p['leadeq'], .40, .06), 'brass': (1., [('hp', 60), ('pk', 320, -2.0, .8), ('hs', 4200, 1.5)], .42, 0),
 'spic':  (1., [('hp', 60)], .28, 0), 'taiko': (1., [('hp', 36), ('pk', 190, 2.0, .9)], .26, .05), 'timp': (1., [('hp', 32)], .24, 0), 'cym': (1., [('hp', 220), ('hs', 9000, -2.)], .22, 0), 'spark': (1., [('hp', 500)], .26, .40), 'flute': (1., [('hp', 220), ('pk', 2500, -1.5, 1.)], .40, .06)}

def eq(x, L):
    for e in L: x = filt(x, 'highpass', e[1], 2) if e[0] == 'hp' else peq(x, *e[1:]) if e[0] == 'pk' else shelf(x, *e[1:])
    return x
SEC = [('night', 0, 4), ('dawn', 4, 6), ('burst', 6, 9), ('gates', 10, 13), ('hush', 13, 14), ('NAME', 14, 19.5), ('letter', 20, 26), ('final', 26, 29.5), ('tail', 30, 34)]
def render(B, p, verbose=False):
    dry = np.zeros((N_, 2), np.float32); s1 = dry.copy(); s2 = dry.copy(); stems = {}; T = bus_table(p)
    for k in B: g, E, a_, b_ = T[k]; x = eq(B[k], E) * g * 10 ** (p['fader'].get(k, 0) / 20); stems[k] = x; dry += x; s1 += x * a_; s2 += x * b_
    wa = np.interp(np.arange(N_) / SR, [0, 9.6, 10.0, 12.9, 13.05, 40], [1, 1, .42, .42, 1, 1]).astype(np.float32)[:, None]          # drier while the gates rush past
    mix = dry + wa * (conv(filt(s1, 'highpass', 90, 1), HALL) * .055 + conv(filt(s2, 'highpass', 110, 1), LONG) * .050) * p['wet']
    lowb = filt(filt(mix, 'highpass', 42, 2), 'lowpass', 150, 2); har = np.tanh(lowb * 5) / 5; mix = mix + filt(filt(har, 'highpass', 170, 2), 'lowpass', 720, 2) * 1.5   # audible bass on phone speakers
    mix = filt(mix, 'highpass', 30, 2); mix = peq(mix, 260, p['mud'], .7); mix = peq(mix, 2900, p['pres'], .8); mix = shelf(mix, 5200, p['shelf']); mix = shelf(mix, 11000, p['air']); mix = mix / np.abs(mix).max() * .8
    mix = comp(mix, -18, p['ratio'], .03, .30)
    # conductor: section targets (LUFS), interpolated as a gain ride
    TG = [(1.0, 4.0, -21.5), (4.2, 5.4, -20.0), (6.0, 7.8, -14.2), (8.2, 9.8, -17.6), (10.0, 11.0, -17.0), (11.0, 12.0, -15.0), (12.0, 13.0, -12.4), (13.15, 13.8, -24.0), (14.0, 16.9, p['name']), (17.0, 19.4, p['name'] - 1.2), (20.2, 22.9, -17.6), (23.0, 24.4, -16.8), (24.6, 25.8, -15.0), (26.0, 28.9, p['final']), (29.0, 31.0, p['final'] - 2.8)]
    px, py = [0.], []
    for a_, b_, tg in TG:
        d_ = float(np.clip(tg - lufs(mix[int(a_ * SR):int(b_ * SR)]), -14, 14)); py += [d_] if not py else []; w_ = min(.35, (b_ - a_) * .3)
        px += [a_ + (w_ if a_ not in (6.0, 14.0, 26.0) else -.012), b_ - (w_ if b_ not in (13.0,) else .0)]; py += [d_, d_]
    px += [LEN]; py += [py[-1]]; mix = mix * (10 ** (np.interp(np.arange(N_) / SR, px, py) / 20))[:, None].astype(np.float32)
    fade = np.ones(N_, np.float32); f0_, f1_ = int(33.2 * SR), int(36.8 * SR); fade[f0_:f1_] = np.cos(np.linspace(0, np.pi / 2, f1_ - f0_)) ** 1.6; fade[f1_:] = 0; mix *= fade[:, None]
    g_ = 10 ** ((p['name'] - .2 - lufs(mix[int(14 * SR):int(17 * SR)])) / 20); mix = limiter(mix * g_, .84)
    if verbose:
        print('LUFS', round(lufs(mix), 2), 'peak', round(float(np.abs(mix).max()), 3)); print('%-7s' % 'bus' + ''.join('%8s' % s[0] for s in SEC))
        for k, v in list(stems.items()) + [('MIX', mix)]:
            r = ''
            for _, a_, b_ in SEC: l = lufs(v[int(a_ * SR):int(b_ * SR)]); r += '%8s' % ('.' if l < -60 or not np.isfinite(l) else '%.1f' % l)
            print('%-7s' % k + r)
    return mix
def variant(**kw):
    p = copy.deepcopy(P0); f = kw.pop('fader', {}); p['fader'].update(f); p.update(kw); return p
def main(p=None, out='mix.wav', verbose=True):
    B = dict(np.load(S + 'buses.npz')); m = render(B, p or P0, verbose); sf.write(S + out, m, SR, subtype='PCM_24'); return m
if __name__ == '__main__': main()
