# Procedural Japanese plum (ume) branch, rendered with Cycles. Everything is modelled here, no external assets.
import os; WORK = os.environ.get('NY_WORK') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../.work'); PUBLIC = os.environ.get('NY_PUBLIC') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public')
import bpy, sys, math, random, argparse
import numpy as np
from mathutils import Vector, Matrix, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
ap = argparse.ArgumentParser()
ap.add_argument('--variant', default='A'); ap.add_argument('--seed', type=int, default=1)
ap.add_argument('--res', type=int, default=700); ap.add_argument('--spp', type=int, default=64)
ap.add_argument('--color', default='white'); ap.add_argument('--out', default='plum_test')
a = ap.parse_args(argv)
rnd = random.Random(a.seed); nrg = np.random.default_rng(a.seed)
OUT = WORK + '/plates/'; os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; col = sc.collection

# ------------------------------------------------------------------ materials
def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear(); return m, nt.nodes, nt.links

def petal_mat(name, core, edge, trans, vein):
    m, N, L = mat(name)
    out = N.new('ShaderNodeOutputMaterial')
    at = N.new('ShaderNodeAttribute'); at.attribute_name = 'pr'          # r: radius 0..1, g: angle, b: random
    sep = N.new('ShaderNodeSeparateColor'); L.new(at.outputs['Color'], sep.inputs[0])
    ramp = N.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = (*core, 1); ramp.color_ramp.elements[1].color = (*edge, 1)
    ramp.color_ramp.elements[0].position = .05; ramp.color_ramp.elements[1].position = .72
    L.new(sep.outputs[0], ramp.inputs[0])
    # radiating veins
    wv = N.new('ShaderNodeMath'); wv.operation = 'SINE'
    ml = N.new('ShaderNodeMath'); ml.operation = 'MULTIPLY'; ml.inputs[1].default_value = 95; L.new(sep.outputs[1], ml.inputs[0]); L.new(ml.outputs[0], wv.inputs[0])
    vm = N.new('ShaderNodeMapRange'); vm.inputs[1].default_value = .55; vm.inputs[2].default_value = 1; vm.inputs[3].default_value = 0; vm.inputs[4].default_value = .32; L.new(wv.outputs[0], vm.inputs[0])
    mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.inputs['B'].default_value = (*vein, 1) if hasattr(mix.inputs['B'], 'default_value') else None
    fac = [i for i in mix.inputs if i.name == 'Factor' and i.type == 'VALUE'][0]; L.new(vm.outputs[0], fac)
    ca = [i for i in mix.inputs if i.name == 'A' and i.type == 'RGBA'][0]; cb = [i for i in mix.inputs if i.name == 'B' and i.type == 'RGBA'][0]
    cb.default_value = (*vein, 1); L.new(ramp.outputs[0], ca); colr = [o for o in mix.outputs if o.type == 'RGBA'][0]
    d = N.new('ShaderNodeBsdfDiffuse'); t = N.new('ShaderNodeBsdfTranslucent'); g = N.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = .42
    L.new(colr, d.inputs[0])
    tm = N.new('ShaderNodeMix'); tm.data_type = 'RGBA'; tm.blend_type = 'MULTIPLY'
    [i for i in tm.inputs if i.name == 'Factor' and i.type == 'VALUE'][0].default_value = 1
    [i for i in tm.inputs if i.name == 'B' and i.type == 'RGBA'][0].default_value = (*trans, 1)
    L.new(colr, [i for i in tm.inputs if i.name == 'A' and i.type == 'RGBA'][0]); L.new([o for o in tm.outputs if o.type == 'RGBA'][0], t.inputs[0])
    m1 = N.new('ShaderNodeMixShader'); m1.inputs[0].default_value = .56; L.new(d.outputs[0], m1.inputs[1]); L.new(t.outputs[0], m1.inputs[2])
    fr = N.new('ShaderNodeFresnel'); fr.inputs[0].default_value = 1.33
    m2 = N.new('ShaderNodeMixShader'); L.new(fr.outputs[0], m2.inputs[0]); L.new(m1.outputs[0], m2.inputs[1]); L.new(g.outputs[0], m2.inputs[2])
    L.new(m2.outputs[0], out.inputs[0]); return m

