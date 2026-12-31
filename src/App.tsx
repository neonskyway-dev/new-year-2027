import { useCallback, useEffect, useRef, useState } from 'react';
import { EndCard, type Gift } from './components/EndCard';
import { Fallback } from './components/Fallback';
import { FilmText } from './components/FilmText';
import { NameForm } from './components/NameForm';
import { Opening } from './components/Opening';
import { VolumeControl } from './components/VolumeControl';
import { COPY } from './copy';
import { Director } from './film/director';
import { addressee, type Addressee } from './lib/name';
import { giftName } from './lib/share';

export type Phase = 'opening' | 'name' | 'preparing' | 'film' | 'end';

/** 幕が下りるまでの間 */
const curtain = () => new Promise((resolve) => setTimeout(resolve, 850));

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [director] = useState(() => new Director());
  const [phase, setPhase] = useState<Phase>('opening');
  /** この URL を受け取った人。贈り物の URL でなければ null */
  const [to] = useState<Addressee | null>(() => {
    const name = giftName();
    return name ? addressee(name) : null;
  });
  /** これから贈る相手 */
  const [gift, setGift] = useState<Gift | null>(null);
  /** 名前の画面を通ってきたか */
  const [typed, setTyped] = useState(false);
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
      void import('./styles/nameFont').then(() => to && document.fonts?.load('800 80px "Shippori Mincho"', to.name + to.suffix)).catch(() => undefined);
    }, 700);
    return () => window.clearTimeout(id);
  }, [director, to]);

  // 開いたまま別の人宛ての URL に移ったら、その人の贈り物として最初から始める
  useEffect(() => {
    const reload = () => window.location.reload();
    window.addEventListener('hashchange', reload);
    return () => window.removeEventListener('hashchange', reload);
  }, []);

  const start = useCallback(
    async (who: Addressee) => {
      director.sound.unlock();
      setRecipient(who);
      setPhase('preparing');
      await Promise.all([director.prepare(who), curtain()]);
      director.play();
      setTake((n) => n + 1);
      setPhase('film');
    },
    [director],
  );

  const open = useCallback(() => {
    // 届いた贈り物なら、名前は聞かずにその人の映像を始める
    if (to) {
      void start(to);
      return;
    }
    director.sound.unlock();
    director.sound.chime();
    director.toName();
    setPhase('name');
  }, [director, start, to]);

  const submit = useCallback(
    async (name: string) => {
      const who = { ...addressee(name), typed: name };
      setGift(who);
      setTyped(true);
      if (!watched) {
        await start(who);
        return;
      }
      director.sound.unlock();
      setPhase('preparing');
      await curtain();
      director.showCard();
      setTake((n) => n + 1);
      setPhase('end');
    },
    [director, start, watched],
  );

  const again = useCallback(() => {
    setTyped(false);
    void start(gift ?? recipient!);
  }, [gift, recipient, start]);

  const give = useCallback(() => {
    director.sound.unlock();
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
        {phase === 'opening' && <Opening director={director} to={to} onOpen={open} />}
        {(phase === 'name' || (phase === 'preparing' && typed)) && <NameForm key={take} busy={phase === 'preparing'} making={watched} onSubmit={submit} />}
        {phase === 'preparing' && !typed && <section className="naming is-busy" aria-busy="true"><p className="preparing" role="status">{COPY.name.preparing}</p></section>}
        {showing && recipient && <FilmText key={`film-${take}`} director={director} recipient={recipient} skippable={watched && phase === 'film'} />}
        {showing && <EndCard key={`end-${take}`} director={director} gift={gift} seen={gift === recipient} onAgain={again} onGive={give} />}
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
