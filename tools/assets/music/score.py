# "Hatsuhikari" - original score for NEW YEAR 2027. 60 BPM grid (1 beat = 1 s); 14 s onward flows in 6/8 (bar = 1.5 s).
import numpy as np, sys, json, time
from engine import *
rng = np.random.default_rng(2027); T0 = time.time()
LEN = 37.0; M = Mix(LEN)
NN = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
def n(s):
    p = NN[s[0]]; i = 1
    while s[i] in '#b': p += 1 if s[i] == '#' else -1; i += 1
    return p + 12 * (int(s[i:]) + 1)
hum = lambda s=.006: float(rng.normal(0, s))

# ---------------------------------------------------------------- instruments
vln = Inst('vsco_Strings_Violin_Section_susVib'); vla = Inst('vsco_Strings_Viola_Section_susvib'); vc = Inst('vsco_Strings_Cello_Section_susvib')
cb = Inst('vsco_Strings_Solo_Contrabass_SusVib'); hn = Inst('vsco_F_Horn_sus'); tb = Inst('vsco_Tenor_Trombone_sus'); tba = Inst('vsco_Tuba_sus')
vlt = Inst('vsco_Strings_Violin_Section_Trem'); vat = Inst('vsco_Strings_Viola_Section_trem'); vcs = Inst('vsco_Strings_Cello_Section_spic', norm='peak'); vas = Inst('vsco_Strings_Viola_Section_spic', norm='peak'); vls = Inst('vsco_Strings_Violin_Section_Spic', norm='peak')
sv = Inst('vsco_Strings_Solo_Violin_Arco_Vib'); fl = Inst('vsco_Flute_susvib'); fle = Inst('vsco_Flute_expvib')
kt = Inst('vcsl_Zithers_Dan_Tranh', r'^Normal_[A-G]#?\d_', norm='peak'); ktv = Inst('vcsl_Zithers_Dan_Tranh', r'^Vibrato', norm='peak')
pno = Inst('vcsl_Grand_Piano_Steinway_B_Sus', norm='peak'); hp = Inst('vcsl_Concert_Harp', norm='peak')
glk = Inst('vsco_Percussion_Glock', norm='peak'); hc = Inst('vcsl_Hand_Chimes', norm='peak'); wg = Inst('vcsl_Wine_Glasses_Sustains', win=(1., 5.)); tub = Inst('vcsl_Tubular_Bells_2', norm='peak')

SEEK = {}
def sus(bus, ins, note, t, d, g, pan=0., att=.12, rel=.35, dyn=None, vel=.7, early=.05, layers=1, spread=.16):
    """sustained ensemble note. dyn: automation in absolute time; layers: extra desks played from neighbouring samples"""
    m = n(note) if isinstance(note, str) else note
    for k in range(layers):
        tt = t - early + (0 if k == 0 else abs(hum(.014))); L = d + early + rel * .6
        y = ins.raw(m + (0 if k == 0 else hum(.05)), L, vel, skip=k, lead=.02, seek=SEEK.get(id(ins), 0.) + (.09 * k if id(ins) in SEEK else 0))
        e = env(len(y), att * (1 + .25 * k), rel)
        if dyn is not None: e = e * auto(len(y), tt, dyn)
        M.add(bus, y * e, tt, g / layers ** .6, pan + (k - (layers - 1) / 2) * spread)

for _i, _s in ((vln, .62), (vla, .30), (vc, .26), (cb, .22), (sv, .16), (hn, .05), (tb, .07), (vlt, .12), (vat, .12)): SEEK[id(_i)] = _s
def accent(note, t, g, pan=-.3):
    """short bow stroke under a melody note: gives the section its consonant"""
    m = n(note) if isinstance(note, str) else note; y = vls.raw(m, .5, .9, lead=.004); M.add('lead', y * env(len(y), .001, .25), t, g, pan)

