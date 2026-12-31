import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { COPY } from '../copy';
import type { Director } from '../film/director';
import { TITLE_AT } from '../gl/stage';
import { fit, reveal, useTitleRect } from './motion';
import { Letters } from './Letters';
import { called, type Addressee } from '../lib/name';

const AT = { lead: 0.7, label: TITLE_AT + 0.6, message: TITLE_AT + 1.05, button: TITLE_AT + 1.3 };

export function Opening({ director, to, onOpen }: { director: Director; to: Addressee | null; onOpen: () => void }) {
  const lead = useRef<HTMLParagraphElement>(null);
  const label = useRef<HTMLParagraphElement>(null);
  const year = useRef<HTMLParagraphElement>(null);
  const [stage, setStage] = useState(0);
  useTitleRect(year, director);

  useEffect(
    () =>
      director.subscribeIntro((t) => {
        setStage(t >= AT.button ? 4 : t >= AT.message ? 3 : t >= AT.label ? 2 : t >= AT.lead ? 1 : 0);
      }),
    [director],
  );
  useLayoutEffect(() => {
    if (stage >= 1 && lead.current && !lead.current.dataset.on) {
      lead.current.dataset.on = '1';
      reveal(lead.current, { each: 52, duration: 1100, y: 0, x: 6 });
    }
    if (stage >= 2 && label.current && !label.current.dataset.on) {
      label.current.dataset.on = '1';
      reveal(label.current, { each: 60, duration: 1000, y: 0, x: 8 });
    }
  }, [stage]);

  return (
    <section className="opening" aria-label={COPY.title} onPointerDown={() => director.hurry()}>
      <div className="opening-title">
        <p className="lead latin" ref={lead} aria-label={COPY.opening.lead}><Letters text={COPY.opening.lead} /></p>
        <h1 className="opening-year">
          <span className="year latin" ref={year}>{COPY.opening.year}</span>
          <span className="label latin" ref={label} aria-label={COPY.opening.label}><Letters text={COPY.opening.label} /></span>
        </h1>
      </div>
      <div className="opening-foot">
        <p className={`arrive${stage >= 3 ? ' is-on' : ''}`}>
          {to ? <><b className="to" style={fit(called(to))}>{COPY.opening.to(called(to))}</b>{COPY.opening.arrived}</> : COPY.opening.message}
        </p>
        <button type="button" className={`btn btn-gold arrive${stage >= 4 ? ' is-on' : ''}`} onClick={onOpen} disabled={stage < 4}>
          <span>{COPY.opening.button}</span>
        </button>
      </div>
    </section>
  );
}
