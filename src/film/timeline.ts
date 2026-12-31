// 映像の台本。音楽は60BPMで書かれており、秒＝拍。ここの数字は楽譜の拍と1対1で対応する。

export const CUE = {
  /** 光の一滴が水面に触れる＝除夜の鐘 */
  strike: 1.0,
  /** 東の空が白みはじめる */
  dawn: 3.2,
  /** ダイヤモンド富士（全合奏のニ長調） */
  burst: 6.0,
  /** 光に包まれて鳥居の回廊へ */
  toGates: 9.4,
  /** 最後の鳥居を抜ける。一拍の静寂 */
  breath: 13.0,
  /** 名前（クライマックスの頭拍） */
  name: 14.0,
  nameOut: 19.35,
  letter: 20.0,
  finale: 26.0,
  end: 30.0,
  /** 共有画面が操作できるようになる時刻 */
  card: 29.2,
} as const;

/** 鳥居をくぐる時刻。箏の16分音符→32分音符と同じ並び */
export const GATE_TIMES: readonly number[] = [
  ...Array.from({ length: 8 }, (_, i) => 10 + i * 0.25),
  ...Array.from({ length: 8 }, (_, i) => 12 + i * 0.125),
];

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

type Ease = (k: number) => number;
export const ease = {
  linear: ((k) => k) as Ease,
  inOut: ((k) => k * k * k * (k * (k * 6 - 15) + 10)) as Ease,
  out: ((k) => 1 - Math.pow(1 - k, 3)) as Ease,
  outLong: ((k) => 1 - Math.pow(1 - k, 5)) as Ease,
  in: ((k) => k * k * k) as Ease,
};

/** キーフレーム補間。[秒, 値, その値へ向かうイージング] */
export type Key = readonly [number, number, Ease?];
export function track(t: number, keys: readonly Key[]): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1, e = ease.inOut] = keys[i];
    if (t < t1) {
      const [t0, v0] = keys[i - 1];
      return mix(v0, v1, e((t - t0) / (t1 - t0)));
    }
  }
  return keys[keys.length - 1][1];
}

/** 単調3次補間。拍ぴったりに通過しつつ、速度が滑らかにつながるカメラ移動に使う */
export function monotone(xs: readonly number[], ys: readonly number[]): (x: number) => number {
  const n = xs.length;
  const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
  const m = xs.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (x) => {
    if (x <= xs[0]) return ys[0] + (x - xs[0]) * m[0];
    if (x >= xs[n - 1]) return ys[n - 1] + (x - xs[n - 1]) * m[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const k = (x - xs[i]) / h;
    const a = 1 + 2 * k;
    const b = 1 - k;
    return ys[i] * a * b * b + h * m[i] * k * b * b + ys[i + 1] * k * k * (3 - 2 * k) - h * m[i + 1] * k * k * b;
  };
}

/** 手持ちカメラのような、ごくわずかな呼吸 */
export function breath(t: number, seed: number): number {
  return (Math.sin(t * 0.43 + seed) + 0.6 * Math.sin(t * 0.71 + seed * 2.3) + 0.35 * Math.sin(t * 1.27 + seed * 4.1)) / 1.95;
}
