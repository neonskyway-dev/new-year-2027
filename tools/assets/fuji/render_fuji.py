# Offline heightfield renderer: real Mt. Fuji elevation data -> "light channel" plates.
# Output channels (linear 0..1): alpha, ambient (sky-lit), key-left, key-right, height
import os; WORK = os.environ.get('NY_WORK') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../.work'); PUBLIC = os.environ.get('NY_PUBLIC') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public')
import numpy as np, sys, math, time
from numba import njit, prange
from scipy.ndimage import gaussian_filter, zoom, map_coordinates
from PIL import Image

S = WORK + '/'; os.makedirs(S + 'plates', exist_ok=True)
d = np.load(S + 'dem/fuji_z12.npz')
H = d['H'].astype(np.float64); M = float(d['mpp']); PX = float(d['px']); PY = float(d['py'])

# --- options -------------------------------------------------------------
import argparse
ap = argparse.ArgumentParser()
ap.add_argument('--az', type=float, default=90.0)      # view direction (deg from north, clockwise)
ap.add_argument('--dist', type=float, default=17000)   # eye distance from summit (m)
ap.add_argument('--eye', type=float, default=900)      # eye altitude (m)
ap.add_argument('--span', type=float, default=20000)   # width covered at summit distance (m)
ap.add_argument('--W', type=int, default=2560)
ap.add_argument('--Hpx', type=int, default=640)
ap.add_argument('--ss', type=int, default=2)
ap.add_argument('--top', type=float, default=4100)     # altitude at top edge
ap.add_argument('--bot', type=float, default=600)
ap.add_argument('--exag', type=float, default=1.0)
ap.add_argument('--out', default='fuji')
a = ap.parse_args()

# crop around the mountain and refine the grid, adding sub-DEM fractal relief
R = 16000
r = int(R / M)
cx, cy = int(round(PX)), int(round(PY))
C = H[cy - r:cy + r + 1, cx - r:cx + r + 1]
F = 3
Z = zoom(C, F, order=3)
m = M * (C.shape[0] - 1) / (Z.shape[0] - 1)
rng = np.random.default_rng(7)
def fbm(shape, base, octv, seed):
    g = np.random.default_rng(seed); out = np.zeros(shape); amp = 1.0
    s = base
    for _ in range(octv):
        n = (int(shape[0] / s) + 3, int(shape[1] / s) + 3)
        k = zoom(g.standard_normal(n), (shape[0] / (n[0] - 2), shape[1] / (n[1] - 2)), order=3)
        out += amp * k[:shape[0], :shape[1]]; amp *= .5; s /= 2
    return out
yy, xx = np.mgrid[0:Z.shape[0], 0:Z.shape[1]].astype(np.float64)
c0 = (Z.shape[0] - 1) / 2
ox = PX - cx; oy = PY - cy
X = (xx - c0) * m; Y = (yy - c0) * m      # metres east / south of (approx) summit
rad = np.hypot(X, Y)
# radial gully noise: ridges run down-slope, so stretch noise along the radius
theta = np.arctan2(Y, X)
gn = np.random.default_rng(3)
K = 720
ring = gaussian_filter(gn.standard_normal((64, K)), (2.0, 1.1), mode=('nearest', 'wrap')); ring /= ring.std()
ring2 = gaussian_filter(gn.standard_normal((96, K * 3)), (2.2, 1.2), mode=('nearest', 'wrap')); ring2 /= ring2.std()
u = (theta + math.pi) / (2 * math.pi)
g1 = map_coordinates(ring, [np.clip(rad / 9000 * 63, 0, 63), u * K], order=1, mode='wrap')
g2 = map_coordinates(ring2, [np.clip(rad / 9000 * 95, 0, 95), u * K * 3], order=1, mode='wrap')
w = np.clip((rad - 350) / 900, 0, 1) * np.clip((7500 - rad) / 3500, 0, 1)
Z = Z + w * (g1 * 7.5 + g2 * 3.2)
Z = Z + fbm(Z.shape, 40, 5, 5) * (1.3 + 2.2 * np.clip((Z - 1500) / 2000, 0, 1))

@njit(parallel=True, fastmath=True)
def cast(Z, m, c0, ex, ey, ez, dx, dy, W, Hh, span, dist, top, bot, zref):
    """front-to-back column march. returns hit position (grid coords) + distance."""
    P = np.full((Hh, W, 3), np.nan)
    n = Z.shape[0]
    rx, ry = -dy, dx                    # right vector
    for i in prange(W):
        s = (i + .5) / W - .5
        # planar projection at summit distance
        tx = dx * dist + rx * s * span; ty = dy * dist + ry * s * span
        L = math.hypot(tx, ty); ux, uy = tx / L, ty / L
        k = dist / L                    # cos correction: plane depth = t*k
        j = Hh - 1                      # fill from bottom up
        t = 2500.0
        while t < dist + 13000 and j >= 0:
            gx = (ex + ux * t) / m + c0; gy = (ey + uy * t) / m + c0
            if gx < 1 or gy < 1 or gx >= n - 2 or gy >= n - 2:
                t += 30.0; continue
            ix, iy = int(gx), int(gy); fx, fy = gx - ix, gy - iy
            z = (Z[iy, ix] * (1 - fx) + Z[iy, ix + 1] * fx) * (1 - fy) + (Z[iy + 1, ix] * (1 - fx) + Z[iy + 1, ix + 1] * fx) * fy
            # altitude on the reference plane this point projects to
            zp = ez + (z - ez) * dist / (t * k)
            row = (top - zp) / (top - bot) * Hh
            while j >= 0 and j >= row:
                P[j, i, 0] = gx; P[j, i, 1] = gy; P[j, i, 2] = t
                j -= 1
            t += max(4.0, t * 0.00045)
    return P

