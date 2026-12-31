import { Program, attributes, dataTexture, random, vertexBuffer, type GL } from './core';
import { PALETTE } from './shaders/common';
import type { NameLayout } from './nameLayout';

/** 文字の板。大きさは組んだときの単位のまま持ち、描くときに位置と倍率を与える */
export interface TextPlate {
  texture: WebGLTexture;
  width: number;
  height: number;
  /** 面取りの幅（テクスチャ座標） */
  texelX: number;
  texelY: number;
  points: WebGLVertexArrayObject;
  pointBuffer: WebGLBuffer;
  count: number;
}

/** 1次元の距離変換（Felzenszwalb）。輪郭からの距離を厳密に求める */
function edt(grid: Float32Array, width: number, height: number) {
  const n = Math.max(width, height);
  const f = new Float32Array(n);
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  const line = (offset: number, stride: number, length: number) => {
    for (let q = 0; q < length; q++) f[q] = grid[offset + q * stride];
    let k = 0;
    v[0] = 0;
    z[0] = -1e20;
    z[1] = 1e20;
    for (let q = 1; q < length; q++) {
      let s: number;
      do {
        const r = v[k];
        s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2;
      } while (s <= z[k] && --k > -1);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < length; q++) {
      while (z[k + 1] < q) k++;
      const d = q - v[k];
      grid[offset + q * stride] = d * d + f[v[k]];
    }
  };
  for (let x = 0; x < width; x++) line(x, width, height);
  for (let y = 0; y < height; y++) line(y * width, 1, width);
}

export interface TextStyle {
  font: string;
  weight: number;
  /** 太らせる量（文字サイズ比）。細い横画を画面で消えなくする */
  embolden: number;
}

const POINTS = 7200;

