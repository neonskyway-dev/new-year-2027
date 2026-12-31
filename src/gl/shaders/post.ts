import { PALETTE } from './common';

/** 1/4 縮小しながら明部だけを取り出す */
export const BRIGHT_FS = `${PALETTE}
in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uThreshold;
vec3 b(vec2 d) { vec3 c = min(texture(uSrc, vUv + d * uTexel).rgb, vec3(16.0)); float l = max(c.r, max(c.g, c.b)); return c * smoothstep(uThreshold, uThreshold + 0.75, l) / (1.0 + l * 0.05); }
void main() { o = vec4((b(vec2(-1.0, -1.0)) + b(vec2(1.0, -1.0)) + b(vec2(-1.0, 1.0)) + b(vec2(1.0, 1.0))) * 0.25, 1.0); }`;

/** 光源から放射状に伸ばす（薄明光線）。2回かけて長く滑らかにする */
export const RAYS_FS = `${PALETTE}
in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform vec2 uCenter; uniform float uLength, uDecay, uSeed;
void main() {
  vec2 d = (uCenter - vUv) * uLength / 12.0; float j = hash(gl_FragCoord.xy + uSeed); vec2 u = vUv + d * j; vec3 c = vec3(0.0); float w = 1.0, s = 0.0;
  for (int i = 0; i < 12; i++) { c += texture(uSrc, clamp(u, 0.002, 0.998)).rgb * w; s += w; w *= uDecay; u += d; }
  o = vec4(c / s, 1.0);
}`;

export const DOWN_FS = `
in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform vec2 uTexel;
void main() { vec3 c = texture(uSrc, vUv).rgb * 4.0; c += texture(uSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb; o = vec4(c / 8.0, 1.0); }`;

export const UP_FS = `
in vec2 vUv; out vec4 o; uniform sampler2D uSrc, uAdd; uniform vec2 uTexel; uniform float uMix;
void main() {
  vec3 c = texture(uSrc, vUv + uTexel * vec2(-2.0, 0.0)).rgb + texture(uSrc, vUv + uTexel * vec2(2.0, 0.0)).rgb + texture(uSrc, vUv + uTexel * vec2(0.0, 2.0)).rgb + texture(uSrc, vUv + uTexel * vec2(0.0, -2.0)).rgb;
  c += 2.0 * (texture(uSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb);
  o = vec4(c / 12.0 * uMix + texture(uAdd, vUv).rgb, 1.0);
}`;

/** 現像: 光のにじみ・光条・フレア・階調・粒子をまとめて最終画に */
export const COMPOSITE_FS = `${PALETTE}
in vec2 vUv; out vec4 o;
uniform sampler2D uScene, uBloom, uRays; uniform vec2 uRes; uniform float uAspect, uTime;
uniform float uBloomK, uRaysK, uExposure, uFade, uVignette, uShade, uGrain;
uniform vec4 uVeil;      // xy 中心, z 強さ, w 色(0 金, 1 白)
uniform vec4 uStar;      // xy 中心, z 強さ, w 角度
uniform vec4 uAberr;     // xy 中心, z 強さ
vec3 film(vec3 x) { x *= 0.86; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 uv = vUv; vec3 c;
  if (uAberr.z > 0.0005) {   // 駆け抜ける速度: 消失点からの放射ブレ
    vec2 d = (uv - uAberr.xy) * uAberr.z; float j = hash(gl_FragCoord.xy + uTime) - 0.5; c = vec3(0.0); vec3 ws = vec3(0.0);
    for (int i = 0; i < 9; i++) { float k = (float(i) + j) / 8.0 - 0.5; vec3 w = vec3(1.0 - k * 0.55, 1.0, 1.0 + k * 0.55); c += min(texture(uScene, uv + d * k).rgb, vec3(6.0)) * w; ws += w; } c /= ws;
  }
  else c = texture(uScene, uv).rgb;
  c += texture(uBloom, uv).rgb * uBloomK + texture(uRays, uv).rgb * uRaysK * vec3(1.0, 0.86, 0.66);
  vec2 a = vec2(uAspect, 1.0);
  if (uStar.z > 0.001) {     // ダイヤモンド富士の光芒
    vec2 d = (uv - uStar.xy) * a; float r = length(d); float s = 0.0;
    for (int i = 0; i < 4; i++) { float t = uStar.w + float(i) * 0.7853982; vec2 n = vec2(-sin(t), cos(t)), m = vec2(cos(t), sin(t)); float len = i == 0 ? 0.42 : i == 2 ? 0.30 : 0.17; s += exp(-abs(dot(d, n)) * 520.0 / (1.0 + r * 7.0)) * exp(-abs(dot(d, m)) / len * 3.6) * (i == 0 ? 1.0 : 0.62); }
    float streak = exp(-abs(d.y) * 380.0) * exp(-abs(d.x) * 2.6);
    c += (mix(GOLD, SOFT, exp(-r * 9.0)) * s * 2.4 + CHAMPAGNE * streak * 0.9 + CHAMPAGNE * 0.75 * exp(-r * 13.0) + GOLD * 0.07 * exp(-pow((r - 0.235) / 0.012, 2.0))) * uStar.z;
  }
  c *= uExposure;
  vec2 v = (uv - 0.5) * vec2(mix(1.0, uAspect, 0.35), 1.0); c *= mix(1.0, smoothstep(0.86, 0.20, length(v)), uVignette);
  c *= 1.0 - uShade * smoothstep(0.50, 0.04, uv.y);     // 操作部の下地
  if (uVeil.z > 0.0005) { float r = length((uv - uVeil.xy) * a); float k = uVeil.z; float g = k * k * 2.6 * exp(-r * mix(7.5, 0.35, k)) + smoothstep(0.55, 1.0, k) * 1.6; c = mix(c, vec3(0.0), smoothstep(0.7, 1.0, k)) + mix(GOLD, SOFT, 0.35 + 0.65 * uVeil.w * k) * g; }
  c = film(c * uFade);
  c = pow(c, vec3(1.0 / 2.2));
  float l = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(c, c * vec3(1.03, 0.985, 0.955), 0.6);
  float g = hash(gl_FragCoord.xy + fract(floor(uTime * 24.0) * 0.6180339) * 511.0) + hash(gl_FragCoord.yx + fract(floor(uTime * 24.0) * 0.7548777) * 377.0) - 1.0;
  c += g * uGrain * (0.55 + 0.9 * sqrt(max(l, 0.0)) * (1.0 - l * 0.6));
  o = vec4(c, 1.0);
}`;
