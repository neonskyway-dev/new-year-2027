import { describe, expect, it } from 'vitest';
import { layoutName, type NameLayout } from '../../src/gl/nameLayout';
import { addressee } from '../../src/lib/name';

/** 実測に近い、少し大きめの字幅 */
const measure = (text: string) => Array.from(text).reduce((s, c) => s + (/[\u0020-\u007e]/.test(c) ? (/[A-ZMWmw@]/.test(c) ? 0.82 : 0.56) : 1), 0);

const SCREENS: [string, number][] = [
  ['iPhone SE 初代 320x568', 320 / 568],
  ['iPhone SE 375x667', 375 / 667],
  ['iPhone 393x852', 393 / 852],
  ['iPhone Pro Max 440x956', 440 / 956],
  ['iPad 縦 820x1180', 820 / 1180],
  ['横向き 852x393', 852 / 393],
  ['PC 1440x900', 1440 / 900],
];
const NAMES = ['葵', '翔太', 'さくら', 'アレクサンドラ', '長谷川 小太郎之助衛門', 'あ'.repeat(20), 'W'.repeat(20), 'Alexander Smith', 'Maximilian von Habsb', '山田 太郎', '🌸ゆい🌸', '3年2組のみんな'];

/** 1文字ずつ、または文字列ごとの外枠が画面に収まるか */
function bounds(l: NameLayout) {
  let x = 0;
  let y = 0;
  for (const g of l.glyphs) {
    const w = (g.run ? measure(g.text) : 1) * g.size;
    x = Math.max(x, Math.abs(g.x) + w / 2);
    y = Math.max(y, Math.abs(g.y) + g.size / 2);
  }
  return { x, y };
}

describe.each(SCREENS)('%s', (_, aspect) => {
  it.each(NAMES)('「%s」がはみ出さない', (raw) => {
    const l = layoutName(addressee(raw), aspect, measure);
    const b = bounds(l);
    // 映像の中で最大 1.055 倍まで寄る。その分の余裕も見込む
    expect(b.x * 1.055).toBeLessThanOrEqual(aspect / 2);
    expect(b.y * 1.055).toBeLessThanOrEqual(0.5);
    expect(l.glyphs.every((g) => g.size > 0 && Number.isFinite(g.x + g.y))).toBe(true);
  });
  it('短い名前は画面いっぱいに大きい', () => {
    const l = layoutName(addressee('翔太'), aspect, measure);
    const size = Math.max(...l.glyphs.map((g) => g.size));
    expect(size / Math.min(1, aspect)).toBeGreaterThan(aspect < 0.95 ? 0.25 : 0.17);
  });
});

it('縦画面の仮名・漢字は縦書き、英字は横書き', () => {
  expect(layoutName(addressee('翔太'), 0.46, measure).vertical).toBe(true);
  expect(layoutName(addressee('Emma'), 0.46, measure).vertical).toBe(false);
  expect(layoutName(addressee('翔太'), 2.1, measure).vertical).toBe(false);
});