def koto(note, t, g=.5, vel=.8, dur=4., orn=None, pan=-.12, dark=3, damp=None, bus='koto'):
    """played from a string tuned a few steps higher and slowed down: longer, darker body like a 13-string koto.
       orn: 'hiki' = upper grace (press then release), 'oshi' = bend up from a semitone below, 'yuri' = left-hand vibrato"""
    m = n(note) if isinstance(note, str) else note; b = None
    if orn == 'oshi': b = ([0, .045, .13, .19], [-1.0, -1.0, -.12, 0])
    if orn == 'hiki': b = ([0, .05, .30, .38, .55], [0, 0, 0, .9, 0])
    if orn == 'yuri': q = np.arange(0, dur, .02); b = (q, np.where(q > .22, .20 * np.sin(2 * np.pi * 5.1 * (q - .22)) * np.clip((q - .22) / .3, 0, 1) * np.exp(-q / 1.6), 0))
    y = kt.raw(m, dur, vel, shift=dark, lead=.002, bend=b); y = y * env(len(y), .0008, min(.6, dur * .4))
    if damp: y = y * np.exp(-np.maximum(0, np.arange(len(y)) / SR - damp) * 9)[:, None].astype(np.float32)
    M.add(bus, y, t + hum(.003), g * (.93 + .14 * rng.random()), pan + (m - 72) * .010)

def piano(note, t, g=.4, vel=.6, dur=5., pan=.10):
    m = n(note) if isinstance(note, str) else note; y = pno.raw(m, dur, vel, lead=.003); M.add('piano', y * env(len(y), .001, min(1.2, dur * .5)), t + hum(.004), g, pan + (m - 60) * .009)

def harp(note, t, g=.35, dur=3.5): m = n(note) if isinstance(note, str) else note; y = hp.raw(m, dur, .6, lead=.002); M.add('harp', y * env(len(y), .001, 1.), t + hum(.003), g, -.42 + (m - 60) * .006)
def bell(ins, note, t, g=.2, dur=5., pan=.2): m = n(note) if isinstance(note, str) else note; y = ins.raw(m, dur, .6, lead=.002); M.add('spark', y * env(len(y), .001, dur * .5), t, g, pan)
def one(bus, f, t, g, pan=0., seek=0., dur=None, att=.0, rel=.4, rate=1., align=None, tilt=None):
    x = load(S + 'x/' + f); x = x[int(seek * SR):]
    if rate != 1.: k = np.arange(0, len(x) - 1, rate); i = k.astype(int); fr = (k - i)[:, None]; x = (x[i] * (1 - fr) + x[i + 1] * fr).astype(np.float32)
    if dur: x = x[:int(dur * SR)]
    x = x / np.abs(x).max() * env(len(x), att, rel)
    if tilt: x = shelf(x, *tilt)
    if align == 'peak': e = np.convolve(np.abs(x).mean(1), np.ones(2205) / 2205, 'same'); t = t - e.argmax() / SR
    M.add(bus, x, t, g, pan)
def drum(t, g, f0=62., hard=.8, pan=0., seed=0, real=.55):
    f0 = 73.42 if f0 < 64 else 73.42 if f0 < 70 else 110.0; M.add('taiko', taiko(f0, 1.9, hard, seed), t, g * .8, pan)
    r = 'vsco_ethnic_giant/mallet_EthnicLargeMallet_hit_ff_%d.wav' % (1 + seed % 2) if hard > .6 else 'vsco_ethnic_giant/mallet_EthnicLargeMallet_hit_mf_1.wav'
    one('taiko', r, t, g * real, pan * .6)

# ================================================================= I. the last bell of the year (0-4)
M.add('bell', bonsho(73.42, 15., 1., 2, 1.25), 1.0, .62)
b = bonsho(73.42, 6., .0, 5, 1.6)[::-1]; k = int(.98 * SR); M.add('fx', b[-k:] * np.linspace(0, 1, k)[:, None] ** 3.2, .02, .16)         # inhale before the strike
for nt, g, p in (('D5', .030, -.4), ('A5', .026, .4), ('D6', .012, 0)): sus('glass', wg, nt, .15, 6.1, g * 3.2, p, att=1.2, rel=1.6, early=0)
sus('low', cb, 'D2', 1.2, 4.9, .20, .1, att=1.3, rel=.7, dyn=[(1, .35), (4, .6), (6, 1)], vel=.3); sus('low', vc, 'D3', 2.2, 3.9, .11, .25, att=1.5, rel=.6, dyn=[(2, .4), (4, .7), (6, 1)], vel=.3)
sus('low', vc, 'A2', 2.6, 3.4, .09, .35, att=1.4, rel=.6, dyn=[(2, .4), (6, 1)], vel=.3)
koto('D3', 2.0, .30, .5, 6); koto('Bb4', 2.0, .50, .8, 3.4, None); koto('A4', 2.5, .46, .7, 3.6, 'yuri'); koto('Eb4', 3.0, .47, .7, 3.0); koto('D4', 3.5, .48, .7, 4.0, 'yuri'); koto('A3', 3.75, .30, .5, 4.0)