export function buildTextPlate(gl: GL, layout: NameLayout, style: TextStyle, maxTexture: number): TextPlate {
  const size = Math.max(...layout.glyphs.map((g) => g.size));
  const pad = size * 0.42;
  const w = layout.width + pad * 2;
  const h = layout.height + pad * 2;
  const scale = Math.min(maxTexture / Math.max(w, h), 330 / size);
  const W = Math.max(8, Math.ceil(w * scale));
  const H = Math.max(8, Math.ceil(h * scale));

  const draw = (order: boolean) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    for (const g of layout.glyphs) {
      const px = g.size * scale;
      c.save();
      c.translate((g.x + w / 2) * scale, (g.y + h / 2) * scale);
      if (g.rotate) c.rotate(Math.PI / 2);
      c.font = `${style.weight} ${px}px ${style.font}`;
      c.fillStyle = c.strokeStyle = order ? `rgb(${Math.round(g.order * 255)},0,0)` : '#fff';
      // 仮名漢字は仮想ボディの中心、欧文は見た目の中心に合わせる
      c.fillText(g.text, 0, px * 0.045);
      if (style.embolden > 0) {
        c.lineWidth = px * style.embolden;
        c.strokeText(g.text, 0, px * 0.045);
      }
      c.restore();
    }
    return c.getImageData(0, 0, W, H).data;
  };
  const ink = draw(false);
  const order = draw(true);

  const INF = 1e12;
  const inside = new Float32Array(W * H);
  const outside = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const a = ink[i * 4 + 3] / 255;
    inside[i] = a >= 1 ? INF : Math.max(0, a - 0.5) ** 2;
    outside[i] = a <= 0 ? INF : Math.max(0, 0.5 - a) ** 2;
  }
  edt(inside, W, H);
  edt(outside, W, H);

  // R: 形 G: 内側の距離 B: 外側の距離 A: 灯る順
  const bevel = size * scale * 0.085;
  const halo = pad * scale * 0.96;
  const data = new Uint8Array(W * H * 4);
  // 文字の外側にも、いちばん近い文字の順番を広げておく（にじむ光の時間差のため）
  const cell = 16;
  const cw = Math.ceil(W / cell);
  const ch = Math.ceil(H / cell);
  const coarse = new Float32Array(cw * ch).fill(-1);
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    const i = (y * W + x) * 4;
    if (ink[i + 3] > 128) coarse[Math.floor(y / cell) * cw + Math.floor(x / cell)] = order[i] / 255;
  }
  for (let pass = 0; pass < Math.max(cw, ch); pass++) {
    let changed = false;
    const next = coarse.slice();
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const i = y * cw + x;
      if (coarse[i] >= 0) continue;
      let sum = 0, n = 0;
      if (x > 0 && coarse[i - 1] >= 0) { sum += coarse[i - 1]; n++; }
      if (x < cw - 1 && coarse[i + 1] >= 0) { sum += coarse[i + 1]; n++; }
      if (y > 0 && coarse[i - cw] >= 0) { sum += coarse[i - cw]; n++; }
      if (y < ch - 1 && coarse[i + cw] >= 0) { sum += coarse[i + cw]; n++; }
      if (n) { next[i] = sum / n; changed = true; }
    }
    coarse.set(next);
    if (!changed) break;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const o = i * 4;
    data[o] = ink[o + 3];
    data[o + 1] = Math.min(255, (Math.sqrt(inside[i]) / bevel) * 255);
    data[o + 2] = 255 * Math.max(0, 1 - Math.sqrt(outside[i]) / halo);
    data[o + 3] = 255 * (ink[o + 3] > 40 ? order[o] / 255 : Math.max(0, coarse[Math.floor(y / cell) * cw + Math.floor(x / cell)]));
  }
  const texture = dataTexture(gl, W, H, data, { mipmap: true });

  // 金粉の行き先。輪郭を多めに拾うと、集まる途中でも字の形がわかる
  const rnd = random(2027 + W * 7 + H);
  const points = new Float32Array(POINTS * 8);
  let count = 0;
  for (let tries = 0; tries < POINTS * 90 && count < POINTS; tries++) {
    const x = Math.floor(rnd() * W);
    const y = Math.floor(rnd() * H);
    const i = y * W + x;
    if (ink[i * 4 + 3] < 128) continue;
    const depth = Math.sqrt(inside[i]);
    if (depth > 3 && rnd() < 0.55) continue;
    points.set([(x + rnd()) / W - 0.5, 0.5 - (y + rnd()) / H, data[i * 4 + 3] / 255, rnd(), rnd(), rnd(), rnd(), rnd()], count * 8);
    count++;
  }
  const pointVao = gl.createVertexArray()!;
  gl.bindVertexArray(pointVao);
  const pointBuffer = vertexBuffer(gl, points);
  attributes(gl, pointBuffer, 8, [{ location: 0, size: 4, offset: 0 }, { location: 1, size: 4, offset: 4 }]);
  gl.bindVertexArray(null);

  return { texture, width: w, height: h, texelX: 1 / W, texelY: 1 / H, points: pointVao, pointBuffer, count };
}

export function disposePlate(gl: GL, p: TextPlate | null) {
  if (!p) return;
  gl.deleteTexture(p.texture);
  gl.deleteVertexArray(p.points);
  gl.deleteBuffer(p.pointBuffer);
}

const PLANE = `
uniform vec4 uPlate;         // 中心 xy, 大きさ wh（画面の高さ=1）
uniform vec4 uPose;          // 拡大, 傾き左右, 傾き上下, 画面の縦横比
vec4 place(vec2 q) {
  vec2 p = q * uPlate.zw; float sy = sin(uPose.y), sx = sin(uPose.z); float z = 1.0 + (p.x * sy + p.y * sx) * 0.55;
  p = p * vec2(cos(uPose.y), cos(uPose.z)) * uPose.x / z + uPlate.xy; return vec4(p.x * 2.0 / uPose.w, p.y * 2.0, 0.0, 1.0);
}`;

const TEXT_VS = `${PLANE}
out vec2 vT;
void main() { vec2 q = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1); vT = vec2(q.x, 1.0 - q.y); gl_Position = place(q - 0.5); }`;

