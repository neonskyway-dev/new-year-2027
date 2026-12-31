// 起動時に一度だけGPUで焼くテクスチャ。通信量ゼロで雲・水面・霧の素材を得る。

const TILE_NOISE = `
in vec2 vUv;
out vec4 o;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p, float per, float seed) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define H(x, y) h1(mod(i + vec2(x, y), per) + seed)
  return mix(mix(H(0., 0.), H(1., 0.), f.x), mix(H(0., 1.), H(1., 1.), f.x), f.y);
}
float fbm(vec2 p, float per, float seed, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < oct; i++) { s += a * vnoise(p * per, per, seed + float(i) * 17.0); n += a; a *= 0.5; per *= 2.0; }
  return s / n;
}
float worley(vec2 p, float per, float seed) {
  p *= per; vec2 i = floor(p), f = fract(p); float d = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y); vec2 r = g + h2(mod(i + g, per) + seed) * 0.92 - f; d = min(d, dot(r, r));
  }
  return sqrt(d);
}
`;

/** R: ひつじ雲（高積雲） G: すじ雲 B: 群れの濃淡 A: 霧 */
export const CLOUD_BAKE = `${TILE_NOISE}
void main() {
  vec2 p = vUv;
  vec2 w = vec2(fbm(p, 5.0, 3.0, 4), fbm(p, 5.0, 41.0, 4)) - 0.5;
  vec2 q = p + w * 0.055;
  // 未年にちなんだ、羊の背のような丸い雲の群れ
  float a = 1.0 - worley(q, 15.0, 7.0);
  float b = 1.0 - worley(q + w * 0.02, 31.0, 19.0);
  float c = 1.0 - worley(q, 63.0, 31.0);
  float puff = a * 0.62 + b * 0.27 + c * 0.11;
  float fine = fbm(p, 40.0, 5.0, 4);
  puff = smoothstep(0.36, 0.86, puff + (fine - 0.5) * 0.20);
  vec2 s = vec2(p.x, p.y);
  float cirrus = fbm(vec2(s.x + w.y * 0.10, s.y), 4.0, 77.0, 3) * 0.4 + 0.6 * fbm(fract(vec2(s.x * 1.0 + w.x * 0.18, s.y * 6.0 + w.y * 0.5)), 6.0, 91.0, 5);
  float patches = fbm(p + w * 0.08, 3.0, 63.0, 5);
  float mist = fbm(p + w * 0.05, 4.0, 121.0, 6);
  o = vec4(puff, cirrus, patches, mist);
}`;

/** RG: 法線 B: 高さ A: きらめき */
export const WATER_BAKE = `${TILE_NOISE}
float height(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < 18; i++) {
    float fi = float(i); vec2 k = floor((h2(vec2(fi, 3.7)) - 0.5) * mix(9.0, 46.0, fi / 18.0) + 0.5); float l = max(length(k), 1.0);
    float ph = dot(k, p) * 6.2831853 + h1(vec2(fi, 9.1)) * 6.2831853; float s = 0.5 + 0.5 * sin(ph); h += (s * s * (3.0 - 2.0 * s) - 0.5) / pow(l, 1.08);
  }
  return h + (fbm(p, 12.0, 5.0, 4) - 0.5) * 0.10;
}
void main() {
  float e = 1.0 / 512.0; float c = height(vUv);
  vec2 g = vec2(height(vUv + vec2(e, 0.0)) - height(vUv - vec2(e, 0.0)), height(vUv + vec2(0.0, e)) - height(vUv - vec2(0.0, e))) / (2.0 * e);
  o = vec4(clamp(g * 0.055 + 0.5, 0.0, 1.0), clamp(c * 0.6 + 0.5, 0.0, 1.0), vnoise(vUv * 128.0, 128.0, 3.0));
}`;

/** 灰色アトラス（環境光/シルエット/逆光/順光）を1枚のRGBAに詰め直す。R:環境光 G:順光 B:逆光 A:形 */
export const FUJI_PACK = `
in vec2 vUv; out vec4 o; uniform sampler2D uAtlas;
float s(vec2 uv) { return texture(uAtlas, uv).r; }
void main() {
  vec2 h = vec2(0.5 / 2560.0, 0.5 / 1280.0); float y = clamp(vUv.y, 0.002, 0.998); float x = clamp(vUv.x, 0.001, 0.999);
  // アトラスは上から 環境光(0.4) 形(0.4) 逆光|順光(0.2)
  float amb = s(vec2(x, 0.6 + y * 0.4)); float al = s(vec2(x, 0.2 + y * 0.4));
  float rim = s(vec2(clamp(x * 0.5, h.x, 0.5 - h.x * 2.0), clamp(y * 0.2, h.y * 2.0, 0.2 - h.y * 2.0)));
  float front = s(vec2(clamp(0.5 + x * 0.5, 0.5 + h.x * 2.0, 1.0 - h.x), clamp(y * 0.2, h.y * 2.0, 0.2 - h.y * 2.0)));
  o = vec4(amb, front, rim, al);
}`;
