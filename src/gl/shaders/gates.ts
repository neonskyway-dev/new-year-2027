import { PALETTE } from './common';
import { PROJECT } from '../camera';

/** 回廊の奥から満ちてくる光。空気・霧・水面のすべてがこの光を受ける */
const AIR = `
uniform float uLight;        // 奥の光の強さ
vec3 air(vec2 d) {
  float r = length(d * vec2(1.0, 0.86));
  return (SOFT * 1.9 * exp(-r * 19.0) + CHAMPAGNE * 0.74 * exp(-r * 8.2) + vec3(1.0, 0.47, 0.16) * 0.30 * exp(-r * 4.2)) * uLight
       + vec3(0.62, 0.070, 0.040) * 0.17 * exp(-r * 2.4) * (0.45 + 0.55 * uLight) + WINE * 0.27 * exp(-r * 1.35) + WINE_DEEP * 0.16;
}
`;

/** 背景（空気）と水鏡 */
export const GATES_AIR_FS = `${PALETTE}${AIR}
in vec2 vUv; out vec4 o;
uniform vec2 uVp; uniform float uTan, uAspect, uTime, uEyeH, uCamZ, uWater;
uniform sampler2D uReflect, uWaterTex, uCloudTex;
void main() {
  vec2 d = (vUv - uVp) * 2.0 * uTan * vec2(uAspect, 1.0);     // 消失点からの方向（接平面）
  float a = atan(d.y, d.x), r = length(d);
  vec3 c = air(d);
  // 奥から差す光の筋
  float shafts = texture(uCloudTex, vec2(a * 0.318, uTime * 0.012 + r * 0.02)).a * texture(uCloudTex, vec2(a * 0.955 + 0.3, 0.7 - uTime * 0.017)).a;
  c += vec3(1.0, 0.42, 0.15) * smoothstep(0.18, 0.52, shafts) * exp(-r * 2.6) * uLight * 0.42;
  if (uWater > 0.5 && d.y < 0.0) {
    float D = uEyeH / max(-d.y, 0.004); vec2 w = vec2(d.x * D, D + uCamZ);
    vec2 n = (texture(uWaterTex, w * vec2(0.26, 0.21) + vec2(0.011, 0.017) * uTime).rg - 0.5) + (texture(uWaterTex, w * vec2(0.83, 0.71) - vec2(0.02, 0.03) * uTime).rg - 0.5) * 0.7;
    float k = 1.0 / (1.0 + D * 0.10);
    vec2 uv = vUv + n * vec2(0.010, 0.026) * k; uv.y = min(uv.y, uVp.y - 0.0008);
    vec3 m = texture(uReflect, uv).rgb;
    float fres = 0.34 + 0.66 * pow(1.0 - clamp(-d.y / sqrt(1.0 + r * r), 0.0, 1.0), 3.0);
    c = mix(m * fres * vec3(0.94, 0.80, 0.77) + WINE_DEEP * 0.10, c, exp(d.y * 42.0));
    c += CHAMPAGNE * smoothstep(0.10, 1.05, n.y * 2.2 + 0.25) * exp(-abs(d.x) * 7.5) * exp(d.y * 1.5) * uLight * 0.30;
    // 水に散った花びらと金箔
    vec2 g = w * vec2(2.6, 2.6); vec2 id = floor(g); float h = hash(id);
    if (h > 0.62) {
      vec2 q = fract(g) - vec2(hash(id + 3.7), hash(id + 9.2)) * 0.6 - 0.2; float t = h * 40.0; q = mat2(cos(t), sin(t), -sin(t), cos(t)) * q; q.y *= 1.45;
      float px = D * D * 0.006 + 0.012; float s = smoothstep(px, -px * 0.4, length(q) - 0.088) * exp(-D * 0.12);
      vec3 pc = h > 0.92 ? GOLD * 0.80 : h > 0.78 ? CRIMSON * 0.40 : SOFT * vec3(0.52, 0.40, 0.36);
      c = mix(c, pc * (0.20 + 0.75 * uLight * exp(-abs(d.x) * 1.6)), s * 0.85);
    }
  }
  o = vec4(c, 1.0);
}`;

export const TORII_VS = `${PROJECT}
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNormal; layout(location = 2) in float aPart;
uniform float uSpacing; uniform float uPulse[16];
out vec3 vP, vN; out float vPart, vPulse, vDist;
void main() {
  vec3 p = aPos; float id = float(gl_InstanceID); p.z += id * uSpacing;
  vP = p; vN = aNormal; vPart = aPart; vPulse = uPulse[gl_InstanceID];
  vec3 v = toView(p); vDist = v.z; gl_Position = toClip(v);
}`;

