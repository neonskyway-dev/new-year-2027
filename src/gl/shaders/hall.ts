import { PALETTE } from './common';

/** 名前と手紙の場面。黒漆に蒔絵の青海波、奥から差す金の光 */
export const HALL_FS = `${PALETTE}
in vec2 vUv; out vec4 o;
uniform float uAspect, uTime, uLight, uRing, uPattern, uWarm, uRays; uniform vec2 uCenter;
uniform sampler2D uCloudTex;
float wave(vec2 p, float px) {                          // 青海波: 手前の扇が奥の扇を隠していく
  for (int j = 0; j < 5; j++) {
    float row = ceil((p.y - 0.5) * 4.0) + float(j); float shift = mod(row, 2.0) * 0.5;
    float r = length(p - vec2(floor(p.x - shift) + 0.5 + shift, row * 0.25));
    if (r <= 0.5) { float l = 0.0; for (int i = 0; i < 4; i++) l = max(l, smoothstep(px * 1.2 + 0.007, 0.003, abs(r - 0.488 + float(i) * 0.115))); return l; }
  }
  return 0.0;
}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0), d = p - uCenter; float r = length(d), a = atan(d.y, d.x);
  vec3 c = INK * 1.1 + WINE_DEEP * 0.42 * exp(-r * 1.3);
  float cloud = texture(uCloudTex, p * 0.34 + vec2(uTime * 0.008, -uTime * 0.005)).a; float cloud2 = texture(uCloudTex, p * 0.72 - vec2(uTime * 0.012, 0.3)).a;
  float smoke = smoothstep(0.25, 0.80, cloud * 0.62 + cloud2 * 0.38);
  c += (WINE * 0.66 * exp(-r * 2.5) + CRIMSON * 0.17 * exp(-r * 4.8)) * (0.35 + 0.95 * smoke) * uLight;
  c += vec3(1.0, 0.42, 0.14) * 0.110 * exp(-r * 6.4) * (0.6 + 0.6 * smoke) * uLight * (0.6 + 0.5 * uWarm);
  // 光の筋
  float s = texture(uCloudTex, vec2(a * 0.318 + uTime * 0.006, 0.12 + uTime * 0.004)).a * texture(uCloudTex, vec2(a * 0.955 - uTime * 0.009, 0.63)).a;
  c += (vec3(1.0, 0.36, 0.12) * 0.24 + CRIMSON * 0.12) * smoothstep(0.16, 0.50, s) * exp(-r * 2.5) * smoothstep(0.02, 0.22, r) * uLight * uRays;
  // 上から降りる、やわらかな光
  float beam = exp(-pow((p.x - uCenter.x * 0.5 + (p.y - 0.5) * 0.30) * 2.6, 2.0)) * smoothstep(-0.55, 0.65, p.y); c += vec3(1.0, 0.46, 0.18) * beam * 0.050 * uWarm * (0.6 + 0.6 * smoke);
  // 蒔絵。光の輪が通ったところが目を覚ます
  float px = 6.2 / 900.0; vec2 q = p * 6.2 + vec2(0.0, 0.05); float w = wave(q, px);
  float ring = uRing > 0.0 ? exp(-pow((r - uRing) / (0.050 + 0.10 * uRing), 2.0)) * exp(-uRing * 1.1) : 0.0;
  float woke = uRing > 0.0 ? smoothstep(uRing + 0.02, uRing - 0.25, r) : 0.0;
  float shimmer = 0.45 + 0.55 * smoothstep(0.35, 0.75, texture(uCloudTex, p * 0.5 + vec2(uTime * 0.03, uTime * 0.02)).a);
  c += (GOLD * 0.9 + CHAMPAGNE * 0.4) * w * (ring * 1.05 + woke * 0.038 * shimmer * uPattern * smoothstep(0.12, 0.6, r));
  c += (GOLD * 0.30 + CRIMSON * 0.25) * ring * 0.55;
  o = vec4(c, 1.0);
}`;
