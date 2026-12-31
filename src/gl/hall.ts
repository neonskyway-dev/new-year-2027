import { Program, attributes, vertexBuffer, type GL } from './core';
import { applyCamera, type Camera } from './camera';
import { SCREEN_VS } from './shaders/common';
import { HALL_FS } from './shaders/hall';
import { PLUM_FS, PLUM_VS } from './shaders/gates';
import type { WorldTextures } from './textures';

export interface HallState {
  light: number;
  ring: number;
  pattern: number;
  warm: number;
  rays: number;
  centerX: number;
  centerY: number;
}

export interface Branch {
  /** 画面の高さ=1、中央原点 */
  x: number;
  y: number;
  size: number;
  red: boolean;
  tilt: number;
  depth: number;
  alpha: number;
}

export class Hall {
  readonly programs: Program[];
  private readonly back: Program;
  private readonly plum: Program;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;
  private readonly data = new Float32Array(8);

  constructor(private readonly gl: GL, private readonly empty: WebGLVertexArrayObject) {
    this.back = new Program(gl, SCREEN_VS, HALL_FS, 'hall');
    this.plum = new Program(gl, PLUM_VS, PLUM_FS, 'hall-plum');
    this.programs = [this.back, this.plum];
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    this.buffer = vertexBuffer(gl, this.data, gl.DYNAMIC_DRAW);
    attributes(gl, this.buffer, 8, [{ location: 0, size: 4, offset: 0, divisor: 1 }, { location: 1, size: 4, offset: 4, divisor: 1 }]);
    gl.bindVertexArray(empty);
  }

  background(t: number, aspect: number, tex: WorldTextures, s: HallState) {
    const { gl } = this;
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.empty);
    this.back.use().f('uAspect', aspect).f('uTime', t).f('uLight', s.light).f('uRing', s.ring).f('uPattern', s.pattern).f('uWarm', s.warm).f('uRays', s.rays)
      .v2('uCenter', s.centerX, s.centerY).tex('uCloudTex', 0, tex.cloud);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  branch(t: number, camera: Camera, width: number, height: number, white: WebGLTexture, red: WebGLTexture, b: Branch, light: { x: number; y: number; power: number }, focus: number) {
    if (b.alpha < 0.004) return;
    const { gl, data } = this;
    const k = 2 * camera.tan * b.depth;
    data.set([b.x * k, b.y * k, b.depth, b.size * k, b.red ? 1 : 0, 0, b.tilt, b.red ? 2.1 : 0.4]);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    applyCamera(this.plum.use(), camera).f('uTime', t).v2('uVp', light.x, light.y).v2('uScreen', width, height).f('uTan', camera.tan).f('uAspect', camera.aspect)
      .f('uLight', light.power).f('uFocus', focus).f('uAperture', 26).f('uDim', 1).f('uAlpha', b.alpha)
      .tex('uWhite', 0, white).tex('uRed', 1, red);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.empty);
  }
}
