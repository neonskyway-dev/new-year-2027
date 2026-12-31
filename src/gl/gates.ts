import { Program, Target, attributes, random, vertexBuffer, type GL } from './core';
import { applyCamera, vanishing, type Camera } from './camera';
import { SCREEN_VS } from './shaders/common';
import { GATES_AIR_FS, PLUM_FS, PLUM_VS, TORII_FS, TORII_VS } from './shaders/gates';
import { buildTorii } from './torii';
import { CUE, GATE_TIMES, breath, clamp, ease, mix, monotone, smooth, track } from '../film/timeline';
import type { WorldTextures } from './textures';

const SPACING = 2.6;
const COUNT = GATE_TIMES.length;
const END = (COUNT - 1) * SPACING + 9;

export interface GatesView {
  camera: Camera;
  vp: { x: number; y: number };
  light: number;
}

/** 千本鳥居と紅白梅の回廊。鳥居を一つくぐるごとに太鼓と箏が鳴る */
export class Gates {
  readonly programs: Program[];
  private readonly air: Program;
  private readonly torii: Program;
  private readonly plum: Program;
  private readonly mirror: Target;
  private readonly pulse = new Float32Array(COUNT);
  private geometry: { vao: WebGLVertexArrayObject; count: number; half: number; buffers: WebGLBuffer[] } | null = null;
  private flowers: { vao: WebGLVertexArrayObject; count: number; buffers: WebGLBuffer[] } | null = null;
  private path: (t: number) => number = () => 0;

  constructor(private readonly gl: GL, hdr: boolean, private readonly empty: WebGLVertexArrayObject) {
    this.air = new Program(gl, SCREEN_VS, GATES_AIR_FS, 'gates-air');
    this.torii = new Program(gl, TORII_VS, TORII_FS, 'torii');
    this.plum = new Program(gl, PLUM_VS, PLUM_FS, 'plum');
    this.programs = [this.air, this.torii, this.plum];
    this.mirror = new Target(gl, hdr, true);
  }

  private build(aspect: number) {
    const { gl } = this;
    const wide = smooth(0.62, 1.6, aspect);
    const half = mix(1.02, 1.85, wide);
    if (this.geometry && Math.abs(this.geometry.half - half) < 0.03) return;
    for (const old of [this.geometry, this.flowers]) {
      if (!old) continue;
      gl.deleteVertexArray(old.vao);
      old.buffers.forEach((b) => gl.deleteBuffer(b));
    }

    const mesh = buildTorii({ half, height: mix(3.1, 3.5, wide), radius: mix(0.125, 0.175, wide) });
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const vertices = vertexBuffer(gl, mesh.vertices);
    attributes(gl, vertices, 7, [{ location: 0, size: 3, offset: 0 }, { location: 1, size: 3, offset: 3 }, { location: 2, size: 1, offset: 6 }]);
    const indices = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    this.geometry = { vao, count: mesh.indices.length, half, buffers: [vertices, indices] };

    // 梅: 左に白、右に紅（紅白梅図屏風の配置）。奥から手前へ並べておく
    const rnd = random(2027);
    const list: number[][] = [];
    const put = (z: number, side: number, x: number, y: number, size: number, tilt: number) =>
      list.push([side * x, y, z, size, side > 0 ? 1 : 0, 0, tilt, rnd() * 6.28]);
    // 入口の手前で、額縁のように迫る二枝
    put(-6.4, -1, half * 0.50 + 0.42, 2.45, 2.7, 0.05);
    put(-5.6, 1, half * 0.52 + 0.55, 2.05, 2.8, -0.03);
    put(-3.2, -1, half + 1.05, 3.35, 3.4, -0.16);
    put(-2.6, 1, half + 1.15, 3.05, 3.5, 0.10);
    for (let i = 0; i < COUNT; i++) {
      const z = i * SPACING + SPACING * 0.5;
      const side = i % 2 ? 1 : -1;
      put(z, side, half + 0.55 + rnd() * 0.35, 3.55 + rnd() * 0.75, 3.0 + rnd() * 0.8, (rnd() - 0.5) * 0.4);
      if (i % 3 !== 2) put(z + 0.5, -side, half + 0.95 + rnd() * 0.4, 2.5 + rnd() * 1.1, 2.7 + rnd() * 0.7, (rnd() - 0.5) * 0.5);
    }
    list.sort((a, b) => b[2] - a[2]);
    const fv = gl.createVertexArray()!;
    gl.bindVertexArray(fv);
    const places = vertexBuffer(gl, new Float32Array(list.flat()));
    attributes(gl, places, 8, [{ location: 0, size: 4, offset: 0, divisor: 1 }, { location: 1, size: 4, offset: 4, divisor: 1 }]);
    this.flowers = { vao: fv, count: list.length, buffers: [places] };
    gl.bindVertexArray(this.empty);

    // 拍の瞬間に、その鳥居が画面の縁を通り過ぎる距離
    const reach = mix(2.75, 2.5, wide);
    const times = [CUE.toGates - 0.2, 9.75, ...GATE_TIMES, 13.0];
    const zs = [-9.6, -6.6, ...GATE_TIMES.map((_, i) => i * SPACING - reach), (COUNT - 1) * SPACING + 3.4];
    this.path = monotone(times, zs);
  }

