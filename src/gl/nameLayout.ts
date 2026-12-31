import { graphemes, isVerticalFriendly, type Addressee } from '../lib/name';

export interface Glyph {
  text: string;
  /** 中心位置と大きさ（単位は画面の高さ=1、原点は画面中央、y は下向き） */
  x: number;
  y: number;
  size: number;
  rotate: number;
  /** 書き順上の位置 0..1（灯る順番） */
  order: number;
  /** 文字列をまとめて描くとき true（横書き。字詰めや合字を保つ） */
  run: boolean;
}

export interface NameLayout {
  glyphs: Glyph[];
  vertical: boolean;
  width: number;
  height: number;
}

/** 与えられた文字列の幅を、文字サイズ=1 として測る */
export type Measure = (text: string) => number;

const SMALL_KANA = /^[ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ]$/;
const SUFFIX = 0.42;

function vertical(a: Addressee, aspect: number): NameLayout {
  const chars = graphemes(a.name.replace(/[\s\u3000]+/g, '\u3000'));
  const suffix = graphemes(a.suffix);
  const columns: string[][] = [];
  if (chars.length > 8) {
    // 姓名の区切りがあればそこで、なければ半分で折り返す
    const space = chars.indexOf('\u3000');
    const at = space > 1 && space < chars.length - 1 ? space : Math.ceil(chars.length / 2);
    columns.push(chars.slice(0, at), chars.slice(at).filter((c, i) => !(i === 0 && c === '\u3000')));
  } else columns.push(chars);

  const ADV = 1.07;
  const step = (c: string) => (c === '\u3000' ? 0.42 : ADV);
  const len = (col: string[]) => col.reduce((s, c) => s + step(c), 0);
  const tail = 0.22 + suffix.length * SUFFIX * ADV;
  const lengths = columns.map((c, i) => len(c) + (i === columns.length - 1 ? tail : 0) + i * 0.7);
  const em = Math.max(...lengths);
  const maxH = 0.685;
  const maxW = aspect * 0.86;
  const gap = 1.42;
  const size = Math.min(maxH / em, maxW / (1 + (columns.length - 1) * gap), aspect * (columns.length > 1 ? 0.30 : 0.425));

  const glyphs: Glyph[] = [];
  const total = chars.length + suffix.length;
  let n = 0;
  const top = (-em * size) / 2;
  columns.forEach((col, ci) => {
    const x = ((columns.length - 1) / 2 - ci) * gap * size;
    let y = top + ci * 0.7 * size;
    const place = (c: string, s: number) => {
      const small = SMALL_KANA.test(c);
      if (c !== '\u3000') glyphs.push({ text: c, x: x + (small ? 0.13 * s : 0), y: y + (s * ADV) / 2 - (small ? 0.11 * s : 0), size: s, rotate: c === 'ー' ? 1 : 0, order: total > 1 ? n / (total - 1) : 0, run: false });
      n++;
    };
    for (const c of col) {
      place(c, size);
      y += step(c) * size;
    }
    if (ci === columns.length - 1) {
      y += 0.22 * size;
      for (const c of suffix) {
        place(c, size * SUFFIX);
        y += SUFFIX * ADV * size;
      }
    }
  });
  return { glyphs, vertical: true, width: ((columns.length - 1) * gap + 1.1) * size, height: em * size };
}

function horizontal(a: Addressee, aspect: number, measure: Measure): NameLayout {
  const maxW = aspect * (aspect > 1 ? 0.76 : 0.87);
  const maxH = aspect > 1 ? 0.42 : 0.40;
  const cap = aspect > 1 ? 0.235 : aspect * 0.34;
  const nameW = measure(a.name);
  const sufW = measure(a.suffix) * SUFFIX;
  const gap = 0.16;

  type Line = { text: string; scale: number; width: number };
  const options: { lines: Line[][]; size: number }[] = [];
  const fit = (lines: Line[][]) => {
    const w = Math.max(...lines.map((l) => l.reduce((s, p) => s + p.width, 0) + (l.length - 1) * gap));
    const h = lines.reduce((s, l) => s + Math.max(...l.map((p) => p.scale)) * 1.22, 0);
    options.push({ lines, size: Math.min(cap, maxW / w, maxH / h) });
  };
  const name: Line = { text: a.name, scale: 1, width: nameW };
  const suf: Line = { text: a.suffix, scale: SUFFIX, width: sufW };
  fit([[name, suf]]);
  if (aspect <= 1) {
    fit([[name], [suf]]);
    const words = a.name.split(/[\s\u3000]+/);
    if (words.length > 1) {
      for (let i = 1; i < words.length; i++) {
        const l1 = words.slice(0, i).join(' ');
        const l2 = words.slice(i).join(' ');
        const p1 = { text: l1, scale: 1, width: measure(l1) };
        const p2 = { text: l2, scale: 1, width: measure(l2) };
        fit([[p1], [p2], [suf]]);
      }
    } else {
      // 空白のない長い名前は、読める大きさを保つために折り返す（英単語は、よほど長いときだけ）
      const g = graphemes(a.name);
      if (g.length > (/^[\p{Script=Latin}]+$/u.test(a.name) ? 13 : 10)) {
        const half = Math.ceil(g.length / 2);
        const l1 = g.slice(0, half).join('');
        const l2 = g.slice(half).join('');
        fit([[{ text: l1, scale: 1, width: measure(l1) }], [{ text: l2, scale: 1, width: measure(l2) }], [suf]]);
      }
    }
  }
  // 1行にこだわらず、名前がいちばん大きく見える組み方を選ぶ（僅差なら行数の少ない方）
  options.sort((p, q) => q.size * (1 - 0.04 * q.lines.length) - p.size * (1 - 0.04 * p.lines.length));
  const { lines, size } = options[0];
  const heights = lines.map((l) => Math.max(...l.map((p) => p.scale)) * 1.22 * size);
  const height = heights.reduce((s, h) => s + h, 0);
  const glyphs: Glyph[] = [];
  const count = lines.reduce((s, l) => s + l.length, 0);
  let y = -height / 2;
  let n = 0;
  let widest = 0;
  lines.forEach((line, li) => {
    const w = (line.reduce((s, p) => s + p.width, 0) + (line.length - 1) * gap) * size;
    widest = Math.max(widest, w);
    let x = -w / 2;
    const mid = y + heights[li] / 2;
    for (const p of line) {
      const s = p.scale * size;
      const base = p.scale < 1 && line.length > 1 ? (1 - p.scale) * 0.36 * size : 0; // 小さい字は下の線をそろえる
      glyphs.push({ text: p.text, x: x + (p.width * size) / 2, y: mid + base, size: s, rotate: 0, order: count > 1 ? n / (count - 1) : 0, run: true });
      x += (p.width + gap) * size;
      n++;
    }
    y += heights[li];
  });
  return { glyphs, vertical: false, width: widest, height };
}

export function layoutName(a: Addressee, aspect: number, measure: Measure): NameLayout {
  return aspect < 0.95 && isVerticalFriendly(a.name) ? vertical(a, aspect) : horizontal(a, aspect, measure);
}