/** 金。面取りの陰影・周囲の映り込み・金箔の目・走る光・燃え際をひとつの画素で決める */
const TEXT_FS = `${PALETTE}
in vec2 vT; out vec4 o;
uniform sampler2D uText, uCloudTex; uniform vec2 uTexel, uGrainScale; uniform vec4 uPose;
uniform float uTime, uReveal, uDissolve, uFlash, uSweep, uGlow, uAlpha, uShadow;
vec3 studio(vec3 r) {        // 金に映る、暗い部屋と幾つかの光
  float y = r.y + 0.10 * r.x;
  vec3 c = mix(vec3(0.075, 0.018, 0.010), vec3(0.42, 0.155, 0.040), smoothstep(-0.95, -0.10, y));
  c = mix(c, vec3(1.02, 0.60, 0.225), smoothstep(-0.22, 0.20, y));
  c = mix(c, vec3(1.18, 0.88, 0.50), smoothstep(0.12, 0.46, y));
  c = mix(c, vec3(0.50, 0.215, 0.060), smoothstep(0.50, 0.74, y));
  c = mix(c, vec3(1.35, 1.12, 0.78), smoothstep(0.80, 0.97, y)); return c;
}
void main() {
  vec4 t = texture(uText, vT); vec2 e = uTexel * 1.25;
  float hx = texture(uText, vT + vec2(e.x, 0.0)).g - texture(uText, vT - vec2(e.x, 0.0)).g;
  float hy = texture(uText, vT - vec2(0.0, e.y)).g - texture(uText, vT + vec2(0.0, e.y)).g;
  float d = clamp(t.g, 0.0, 1.0); float roll = sqrt(max(1.0 - d, 0.0));                     // 縁ほど丸く落ちる
  vec2 g = vT * uGrainScale;
  // 燃え際: 灯る順＋繊維のような揺らぎ
  float fiber = texture(uCloudTex, g * 0.9).a * 0.65 + texture(uCloudTex, g * 3.1 + 0.4).r * 0.35;
  float on = uReveal * 1.45 - (t.a * 0.62 + fiber * 0.55); float lit = smoothstep(0.0, 0.05, on); float hot = lit * smoothstep(0.30, 0.0, on);
  float off = uDissolve * 1.75 - (texture(uCloudTex, g * 0.55 + 0.2).a * 0.95 + (1.0 - vT.x) * 0.10 + vT.y * 0.25 - 0.05); float keep = 1.0 - smoothstep(0.0, 0.055, off); float ember = keep * smoothstep(-0.16, 0.0, off) * step(0.001, uDissolve);
  float a = t.r * lit * keep;
  // 金箔: 箔足の筋と、一枚ごとのわずかな傾き
  vec2 tilt = vec2(texture(uCloudTex, g * 1.3).b, texture(uCloudTex, g * 1.3 + 0.5).b) - 0.5;
  vec2 fine = vec2(texture(uCloudTex, g * 4.3).a, texture(uCloudTex, g * 4.3 + 0.37).a) - 0.5;
  vec3 n = normalize(vec3(-vec2(hx, hy) * (2.6 + 3.2 * roll) * (1.0 - smoothstep(0.92, 1.0, d)) + tilt * 0.22 + fine * 0.17, 1.0));
  vec3 view = normalize(vec3((vT.x - 0.5) * 0.7 + sin(uPose.y) * 1.6, (0.5 - vT.y) * 0.9 + sin(uPose.z) * 1.6, 1.35));
  vec3 r = reflect(-view, n); vec3 c = studio(vec3(r.x, r.y + 0.10 + 0.06 * sin(uTime * 0.7), r.z));
  float strip = r.x * 0.86 + r.y * 0.42 + (vT.x - 0.5) * 0.9 - (vT.y - 0.5) * 0.7 - uSweep; c += SOFT * 2.6 * exp(-strip * strip * 34.0) + CHAMPAGNE * 0.55 * exp(-strip * strip * 5.0);
  c *= 0.80 + 0.34 * fiber; c *= 0.72 + 0.28 * smoothstep(0.0, 0.30, d);
  c += CHAMPAGNE * 0.35 * smoothstep(0.55, 0.0, d) * smoothstep(-0.3, 0.7, n.y);              // 上の縁に光が乗る
  c = mix(c, SOFT * 5.5, hot * 0.92) + (GOLD * 0.9 + SOFT * 1.5) * uFlash + mix(GOLD, SOFT, 0.35) * 3.6 * ember;
  // 文字のまわりににじむ光
  float onB = smoothstep(-0.05, 0.25, uReveal * 1.45 - t.a * 0.62 - 0.28) * (1.0 - smoothstep(0.1, 0.75, uDissolve));
  float halo = pow(t.b, 2.4); float veil = smoothstep(0.15, 0.95, t.b) * onB;
  vec3 glow = (vec3(1.0, 0.47, 0.16) * 0.23 * halo * halo + vec3(0.62, 0.10, 0.05) * 0.12 * halo) * onB * (uGlow + uFlash * 2.2);
  float cover = a; o = vec4(c * cover + glow * (1.0 - cover), cover + (1.0 - cover) * veil * uShadow) * uAlpha;
}`;

