import { useCallback, useEffect, useRef, useState } from 'react';
import { EndCard } from './components/EndCard';
import { Fallback } from './components/Fallback';
import { FilmText } from './components/FilmText';
import { NameForm } from './components/NameForm';
import { Opening } from './components/Opening';
import { VolumeControl } from './components/VolumeControl';
import { COPY } from './copy';
import { Director } from './film/director';
import { addressee, type Addressee } from './lib/name';

export type Phase = 'opening' | 'name' | 'preparing' | 'film' | 'end';

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [director] = useState(() => new Director());
  const [phase, setPhase] = useState<Phase>('opening');
  const [recipient, setRecipient] = useState<Addressee | null>(null);
  const [take, setTake] = useState(0);
  const [webgl, setWebgl] = useState(true);
  const [waiting, setWaiting] = useState(false);
  const [watched, setWatched] = useState(false);

  useEffect(() => {
    director.onEnd = () => {
      setPhase('end');
      setWatched(true);
    };
    director.onInterrupt = setWaiting;
    director.onWebgl = setWebgl;
    director.mount(canvas.current!);
    if (import.meta.env.DEV) Object.assign(window, { director });
    return () => director.unmount();
  }, [director]);

  // 最初の画面を出し終えてから、映像の素材・音楽・名前の書体を裏で用意する
  useEffect(() => {
    const id = window.setTimeout(() => {
      void director.loadFilm();
      void import('./styles/nameFont');
    }, 700);
    return () => window.clearTimeout(id);
  }, [director]);

  const open = useCallback(() => {
    director.sound.unlock();
    director.sound.chime();
    director.toName();
    setPhase('name');
  }, [director]);

  const start = useCallback(
    async (name: string) => {
      director.sound.unlock();
      const who = addressee(name);
      setRecipient(who);
      setPhase('preparing');
      const curtain = new Promise((resolve) => setTimeout(resolve, 850));
      await Promise.all([director.prepare(who), curtain]);
      director.play();
      setTake((n) => n + 1);
      setPhase('film');
    },
    [director],
  );

  const again = useCallback(() => {
    director.sound.unlock();
    setPhase('preparing');
    window.setTimeout(() => {
      director.play();
      setTake((n) => n + 1);
      setPhase('film');
    }, 850);
  }, [director]);

  const another = useCallback(() => {
    director.toName();
    setPhase('name');
  }, [director]);

  const showing = phase === 'film' || phase === 'end';
  return (
    <div className={`app phase-${phase}${webgl ? '' : ' no-gl'}`}>
      <canvas ref={canvas} className="screen" aria-hidden="true" />
      {!webgl && <Fallback director={director} recipient={recipient} phase={phase} />}
      <div className={`curtain${phase === 'preparing' ? ' is-closed' : ''}`} aria-hidden="true" />
      <main>
        {phase === 'opening' && <Opening director={director} onOpen={open} />}
        {(phase === 'name' || phase === 'preparing') && <NameForm key={take} busy={phase === 'preparing'} onSubmit={start} />}
        {showing && recipient && <FilmText key={`film-${take}`} director={director} recipient={recipient} skippable={watched && phase === 'film'} />}
        {showing && <EndCard key={`end-${take}`} director={director} onAgain={again} onAnother={another} />}
      </main>
      <VolumeControl sound={director.sound} quiet={phase === 'film'} />
      {waiting && phase === 'film' && (
        <button type="button" className="resume" onClick={() => director.sound.unlock()}>
          <span>{COPY.film.resume}</span>
        </button>
      )}
    </div>
  );
}
