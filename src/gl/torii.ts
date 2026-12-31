// 明神鳥居の立体を組み立てる。寸法は実物の比率（柱の転び・笠木の反り・貫と額束）に倣う。

export interface ToriiShape {
  /** 柱の中心から中央までの距離(m) */
  half: number;
  /** 笠木の下端までの高さ(m) */
  height: number;
  radius: number;
}

type V3 = [number, number, number];

/** 頂点は [x,y,z, nx,ny,nz, part] の7要素。part: 0 朱漆 / 1 黒漆 / 2 金の飾り金具 */
export function buildTorii({ half, height, radius }: ToriiShape): { vertices: Float32Array; indices: Uint16Array } {
  const v: number[] = [];
  const idx: number[] = [];
  const quad = (a: V3, b: V3, c: V3, d: V3, na: V3, nb: V3, nc: V3, nd: V3, part: number) => {
    const s = v.length / 7;
    v.push(...a, ...na, part, ...b, ...nb, part, ...c, ...nc, part, ...d, ...nd, part);
    idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
  };
  const flat = (a: V3, b: V3, c: V3, d: V3, part: number) => {
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...n) || 1;
    const m: V3 = [n[0] / l, n[1] / l, n[2] / l];
    quad(a, b, c, d, m, m, m, m, part);
  };

  const lean = (y: number) => (y / height) * half * 0.045; // 柱の転び
  const post = (side: number, y0: number, y1: number, r0: number, r1: number, part: number) => {
    const n = 22;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const at = (a: number, y: number, r: number): V3 => [side * (half - lean(y)) + Math.cos(a) * r, y, Math.sin(a) * r];
      const nm = (a: number): V3 => [Math.cos(a), 0, Math.sin(a)];
      quad(at(a0, y0, r0), at(a1, y0, r0), at(a1, y1, r1), at(a0, y1, r1), nm(a0), nm(a1), nm(a1), nm(a0), part);
    }
  };

  const nuki = height * 0.80; // 貫の中心
  for (const side of [-1, 1]) {
    post(side, -0.4, height * 0.115, radius * 1.20, radius * 1.16, 1); // 根巻
    post(side, height * 0.115, height * 0.123, radius * 1.19, radius * 1.19, 2);
    post(side, height * 0.123, height, radius, radius * 0.90, 0);
    post(side, height * 0.955, height, radius * 1.22, radius * 1.30, 1); // 台輪
    post(side, height * 0.945, height * 0.955, radius * 1.24, radius * 1.24, 2);
  }

  /** x方向に伸びる梁。curve で両端を反らせる */
  const beam = (hw: number, y0: number, y1: number, dz0: number, dz1: number, curve: number, slant: number, part: number, segments: number) => {
    const at = (u: number) => u * hw;
    const lift = (u: number) => curve * Math.pow(Math.abs(u), 2.5);
    for (let i = 0; i < segments; i++) {
      const u0 = (i / segments) * 2 - 1;
      const u1 = ((i + 1) / segments) * 2 - 1;
      const x = (u: number, top: boolean) => at(u) + (top ? Math.sign(u) * slant * Math.pow(Math.abs(u), 12) : 0);
      const p = (u: number, top: boolean, z: number): V3 => [x(u, top), (top ? y1 : y0) + lift(u) * (top ? 1.18 : 1), z];
      flat(p(u0, false, -dz0), p(u0, true, -dz1), p(u1, true, -dz1), p(u1, false, -dz0), part); // 手前
      flat(p(u1, false, dz0), p(u1, true, dz1), p(u0, true, dz1), p(u0, false, dz0), part); // 奥
      flat(p(u0, true, -dz1), p(u0, true, dz1), p(u1, true, dz1), p(u1, true, -dz1), part); // 上
      flat(p(u0, false, dz0), p(u0, false, -dz0), p(u1, false, -dz0), p(u1, false, dz0), part); // 下
    }
    for (const s of [-1, 1]) {
      const p = (top: boolean, z: number): V3 => [s * hw + (top ? s * slant : 0), (top ? y1 : y0) + curve * (top ? 1.18 : 1), z];
      const a = p(false, s * -dz0), b = p(true, s * -dz1), c = p(true, s * dz1), d = p(false, s * dz0);
      flat(d, c, b, a, part === 0 ? 2 : part);
    }
  };

  const over = half * 0.20 + radius * 2.4;
  beam(half + over * 0.62, nuki - height * 0.030, nuki + height * 0.030, radius * 0.42, radius * 0.42, 0, 0, 0, 2); // 貫
  beam(half + over * 1.02, height, height + height * 0.048, radius * 0.92, radius * 0.98, height * 0.030, 0.02, 0, 18); // 島木
  beam(half + over * 1.42, height * 1.048, height * 1.105, radius * 1.10, radius * 1.42, height * 0.042, 0.07, 0, 22); // 笠木
  beam(half + over * 1.50, height * 1.105, height * 1.124, radius * 1.62, radius * 1.50, height * 0.046, 0.05, 1, 22); // 屋根
  beam(radius * 1.02, nuki + height * 0.030, height, radius * 0.34, radius * 0.34, 0, 0, 0, 1); // 額束
  beam(radius * 1.35, nuki + height * 0.062, height * 0.972, radius * 0.44, radius * 0.44, 0, 0, 2, 1); // 額の縁
  beam(radius * 1.14, nuki + height * 0.076, height * 0.958, radius * 0.50, radius * 0.50, 0, 0, 1, 1); // 額

  return { vertices: new Float32Array(v), indices: new Uint16Array(idx) };
}