@njit(parallel=True, fastmath=True)
def horizon(Z, m, ndir, maxd):
    """horizon angle (tan) in ndir directions"""
    n0, n1 = Z.shape
    out = np.zeros((ndir, n0, n1), np.float32)
    for k in range(ndir):
        a = 2 * math.pi * k / ndir; dx, dy = math.cos(a), math.sin(a)
        for i in prange(n0):
            for j in range(n1):
                h = 0.0; t = 1.5
                while t * m < maxd:
                    x = j + dx * t; y = i + dy * t
                    ix, iy = int(x), int(y)
                    if ix < 0 or iy < 0 or ix >= n1 or iy >= n0: break
                    s = (Z[iy, ix] - Z[i, j]) / (t * m)
                    if s > h: h = s
                    t *= 1.22
                out[k, i, j] = h
    return out

t0 = time.time()
gy, gx = np.gradient(Z, m)
N = np.dstack([-gx, -gy, np.ones_like(Z)]); N /= np.linalg.norm(N, axis=2, keepdims=True)
hz = horizon(Z, m, 16, 6000)
ao = (1 - np.sin(np.arctan(hz))).mean(0)
print('horizon', time.time() - t0)

az = math.radians(a.az); dx, dy = math.sin(az), -math.cos(az)          # y axis points south
ex, ey = -dx * a.dist, -dy * a.dist
W, Hh = a.W * a.ss, a.Hpx * a.ss
P = cast(Z, m, c0, ex, ey, a.eye, dx, dy, W, Hh, a.span, a.dist, a.top, a.bot, 0)
print('cast', time.time() - t0)
hit = ~np.isnan(P[..., 0]); q = np.where(hit[..., None], P, 1)
co = [q[..., 1], q[..., 0]]
sm = lambda A: map_coordinates(A, co, order=1)
n = np.dstack([sm(N[..., 0]), sm(N[..., 1]), sm(N[..., 2])]); n /= np.linalg.norm(n, axis=2, keepdims=True)
alt = sm(Z); AO = sm(ao); slope = n[..., 2]

# snow cover: altitude + wind-scoured ridges + steepness
fb = sm(fbm(Z.shape, 60, 5, 11)); fb2 = sm(g1)
snow = np.clip((alt - 2150 - fb * 170 + fb2 * 190) / 620, 0, 1)
snow *= np.clip((slope - .66) / .1, 0.25, 1)
streak = np.clip(.5 + .5 * np.tanh(1.6 * fb2 + .8 * fb), 0, 1)
snow = np.clip(snow * (0.55 + .6 * streak) + np.clip((alt - 3000) / 600, 0, 1) * .45, 0, 1)
rock = .10 + .05 * np.clip((alt - 1400) / 1200, 0, 1) + .015 * fb
alb = rock * (1 - snow) + .92 * snow

def sun(azrel, el, soft=3.0):
    """direct light from azimuth relative to view (0 = behind the mountain, +90 = right), with soft terrain shadow"""
    A = az + math.radians(azrel); e = math.radians(el)
    lx, ly = math.sin(A) * math.cos(e), -math.cos(A) * math.cos(e); lz = math.sin(e)
    dot = np.clip(n[..., 0] * lx + n[..., 1] * ly + n[..., 2] * lz, 0, 1)
    ang = (math.atan2(ly, lx) / (2 * math.pi) * 16) % 16
    k0 = int(ang) % 16; f = ang - int(ang)
    h = sm(hz[k0]) * (1 - f) + sm(hz[(k0 + 1) % 16]) * f
    vis = np.clip((math.tan(e) - h) / (math.tan(math.radians(soft))) + .5, 0, 1)
    return dot * vis
key = lambda azr, el: alb * sun(azr, el)
amb = alb * AO * (.55 + .45 * n[..., 2])
def down(x): return x.reshape(a.Hpx, a.ss, a.W, a.ss).mean((1, 3))
A_ = down(hit.astype(float)); f = lambda x: down(np.where(hit, x, 0)) / np.maximum(A_, 1e-3)
rim = np.maximum(sun(-38, 7, 5), sun(38, 7, 5)) * (.35 + .65 * alb) + .35 * alb * (sun(-62, 8, 5) + sun(62, 8, 5))
out = dict(alpha=A_, amb=f(amb), rim=f(rim), front=f(key(-128, 13)), alt=f(alt), dist=f(q[..., 2]), snow=f(snow), ao=f(AO))
np.savez_compressed(S + f'plates/{a.out}.npz', **out)
print('done', time.time() - t0, {k: (float(v.min()), float(v.max())) for k, v in out.items()})
def sv(x, name, g=.55): Image.fromarray((np.clip(x, 0, 1) ** g * 255).astype(np.uint8)).save(S + f'shots/{a.out}_{name}.png')
prev = np.vstack([out['alpha'] * out['amb'], out['alpha'] * out['rim'], out['alpha'] * out['front']])
sv(prev, 'preview')
