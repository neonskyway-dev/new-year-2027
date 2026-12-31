import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { COPY } from '../copy';
import type { Director } from '../film/director';
import type { Addressee } from '../lib/name';
import { reveal } from './motion';
import { Letters } from './Letters';

interface Cue {
  id: string;
  /** 出る時刻と、消え始める時刻（秒） */
  at: number;
  out: number;
  /** 読み上げ用の全文 */
  say: string;
  each: number;
  lines: { text: string; delay: number; className?: string }[];
}

const FILM = COPY.film;
const CUES: Cue[] = [
  { id: 'eve', at: 1.2, out: 3.95, say: FILM.eve.join(''), each: 0.075, lines: [{ text: FILM.eve[0], delay: 0 }, { text: FILM.eve[1], delay: 0.95 }] },
  { id: 'dawn', at: 6.45, out: 8.75, say: FILM.dawn.join(''), each: 0.07, lines: [{ text: FILM.dawn[0], delay: 0 }, { text: FILM.dawn[1], delay: 0.55 }] },
  {
    id: 'letter', at: 20.3, out: 25.5, say: FILM.greeting.join('') + FILM.wish.join(''), each: 0.052,
    lines: [
      { text: FILM.greeting[0], delay: 0, className: 'greeting' },
      ...FILM.wish.map((text, i) => ({ text, delay: 1.25 + i * 0.46, className: 'wish' })),
    ],
  },
];

function Caption({ cue, director, children }: { cue: Cue; director: Director; children?: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current!;
    const lines = Array.from(el.querySelectorAll<HTMLElement>('.line'));
    let running: Animation[] = [];
    let state: 'before' | 'in' | 'out' | 'after' = 'before';
    let paused = false;
    let previous = -1;
    let still = 0;
    const stop = () => {
      running.forEach((a) => a.cancel());
      running = [];
    };
    const unsubscribe = director.subscribeFilm((t) => {
      const next = t < cue.at ? 'before' : t < cue.out ? 'in' : t < cue.out + 0.7 ? 'out' : 'after';
      if (next !== state) {
        state = next;
        if (next === 'before' || next === 'after') {
          stop();
          el.style.visibility = 'hidden';
        } else if (next === 'in') {
          stop();
          el.style.visibility = 'visible';
          const offset = (t - cue.at) * 1000;
          lines.forEach((line, i) => running.push(...reveal(line, { each: cue.each * 1000, duration: 950, delay: cue.lines[i].delay * 1000, y: -7, offset })));
          const extra = el.querySelector<HTMLElement>('.seal');
          if (extra) running.push(extra.animate([{ opacity: 0, transform: 'scale(1.5)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 3700, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'both' }));
        } else {
          el.style.visibility = 'visible';
          running.push(el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate3d(0,-10px,0)' }], { duration: 650, easing: 'ease-in', fill: 'both' }));
        }
      }
      // 映像が止まっている間は、文字も一緒に止める
      still = t === previous ? still + 1 : 0;
      previous = t;
      const hold = still > 3;
      if (hold !== paused) {
        paused = hold;
        running.forEach((a) => (hold ? a.pause() : a.play()));
      }
    });
    return () => {
      unsubscribe();
      stop();
    };
  }, [cue, director]);

  return (
    <div ref={root} className={`caption caption-${cue.id}`} style={{ visibility: 'hidden' }} aria-hidden="true">
      {cue.lines.map((line, i) => (
        <p key={i} className={`line ${line.className ?? ''}`}><Letters text={line.text} /></p>
      ))}
      {children}
    </div>
  );
}

export function FilmText({ director, recipient, skippable }: { director: Director; recipient: Addressee; skippable: boolean }) {
  const [say, setSay] = useState('');
  const [late, setLate] = useState(false);
  const script = useMemo(
    () => [...CUES.map((c) => ({ at: c.at, say: c.say })), { at: 14, say: recipient.name + recipient.suffix }].sort((a, b) => a.at - b.at),
    [recipient],
  );
  // 画面の文字は一文字ずつ動くため、読み上げには全文を別に渡す
  useEffect(
    () =>
      director.subscribeFilm((t) => {
        const now = [...script].reverse().find((s) => t >= s.at && t < 26);
        setSay(now?.say ?? '');
        setLate(t > 25.4);
      }),
    [director, script],
  );
  return (
    <div className="film-text">
      <p className="sr" role="status">{say}</p>
      {CUES.map((cue) => (
        <Caption key={cue.id} cue={cue} director={director}>
          {cue.id === 'letter' && <span className="seal">{FILM.seal}</span>}
        </Caption>
      ))}
      {skippable && !late && (
        <button type="button" className="skip" onClick={() => director.skipToEnd()}>{FILM.skip}</button>
      )}
    </div>
  );
}
