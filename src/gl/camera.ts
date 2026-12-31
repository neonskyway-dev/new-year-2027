import type { Program } from './core';

/** 前方を +z とする素朴なカメラ。行列は使わず、シェーダ側の project() と対で働く */
export interface Camera {
  x: number;
  y: number;
  z: number;
  pitch: number;
  roll: number;
  /** 画面の縦方向の半画角の tan */
  tan: number;
  aspect: number;
}

const NEAR = 0.12;
const FAR = 160;

export function applyCamera(p: Program, c: Camera, mirror = 1): Program {
  return p
    .v4('uProj', 1 / (c.tan * c.aspect), 1 / c.tan, (FAR + NEAR) / (FAR - NEAR), (-2 * FAR * NEAR) / (FAR - NEAR))
    .v3('uCam', c.x, c.y, c.z)
    .v4('uTilt', Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.roll), Math.sin(c.roll))
    .f('uMirror', mirror);
}

/** 無限遠の前方（消失点）が画面のどこに来るか（0..1） */
export function vanishing(c: Camera): { x: number; y: number } {
  const y = -Math.tan(c.pitch) / c.tan;
  return { x: 0.5 + (y * Math.sin(c.roll)) / c.aspect / 2, y: 0.5 + (y * Math.cos(c.roll)) / 2 };
}

export const PROJECT = `
uniform vec4 uProj, uTilt; uniform vec3 uCam; uniform float uMirror;
vec3 toView(vec3 p) {
  p.y *= uMirror; vec3 v = p - uCam;
  v.yz = vec2(uTilt.x * v.y - uTilt.y * v.z, uTilt.y * v.y + uTilt.x * v.z);
  v.xy = vec2(uTilt.z * v.x - uTilt.w * v.y, uTilt.w * v.x + uTilt.z * v.y);
  return v;
}
vec4 toClip(vec3 v) { return vec4(uProj.x * v.x, uProj.y * v.y, uProj.z * v.z + uProj.w, v.z); }
`;