# ================================================================= II. first light (4-10)
cr = [(3.9, .16), (5.0, .42), (5.95, 1.0), (6.1, 1.0), (7.6, .72), (8.6, .60), (10.1, .40)]
for ins, nt, t, d, g, p in ((vla, 'G3', 4, 2, .13, .15), (vla, 'B3', 4, 2, .13, .25), (vlt, 'D4', 4, 2, .10, -.2), (vlt, 'G4', 4, 2, .09, -.35), (vln, 'B4', 4.5, 1.5, .10, -.4), (vlt, 'D5', 5, 1, .10, -.45),
                            (vc, 'G2', 4, 2, .15, .4), (vc, 'D3', 4, 2, .13, .3), (cb, 'D2', 4, 2.05, .15, .3)): sus('str', ins, nt, t, d, g * 1.25, p, att=.6, rel=.25, dyn=cr, vel=.6, layers=2 if ins in (vla, vc) else 1)
sus('brass', hn, 'D3', 4.5, 1.5, .10, -.3, att=.35, rel=.2, dyn=cr); sus('brass', hn, 'A3', 5.0, 1.0, .12, -.25, att=.3, rel=.2, dyn=cr); sus('brass', hn, 'D4', 5.5, .5, .13, -.2, att=.18, rel=.2, dyn=cr)
piano('G2', 4.0, .16, .4, 3); piano('D3', 4.0, .13, .4, 3)
for i, nt in enumerate(('D3', 'G3', 'B3', 'D4', 'G4', 'B4', 'D5', 'G5')): piano(nt, 4.0 + i * .125, .13 + i * .004, .4, 3)
for i, nt in enumerate(('D4', 'E4', 'A4', 'B4', 'D5', 'E5', 'A5', 'B5')): koto(nt, 5.0 + i * .125, .20 + .035 * i, .7, 2.5)
one('timp', 'vsco_Percussion_Timpani/Rolls_Timpani2_Roll_v5_rr1_Sum.wav', 4.7, .20, .05, dur=1.42, att=1.25, rel=.14, rate=1.0)
one('cym', 'vcsl_Suspended_Cymbal_1/susCymb1_cresc_2s.wav', 6.0, .20, .1, align='peak')
# sunburst on D major
drum(6.0, .34, 58, .55, 0, 1); one('timp', 'vcsl_Bass_Drum_2/bassdrum_hit_f.wav', 6.0, .30, 0)
for i, nt in enumerate(('D3', 'F#3', 'A3', 'D4', 'F#4', 'A4', 'D5', 'F#5', 'A5', 'D6', 'F#6', 'A6')): harp(nt, 5.62 + i * .034, .16 + i * .012)
for ch, t, d in ((('D2', 'D3', 'A3', 'D4', 'F#4', 'A4'), 6, 2), (('C#2', 'E3', 'A3', 'C#4', 'E4', 'A4'), 8, 1), (('B1', 'D3', 'F#3', 'B3', 'D4', 'F#4'), 9, 1.15)):
    for nt, ins, g, p, l in zip(ch, (cb, vc, vc, vla, vla, vln), (.20, .17, .15, .14, .14, .11), (.3, .45, .35, .15, .2, -.2), (1, 2, 2, 2, 2, 2)): sus('str', ins, nt, t, d, g * 1.2, p, att=.10 if t == 6 else .16, rel=.5, dyn=cr, layers=l)