  draw(t: number, scene: Target, tex: WorldTextures, white: WebGLTexture | null, red: WebGLTexture | null, calm: boolean): GatesView {
    const { gl } = this;
    const aspect = scene.width / scene.height;
    this.build(aspect);
    const wide = smooth(0.62, 1.6, aspect);
    const camera: Camera = {
      x: 0.05 * breath(t * 1.4, 3), y: 1.42 + 0.04 * breath(t * 1.6, 7), z: calm ? track(t, [[9.4, -9], [13, 6, ease.linear]]) : this.path(t),
      pitch: mix(0.055, 0.03, wide) + 0.006 * breath(t, 9), roll: 0.012 * breath(t * 1.2, 4) + track(t, [[9.4, -0.02], [11, 0.0], [13, 0.02]]),
      tan: mix(0.80, 0.56, wide) * track(t, [[9.4, 0.92], [12, 1.0], [13, 1.14]]), aspect,
    };
    const vp = vanishing(camera);
    const light = track(t, [[9.3, 0.95], [10, 0.72], [12, 1.0, ease.linear], [12.9, 1.9, ease.in]]);
    for (let i = 0; i < COUNT; i++) {
      const dt = t - GATE_TIMES[i];
      // 拍の少し手前で灯りはじめ、通り過ぎてから消える
      this.pulse[i] = dt < 0 ? smooth(-0.14, 0, dt) * 0.9 : 0.9 * Math.exp(-dt * 5);
    }

    // 光に呑まれていく終盤は、明暗の往復が激しくならないよう鳥居を霧に溶かす（明滅の安全のため）
    const haze = track(t, [[11.3, 0], [12.2, 0.62], [12.9, 0.82]]);
    const place = (p: Program) => p.v2('uVp', vp.x, vp.y).f('uTan', camera.tan).f('uAspect', aspect).f('uTime', t).f('uLight', light).f('uHaze', haze);
    const airPass = (water: number) => {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(this.empty);
      place(this.air.use()).f('uEyeH', camera.y).f('uCamZ', camera.z).f('uWater', water)
        .tex('uReflect', 0, water ? this.mirror.texture : tex.blank).tex('uWaterTex', 1, tex.water).tex('uCloudTex', 2, tex.cloud);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const solids = (mirror: number, target: Target) => {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.bindVertexArray(this.geometry!.vao);
      place(applyCamera(this.torii.use(), camera, mirror)).f('uSpacing', SPACING).fv('uPulse', this.pulse).v2('uScreen', target.width, target.height).f('uEndZ', END)
        .tex('uCloudTex', 0, tex.cloud);
      gl.drawElementsInstanced(gl.TRIANGLES, this.geometry!.count, gl.UNSIGNED_SHORT, 0, COUNT);
      if (!white || !red) return;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindVertexArray(this.flowers!.vao);
      place(applyCamera(this.plum.use(), camera, mirror)).v2('uScreen', target.width, target.height)
        .f('uFocus', track(t, [[9.4, 2.6], [10.4, 5.5]])).f('uAperture', 9).f('uDim', mirror > 0 ? 1 : 0.8).f('uAlpha', 1)
        .tex('uWhite', 0, white).tex('uRed', 1, red);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.flowers!.count);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    };

    // 先に水鏡の中の世界を描き、本番ではそれを波で揺らして映す
    const h = Math.min(640, scene.height * 0.5);
    this.mirror.resize(h * aspect, h).bind();
    gl.clear(gl.DEPTH_BUFFER_BIT);
    airPass(0);
    solids(-1, this.mirror);

    scene.bind();
    gl.clear(gl.DEPTH_BUFFER_BIT);
    airPass(1);
    solids(1, scene);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.empty);
    return { camera, vp, light: clamp(light) };
  }
}
