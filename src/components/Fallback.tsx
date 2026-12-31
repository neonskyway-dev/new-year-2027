import { useEffect, useState } from 'react';
import type { Phase } from '../App';
import type { Director } from '../film/director';
import type { Addressee } from '../lib/name';

type Scene = 'night' | 'dawn' | 'bloom' | 'name' | 'letter' | 'finale';
const SCENES: [number, Scene][] = [[0, 'night'], [4.4, 'dawn'], [9.4, 'bloom'], [13.6, 'name'], [20, 'letter'], [26, 'finale']];

/** WebGL2 が使えない端末のための、CSS だけの上映。文字・音楽・共有はすべて同じように届く */
export function Fallback({ director, recipient, phase }: { director: Director; recipient: Addressee | null; phase: Phase }) {
  const [scene, setScene] = useState<Scene>('night');
  const [named, setNamed] = useState(false);
  const showing = phase === 'film' || phase === 'end';
  useEffect(
    () =>
      director.subscribeFilm((t) => {
        setScene([...SCENES].reverse().find(([at]) => t >= at)?.[1] ?? 'night');
        setNamed(t >= 13.9 && t < 19.6);
      }),
    [director, phase],
  );
  const now = showing ? scene : 'night';
  return (
    <div className="fallback" aria-hidden="true">
      {SCENES.map(([, id]) => <div key={id} className={`plain plain-${id}${now === id ? ' is-on' : ''}`} />)}
      <svg className={`plain-fuji${now === 'dawn' || now === 'finale' ? ' is-on' : ''}`} viewBox="0 0 400 130" preserveAspectRatio="xMidYMax slice">
        <path d="M0 130V118C70 108 128 66 172 20c4-4 8-6 12-5 5 1 9-1 14 0 6 1 10-1 16 5 46 48 110 88 186 98v12z" />
      </svg>
      {recipient && showing && (
        <p className={`fallback-name${named ? ' is-on' : ''}`}>
          <b>{recipient.name}</b><small>{recipient.suffix}</small>
        </p>
      )}
    </div>
  );
}