for nt, t, d in (('D3', 6, 2), ('A3', 6, 2), ('F#4', 6, 2), ('E3', 8, 1), ('C#4', 8, 1), ('D3', 9, 1.1), ('B3', 9, 1.1)): sus('brass', hn, nt, t, d, .115, -.25, att=.07, rel=.5, dyn=cr)
th1 = (('D5', 6.0, .75), ('A5', 6.75, 1.25), ('B5', 8.0, .25), ('A5', 8.25, .5), ('F#5', 8.75, .5), ('E5', 9.25, .85))
for nt, t, d in th1:
    sus('lead', vln, nt, t, d, .30, -.35, att=.07, rel=.30, dyn=cr, vel=.8, layers=2); sus('lead', vln, n(nt) - 12, t, d, .15, -.15, att=.07, rel=.30, dyn=cr, vel=.8)
for nt, t in (('D5', 6.0), ('D4', 6.0), ('A5', 6.75), ('B5', 8.0), ('A5', 8.25), ('F#5', 8.75), ('E5', 9.25)): koto(nt, t, .30, .8, 3)
for nt, t, g in (('A5', 6.0, .20), ('D6', 6.03, .16), ('F#6', 6.06, .13), ('A5', 6.75, .10), ('D6', 7.5, .08)): bell(glk, nt, t, g, 4)
piano('D2', 6, .30, .7, 4); piano('D3', 6, .24, .7, 4)
for i, nt in enumerate(('A3', 'D4', 'F#4', 'A4', 'D5', 'A4', 'F#4', 'A4', 'A3', 'C#4', 'E4', 'A4', 'B3', 'D4', 'F#4', 'B4')): piano(nt, 6.0 + i * .25, .14, .5, 2.5)

# ================================================================= III. through the gates (10-13), then the held breath (13-14)
bd = [(9.4, .30), (10.0, .42), (11.0, .56), (12.0, .78), (12.95, 1.05), (13.02, .0)]
pat = {9: ('B3', 'D4', 'F#4', 'A4'), 10: ('G3', 'D4', 'G4', 'B4'), 10.5: None, 11: ('A3', 'E4', 'A4', 'B4')}
seq = [(9.5, 'F#4'), (9.75, 'A4')] + [(10 + i * .25, x) for i, x in enumerate(('D4', 'G4', 'A4', 'B4', 'D5', 'B4', 'A4', 'B4', 'E4', 'A4', 'B4', 'D5', 'E5', 'D5', 'B4', 'E5'))][:8] + [(11 + i * .25, x) for i, x in enumerate(('E4', 'A4', 'B4', 'E5'))] \
    + [(12 + i * .125, x) for i, x in enumerate(('B4', 'D5', 'F#5', 'B5', 'A5', 'F#5', 'D5', 'F#5'))]
seq = [(t, x) for t, x in seq if t < 13]
for t, x in seq: koto(x, t, .24 + .16 * max(0, (t - 9.5) / 3.5), .8, 1.6)
for t, x in ((10, 'D4'), (10.5, 'D5'), (11, 'E4'), (11.5, 'E5'), (12, 'F#4'), (12.5, 'E5')): piano(x, t, .13 + .04 * (t - 10), .6, 1.6)
for t, a, c_ in ((10, 'G2', 'D3'), (11, 'A2', 'E3'), (12, 'B2', 'F#3'), (12.5, 'C#3', 'E3')): piano(a, t, .18 + .05 * (t - 10), .6, 1.5); piano(n(a) - 12, t, .15 + .05 * (t - 10), .6, 1.5)
for i in range(24):       # driving low strings, sixteenths
    t = 10 + i * .125; r = 'G2' if t < 11 else 'A2' if t < 12 else 'B2' if t < 12.5 else 'C#3'; ac = 1. if i % 4 == 0 else .62 if i % 2 == 0 else .42
    y = vcs.raw(n(r), .42, .8, lead=.006); M.add('spic', y * env(len(y), .002, .2) * auto(len(y), t, bd), t + hum(.004), .30 * ac, .4)
    if i % 2 == 0 or t >= 12: y = vas.raw(n(r) + 12, .40, .8, lead=.006); M.add('spic', y * env(len(y), .002, .2) * auto(len(y), t, bd), t + hum(.004), .24 * ac, .15)
