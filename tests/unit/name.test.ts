import { describe, expect, it } from 'vitest';
import { NAME_LIMIT, addressee, isVerticalFriendly, nameLength, normalizeName, sanitize } from '../../src/lib/name';

const letter = (raw: string) => {
  const a = addressee(raw);
  return a.name + a.suffix;
};

describe('宛名', () => {
  it.each([
    ['翔太', '翔太さんへ'],
    ['さくら', 'さくらさんへ'],
    ['アレクサンドラ', 'アレクサンドラさんへ'],
    ['Emma', 'Emmaさんへ'],
    ['Alexander Smith', 'Alexander Smithさんへ'],
    ['山田 太郎', '山田 太郎さんへ'],
    ['K2', 'K2さんへ'],
  ])('%s → %s', (raw, expected) => expect(letter(raw)).toBe(expected));

  it.each([
    ['翔太さん', '翔太さんへ'],
    ['翔太くん', '翔太くんへ'],
    ['花ちゃん', '花ちゃんへ'],
    ['山田様', '山田様へ'],
    ['翔太へ', '翔太へ'],
    ['翔太さんへ', '翔太さんへ'],
    ['田中先生', '田中先生へ'],
    ['佐藤先輩', '佐藤先輩へ'],
  ])('敬称つきの %s に、二重に付けない', (raw, expected) => expect(letter(raw)).toBe(expected));

  it.each([
    ['お母さん', 'お母さんへ'],
    ['お父さん', 'お父さんへ'],
    ['おばあちゃん', 'おばあちゃんへ'],
    ['おじいちゃん', 'おじいちゃんへ'],
    ['ママ', 'ママへ'],
    ['パパ', 'パパへ'],
    ['みんな', 'みんなへ'],
    ['皆さん', '皆さんへ'],
    ['家族', '家族へ'],
    ['田中家', '田中家へ'],
    ['3年2組', '3年2組へ'],
  ])('呼び名の %s は、そのまま届ける', (raw, expected) => expect(letter(raw)).toBe(expected));

  it('敬称は小さく添えるために分ける。ただし「お母さん」は分けない', () => {
    expect(addressee('翔太くん')).toEqual({ name: '翔太', suffix: 'くんへ' });
    expect(addressee('お母さん')).toEqual({ name: 'お母さん', suffix: 'へ' });
  });
});

describe('入力の整え', () => {
  it.each(['', ' ', '　　', '\u200b\u200b', '\n\t', '\u3164', '\u202e'])('空欄あつかい: %j', (raw) => {
    expect(normalizeName(raw)).toBe('');
    expect(letter(raw)).toBe('');
  });
  it('前後の空白と改行を除く', () => expect(normalizeName('  翔太 \n')).toBe('翔太'));
  it('入力中の末尾の空白は消さない（姓と名の間を打てるように）', () => expect(sanitize('山田 ')).toBe('山田 '));
  it('長すぎる名前は安全に切る', () => {
    const long = 'あ'.repeat(200);
    expect(nameLength(normalizeName(long))).toBe(NAME_LIMIT);
  });
  it('絵文字や結合文字を途中で壊さない', () => {
    const family = '👨‍👩‍👧‍👦';
    expect(normalizeName(family.repeat(30))).toBe(family.repeat(NAME_LIMIT));
    expect(normalizeName('か\u3099')).toBe('が');
    expect(normalizeName('葛\u{E0100}城')).toBe('葛\u{E0100}城');
  });
  it('文字の重ね書きで画面を壊せない', () => {
    const zalgo = 'a' + '\u0301'.repeat(80);
    expect(Array.from(normalizeName(zalgo)).length).toBeLessThanOrEqual(4);
  });
  it('書字方向の制御文字を取り除く', () => expect(normalizeName('\u202eabc')).toBe('abc'));
  it('HTML はただの文字として扱う', () => expect(normalizeName('<b>翔</b>')).toBe('<b>翔</b>'));
});

describe('縦書きにするか', () => {
  it.each(['翔太', 'さくら', 'ジョー', '佐々木', '山田　花子', '一ノ瀬'])('%s は縦', (n) => expect(isVerticalFriendly(n)).toBe(true));
  it.each(['Emma', '翔太2', 'ゆいA', '🌸ゆい'])('%s は横', (n) => expect(isVerticalFriendly(n)).toBe(false));
});
