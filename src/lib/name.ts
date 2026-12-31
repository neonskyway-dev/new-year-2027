// 宛名のあつかい。画面に描くことと、贈る URL に添えることだけに使う。

/** 入力できる長さ（見た目の文字数） */
export const NAME_LIMIT = 20;

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null;

/** 見た目の1文字ずつに分ける（絵文字や濁点の合成もまとめて1文字） */
export function graphemes(text: string): string[] {
  return segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);
}

/** 改行・制御文字・見えない文字を除き、結合文字の重ねすぎを整える。末尾の空白は残す（入力中のため） */
export function sanitize(text: string): string {
  const cleaned = text
    .normalize('NFC')
    .replace(/[\r\n\t\u2028\u2029]+/g, ' ')
    // 双方向制御・ゼロ幅・制御文字など。絵文字の合成に使う U+200D と異体字セレクタは残す
    .replace(/[\p{Cc}\p{Cs}\p{Co}\p{Cn}]|[\u00ad\u061c\u115f\u1160\u180e\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff9-\ufffb]/gu, '')
    .replace(/[\u00a0\u2000-\u200a\u202f\u205f]/g, ' ')
    .replace(/ {2,}/g, ' ')
    .replace(/\u3000{2,}/g, '\u3000')
    .replace(/^[\s\u3000]+/, '');
  return graphemes(cleaned)
    .map((g) => {
      const marks = g.match(/\p{Mn}|\p{Me}/gu);
      if (marks && marks.length > 3 && !g.includes('\u200d')) {
        let kept = 0;
        return Array.from(g).filter((c) => !/\p{Mn}|\p{Me}/u.test(c) || ++kept <= 2).join('');
      }
      return Array.from(g).slice(0, 12).join('');
    })
    .join('');
}

/** 上映できる名前にする。空白だけ・見えない文字だけなら空文字 */
export function normalizeName(text: string): string {
  const name = graphemes(sanitize(text)).slice(0, NAME_LIMIT).join('').replace(/[\s\u3000]+$/, '');
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(name) ? name : '';
}

export function nameLength(text: string): number {
  return graphemes(text).length;
}

export interface Addressee {
  name: string;
  /** 「さんへ」「へ」など、小さく添える部分 */
  suffix: string;
}

const HONORIFIC = /(さん|さま|様|殿|くん|君|ちゃん|ちゃま|氏)$/;
/** 敬称を外すと言葉が壊れるもの（お母さん、皆さん、おばあちゃん…） */
const WHOLE = /^(お|ご|御)?(母|父|兄|姉|弟|妹|かあ|とう|にい|ねえ|にぃ|ねぇ|じい|ばあ|じぃ|ばぁ|じ|ば|祖父|祖母|爺|婆|孫|嫁|奥|旦那|赤|叔父|叔母|伯父|伯母|おじ|おば|客|皆|みな|みんな|坊|坊っ|坊ちゃ|嬢|神|隣|若|姫)$/;
/** そのまま「へ」で届けるのが自然な相手 */
const PLAIN = /(先生|せんせい|先輩|せんぱい|センパイ|師匠|社長|部長|課長|係長|店長|院長|会長|所長|園長|校長|塾長|隊長|監督|コーチ|マネージャー|博士|教授|みんな|みんなへ|皆|皆々|家族|一同|ご一同|たち|達|ファミリー|チーム|クラス|サークル|メンバー|一家|部|班|組|会|ママ|まま|パパ|ぱぱ|じいじ|ばあば|じぃじ|ばぁば|じーじ|ばーば|じいちゃん|ばあちゃん|お袋|おふくろ|親父|おやじ|あなた|きみ|自分|わたし|私|僕|俺|未来の自分)$/;
const PLAIN_ONLY = /^(母|父|兄|姉|弟|妹|妻|夫|祖父|祖母|息子|娘|両親|彼|彼女|親友|友|友人|友達|仲間|相棒|君|皆様)$/;
/** 田中家、のような家名。「家」一文字や「作家」などは除く */
const HOUSE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々]{1,}家$/u;

/** 「翔太」→「翔太さんへ」。敬称つきの名前や「ママ」「みんな」には二重に敬称をつけない */
export function addressee(raw: string): Addressee {
  const name = normalizeName(raw);
  if (!name) return { name: '', suffix: '' };
  if (/.へ$/.test(name)) {
    const base = name.slice(0, -1).replace(/[\s\u3000]+$/, '');
    const split = addressee(base);
    return split.suffix === 'さんへ' ? { name: base, suffix: 'へ' } : split;
  }
  if (PLAIN_ONLY.test(name)) return { name, suffix: 'へ' };
  const honorific = name.match(HONORIFIC)?.[1];
  if (honorific && name !== honorific) {
    const base = name.slice(0, -honorific.length).replace(/[\s\u3000]+$/, '');
    if (WHOLE.test(base) || PLAIN.test(base)) return { name, suffix: 'へ' };
    return { name: base, suffix: `${honorific}へ` };
  }
  if (PLAIN.test(name) || HOUSE.test(name)) return { name, suffix: 'へ' };
  return { name, suffix: 'さんへ' };
}

/** 「翔太さん」「ママ」のように、文の中で呼ぶときの形 */
export function called(a: Addressee): string {
  return a.name + a.suffix.replace(/へ$/, '');
}

/** 縦書きで美しく組めるのは、仮名と漢字だけの名前 */
export function isVerticalFriendly(name: string): boolean {
  return graphemes(name).every((g) => /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー・々〆ヶ\u3000 ]\p{M}*$/u.test(g) || /^[ー・]$/.test(g));
}