for ch, t, d in ((('G1', 'G2', 'D3', 'B3', 'D4', 'G4'), 10, 1), (('A1', 'A2', 'E3', 'A3', 'D4', 'E4'), 11, 1), (('B1', 'B2', 'F#3', 'B3', 'D4', 'F#4'), 12, .5), (('A1', 'C#3', 'E3', 'A3', 'C#4', 'E4'), 12.5, .5)):
    for nt, ins, g, p in zip(ch, (cb, vc, vc, vla, vla, vln), (.17, .14, .14, .14, .13, .12), (.3, .45, .35, .15, .2, -.2)): sus('str', ins, nt, t, d, g * 1.25, p, att=.14, rel=.12, dyn=bd, layers=2 if ins is not cb else 1)
    for nt in ch[2:5:2]: sus('brass', hn, nt, t, d, .13, -.25, att=.08, rel=.12, dyn=bd)
    sus('brass', tb, ch[1], t, d, .10, .3, att=.08, rel=.12, dyn=[(10, .0), (11.5, .3), (12.95, 1.), (13.02, 0)])
for nt, t, d in (('B4', 10, .5), ('D5', 10.5, .5), ('E5', 11, .5), ('A5', 11.5, .5), ('B5', 12, .5), ('C#6', 12.5, .5)): sus('lead', vlt, nt, t, d, .22, -.35, att=.05, rel=.10, dyn=bd); sus('lead', vln, n(nt) - 12, t, d, .20, -.2, att=.05, rel=.10, dyn=bd, layers=2)
GATES = [10.0, 10.5, 11.0, 11.5, 12.0, 12.25, 12.5, 12.75]
for i, t in enumerate(GATES): drum(t, .17 + .028 * i, 66 if i % 2 == 0 else 74, .62 + .03 * i, -.12 if i % 2 else .12, i)
one('timp', 'vsco_Percussion_Timpani/Rolls_Timpani3_Roll_v5_rr1_Sum.wav', 11.4, .24, .05, dur=1.64, att=1.4, rel=.06)
one('cym', 'vcsl_Suspended_Cymbal_1/susCymb1_cresc_1.5s.wav', 13.0, .22, .1, align='peak', dur=None); M.bus('cym')[int(13.04 * SR):int(14.0 * SR)] *= np.exp(-np.arange(int(14.0 * SR) - int(13.04 * SR)) / SR / .10)[:, None].astype(np.float32)
# breath: air drawn toward the downbeat
x = load(S + 'x/vcsl_Clash_Cymbals_1/cymbal_crash1_mf2.wav')[:int(1.3 * SR)][::-1]; x = x / np.abs(x).max() * (np.linspace(0, 1, len(x))[:, None] ** 2.6); M.add('fx', filt(x, 'highpass', 900, 1), 14.0 - len(x) / SR, .13)
one('spark', 'vcsl_Mark_Trees/Legacy_windchimes_fastAsc1.wav', 13.02, .085, .25, dur=2.4, rel=1.4)
for nt, p in (('A5', -.3), ('E6', .3)): sus('glass', wg, nt, 13.0, 1.0, .055, p, att=.35, rel=.2, early=0)
for i, nt in enumerate(('A4', 'B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6')): koto(nt, 13.46 + i * .062, .15 + .035 * i, .8, 2)
sus('glass', sv, 'A5', 13.05, .93, .030, -.1, att=.5, rel=.08, dyn=[(13, .3), (13.95, 1)], early=0)

# ================================================================= IV. the name (14-20), 6/8
B = 1.5; bars = [14 + B * i for i in range(8)]
full = [(13.9, 1.0), (14.6, 1.0), (17.0, .92), (18.6, .84), (19.6, .60), (20.2, .40)]
mel = [('D5', 0, .75), ('A5', .75, .75), ('B5', 1.5, .25), ('A5', 1.75, .5), ('F#5', 2.25, .5), ('E5', 2.75, .25), ('F#5', 3.0, .75), ('D5', 3.75, .5), ('E5', 4.25, .25), ('D5', 4.5, 1.0), ('E5', 5.5, .25), ('F#5', 5.75, .25)]
for nt, o, d in mel:
    t = 14 + o; leg = .28 if d > .3 else .16
    sus('lead', vln, nt, t, d, .36, -.38, att=.045, rel=leg, dyn=full, vel=.9, layers=2); sus('lead', vln, n(nt) + 12 if n(nt) <= n('D5') + 2 and False else n(nt) - 12, t, d, .26, -.12, att=.045, rel=leg, dyn=full, vel=.9, layers=2)
    sus('lead', vla, n(nt) - 12, t, d, .12, .2, att=.05, rel=leg, dyn=full, vel=.8)
    sus('brass', hn, n(nt) - 12, t, d, .17, -.28, att=.05, rel=leg, dyn=full, vel=.8)
    sus('lead', sv, nt, t, d, .15, -.25, att=.04, rel=leg, dyn=full, vel=.8); accent(nt, t, .17); accent(n(nt) - 12, t, .13, -.1)
    koto(n(nt), t, .40, .9, 2.6, None, -.05); koto(n(nt) - 12, t + .012, .26, .8, 2.6, None, -.05); bell(glk, n(nt) + 12, t, .055, 2.5, .3)
