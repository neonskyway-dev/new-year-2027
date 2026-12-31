import { useMemo } from 'react';
import { graphemes } from '../lib/name';

const MARK = /[、。]/;
const SMALL = /[ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/;
/** 縦書きにしたとき、位置を直す文字の種類 */
const kind = (c: string) => (c === ' ' ? ' is-space' : MARK.test(c) ? ' is-mark' : SMALL.test(c) ? ' is-small' : /[0-9]/.test(c) ? ' is-digit' : '');

/** 一文字ずつ動かせるように分ける。読み上げには影響させない（親で aria-label を付ける） */
export function Letters({ text, from = 0 }: { text: string; from?: number }) {
  const list = useMemo(() => graphemes(text), [text]);
  return (
    <>
      {list.map((c, i) => (
        <span key={i} className={`ch${kind(c)}`} data-i={from + i}>
          {c === ' ' ? '\u00a0' : c}
        </span>
      ))}
    </>
  );
}
