import { Program, attributes, random, vertexBuffer, type GL } from './core';
import { applyCamera, type Camera } from './camera';
import { DUST_FS, DUST_VS, PETAL_FS, PETAL_VS } from './shaders/petals';

type V3 = readonly [number, number, number];

export interface PetalLook {
  count: number;
  size: number;
  box: V3;
  center: V3;
  wind: V3;
  travel?: V3;
  focus: number;
  aperture: number;
  gold: number;
  red: number;
  light: V3;
  color: V3;
  ambient: number;
  alpha: number;
  burst?: number;
}

export interface DustLook {
  count: number;
  size: number;
  box: V3;
  center: V3;
  wind: V3;
  travel?: V3;
  focus: number;
  aperture: number;
  color: V3;
  alpha: number;
}

const GRID = 5;
export const MAX_PETALS = 320;
export const MAX_DUST = 900;

export class Particles {
  readonly programs: Program[];
  private readonly petal: Program;
  private readonly dust: Program;
  private readonly petalVao: WebGLVertexArrayObject;
  private readonly dustVao: WebGLVertexArrayObject;
  private readonly indexCount: number;

  constructor(private readonly gl: GL, private readonly empty: WebGLVertexArrayObject) {
    this.petal = new Program(gl, PETAL_VS, PETAL_FS, 'petal');
    this.dust = new Program(gl, DUST_VS, DUST_FS, 'dust');
    this.programs = [this.petal, this.dust];

    const grid: number[] = [];
    const index: number[] = [];
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) grid.push((x / (GRID - 1)) * 2 - 1, (y / (GRID - 1)) * 2 - 1);
    for (let y = 0; y < GRID - 1; y++) for (let x = 0; x < GRID - 1; x++) {
      const a = y * GRID + x;
      index.push(a, a + 1, a + GRID, a + 1, a + GRID + 1, a + GRID);
    }
    this.indexCount = index.length;
    const seeds = (n: number, seed: number) => {
      const rnd = random(seed);
      return new Float32Array(Array.from({ length: n * 8 }, () => rnd()));
    };

    this.petalVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.petalVao);
    attributes(gl, vertexBuffer(gl, new Float32Array(grid)), 2, [{ location: 0, size: 2, offset: 0 }]);
    attributes(gl, vertexBuffer(gl, seeds(MAX_PETALS, 7)), 8, [{ location: 1, size: 4, offset: 0, divisor: 1 }, { location: 2, size: 4, offset: 4, divisor: 1 }]);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);

    this.dustVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.dustVao);
    attributes(gl, vertexBuffer(gl, seeds(MAX_DUST, 11)), 8, [{ location: 0, size: 4, offset: 0 }, { location: 1, size: 4, offset: 4 }]);
    gl.bindVertexArray(empty);
  }

  private begin(depthTest: boolean) {
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    if (depthTest) gl.enable(gl.DEPTH_TEST);
    else gl.disable(gl.DEPTH_TEST);
  }

  private end() {
    const { gl } = this;
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.empty);
  }

  petals(camera: Camera, time: number, l: PetalLook, depthTest = false) {
    if (l.alpha < 0.004) return;
    const { gl } = this;
    this.begin(depthTest);
    gl.bindVertexArray(this.petalVao);
    const tr = l.travel ?? [0, 0, 0];
    applyCamera(this.petal.use(), camera)
      .f('uTime', time).f('uSize', l.size).f('uFocus', l.focus).f('uAperture', l.aperture).f('uGoldRatio', l.gold).f('uRedRatio', l.red).f('uBurst', l.burst ?? 0)
      .v3('uBox', ...l.box).v3('uCenter', ...l.center).v3('uWind', ...l.wind).v3('uTravel', tr[0], tr[1], tr[2])
      .v3('uLightDir', ...l.light).v3('uLightColor', ...l.color).f('uAmbient', l.ambient).f('uAlpha', l.alpha);
    gl.drawElementsInstanced(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0, Math.min(MAX_PETALS, l.count));
    this.end();
  }

  goldDust(camera: Camera, time: number, height: number, l: DustLook, depthTest = false) {
    if (l.alpha < 0.004) return;
    const { gl } = this;
    this.begin(depthTest);
    gl.bindVertexArray(this.dustVao);
    const tr = l.travel ?? [0, 0, 0];
    applyCamera(this.dust.use(), camera)
      .f('uTime', time).f('uSize', l.size).f('uFocus', l.focus).f('uAperture', l.aperture).f('uPixels', height / (2 * camera.tan))
      .v3('uBox', ...l.box).v3('uCenter', ...l.center).v3('uWind', ...l.wind).v3('uTravel', tr[0], tr[1], tr[2])
      .v3('uLightColor', ...l.color).f('uAlpha', l.alpha);
    gl.drawArrays(gl.POINTS, 0, Math.min(MAX_DUST, l.count));
    this.end();
  }
}