export const TORII_FS = `${PALETTE}${AIR}
in vec3 vP, vN; in float vPart, vPulse, vDist; out vec4 o;
uniform vec3 uCam; uniform vec2 uVp, uScreen; uniform float uTan, uAspect, uEndZ, uHaze;
uniform sampler2D uCloudTex;
void main() {
  vec3 n = normalize(vN); vec3 view = normalize(vec3(uCam.x, uCam.y, uCam.z) - vP);
  vec3 L = normalize(vec3(0.0, 1.55, uEndZ) - vP); float att = 1.0 / (1.0 + pow(max(uEndZ - vP.z, 0.0) * 0.055, 2.0));
  vec2 d = (gl_FragCoord.xy / uScreen - uVp) * 2.0 * uTan * vec2(uAspect, 1.0);
  float grain = texture(uCloudTex, vec2(vP.x * 0.9 + vP.z * 0.37, vP.y * 0.11)).g;
  vec3 base = vPart < 0.5 ? mix(vec3(0.118, 0.0100, 0.0092), vec3(0.176, 0.0200, 0.0150), grain) : vPart < 1.5 ? vec3(0.0055, 0.0035, 0.0045) : vec3(0.62, 0.36, 0.13);
  float gold = step(1.5, vPart);
  // 奥の光が内側の面を舐める
  float wrap = sat((dot(n, L) + 0.22) / 1.22); vec3 lamp = mix(vec3(1.0, 0.62, 0.30), CHAMPAGNE, 0.5) * (0.35 + 2.8 * att) * uLight;
  vec3 c = base * lamp * wrap;
  // 手前からの、花明かりの照り返し
  c += base * vec3(1.0, 0.64, 0.42) * (0.10 + 0.34 * sat(dot(n, normalize(vec3(-vP.x * 0.5, 0.55, -1.0))))) * (0.30 + 0.70 * uLight);
  // 漆の映り込みと縁の光
  vec3 h = normalize(L + view); float spec = pow(sat(dot(n, h)), 46.0) + 0.30 * pow(sat(dot(n, h)), 9.0);
  float fres = pow(1.0 - sat(abs(dot(n, view))), 3.6);
  c += mix(vec3(1.0, 0.60, 0.30), CHAMPAGNE, gold) * (spec * (0.55 + gold) + fres * 0.42) * (0.18 + 0.95 * att) * uLight;
  // 拍に合わせて灯る
  float sheen = 0.35 + 0.65 * smoothstep(-0.2, 1.0, n.y * 0.6 + 0.35 * sin(vP.y * 2.1 + vP.x * 0.7)); c += (base * vec3(0.8, 1.6, 1.2) * sheen * 0.34 + vec3(1.0, 0.52, 0.20) * fres * 0.40 + GOLD * gold * 0.22) * vPulse;
  c *= 0.55 + 0.45 * smoothstep(-0.05, 0.9, vP.y);
  float f = 1.0 - exp(-max(vDist - 4.5, 0.0) * 0.046); c = mix(c, air(d), max(f * 0.94, uHaze));
  o = vec4(c, 1.0);
}`;

/** 梅の枝（板絵）。奥行きで光と霧を受け、手前はピントが外れる */
export const PLUM_VS = `${PROJECT}
layout(location = 0) in vec4 aPlace;   // 中心 xyz, 大きさ
layout(location = 1) in vec4 aKind;    // 0 白 / 1 紅, 反転, 傾き, 揺れの位相
uniform float uTime;
out vec2 vT; out float vDist; flat out float vRed;
void main() {
  vec2 q = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1);
  vT = vec2(aKind.y > 0.5 ? 1.0 - q.x : q.x, q.y); vRed = aKind.x;
  float root = aKind.x > 0.5 ? vT.x : 1.0 - vT.x;                       // 幹から遠いほどよく揺れる
  float sway = sin(uTime * 0.9 + aKind.w) * 0.010 + sin(uTime * 1.7 + aKind.w * 2.1) * 0.004;
  float a = aKind.z + sway; vec2 k = (q - 0.5) * aPlace.w; k = mat2(cos(a), sin(a), -sin(a), cos(a)) * k; k.y += (1.0 - root) * sway * aPlace.w * 1.2;
  vec3 v = toView(vec3(aPlace.xy + k, aPlace.z)); vDist = v.z; gl_Position = toClip(v);
}`;

export const PLUM_FS = `${PALETTE}${AIR}
in vec2 vT; in float vDist; flat in float vRed; out vec4 o;
uniform sampler2D uWhite, uRed; uniform vec2 uVp, uScreen; uniform float uTan, uAspect, uFocus, uAperture, uDim, uAlpha, uHaze;
void main() {
  float lod = max(0.0, log2(max(abs(1.0 / max(vDist, 0.05) - 1.0 / uFocus) * uAperture, 0.001)));
  vec4 t = vRed > 0.5 ? texture(uRed, vT, lod) : texture(uWhite, vT, lod);
  float near = smoothstep(0.35, 1.25, vDist); float root = vRed > 0.5 ? 1.0 - vT.x : vT.x;
  near *= smoothstep(0.0, 0.17, root) * smoothstep(0.0, 0.07, vT.y) * smoothstep(1.0, 0.95, vT.y); if (t.a * near < 0.004) discard;
  vec2 d = (gl_FragCoord.xy / uScreen - uVp) * 2.0 * uTan * vec2(uAspect, 1.0); vec3 A = air(d);
  vec3 c = pow(max(t.rgb, 0.0), vec3(2.2)); c = vRed > 0.5 ? c * vec3(0.72, 0.62, 0.62) : c * vec3(0.96, 0.86, 0.78);
  float glow = exp(-length(d) * 1.5);
  c *= (0.34 + 1.20 * glow * uLight) * uDim;
  c += t.a * (GOLD * 0.10 + CRIMSON * 0.05) * glow * uLight * uDim;                            // 逆光が花びらを透ける
  float f = 1.0 - exp(-max(vDist - 3.0, 0.0) * 0.050); c = mix(c, A * t.a, max(f * 0.86, uHaze));
  o = vec4(c, t.a) * near * uAlpha;
}`;
