import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { COPY } from '../copy';
import type { Director } from '../film/director';
import { CUE } from '../film/timeline';
import { copy, isMobile, lineHref, shareAnywhere, shareUrl } from '../lib/share';
import { reveal, useTitleRect } from './motion';
import { Letters } from './Letters';

const AT = { mount: CUE.finale - 0.5, happy: 26.3, invite: 28.55, actions: CUE.card };

export function EndCard({ director, onAgain, onAnother }: { director: Director; onAgain: () => void; onAnother: () => void }) {
  const [stage, setStage] = useState(0);
  useEffect(
    () => director.subscribeFilm((t) => setStage(t >= AT.actions ? 4 : t >= AT.invite ? 3 : t >= AT.happy ? 2 : t >= AT.mount ? 1 : 0)),
    [director],
  );
  return stage === 0 ? null : <Card stage={stage} director={director} onAgain={onAgain} onAnother={onAnother} />;
}

function Card({ stage, director, onAgain, onAnother }: { stage: number; director: Director; onAgain: () => void; onAnother: () => void }) {
  const happy = useRef<HTMLParagraphElement>(null);
  const year = useRef<HTMLParagraphElement>(null);
  const [toast, setToast] = useState('');
  const [manual, setManual] = useState(false);
  const url = useMemo(() => shareUrl(), []);
  const mobile = useMemo(() => isMobile(), []);
  const ready = stage >= 4;
  useTitleRect(year, director);

  useLayoutEffect(() => {
    if (stage >= 2 && happy.current && !happy.current.dataset.on) {
      happy.current.dataset.on = '1';
      reveal(happy.current, { each: 70, duration: 1100, x: 8, y: 0 });
    }
  }, [stage]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(''), 3600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const onCopy = useCallback(async () => {
    const ok = await copy(url);
    setManual(!ok);
    setToast(ok ? COPY.end.copied : COPY.end.copyFailed);
  }, [url]);

  const onShare = useCallback(async () => {
    const result = await shareAnywhere(url);
    if (result === 'copied') setToast(COPY.end.copiedAll);
    if (result === 'failed') {
      setManual(true);
      setToast(COPY.end.copyFailed);
    }
  }, [url]);

  return (
    <section className="end" aria-label={COPY.end.happy}>
      <div className="end-title">
        <p className="happy latin" ref={happy} aria-label={COPY.end.happy}><Letters text={COPY.end.happy} /></p>
        <p className="year latin" ref={year}>{COPY.end.year}</p>
      </div>
      <div className="end-body">
        <p className={`invite arrive${stage >= 3 ? ' is-on' : ''}`}>
          {COPY.end.invite.map((line) => <span key={line}>{line}</span>)}
        </p>
        <div className={`actions arrive${ready ? ' is-on' : ''}`} inert={!ready}>
          <a className="btn btn-gold" href={lineHref(url, mobile)} {...(mobile ? {} : { target: '_blank' })} rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2c-5.2 0-9.4 3.4-9.4 7.6 0 3.8 3.4 6.9 7.9 7.5.3.1.7.2.8.5.1.3.1.7 0 1l-.1.8c0 .3-.2 1 .9.5s5.8-3.4 7.9-5.9c1.5-1.6 2.1-3 2.1-4.4C22.1 6.600 17.500 3.200 12 3.200z" /></svg>
            <span>{COPY.end.line}</span>
          </a>
          <button type="button" className="btn btn-line" onClick={onCopy}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="stroke"><path d="M10 14a4.200 4.200 0 0 0 6 0l3.200-3.200a4.200 4.200 0 0 0-6-6L12 6M14 10a4.200 4.200 0 0 0-6 0l-3.200 3.200a4.200 4.200 0 0 0 6 6L12 18" /></svg>
            <span>{COPY.end.copy}</span>
          </button>
          <button type="button" className="btn btn-line" onClick={onShare}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="stroke"><path d="M12 15V3.500M7.800 7.300 12 3.200l4.200 4.100M6 11H5v9.500h14V11h-1" /></svg>
            <span>{COPY.end.share}</span>
          </button>
          {manual && <input className="manual-url" readOnly value={url} aria-label="URL" onFocus={(e) => e.currentTarget.select()} />}
          <div className="again">
            <button type="button" onClick={onAgain}>{COPY.end.again}</button>
            <i aria-hidden="true" />
            <button type="button" onClick={onAnother}>{COPY.end.another}</button>
          </div>
        </div>
      </div>
      <p className={`toast${toast ? ' is-on' : ''}`} role="status">{toast}</p>
    </section>
  );
}
