import { PALETTE } from './common';
import { PROJECT } from '../camera';

/**
 * 花びら。位置も回転も「乱数＋時刻」だけで決まるので、CPUの計算はほぼゼロ。
 * 一枚ずつ丸みを持たせ、光の当たり方と透け方を変えている（梅なので先は割れない）。
 */
export const PETAL_VS = `${PROJECT}
layout(location = 0) in vec2 aGrid;    // -1..1
layout(location = 1) in vec4 aSeed; layout(location = 2) in vec4 aSeed2;
uniform float uTime, uSize, uFocus, uAperture, uGoldRatio, uRedRatio, uBurst;
uniform vec3 uBox, uCenter, uWind, uTravel;
out vec2 vQ; out vec3 vN, vV; out float vBlur, vFade; flat out vec3 vKind;
mat3 spin(vec3 a, float t) { float c = cos(t), s = sin(t), k = 1.0 - c; return mat3(c + a.x * a.x * k, a.x * a.y * k + a.z * s, a.x * a.z * k - a.y * s, a.x * a.y * k - a.z * s, c + a.y * a.y * k, a.y * a.z * k + a.x * s, a.x * a.z * k + a.y * s, a.y * a.z * k - a.x * s, c + a.z * a.z * k); }
void main() {
  float t = uTime + aSeed2.w * 60.0;
  vec3 wind = uWind * (0.65 + 0.7 * aSeed2.x);
  vec3 p = aSeed.xyz * 2.0 * uBox + wind * uTime - uTravel;
  p.x += sin(t * (0.55 + aSeed2.y * 0.7)) * 0.16 + sin(t * 0.31 + aSeed.w * 6.0) * 0.22; p.y += sin(t * (0.9 + aSeed2.z * 0.6) + 1.0) * 0.07; p.z += cos(t * (0.5 + aSeed2.y * 0.6)) * 0.14;
  p = mod(p, 2.0 * uBox) - uBox;
  vec3 edge = smoothstep(vec3(1.0), vec3(0.86), abs(p) / uBox); vFade = edge.x * edge.y * edge.z;
  p += uCenter;
  if (uBurst > 0.0) { vec3 d = p - vec3(0.0, uCam.y, uCam.z + 3.0); p += normalize(d + 0.001) * uBurst * (0.4 + aSeed2.x); }
  // 丸みのある一枚
  vec2 g = aGrid; float size = uSize * (0.62 + 0.76 * aSeed.w * aSeed.w);
  float bend = 0.22 + 0.34 * aSeed2.y; vec3 local = vec3(g, bend * (g.x * g.x * 0.9 + g.y * g.y * 0.55) - 0.2); vec3 n = normalize(vec3(-2.0 * bend * 0.9 * g.x, -2.0 * bend * 0.55 * g.y, 1.0));
  mat3 r = spin(normalize(aSeed2.xyz - 0.5 + vec3(0.001, 0.2, 0.0)), t * (0.7 + 1.5 * aSeed.w) + aSeed.x * 6.28) * spin(vec3(0.0, 0.0, 1.0), aSeed.y * 6.28);
  vec3 v = toView(p); float coc = abs(1.0 / max(v.z, 0.05) - 1.0 / uFocus) * uAperture; vBlur = coc;
  vec3 k = r * local * size; vec3 view = vec3(k.xy * (1.0 + coc), k.z);
  vQ = g * (1.0 + coc); v += view; vN = r * n; vV = v;
  vFade *= smoothstep(0.25, 0.9, v.z);
  float kind = fract(aSeed.x * 17.3 + aSeed2.z * 5.1);
  vKind = vec3(kind < uGoldRatio ? 1.0 : 0.0, kind > 1.0 - uRedRatio ? 1.0 : 0.0, fract(aSeed.w * 9.7));
  gl_Position = toClip(v);
}`;