def simple(name, c, rough=.5, sss=0., glow=0.):
    m, N, L = mat(name); o = N.new('ShaderNodeOutputMaterial'); p = N.new('ShaderNodeBsdfPrincipled')
    p.inputs['Base Color'].default_value = (*c, 1); p.inputs['Roughness'].default_value = rough
    if sss: p.inputs['Subsurface Weight'].default_value = sss
    if glow: p.inputs['Emission Color'].default_value = (*c, 1); p.inputs['Emission Strength'].default_value = glow
    L.new(p.outputs[0], o.inputs[0]); return m

if a.color == 'white':
    PET = petal_mat('petal', (.74, .38, .34), (.95, .90, .86), (1, .90, .82), (.88, .74, .68)); FIL = simple('fil', (.92, .84, .72), .4)
elif a.color == 'pink':
    PET = petal_mat('petal', (.55, .05, .09), (.86, .36, .38), (1, .62, .55), (.62, .10, .15)); FIL = simple('fil', (.90, .62, .58), .4)
else:
    PET = petal_mat('petal', (.115, .004, .012), (.30, .020, .040), (1, .50, .46), (.16, .006, .016)); FIL = simple('fil', (.95, .62, .52), .4)
ANT = simple('anther', (.98, .70, .22), .45, glow=.35); CAL = simple('calyx', (.20, .030, .026), .55); GRN = simple('ovary', (.55, .50, .16), .5)

def bark():
    m, N, L = mat('bark'); o = N.new('ShaderNodeOutputMaterial'); p = N.new('ShaderNodeBsdfPrincipled')
    tc = N.new('ShaderNodeTexCoord'); n1 = N.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 5.5; n1.inputs['Detail'].default_value = 9
    L.new(tc.outputs['Object'], n1.inputs['Vector'])
    r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color = (.012, .008, .007, 1); r.color_ramp.elements[1].color = (.13, .075, .05, 1); r.color_ramp.elements[0].position = .35; r.color_ramp.elements[1].position = .75
    L.new(n1.outputs[0], r.inputs[0]); L.new(r.outputs[0], p.inputs['Base Color']); p.inputs['Roughness'].default_value = .62
    b = N.new('ShaderNodeBump'); b.inputs['Strength'].default_value = .9; b.inputs['Distance'].default_value = .05; L.new(n1.outputs[0], b.inputs['Height']); L.new(b.outputs[0], p.inputs['Normal'])
    L.new(p.outputs[0], o.inputs[0]); return m
BARK = bark(); SHOOT = simple('shoot', (.085, .040, .022), .45)

# ------------------------------------------------------------------ meshes
def add_mesh(name, V, F, m, attr=None, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], [tuple(f) for f in F]); me.materials.append(m)
    if attr is not None:
        at = me.attributes.new('pr', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.asarray(attr, np.float32).ravel())
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update(); return me

def petal(cup, ruffle, seed):
    """round ume petal: polar disc with a pinched claw at the base. base at origin, grows along +Y, faces +Z"""
    g = np.random.default_rng(seed); nr, nf = 9, 34; V, A, F = [], [], []
    p1, p2, p3 = g.uniform(0, 6.28, 3); wob = g.uniform(-.05, .05, 4)
    for i in range(nr + 1):
        r = i / nr
        for j in range(nf):
            f = 2 * math.pi * j / nf; dv = math.atan2(math.sin(f + math.pi / 2), math.cos(f + math.pi / 2))      # 0 at the base
            R = .5 * (1 + .05 * math.cos(2 * f)) * (1 + .20 * math.exp(-(dv / .42) ** 2)) + .012 * math.sin(3 * f + p1) + .009 * math.sin(5 * f + p2)
            x = R * r * math.cos(f) * (1 - .38 * math.exp(-(dv / .55) ** 2) * r); y = R * r * math.sin(f) + .56
            yy = max(y, 0)
            z = cup * ((x * 1.05) ** 2 * 1.2 + (yy - .42) ** 2 * .75 - .13) + ruffle * r ** 3 * (math.sin(3 * f + p2) * .6 + math.sin(7 * f + p3) * .28) + .02 * math.sin(yy * 5)
            V.append((x, y, z)); A.append((min(1, math.hypot(x, y) / 1.05), math.atan2(x, y + .12) / 3.14159 + .5, g.random(), 1))
    for i in range(nr):
        for j in range(nf):
            k = (j + 1) % nf; F.append((i * nf + j, (i + 1) * nf + j, (i + 1) * nf + k, i * nf + k))
    return np.array(V), np.array(A), F