/** 金粉: 闇から集まり、字に灯り、最後は風にほどける。すべて時刻の関数 */
const GRAIN_VS = `${PLANE}
layout(location = 0) in vec4 aA;   // 行き先 xy, 順番, 乱数
layout(location = 1) in vec4 aB;
uniform float uT, uArrive, uLeave, uPixels, uTime, uSpread, uSlow;
out float vA; out vec3 vC;
vec2 swirl(vec2 p, float t) { return vec2(sin(p.y * 5.1 + t) + 0.6 * sin(p.y * 11.7 - t * 1.4 + p.x * 4.0), cos(p.x * 5.7 - t * 0.9) + 0.6 * cos(p.x * 12.3 + t * 1.2 + p.y * 3.0)); }
void main() {
  // ---- 集まる
  float begin = uArrive - (1.02 - aA.w * 0.42 - aA.z * 0.10) * uSlow; float k = clamp((uT - begin) / ((0.50 + 0.14 * aB.x) * uSlow), 0.0, 1.0); float e = k * k * (3.0 - 2.0 * k); e = mix(e, 1.0 - pow(1.0 - k, 3.0), 0.35);
  vec4 home = place(aA.xy); vec2 aspect = vec2(uPose.w, 1.0); vec2 q = home.xy * 0.5 * aspect;
  float ang = aB.y * 6.2832; float rad = 0.30 + 0.62 * aB.z; vec2 from = uPlate.xy + vec2(cos(ang), sin(ang)) * rad * vec2(0.72, 1.0) * uSpread;
  float turn = (1.0 - e) * (1.5 + aB.w * 1.2); vec2 rel = mix(from, q, e) - uPlate.xy; rel = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * rel;
  vec2 p = uPlate.xy + rel + swirl(q * 2.0 + aB.xy * 3.0, uT * 1.6) * 0.020 * (1.0 - e);
  float a = smoothstep(0.0, 0.22, k) * mix(0.42, 1.0, e); float glow = 1.0;
  // ---- 灯ったあと: 一部が火の粉のように離れ続ける
  float lit = uArrive + (0.02 + aA.z * 0.34) * uSlow; float s = uT - lit;
  if (s > 0.0) {
    float life = 1.5 + 1.9 * aB.x; float ph = fract(s / life + aB.y * step(0.6, s)); float drift = step(aB.w, 0.34);
    vec2 out1 = vec2(cos(ang), sin(ang) * 0.8 + 0.35) * (0.012 + 0.075 * aB.z) * ph + swirl(q * 2.4 + aB.zy * 2.0, uT * 0.8) * 0.010 * ph;
    vec2 burst = normalize(q - uPlate.xy + (aB.xy - 0.5) * 0.10) * (1.0 - exp(-s * 2.6)) * (0.06 + 0.34 * aB.z * aB.z) * uSpread * step(0.80, aB.w);
    p = q + out1 * drift + burst + vec2(0.0, -0.02 * s * s) * step(0.80, aB.w);
    a = drift * (1.0 - ph) * smoothstep(0.0, 0.08, ph) * 0.85 + step(0.80, aB.w) * exp(-s * 1.5) * 1.3; glow = 1.0 + 2.0 * exp(-s * 5.0);
  }
  // ---- ほどける
  float gone = uLeave + 0.05 + 0.62 * aA.w + (0.5 - aA.y) * 0.20; float u = uT - gone;
  if (u > 0.0) {
    float w = u * (0.55 + 0.75 * aB.x); vec2 wind = vec2(0.16, 0.20) * w + vec2(0.10, 0.02) * w * w + swirl(q * 1.7 + 1.3, uT * 0.55) * 0.055 * w;
    p = q + wind; a = exp(-u * 1.55) * smoothstep(0.0, 0.05, u) * 1.15; glow = 1.0 + 1.5 * exp(-u * 4.0);
  }
  float tw = 0.55 + 0.45 * sin(uTime * (3.0 + aB.x * 6.0) + aB.z * 30.0);
  float px = uPixels * (0.00105 + 0.0017 * aB.w * aB.w); gl_PointSize = max(1.6, px * 2.2 * (1.0 + 0.5 * glow - 0.5));
  vA = a * tw * min(1.0, px * 1.1); vC = mix(vec3(1.0, 0.52, 0.17), vec3(1.0, 0.86, 0.60), aB.x * 0.55 + 0.2 * (glow - 1.0)) * (0.9 + glow * 0.8);
  gl_Position = vec4(p * 2.0 / aspect, 0.0, 1.0);
}`;

