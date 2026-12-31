export const SCREEN_VS = `
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** 作品全体の色。黒漆・深いワイン・シャンパンゴールド・柔らかい白（リニア値） */
export const PALETTE = `
const vec3 INK = vec3(0.0016, 0.0006, 0.0009);
const vec3 WINE_DEEP = vec3(0.026, 0.0022, 0.0052);
const vec3 WINE = vec3(0.125, 0.0085, 0.0170);
const vec3 CRIMSON = vec3(0.390, 0.0400, 0.0420);
const vec3 COPPER = vec3(0.780, 0.2500, 0.0780);
const vec3 GOLD = vec3(1.000, 0.6000, 0.2300);
const vec3 CHAMPAGNE = vec3(1.000, 0.8050, 0.4900);
const vec3 SOFT = vec3(1.000, 0.9300, 0.8000);
float sat(float x) { return clamp(x, 0.0, 1.0); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;
