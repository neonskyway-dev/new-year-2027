import { PALETTE } from './common';

/**
 * 湖と富士。オープニングから日の出、フィナーレまで同じ世界を「夜明けの進み具合」だけで描き分ける。
 * 画面座標は「あおり」補正した接平面座標 p（地平線が y=0）。水面は同じ世界を裏返して揺らす。
 */
export const LAKE_FS = `${PALETTE}
in vec2 vUv; out vec4 o;
uniform vec2 uRes; uniform float uAspect, uHorizon, uZoom, uTime, uPxT;
uniform vec2 uPan;
uniform float uEye;          // 水面からの高さ
uniform float uDay;          // 0 夜 … 1 日の出
uniform float uGlow;         // 地平線の光
uniform vec3 uSun;           // xy 位置, z 強さ
uniform vec4 uFuji;          // x 中心, y 高さ, z 横縮尺, w 見え方
uniform vec4 uRing;          // x 経過秒, y 前後位置, z 強さ, w 横位置
uniform vec4 uOrb;           // xy 位置, z 強さ, w 半径
uniform float uCloud, uStars, uFront, uTravel, uCalm;
uniform float uGild;         // フィナーレ: 空全体が金に染まる
uniform sampler2D uFujiTex, uCloudTex, uWaterTex, uShore;

vec3 skyBase(vec2 p) {
  float y = max(p.y, 0.0), dx = p.x - uSun.x;
  float near = exp(-dx * dx * 2.6);
  // 夜: 黒漆に、地平だけがわずかに赤い
  vec3 night = mix(WINE * 0.42, INK, smoothstep(0.0, 0.30, y)) + WINE_DEEP * 0.5 * exp(-y * 3.0);
  // 夜明け: 白金 → 琥珀 → 緋 → 葡萄酒 → 黒
  vec3 d = mix(CHAMPAGNE * 1.05, GOLD * 0.86, smoothstep(0.0, 0.10, y));
  d = mix(d, vec3(0.74, 0.215, 0.085) * 0.78, smoothstep(0.06, 0.25, y));
  d = mix(d, CRIMSON * 0.50, smoothstep(0.17, 0.41, y));
  d = mix(d, WINE * 0.60, smoothstep(0.30, 0.66, y));
  d = mix(d, WINE_DEEP * 0.80, smoothstep(0.52, 1.02, y));
  if (uGild > 0.0) {
    vec3 g = mix(CHAMPAGNE * 1.10, vec3(0.90, 0.55, 0.225), smoothstep(0.0, 0.15, y));
    g = mix(g, vec3(0.62, 0.285, 0.105), smoothstep(0.10, 0.29, y));
    g = mix(g, vec3(0.255, 0.072, 0.040), smoothstep(0.22, 0.45, y));
    g = mix(g, WINE * 0.52, smoothstep(0.36, 0.62, y));
    g = mix(g, WINE_DEEP * 0.62, smoothstep(0.56, 0.95, y));
    d = mix(d, g, uGild);
  }
  d *= mix(0.40, 1.0, near);
  return mix(night, d, uDay) + (GOLD * 0.9 * exp(-y * 30.0) + COPPER * 0.30 * exp(-y * 8.5) + CRIMSON * 0.10 * exp(-y * 3.6)) * uGlow * mix(0.35, 1.0, exp(-dx * dx * 5.0));
}

vec3 sunGlow(vec2 p) {
  vec2 d = p - uSun.xy; float r = length(d);
  float disc = smoothstep(0.0285, 0.0245, r);
  return (SOFT * disc * 11.0 + CHAMPAGNE * 1.05 * exp(-r * 26.0) + GOLD * 0.46 * exp(-r * 8.6) + mix(vec3(0.86, 0.23, 0.085), vec3(0.86, 0.46, 0.17), uGild) * 0.20 * exp(-r * 3.4)) * uSun.z;
}

vec3 clouds(vec2 p, vec3 sky, float lod) {
  if (uCloud < 0.01) return sky;
  float y = p.y + 0.070; vec2 q = vec2(p.x, 1.0) / y;
  vec2 drift = vec2(0.010, -0.030) * uTime;
  vec2 g = q * 0.092 + drift * 0.20 + vec2(0.31, 0.0);
  float mass = texture(uCloudTex, g * 0.42 + vec2(0.10, 0.47)).b;
  float cover = smoothstep(0.40, 0.70, mass);
  vec2 k = q * 0.27 + drift * 0.42 + vec2(0.31, 0.0);
  vec2 toSun = vec2((uSun.x - p.x) * 0.012, 0.0125);      // 光は地平（遠い側）から来る
  float a = textureLod(uCloudTex, k, lod).r * 0.72 + textureLod(uCloudTex, k * 2.3 + 0.37, lod).r * 0.28;
  float b = textureLod(uCloudTex, k + toSun, lod).r * 0.72 + textureLod(uCloudTex, (k + toSun) * 2.3 + 0.37, lod).r * 0.28;
  float dens = smoothstep(0.10, 0.85, a * (0.25 + 0.75 * cover) + cover * 0.30 - 0.12) * cover;
  float lit = sat(0.46 + (a - b) * 1.25 + (1.0 - dens) * 0.28);
  float fade = smoothstep(0.02, 0.16, p.y) * smoothstep(1.35, 0.55, p.y);
  float dx = p.x - uSun.x; float prox = exp(-(dx * dx * 1.9 + p.y * p.y * 2.3));
  vec3 hot = mix(CRIMSON * 0.62, mix(vec3(1.0, 0.44, 0.17) * 0.95, CHAMPAGNE * 1.10, smoothstep(0.45, 0.95, prox)), smoothstep(0.05, 0.60, prox));
  hot = mix(hot, mix(vec3(0.62, 0.27, 0.10), CHAMPAGNE * 1.12, smoothstep(0.08, 0.72, prox)), uGild * 0.85);
  vec3 shade = mix(WINE_DEEP * 1.0, WINE * 0.95, prox) + sky * 0.10;
  vec3 c = mix(shade, hot, lit * lit) * mix(0.08, 1.0, uDay);
  sky = mix(sky, c, sat(dens * 1.10) * fade * uCloud * 0.86);
  // すじ雲
  float s = texture(uCloudTex, vec2(q.x * 0.35, q.y * 0.10) + drift * 0.2).g; s = smoothstep(0.50, 0.82, s) * smoothstep(0.02, 0.10, p.y) * smoothstep(0.52, 0.14, p.y);
  return sky + mix(CRIMSON * 0.5, GOLD * 0.55, prox) * s * uDay * uCloud * 0.34;
}

float ridge(float x, float s) { return texture(uShore, vec2(x * 0.16 + s, 0.5)).g; }

vec3 land(vec2 p, vec3 sky) {
  float lum = mix(0.04, 1.0, uDay);
  float hx = exp(-abs(p.x - uSun.x) * 2.2);
  vec3 haze = mix(skyBase(vec2(p.x, 0.02)) * 0.45, mix(vec3(0.36, 0.105, 0.065), vec3(0.86, 0.40, 0.175), hx) * 0.80, uDay) + vec3(0.30, 0.13, 0.045) * hx * uSun.z * 0.5;
  // ---- 富士（標高データ（SRTM）からレンダリングした実形）
  vec2 f = vec2((p.x - uFuji.x) / (uFuji.y * uFuji.z) + 0.4896, p.y / uFuji.y);
  if (f.y < 1.0 && uFuji.w > 0.0) {
    vec4 t = texture(uFujiTex, vec2(clamp(f.x, 0.0, 1.0), clamp(f.y, 0.003, 0.997)));
    float amb = t.r * t.r, front = t.g * t.g, rim = t.b * t.b;
    vec2 ds = p - uSun.xy; float rs = length(ds);
    vec3 c = (WINE_DEEP * 0.42 + vec3(0.044, 0.0085, 0.0135) * amb * 1.7 + vec3(0.170, 0.050, 0.050) * amb * amb * 1.35) * mix(0.10, 1.0, uDay);
    c += mix(COPPER, CHAMPAGNE, exp(-rs * 4.0)) * rim * (0.50 * exp(-rs * 3.2) + 0.10) * uDay * (0.35 + uSun.z);
    c += mix(CRIMSON * 0.9, vec3(1.0, 0.50, 0.33), sat(f.y * 1.2)) * front * uFront * 0.85;
    c += (CHAMPAGNE * 0.85 * exp(-rs * 30.0) + vec3(1.0, 0.40, 0.13) * 0.16 * exp(-rs * 8.0)) * uSun.z;          // 稜線に回り込む光
    float veil = exp(-f.y * f.y * 9.0 - f.y * 2.6) * 0.92 + 0.02; c = mix(c, haze * 0.92, veil * mix(0.35, 1.0, uDay));
    sky = mix(sky, c, smoothstep(0.30, 0.72, t.a) * uFuji.w);
  }
  // ---- 遠い山並みと岸の森
  float r1 = 0.010 + 0.085 * ridge(p.x, 0.13) * smoothstep(0.08, 0.62, abs(p.x)); float a1 = smoothstep(uPxT, -uPxT, p.y - r1);
  sky = mix(sky, mix(WINE_DEEP * 0.75 * lum, haze * 0.55, 0.42), a1);
  float mist = texture(uCloudTex, vec2(p.x * 0.42 + uTime * 0.006, p.y * 1.4 + 0.2)).a; float m = exp(-pow((p.y - 0.010) / 0.024, 2.0)) * smoothstep(0.30, 0.78, mist);
  sky = mix(sky, haze * 1.05, m * 0.62 * mix(0.25, 1.0, uDay));
  float tr = texture(uShore, vec2(p.x * 0.5 + 0.37, 0.5)).r; float r2 = 0.0032 + 0.0300 * tr * (0.40 + 0.60 * smoothstep(0.02, 0.42, abs(p.x - 0.02)));
  float a2 = smoothstep(uPxT * 0.8, -uPxT * 0.8, p.y - r2);
  vec3 wood = INK * 1.4 + WINE_DEEP * 0.32 * lum + haze * 0.10 * smoothstep(0.0, 0.02, p.y);
  return mix(sky, wood, a2 * 0.94);
}

vec3 world(vec2 p, float lod) {
  vec3 c = skyBase(p) + sunGlow(p);
  if (uStars > 0.0 && p.y > 0.06) {
    vec2 g = p * 64.0; vec2 id = floor(g); float h = hash(id); vec2 c0 = vec2(hash(id + 7.1), hash(id + 3.3)) * 0.7 + 0.15; float tw = 0.6 + 0.4 * sin(uTime * (0.8 + h * 2.0) + h * 40.0);
    c += CHAMPAGNE * smoothstep(0.085, 0.0, length(fract(g) - c0)) * step(0.91, h) * tw * uStars * smoothstep(0.06, 0.5, p.y) * (0.15 + 0.8 * fract(h * 91.0));
  }
  c = clouds(p, c, lod);
  c = land(p, c);
  vec2 d = p - uOrb.xy; float r2 = dot(d, d);
  c += (SOFT * 9.0 * exp(-r2 / (uOrb.w * uOrb.w)) + GOLD * 0.50 * exp(-sqrt(r2) / 0.042) + COPPER * 0.10 * exp(-sqrt(r2) / 0.20)) * uOrb.z;
  return c;
}

void main() {
  vec2 p = vec2((vUv.x - 0.5) * uAspect, vUv.y - uHorizon) * uZoom + uPan;
  vec3 c;
  if (p.y >= 0.0) c = world(p, 0.0);
  else {
    float z = uEye / max(-p.y, 0.0015); vec2 w = vec2(p.x * z, z);
    vec2 cam = vec2(0.0, uTravel); float far = 1.0 / (1.0 + z * 0.055);
    vec2 n = (texture(uWaterTex, (w + cam) * vec2(0.13, 0.17) + vec2(0.012, 0.019) * uTime).rg - 0.5) * 0.80
           + (texture(uWaterTex, (w + cam) * vec2(0.34, 0.47) - vec2(0.017, 0.026) * uTime).rg - 0.5) * 0.62;
    vec2 fine = texture(uWaterTex, (w + cam) * vec2(0.92, 1.42) + vec2(0.05, -0.04) * uTime).rg - 0.5;
    n = (n + fine * 0.42) * mix(1.0, 0.30, uCalm) * (0.26 + 0.74 * far);
    float crest = 0.0;
    if (uRing.z > 0.001) {
      // 鐘の音と同時に広がる波紋
      vec2 d = w - vec2(uRing.w, uRing.y); float r = length(d) + 1e-4, front = uRing.x * 2.25;
      float env = smoothstep(front + 0.30, front - 0.10, r) * exp(-max(front - r, 0.0) * 0.58) * exp(-uRing.x * 0.33) / (0.55 + r * 0.16);
      float ph = (r - front) * 11.5; n += d / r * cos(ph) * env * uRing.z * 1.05; crest = pow(sat(0.5 + 0.5 * sin(ph)), 14.0) * env * uRing.z * (0.45 + 0.55 * exp(-p.x * p.x * 7.0));
    }
    vec2 q = vec2(p.x + n.x * 0.075, -p.y + n.y * 0.25 * (0.35 + 0.65 * far)); q.y = abs(q.y) + 0.0004;
    float cosv = -p.y / sqrt(1.0 + dot(p, p)); float fres = 0.16 + 0.84 * pow(1.0 - cosv, 4.2);
    c = world(q, 1.0) * fres * vec3(0.93, 0.80, 0.78) + INK * 1.2 + WINE_DEEP * 0.16 * uDay;
    // 朝日の道: 細かな波の一つ一つが、太陽を映した瞬間だけ光る
    vec2 mic = texture(uWaterTex, (w + cam) * vec2(2.1, 3.1) + vec2(0.07, 0.10) * uTime).rg - 0.5;
    vec2 gq = vec2(p.x + (n.x + mic.x * 0.55) * 0.13 - uSun.x, -p.y + (n.y + mic.y * 1.1) * 0.62 - uSun.y);
    float glint = exp(-gq.x * gq.x / 0.0011 - gq.y * gq.y / 0.0042);
    c += CHAMPAGNE * glint * uSun.z * 2.3 * smoothstep(0.0, 0.05, -p.y);
    float lane = exp(-pow((p.x + n.x * 0.10 - uSun.x) / (0.035 + 0.20 * -p.y), 2.0));
    c += vec3(1.0, 0.48, 0.17) * lane * uSun.z * 0.075;
    c += mix(GOLD, CHAMPAGNE, 0.35) * crest * (0.50 + 1.0 * uOrb.z);
    float shore = exp(p.y * 120.0); c = mix(c, vec3(0.42, 0.165, 0.085) * exp(-abs(p.x - uSun.x) * 0.9), shore * 0.45 * uDay);
  }
  o = vec4(max(c, 0.0), 1.0);
}`;