chords = [(('D2', 'D3', 'A3', 'E4', 'F#4'), ('D3', 'A3', 'F#4')), (('C#2', 'E3', 'A3', 'C#4', 'E4'), ('A2', 'E3', 'C#4')), (('B1', 'F#3', 'B3', 'D4', 'A4'), ('B2', 'F#3', 'D4')), (('G1', 'D3', 'G3', 'B3', 'A4'), ('G2', 'D3', 'B3'))]
for (st, br), t in zip(chords, bars[:4]):
    for nt, ins, g, p in zip(st, (cb, vc, vc, vla, vla), (.24, .19, .17, .16, .15), (.3, .45, .35, .12, .2)): sus('str', ins, nt, t, B, g * 1.2, p, att=.05, rel=.22, dyn=full, layers=2 if ins is not cb else 1, vel=.8)
    sus('str', vc, n(st[0]) + 12, t, B, .20, .42, att=.05, rel=.22, dyn=full, layers=2, vel=.8)
    for nt in br: sus('brass', tb, nt, t, B, .105, .3, att=.05, rel=.2, dyn=full, vel=.7)
    sus('brass', tba, n(st[0]) + (12 if n(st[0]) < 33 else 0), t, B, .10, .2, att=.05, rel=.2, dyn=full, vel=.7)
arp = [('D3', 'A3', 'D4', 'E4', 'F#4', 'A4', 'D5', 'A4', 'F#4', 'E4', 'D4', 'A3'), ('C#3', 'A3', 'C#4', 'E4', 'A4', 'B4', 'E5', 'B4', 'A4', 'E4', 'C#4', 'A3'), ('B2', 'F#3', 'B3', 'D4', 'F#4', 'A4', 'D5', 'A4', 'F#4', 'D4', 'B3', 'F#3'), ('G2', 'D3', 'G3', 'B3', 'D4', 'A4', 'D5', 'A4', 'G4', 'D4', 'B3', 'D4')]
for a_, t in zip(arp, bars[:4]):
    for i, nt in enumerate(a_): piano(nt, t + i * .125, .17 if i % 6 else .24, .7, 1.8); harp(n(nt) + 12, t + i * .125, .10, 2)
    piano(n(a_[0]) - 12, t, .34, .9, 2.4)
one('cym', 'vcsl_Clash_Cymbals_1/cymbal_crash1_ff3.wav', 14.0, .22, .1, rel=3.); one('cym', 'vsco_varMetal_Gong/gong_hit_f.wav', 14.0, .10, -.1, dur=6., rel=4.)
one('timp', 'vsco_Percussion_Timpani/Timpani2_Hit_v4_rr2_Sum.wav', 14.0, .34, .05, dur=4, rel=1.5); one('timp', 'vcsl_Bass_Drum_2/bassdrum_hit_ff.wav', 14.0, .42, 0, dur=5, rel=2.)
bell(tub, 'D5', 14.0, .12, 6, -.2); bell(tub, 'A4', 15.5, .06, 5, -.2)
for i, (o, g, h) in enumerate(((0, .52, .95), (.75, .20, .6), (1.25, .16, .5), (1.5, .36, .85), (2.25, .18, .6), (2.75, .18, .6), (3.0, .36, .85), (3.75, .18, .6), (4.25, .17, .55), (4.5, .30, .75), (5.25, .12, .5))): drum(14 + o, g, 60 if o % 1.5 == 0 else 72, h, .1 if i % 2 else -.1, i)
for i, nt in enumerate(('D5', 'E5', 'F#5', 'A5', 'B5', 'D6')): koto(nt, 15.18 + i * .052, .15 + .02 * i, .7, 1.5)
one('cym', 'vsco_Cymbals_susp/susp_hit_softmall_f.wav', 17.0, .06, .2)

