import { Program, Target, type GL } from './core';
import { SCREEN_VS } from './shaders/common';
import { BRIGHT_FS, COMPOSITE_FS, DOWN_FS, RAYS_FS, UP_FS } from './shaders/post';

/** 1フレーム分の「現像」指示 */
export interface Look {
  bloom: number;
  threshold: number;
  rays: number;
  raysX: number;
  raysY: number;
  raysLength: number;
  exposure: number;
  fade: number;
  vignette: number;
  shade: number;
  grain: number;
  veilX: number;
  veilY: number;
  veil: number;
  veilWhite: number;
  star: number;
  starX: number;
  starY: number;
  starAngle: number;
  aberr: number;
}

export const plainLook = (): Look => ({
  bloom: 0.75, threshold: 0.72, rays: 0, raysX: 0.5, raysY: 0.5, raysLength: 0.5, exposure: 1, fade: 1, vignette: 0.55, shade: 0, grain: 0.020,
  veilX: 0.5, veilY: 0.5, veil: 0, veilWhite: 0, star: 0, starX: 0.5, starY: 0.5, starAngle: 0.18, aberr: 0,
});

const LEVELS = 5;

export class Post {
  private readonly bright: Program;
  private readonly rays: Program;
  private readonly down: Program;
  private readonly up: Program;
  private readonly composite: Program;
  private readonly downs: Target[];
  private readonly ups: Target[];
  private readonly rayA: Target;
  private readonly rayB: Target;

  constructor(private readonly gl: GL, hdr: boolean) {
    this.bright = new Program(gl, SCREEN_VS, BRIGHT_FS, 'bright');
    this.rays = new Program(gl, SCREEN_VS, RAYS_FS, 'rays');
    this.down = new Program(gl, SCREEN_VS, DOWN_FS, 'down');
    this.up = new Program(gl, SCREEN_VS, UP_FS, 'up');
    this.composite = new Program(gl, SCREEN_VS, COMPOSITE_FS, 'composite');
    this.downs = Array.from({ length: LEVELS }, () => new Target(gl, hdr));
    this.ups = Array.from({ length: LEVELS - 1 }, () => new Target(gl, hdr));
    this.rayA = new Target(gl, hdr);
    this.rayB = new Target(gl, hdr);
  }

  get programs() { return [this.bright, this.rays, this.down, this.up, this.composite]; }

  private pass() { this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  run(scene: Target, look: Look, time: number, width: number, height: number) {
    const { gl, downs, ups } = this;
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    // にじみは画面の大きさに対して一定（解像度を下げても見え方が変わらない）
    const h0 = Math.min(480, Math.round(scene.height / 4));
    const w0 = Math.max(8, Math.round((h0 * scene.width) / scene.height));

    downs[0].resize(w0, h0).bind();
    this.bright.use().tex('uSrc', 0, scene.texture).v2('uTexel', 1 / scene.width, 1 / scene.height).f('uThreshold', look.threshold);
    this.pass();

    if (look.rays > 0.002) {
      this.rayA.resize(w0 / 2, h0 / 2).bind();
      this.rays.use().tex('uSrc', 0, downs[0].texture).v2('uCenter', look.raysX, look.raysY).f('uLength', look.raysLength).f('uDecay', 0.93).f('uSeed', 0);
      this.pass();
      this.rayB.resize(w0 / 2, h0 / 2).bind();
      this.rays.use().tex('uSrc', 0, this.rayA.texture).v2('uCenter', look.raysX, look.raysY).f('uLength', look.raysLength / 9).f('uDecay', 0.98).f('uSeed', 17);
      this.pass();
    }

    for (let i = 1; i < LEVELS; i++) {
      const s = downs[i - 1];
      downs[i].resize(Math.max(2, s.width / 2), Math.max(2, s.height / 2)).bind();
      this.down.use().tex('uSrc', 0, s.texture).v2('uTexel', 1 / s.width, 1 / s.height);
      this.pass();
    }
    for (let i = LEVELS - 2; i >= 0; i--) {
      const s = i === LEVELS - 2 ? downs[LEVELS - 1] : ups[i + 1];
      ups[i].resize(downs[i].width, downs[i].height).bind();
      this.up.use().tex('uSrc', 0, s.texture).tex('uAdd', 1, downs[i].texture).v2('uTexel', 0.5 / s.width, 0.5 / s.height).f('uMix', 0.92);
      this.pass();
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    this.composite.use()
      .tex('uScene', 0, scene.texture).tex('uBloom', 1, ups[0].texture).tex('uRays', 2, this.rayB.texture ?? ups[0].texture)
      .v2('uRes', width, height).f('uAspect', width / height).f('uTime', time)
      .f('uBloomK', look.bloom * 0.22).f('uRaysK', look.rays).f('uExposure', look.exposure).f('uFade', look.fade)
      .f('uVignette', look.vignette).f('uShade', look.shade).f('uGrain', look.grain)
      .v4('uVeil', look.veilX, look.veilY, look.veil, look.veilWhite)
      .v4('uStar', look.starX, look.starY, look.star, look.starAngle)
      .v4('uAberr', look.starX, look.starY, look.aberr, 0);
    this.pass();
  }
}