const GRAIN_FS = `
in float vA; in vec3 vC; out vec4 o; uniform float uAlpha;
void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float k = exp(-r * r * 3.6) * smoothstep(1.0, 0.7, r); o = vec4(vC * k * vA * uAlpha, 0.0); }`;

export interface TextState {
  /** 中心と倍率。「画面の高さ=1、中央原点、y 上向き」 */
  x: number;
  y: number;
  scale: number;
  time: number;
  /** 灯り始める時刻と、ほどけ始める時刻 */
  arrive: number;
  leave: number;
  reveal: number;
  dissolve: number;
  flash: number;
  sweep: number;
  glow: number;
  /** 文字の背後を沈める影の濃さ */
  shadow: number;
  alpha: number;
  /** 粒子が集まってくる範囲と、集まる遅さ */
  spread: number;
  slow: number;
  zoom: number;
  yaw: number;
  pitch: number;
}

export class GoldText {
  readonly programs: Program[];
  private readonly text: Program;
  private readonly grain: Program;

  constructor(private readonly gl: GL, private readonly empty: WebGLVertexArrayObject) {
    this.text = new Program(gl, TEXT_VS, TEXT_FS, 'gold-text');
    this.grain = new Program(gl, GRAIN_VS, GRAIN_FS, 'gold-grain');
    this.programs = [this.text, this.grain];
  }

  draw(plate: TextPlate, aspect: number, height: number, cloud: WebGLTexture, s: TextState) {
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    const pose = (p: Program) => p.v4('uPlate', s.x, s.y, plate.width * s.scale, plate.height * s.scale).v4('uPose', s.zoom, s.yaw, s.pitch, aspect).f('uTime', s.time).f('uAlpha', s.alpha);
    if (s.reveal > 0 && s.dissolve < 1) {
      gl.bindVertexArray(this.empty);
      pose(this.text.use()).v2('uTexel', plate.texelX, plate.texelY).v2('uGrainScale', plate.width * s.scale * 2.6, plate.height * s.scale * 2.6)
        .f('uReveal', s.reveal).f('uDissolve', s.dissolve).f('uFlash', s.flash).f('uSweep', s.sweep).f('uGlow', s.glow).f('uShadow', s.shadow)
        .tex('uText', 0, plate.texture).tex('uCloudTex', 1, cloud);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindVertexArray(plate.points);
    pose(this.grain.use()).f('uT', s.time).f('uArrive', s.arrive).f('uLeave', s.leave).f('uPixels', height).f('uSpread', s.spread).f('uSlow', s.slow);
    gl.drawArrays(gl.POINTS, 0, plate.count);
    gl.bindVertexArray(this.empty);
    gl.disable(gl.BLEND);
  }
}