# ================================================================= V. the letter (20-26)
sf_ = [(19.6, .5), (20.2, .62), (22, .70), (23.5, .72), (25.0, .92), (25.95, 1.1), (26.3, 1.0), (27.5, .92), (29.0, .80), (31.5, .34), (34, .0)]
m2 = [('A5', 0, .75), ('F#5', .75, .5), ('E5', 1.25, .25), ('D5', 1.5, .75), ('B4', 2.25, .5), ('D5', 2.75, .25), ('E5', 3.0, .75), ('F#5', 3.75, .5), ('E5', 4.25, .25), ('D5', 4.5, .75), ('E5', 5.25, .75)]
for nt, o, d in m2:
    t = 20 + o; piano(nt, t, .40, .7, 3.); piano(n(nt) - 12, t, .16, .5, 2.6)
    sus('flute', fl, nt, t, d, .17, .12, att=.06, rel=.22, dyn=sf_, vel=.7); koto(n(nt), t, .13, .6, 2.4, 'yuri' if d > .6 else None, -.2)
ch2 = [('F#2', 'D3', 'A3', 'D4'), ('G2', 'D3', 'B3', 'D4'), ('E2', 'B2', 'G3', 'D4'), ('A2', 'E3', 'G3', 'D4')]
for i, (st, t) in enumerate(zip(ch2, bars[4:])):
    for nt, ins, g, p in zip(st, (cb, vc, vla, vln), (.15, .15, .15, .12), (.3, .4, .15, -.3)):
        if i == 3 and nt == 'D4': sus('str', ins, 'D4', t, .75, g * 1.2, p, att=.2, rel=.25, dyn=sf_, vel=.4, layers=2); sus('str', ins, 'C#4', t + .75, .75, g * 1.2, p, att=.14, rel=.25, dyn=sf_, vel=.4, layers=2)
        else: sus('str', ins, nt, t, B, g * 1.2, p, att=.22, rel=.35, dyn=sf_, vel=.4, layers=1 if ins is cb else 2)
ar2 = [('F#2', 'A3', 'D4', 'F#4', 'D4', 'A3'), ('G2', 'B3', 'D4', 'G4', 'D4', 'B3'), ('E2', 'B3', 'D4', 'G4', 'D4', 'B3'), ('A2', 'E3', 'A3', 'D4', 'C#4', 'E4')]
for a_, t in zip(ar2, bars[4:]):
    for i, nt in enumerate(a_): piano(nt, t + i * .25, .15 if i else .24, .5, 2.6)
sus('lead', vc, 'A3', 20.0, 1.5, .13, .3, att=.2, rel=.3, dyn=sf_); sus('lead', vc, 'B3', 21.5, 1.5, .13, .3, att=.2, rel=.3, dyn=sf_); sus('lead', vc, 'G3', 23.0, .75, .13, .3, att=.15, rel=.3, dyn=sf_); sus('lead', vc, 'B3', 23.75, .75, .13, .3, att=.15, rel=.3, dyn=sf_); sus('lead', vc, 'A3', 24.5, 1.5, .15, .3, att=.15, rel=.3, dyn=sf_)
one('cym', 'vsco_Cymbals_susp/susp_hit_softmall_roll2_cresc.wav', 26.0, .085, .1, align='peak', dur=None)
one('timp', 'vsco_Percussion_Timpani/Rolls_Timpani3_Roll_v3_rr1_Sum.wav', 24.7, .09, .05, dur=1.4, att=1.2, rel=.12)
sus('brass', hn, 'E3', 24.5, 1.5, .08, -.25, att=.3, rel=.2, dyn=sf_); sus('brass', hn, 'A3', 24.5, 1.5, .08, -.2, att=.3, rel=.2, dyn=sf_)