def merge(parts):
    V, A, F, o = [], [], [], 0
    for v, at, f in parts:
        V.append(v); A.append(at); F += [tuple(i + o for i in q) for q in f]; o += len(v)
    return np.concatenate(V), np.concatenate(A), F

def rot(V, M): return V @ np.array(M.to_3x3()).T

def tube(pts, rad, n=5):
    pts = [Vector(p) for p in pts]; V, F = [], []
    up = Vector((.13, .21, .97))
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); x = t.cross(up).normalized(); y = t.cross(x)
        r = rad[i] if hasattr(rad, '__len__') else rad
        for j in range(n):
            f = 2 * math.pi * j / n; V.append(p + (x * math.cos(f) + y * math.sin(f)) * r)
    for i in range(len(pts) - 1):
        for j in range(n): k = (j + 1) % n; F.append((i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j))
    return np.array([tuple(v) for v in V]), F

def blob(c, r, n=6, sq=(1, 1, 1)):
    V, F = [], []
    for i in range(n + 1):
        th = math.pi * i / n
        for j in range(n * 2):
            f = math.pi * j / n; V.append((c[0] + r * sq[0] * math.sin(th) * math.cos(f), c[1] + r * sq[1] * math.sin(th) * math.sin(f), c[2] + r * sq[2] * math.cos(th)))
    for i in range(n):
        for j in range(n * 2): k = (j + 1) % (n * 2); F.append((i * n * 2 + j, (i + 1) * n * 2 + j, (i + 1) * n * 2 + k, i * n * 2 + k))
    return np.array(V), F

def cat(parts):
    V, F, o = [], [], 0
    for v, f in parts: V.append(v); F += [tuple(i + o for i in q) for q in f]; o += len(v)
    return np.concatenate(V), F

def flower(openness, seed):
    """returns list of meshes; flower axis +Z, petal length ~1"""
    g = np.random.default_rng(seed); parts = []
    tilt0 = math.radians(82 - 74 * openness)
    for k in range(5):
        v, at, f = petal(.95 - .45 * openness + g.uniform(-.08, .08), .05 + .035 * openness, seed * 17 + k)
        s = g.uniform(.94, 1.05); v = v * s
        tilt = tilt0 + g.uniform(-.10, .10); az = 2 * math.pi * k / 5 + g.uniform(-.07, .07)
        M = Matrix.Rotation(az, 4, 'Z') @ Matrix.Rotation(tilt, 4, 'X') @ Matrix.Rotation(g.uniform(-.12, .12), 4, 'Y')
        v = rot(v, M); v[:, 2] += .012 * (k % 2) + .006 * k
        at = at.copy(); at[:, 2] = g.random(); parts.append((v, at, f))
    V, A, F = merge(parts); ms = [add_mesh('pet', V, F, PET, A)]
    fil, ant = [], []
    if openness > .35:
        n = 34
        for i in range(n):
            f = 2 * math.pi * (i + g.uniform(-.3, .3)) / n * 2.0; ln = g.uniform(.48, .80); el = math.radians(g.uniform(28, 72) + (1 - openness) * 20)
            d = Vector((math.cos(f) * math.cos(el), math.sin(f) * math.cos(el), math.sin(el))); b = Vector((math.cos(f) * .07, math.sin(f) * .07, .03))
            pts = [b + d * ln * t + Vector((0, 0, .11 * ln * math.sin(t * 2.6))) for t in np.linspace(0, 1, 6)]
            fil.append(tube(pts, [.0105, .0095, .0085, .008, .0075, .007], 4)); ant.append(blob(tuple(pts[-1]), .030, 4, (1.25, .8, .9)))
        ms.append(add_mesh('fil', *cat(fil), FIL)); ms.append(add_mesh('ant', *cat(ant), ANT)); ms.append(add_mesh('ov', *blob((0, 0, .06), .075, 5, (1, 1, .9)), GRN))
        ms.append(add_mesh('pis', *tube([(0, 0, .08), (.01, 0, .4), (.03, .01, .62)], [.018, .012, .012], 5), GRN))
    # calyx cup + sepals
    c = [blob((0, 0, -.11), .16, 6, (1, 1, .95))]
    for k in range(5):
        f = 2 * math.pi * (k + .5) / 5; pts = [Vector((math.cos(f) * r, math.sin(f) * r, z)) for r, z in ((.09, -.10), (.24, -.05 + .18 * (1 - openness)), (.36, .01 + .32 * (1 - openness)))]
        v, fc = tube(pts, [.075, .085, .02], 6); c.append((v, fc))
    ms.append(add_mesh('cal', *cat(c), CAL)); return ms

