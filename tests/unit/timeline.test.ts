import { describe, expect, it } from 'vitest';
import { CUE, GATE_TIMES, ease, monotone, track } from '../../src/film/timeline';

describe('台本', () => {
  it('場面は指定の順と時刻で進む', () => {
    expect([CUE.strike, CUE.burst, CUE.toGates, CUE.name, CUE.letter, CUE.finale, CUE.end]).toEqual([1, 6, 9.4, 14, 20, 26, 30]);
    const order = Object.values(CUE);
    expect(CUE.card).toBeLessThan(CUE.end);
    expect(order.every((t) => t >= 0 && t <= 30)).toBe(true);
  });
  it('鳥居は拍の上に16基', () => {
    expect(GATE_TIMES).toHaveLength(16);
    expect(GATE_TIMES[0]).toBe(10);
    expect(GATE_TIMES[15]).toBe(12.875);
    expect(GATE_TIMES.every((t) => Number.isInteger(t * 8))).toBe(true);
  });
});

describe('補間', () => {
  it('キーフレームの値を正確に通る', () => {
    const keys = [[0, 1], [2, 5], [4, -3, ease.out]] as const;
    expect(track(-1, keys)).toBe(1);
    expect(track(2, keys)).toBeCloseTo(5);
    expect(track(9, keys)).toBe(-3);
  });
  it('カメラは後戻りせず、拍の位置をぴったり通る', () => {
    const xs = [9.2, ...GATE_TIMES, 13];
    const ys = xs.map((_, i) => i * 2.6);
    const f = monotone(xs, ys);
    xs.forEach((x, i) => expect(f(x)).toBeCloseTo(ys[i]));
    let last = -Infinity;
    for (let t = 9; t < 13.2; t += 0.01) {
      expect(f(t)).toBeGreaterThanOrEqual(last);
      last = f(t);
    }
  });
});