# ================================================================= VI. HAPPY NEW YEAR (26-30) and afterglow
m3 = [('F#5', 26.0, 1.0), ('A5', 27.0, .5), ('B5', 27.5, 1.0), ('Bb5', 28.5, .5), ('A5', 29.0, 3.2)]
for nt, t, d in m3:
    sus('lead', vln, nt, t, d, .30, -.35, att=.07, rel=.4 if d < 2 else 2.4, dyn=sf_, vel=.8, layers=2); sus('lead', vln, n(nt) - 12, t, d, .20, -.12, att=.07, rel=.4 if d < 2 else 2.4, dyn=sf_, vel=.7, layers=2)
    sus('brass', hn, n(nt) - 12, t, d, .12, -.28, att=.09, rel=.4 if d < 2 else 2.2, dyn=sf_); koto(nt, t, .30, .8, 3.4, 'yuri' if d > .8 else None); piano(nt, t, .24, .7, 4); bell(glk, n(nt) + 12, t, .07, 4, .3)
for st, t, d in ((('D2', 'D3', 'A3', 'D4', 'F#4'), 26, 1.5), (('D2', 'G3', 'B3', 'D4', 'G4'), 27.5, 1.0), (('D2', 'G3', 'Bb3', 'D4', 'G4'), 28.5, .5), (('D2', 'D3', 'A3', 'E4', 'F#4'), 29.0, 3.4)):
    for nt, ins, g, p in zip(st, (cb, vc, vc, vla, vla), (.21, .17, .16, .15, .15), (.3, .45, .35, .12, .2)): sus('str', ins, nt, t, d, g * 1.25, p, att=.12, rel=.4 if d < 2 else 2.6, dyn=sf_, layers=2 if ins is not cb else 1)
    for nt in st[1:4]: sus('brass', tb if nt[-1] == '3' else hn, nt, t, d, .055, .2, att=.12, rel=.4 if d < 2 else 2.2, dyn=sf_, vel=.5)
drum(26.0, .30, 58, .6, 0, 3); one('timp', 'vcsl_Bass_Drum_2/bassdrum_hit_mf1.wav', 26.0, .24, 0, dur=5, rel=2); one('timp', 'vsco_Percussion_Timpani/Timpani2_Hit_v3_rr1_Sum.wav', 26.0, .20, .05, dur=4, rel=1.5)
piano('D2', 26, .30, .7, 5); piano('D3', 26, .22, .6, 5); piano('D2', 29, .24, .6, 7)
for i, nt in enumerate(('A3', 'D4', 'F#4', 'A4', 'D5', 'A4', 'B3', 'D4', 'G4', 'B4', 'Bb3', 'G4')): piano(nt, 26 + i * .25, .15, .5, 2.6)
for i, nt in enumerate(('D3', 'A3', 'D4', 'F#4', 'A4', 'D5', 'F#5', 'A5', 'D6', 'F#6')): harp(nt, 25.68 + i * .036, .14 + .012 * i)
for i, (nt, o) in enumerate((('D4', 0), ('A4', .14), ('D5', .28), ('E5', .43), ('F#5', .59), ('A5', .77), ('D6', 1.0))): koto(nt, 29.0 + o * 1.05, .26 - .012 * i, .6, 5.); harp(nt, 29.0 + o * 1.05, .12)
for nt, t, g in (('D6', 26.0, .13), ('F#6', 26.04, .11), ('A6', 26.08, .08), ('D6', 29.0, .09), ('A6', 30.05, .07), ('F#6', 30.5, .05), ('D7', 31.0, .045)): bell(glk, nt, t, g, 5, .25)
one('spark', 'vcsl_Mark_Trees/Legacy_windchimes_slowAsc1.wav', 25.9, .05, .2, dur=5, rel=3.)
for nt, t, g, p in (('D5', 28.9, .05, -.3), ('A5', 28.9, .05, .3)): sus('glass', wg, nt, t, 4.6, g, p, att=.8, rel=2.2, early=0)
M.add('bell', bonsho(73.42, 8.5, .6, 9, 1.0) * env(int(8.5 * SR), 0, 4.), 30.0, .26)          # first bell of the new year

print('rendered', round(time.time() - T0, 1)); np.savez(S + 'buses.npz', **M.b)
if '--mix' in sys.argv:
    import mixdown; mixdown.main()