def bud(seed):
    g = np.random.default_rng(seed); v, f = blob((0, 0, .20), .27, 10, (1, 1, 1.08)); r = np.hypot(v[:, 0], v[:, 1]); at = np.stack([np.clip(.35 + v[:, 2], 0, 1), np.arctan2(v[:, 0], v[:, 1]) / 3.14 / 3 + .5, np.full(len(v), g.random()), np.ones(len(v))], 1)
    v = v * (1 + .03 * np.sin(5 * np.arctan2(v[:, 1], v[:, 0]))[:, None])
    ms = [add_mesh('bud', v, f, PET, at)]
    c = [blob((0, 0, -.03), .20, 6, (1, 1, .9))]
    for k in range(5):
        an = 2 * math.pi * k / 5; pts = [Vector((math.cos(an) * r, math.sin(an) * r, z)) for r, z in ((.13, .0), (.265, .16), (.25, .32))]
        c.append(tube(pts, [.08, .085, .02], 6))
    ms.append(add_mesh('bcal', *cat(c), CAL)); return ms

FL = [flower(o, 100 + i) for i, o in enumerate((1.0, .95, .9, .86, .8, .72, .60, .46))]; BD = [bud(200 + i) for i in range(4)]

def put(ms, loc, axis, size, spin):
    q = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized()); M = Matrix.Translation(loc) @ q.to_matrix().to_4x4() @ Matrix.Rotation(spin, 4, 'Z') @ Matrix.Scale(size, 4)
    for me in ms:
        o = bpy.data.objects.new(me.name, me); o.matrix_world = M; col.objects.link(o)

# ------------------------------------------------------------------ branch structure
wood, shoots, sites = [], [], []
def limb(p0, d0, length, r0, r1, bend, steps, kink=.35, grav=0.0):
    """angular ume limb: straight-ish runs broken by kinks"""
    p = Vector(p0); d = Vector(d0).normalized(); pts, rad, dirs = [p.copy()], [r0], [d.copy()]; seg = length / steps
    for i in range(steps):
        if rnd.random() < kink: d = (d + Vector((rnd.uniform(-1, 1), rnd.uniform(-.45, .45), rnd.uniform(-1, 1))) * .52).normalized()
        d = (d + Vector(bend) * .10 + Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * .05 + Vector((0, 0, grav))).normalized()
        p = p + d * seg; pts.append(p.copy()); t = (i + 1) / steps; rad.append(r0 + (r1 - r0) * t + rnd.uniform(-.06, .06) * r0 * (1 - t)); dirs.append(d.copy())
    return pts, rad, dirs

def smoothpts(pts, rad, k=5):
    P, R = [], []
    n = len(pts)
    for i in range(n - 1):
        p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n - 1)]
        for j in range(k):
            t = j / k; P.append(.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)); R.append(rad[i] * (1 - t) + rad[i + 1] * t)
    P.append(pts[-1]); R.append(rad[-1]); return P, R

def shoot(p0, d0, length, r, dens, tipbuds=True):
    pts, rad, dirs = limb(p0, d0, length, r, r * .42, (0, 0, .35), max(5, int(length * 2.2)), .10)
    P, R = smoothpts(pts, rad); shoots.append(tube(P, R, 8)); L = 0; nxt = rnd.uniform(.35, .7)
    for i in range(1, len(P)):
        L += (P[i] - P[i - 1]).length
        if L > nxt:
            t = L / length; nxt = L + rnd.uniform(.34, .80) / dens; sites.append((P[i].copy(), (P[i] - P[i - 1]).normalized(), R[i], t))
    return pts, dirs

