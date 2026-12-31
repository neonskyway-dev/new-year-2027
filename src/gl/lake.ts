import { Program, type GL } from './core';
import { SCREEN_VS } from './shaders/common';
import { LAKE_FS } from './shaders/lake';
import { CUE, breath, clamp, ease, mix, smooth, track } from '../film/timeline';
import type { WorldTextures } from './textures';
import type { Moment } from './stage';

/** 画面の縦横比に合わせた構図。縦長でも横長でも富士と水鏡が美しく収まる */
export function framing(aspect: number) {
  const wide = smooth(0.62, 1.5, aspect);
  return {
    wide,
    horizon: mix(0.365, 0.315, wide),
    zoom: mix(1.5, 0.94, wide),
    fuji: mix(0.4, 0.4, wide),
  };
}

export interface LakeView {
  sun: { x: number; y: number }; // 画面座標(0..1)
  horizon: number;
  day: number;
}

export class Lake {
  readonly program: Program;

  constructor(private readonly gl: GL) {
    this.program = new Program(gl, SCREEN_VS, LAKE_FS, 'lake');
  }

  draw(m: Moment, width: number, height: number, tex: WorldTextures, fuji: WebGLTexture | null): LakeView {
    const { gl } = this;
    const aspect = width / height;
    const f = framing(aspect);
    const p = this.program.use();

    let day = 0, glow = 0, sunI = 0, sunRise = -0.03, stars = 0, cloud = 0, front = 0, fujiK = 0, gild = 0, eye = 0.62, travel = 0, calm = 0.55;
    let horizon = f.horizon, zoom = f.zoom, panX = 0;
    let orbX = 0, orbY = 0, orbI = 0, orbR = 0.012, ringT = -1, ringK = 0;
    const ringZ = 2.35;

    const t = m.film ?? 0;
    if (m.film === null) {
      // 包みの隙間からもれる、夜明け前の光
      const i = m.intro;
      const name = m.left === null ? 0 : ease.inOut(clamp((i - m.left) / 2.2));
      glow = 0.40 * smooth(0.3, 4.4, i) * (1 + 0.10 * Math.sin(i * 0.7)) + 0.10 * name;
      stars = 0.55 * smooth(0.6, 3.5, i);
      calm = 0.8;
      eye = 0.62 - 0.10 * name;
      travel = i * 0.06;
      horizon += mix(-0.115, -0.135, name) * (1 - f.wide * 0.5) + 0.004 * breath(i, 1);
      zoom *= mix(1.04, 0.96, name);
    } else if (t < 12) {
      day = track(t, [[CUE.dawn, 0], [5.3, 0.42, ease.inOut], [CUE.burst, 0.74, ease.in], [7.6, 1, ease.out]]);
      glow = track(t, [[0, 0], [1.6, 0.03], [CUE.dawn, 0.12], [4.6, 0.80], [6.4, 0.42]]);
      sunI = track(t, [[5.72, 0], [CUE.burst, 0.85, ease.in], [6.5, 1.0, ease.out], [8.8, 1.18]]);
      sunRise = track(t, [[5.4, -0.034], [CUE.burst, -0.0075, ease.inOut], [9.4, 0.052, ease.linear]]);
      stars = track(t, [[0, 0], [1.4, 0.5], [4.2, 0.45], [5.6, 0]]);
      cloud = track(t, [[3.4, 0], [5.6, 0.92], [7.0, 1]]);
      fujiK = track(t, [[3.0, 0], [4.6, 1]]);
      eye = track(t, [[0, 0.42], [3.6, 0.50], [9.6, 1.02]]);
      travel = track(t, [[0, 0], [3.6, 0.5, ease.linear], [9.8, 3.2, ease.linear]]);
      horizon += track(t, [[0, 0.055], [4.2, 0.03], [9.6, -0.03]]) + 0.0022 * breath(t, 2);
      zoom *= track(t, [[0, 1.1], [4, 1.05], [9.6, 0.92]]);
      panX = 0.004 * breath(t, 5);
      calm = track(t, [[0, 0.92], [3.6, 0.75], [7, 0.35]]);
      // 光の一滴
      const fall = clamp((t - 0.12) / (CUE.strike - 0.12));
      orbY = mix(0.26, 0.0, Math.pow(fall, 1.9)) - (t < CUE.strike ? eye / ringZ : 0) * Math.pow(fall, 3);
      orbI = t < CUE.strike ? smooth(0.05, 0.55, t) * 0.75 : 1.5 * Math.exp(-(t - CUE.strike) * 2.1);
      orbR = t < CUE.strike ? 0.0085 : 0.0085 + 0.05 * ease.out(clamp((t - CUE.strike) / 0.9));
      if (t >= CUE.strike) { orbY = -eye / ringZ; ringT = t - CUE.strike; ringK = smooth(0, 0.06, ringT) * (1 - smooth(4.4, 7.0, t)); }
    } else {
      // フィナーレ: 日が昇りきり、すべてが金色になる
      const s = t;
      const u = s - CUE.finale;
      day = 1;
      glow = 0.36;
      sunI = track(u, [[-0.6, 0.85], [2.0, 1.0], [6, 0.86]]);
      sunRise = track(u, [[-0.6, 0.060], [4, 0.082, ease.linear], [60, 0.098, ease.out]]);
      cloud = 1;
      gild = track(u, [[-0.6, 0.55], [3.2, 1]]);
      fujiK = 1;
      front = track(u, [[-0.5, 0.28], [4, 0.44]]);
      eye = track(u, [[-0.6, 1.05], [5, 1.22, ease.out]]);
      travel = 4 + s * 0.10;
      horizon += track(u, [[-0.6, -0.02], [4.6, 0.035, ease.inOut]]) - 0.03 * smooth(0.48, 0.58, aspect) * (1 - f.wide) + 0.0022 * breath(s, 2);
      zoom *= track(u, [[-0.6, 0.93], [5, 1.0, ease.out]]);
      calm = 0.45;
    }

    const fh = f.fuji;
    const summit = fh * 0.918;
    const sx = panX * 0.0 + 0.0;
    const sy = summit + sunRise;
    p.v2('uRes', width, height).f('uAspect', aspect).f('uHorizon', horizon).f('uZoom', zoom).f('uTime', m.film ?? m.intro + 40).f('uPxT', (zoom / height) * 1.1)
      .v2('uPan', panX, 0).f('uEye', eye).f('uDay', day).f('uGlow', glow).v3('uSun', sx, sy, sunI)
      .v4('uFuji', 0, fh, 6.15, fuji ? fujiK : 0).v4('uRing', ringT, ringZ, ringK, 0).v4('uOrb', orbX, orbY, orbI, orbR)
      .f('uCloud', cloud).f('uStars', stars).f('uFront', front).f('uTravel', travel).f('uCalm', calm).f('uGild', gild)
      .tex('uFujiTex', 0, fuji ?? tex.blank).tex('uCloudTex', 1, tex.cloud).tex('uWaterTex', 2, tex.water).tex('uShore', 3, tex.shore);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return { sun: { x: 0.5 + (sx - panX) / zoom / aspect, y: horizon + sy / zoom }, horizon, day };
  }
}