export const PETAL_FS = `${PALETTE}
in vec2 vQ; in vec3 vN, vV; in float vBlur, vFade; flat in vec3 vKind; out vec4 o;
uniform vec3 uLightDir; uniform vec3 uLightColor; uniform float uAmbient, uAlpha, uTime;
void main() {
  vec2 q = vQ; float w = 1.0 - 0.24 * smoothstep(0.2, -1.0, q.y);              // 付け根へ細くなる
  float r = length(vec2(q.x / w, q.y)) - 0.90; float soft = 0.05 + vBlur * 0.95;
  float a = smoothstep(soft, -soft, r) / (1.0 + vBlur * vBlur * 1.1 + vBlur * 0.8);
  if (a * vFade < 0.003) discard;
  vec3 n = normalize(vN), V = normalize(-vV); if (dot(n, V) < 0.0) n = -n;
  vec3 L = normalize(uLightDir); float ndl = dot(n, L);
  float diff = sat(ndl) * 0.85 + sat(-ndl) * 0.62;                            // 裏からの光は透ける
  float vein = 0.975 + 0.025 * sin(atan(q.x, q.y + 1.6) * 26.0) * smoothstep(0.9, 0.0, r + 0.9); float base = smoothstep(0.1, -1.0, q.y); float rim = smoothstep(-0.34, -0.04, r);
  vec3 h = normalize(L + V); float spec = pow(sat(abs(dot(n, h))), 26.0);
  vec3 c;
  if (vKind.x > 0.5) {
    float leaf = 0.78 + 0.22 * sin(q.x * 3.1 + q.y * 2.3 + vKind.z * 20.0);       // 箔のうねり
    c = vec3(0.90, 0.47, 0.145) * (uAmbient * 0.8 + diff * 0.62 * leaf) + CHAMPAGNE * (spec * 2.6 + 0.22 * pow(1.0 - abs(dot(n, V)), 3.0));
  } else if (vKind.y > 0.5) c = mix(vec3(0.30, 0.012, 0.020), vec3(0.46, 0.035, 0.040), rim) * vein * (uAmbient + diff * 1.35) + vec3(1.0, 0.45, 0.35) * spec * 0.16;
  else c = mix(mix(vec3(0.86, 0.66, 0.60), vec3(0.95, 0.84, 0.76), rim), vec3(0.74, 0.27, 0.27), base * 0.62) * vein * (uAmbient + diff) + SOFT * spec * 0.18;
  c *= uLightColor; a *= vFade * uAlpha;
  o = vec4(c * a, a);
}`;

/** 金の粒子。近いものほど大きくぼけ、ときどき瞬く */
export const DUST_VS = `${PROJECT}
layout(location = 0) in vec4 aSeed; layout(location = 1) in vec4 aSeed2;
uniform float uTime, uSize, uFocus, uAperture, uPixels; uniform vec3 uBox, uCenter, uWind, uTravel;
out float vA, vRing;
void main() {
  float t = uTime + aSeed2.w * 40.0;
  vec3 p = aSeed.xyz * 2.0 * uBox + uWind * (0.4 + aSeed2.x) * uTime - uTravel;
  p += vec3(sin(t * (0.21 + aSeed2.y * 0.3)), cos(t * (0.17 + aSeed2.z * 0.3)), sin(t * 0.23 + aSeed.w * 9.0)) * vec3(0.30, 0.22, 0.20);
  p = mod(p, 2.0 * uBox) - uBox; vec3 e = smoothstep(vec3(1.0), vec3(0.8), abs(p) / uBox);
  vec3 v = toView(p + uCenter); float z = max(v.z, 0.05);
  float coc = abs(1.0 / z - 1.0 / uFocus) * uAperture; float px = uPixels * uSize * (0.35 + aSeed.w * aSeed.w * 1.3) / z; float r = px + coc * uPixels * 0.010;
  float tw = pow(0.5 + 0.5 * sin(t * (0.7 + aSeed2.y * 2.3) + aSeed2.z * 20.0), 3.0);
  gl_PointSize = clamp(r * 2.0 + 1.5, 1.5, 120.0); gl_Position = toClip(v);
  vRing = smoothstep(4.0, 16.0, r); vA = e.x * e.y * e.z * (0.22 + 0.95 * tw) * min(1.0, px * px * 3.2 / (r * r + 0.4)) * smoothstep(0.15, 0.7, v.z);
}`;

export const DUST_FS = `${PALETTE}
in float vA, vRing; out vec4 o; uniform vec3 uLightColor; uniform float uAlpha;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
  float core = exp(-r * r * 5.0), disc = smoothstep(1.0, 0.86, r) * (0.62 + 0.38 * smoothstep(0.55, 0.95, r));
  o = vec4(mix(GOLD, CHAMPAGNE, core * 0.8) * mix(core, disc, vRing) * vA * uAlpha * uLightColor, 0.0);
}`;