def author(ctrl, r0, r1, jitter=.10):
    """hand-drawn limb: (x, z[, y]) control points, slightly roughened"""
    n = len(ctrl); pts = [Vector((c[0] + rnd.uniform(-1, 1) * jitter, (c[2] if len(c) > 2 else 0) + rnd.uniform(-1, 1) * jitter, c[1] + rnd.uniform(-1, 1) * jitter)) for c in ctrl]
    rad = [r0 + (r1 - r0) * (i / (n - 1)) ** .8 for i in range(n)]
    P, R = [], []
    for i in range(n - 1):       # keep the kinks: short blends around otherwise straight runs
        for j in range(6):
            t = j / 6; P.append(pts[i].lerp(pts[i + 1], t)); R.append(rad[i] * (1 - t) + rad[i + 1] * t)
    P.append(pts[-1]); R.append(rad[-1])
    for _ in range(3): P = [P[0]] + [(P[i - 1] + P[i] * 2 + P[i + 1]) / 4 for i in range(1, len(P) - 1)] + [P[-1]]
    R = [r * (1 + .16 * math.sin(i * 1.7 + r0 * 40) + rnd.uniform(-.09, .09)) for i, r in enumerate(R)]
    wood.append(tube(P, R, 16)); return P, R

def dress(P, R, n, up, lo, hi, dens, start=2):
    """straight young shoots leaving the limb at sharp angles, the ume signature"""
    ks = sorted(rnd.sample(range(start, len(P) - 1), min(n, len(P) - 1 - start)))
    for q, i in enumerate(ks):
        d = (P[i + 1] - P[i - 1]).normalized(); sgn = 1 if rnd.random() < up else -1; nrm = Vector((-d.z, 0, d.x)); nrm = nrm if nrm.z >= 0 else -nrm
        dd = d * rnd.uniform(.35, .95) + nrm * sgn * rnd.uniform(.7, 1.2) + Vector((0, rnd.uniform(-.55, .40), 0))
        shoot(P[i], dd, rnd.uniform(lo, hi) * (1 if sgn > 0 else .7), min(.055, R[i] * .42 + .014), dens)
    for i in range(3, len(P) - 1, 4):
        if rnd.random() < .5: sites.append((P[i].copy(), (P[i + 1] - P[i - 1]).normalized(), R[i], .3))

if a.variant == 'A':      # white plum, entering from the upper left
    P, R = author([(-6.6, 3.5), (-5.0, 3.0), (-3.7, 1.75), (-2.1, 2.05), (-.7, 1.05), (1.0, 1.35), (2.1, .55), (3.6, .80)], .27, .060); dress(P, R, 14, .72, 1.3, 3.2, 1.25); shoot(P[-1], P[-1] - P[-3], 1.7, .045, 1.1)
    j = 12; P2, R2 = author([(P[j].x, P[j].z), (-3.55, .55, -.2), (-2.55, -.45, -.4), (-2.25, -1.75, -.5), (-1.05, -2.55, -.4), (-.75, -3.7, -.3)], .15, .045); dress(P2, R2, 10, .55, 1.0, 2.4, 1.25); shoot(P2[-1], P2[-1] - P2[-3], 1.2, .038, 1.2)
elif a.variant == 'B':    # red plum, rising from the lower right
    P, R = author([(6.4, -5.6), (4.9, -3.9), (4.75, -2.3), (3.3, -1.15), (3.55, .35), (2.25, 1.55), (2.45, 2.75), (1.5, 3.75)], .29, .058); dress(P, R, 14, .66, 1.3, 3.0, 1.25); shoot(P[-1], P[-1] - P[-3], 1.4, .045, 1.1)
    j = 17; P2, R2 = author([(P[j].x, P[j].z), (2.1, -1.35, -.3), (1.1, -.55, -.5), (-.25, -.95, -.5), (-1.3, -.25, -.4)], .13, .045); dress(P2, R2, 8, .7, 1.0, 2.3, 1.25); shoot(P2[-1], P2[-1] - P2[-3], 1.2, .038, 1.2)
    j = 24; P3, R3 = author([(P[j].x, P[j].z), (4.55, 1.35, .3), (4.35, 2.6, .4), (5.2, 3.7, .4)], .12, .045); dress(P3, R3, 6, .6, 1.0, 2.0, 1.25)
else:                     # hanging spray
    for x0, ctrl in ((0, [(-2.4, 6), (-2.1, 3.9), (-2.9, 2.6), (-2.2, 1.1), (-2.7, -.2)]), (1, [(.8, 6), (.5, 4.1), (1.3, 2.4), (.7, .8), (1.2, -.9), (.6, -2.3)]), (2, [(3.4, 6), (3.7, 4.4), (3.0, 3.0), (3.5, 1.6)])):
        P, R = author(ctrl, .13, .045); dress(P, R, 7, .5, .9, 2.0, 1.1); shoot(P[-1], P[-1] - P[-3], 1.1, .04, 1.2)

for nm, lst, m in (('wood', wood, BARK), ('shoot', shoots, SHOOT)):
    if lst: o = bpy.data.objects.new(nm, add_mesh(nm, *cat(lst), m)); col.objects.link(o)

n_f = 0
for p, d, r, t in sites:
    x = d.cross(Vector((0, 1, 0))); x = x.normalized() if x.length > .1 else Vector((1, 0, 0)); y = d.cross(x)
    for _ in range(rnd.choice((1, 1, 1, 2, 2)) if t < .85 else 1):
        f = rnd.uniform(0, 6.283); out = (x * math.cos(f) + y * math.sin(f)); axis = out * 1.0 + d * rnd.uniform(-.1, .5) + Vector((0, -.62, .12))   # faces lean to camera (-Y)
        loc = p + out.normalized() * (r + .055)
        if rnd.random() < (.17 + .85 * max(0, t - .55)): put(rnd.choice(BD), loc, axis, rnd.uniform(.27, .40), rnd.uniform(0, 6.28))
        else: put(FL[min(len(FL) - 1, int(abs(rnd.gauss(0, 2.4)) + (2.2 if t > .8 else 0)))], loc, axis, rnd.uniform(.37, .47), rnd.uniform(0, 6.28)); n_f += 1
print('flowers', n_f, 'sites', len(sites))

# ------------------------------------------------------------------ light, camera, render
def area(loc, target, size, power, c):
    l = bpy.data.lights.new('a', 'AREA'); l.size = size; l.energy = power; l.color = c; o = bpy.data.objects.new('a', l); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); col.objects.link(o)
area((3.5, 12, 1.5), (0, 0, 0), 5, 5600, (1, .80, .55))        # golden light behind the branch
area((-8, 7, 7), (0, 0, 0), 4, 1700, (1, .76, .50))            # rim
area((-3, -11, 5), (0, 0, 0), 9, 430, (1, .86, .78))           # soft front fill
area((6, -8, -6), (0, 0, 0), 8, 120, (.9, .30, .30))           # wine bounce
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = [n for n in w.node_tree.nodes if n.type == 'BACKGROUND']
bg = bg[0] if bg else w.node_tree.nodes.new('ShaderNodeBackground')
bg.inputs[0].default_value = (.32, .13, .13, 1); bg.inputs[1].default_value = .20
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); col.objects.link(co); sc.camera = co
co.location = (0, -26, 0); co.rotation_euler = (math.pi / 2, 0, 0); cam.type = 'PERSP'; cam.lens = 90; cam.sensor_width = 36 * 1.02
cam.dof.use_dof = True; cam.dof.focus_distance = 25.6; cam.dof.aperture_fstop = .10
r = sc.render; r.engine = 'CYCLES'; r.resolution_x = r.resolution_y = a.res; r.film_transparent = True
c = sc.cycles; c.samples = a.spp; c.use_denoising = True; c.max_bounces = 8; c.transmission_bounces = 6; c.device = 'CPU'; c.use_adaptive_sampling = True; c.adaptive_threshold = .02
sc.view_settings.view_transform = 'Standard'
r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '16'
r.filepath = OUT + a.out + '.exr'; bpy.ops.render.render(write_still=True)
r.image_settings.file_format = 'PNG'; r.image_settings.color_depth = '8'; bpy.data.images['Render Result'].save_render(OUT + a.out + '.png')
