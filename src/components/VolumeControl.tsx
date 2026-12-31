import { useEffect, useRef, useState } from 'react';
import type { Sound } from '../audio/sound';
import { COPY } from '../copy';

/** 音量。どの画面からでも同じ場所で変えられる */
export function VolumeControl({ sound, quiet }: { sound: Sound; quiet: boolean }) {
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState(sound.volume);
  const [muted, setMuted] = useState(sound.muted);
  const root = useRef<HTMLDivElement>(null);
  const [touched, setTouched] = useState(0);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', key);
    const id = window.setTimeout(() => setOpen(false), 6000);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', key);
      window.clearTimeout(id);
    };
  }, [open, touched]);

  const change = (value: number) => {
    setLevel(value);
    sound.setVolume(value);
    const silent = value === 0;
    setMuted(silent);
    sound.setMuted(silent);
    setTouched((n) => n + 1);
  };
  const toggle = () => {
    const next = !muted;
    if (!next && level === 0) {
      setLevel(0.6);
      sound.setVolume(0.6);
    }
    setMuted(next);
    sound.setMuted(next);
    setTouched((n) => n + 1);
  };
  const shown = muted ? 0 : level;

  return (
    <div className={`volume${open ? ' is-open' : ''}${quiet && !open ? ' is-quiet' : ''}`} ref={root}>
      <div className="volume-panel" inert={!open}>
        <button type="button" className="volume-mute" onClick={toggle} aria-pressed={muted}>{muted ? COPY.sound.unmute : COPY.sound.mute}</button>
        <input type="range" min={0} max={100} step={1} value={Math.round(shown * 100)} aria-label={COPY.sound.volume} style={{ '--v': `${shown * 100}%` } as React.CSSProperties} onChange={(e) => change(Number(e.target.value) / 100)} />
      </div>
      <button type="button" className="volume-button" aria-expanded={open} aria-label={COPY.sound.open} onClick={() => setOpen((v) => !v)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path className="fill" d="M4 9.500h3.300L12 5.600v12.800L7.300 14.500H4z" />
          {shown > 0 && <path d="M15 9.400a3.700 3.700 0 0 1 0 5.200" />}
          {shown > 0.45 && <path d="M17.400 7a7 7 0 0 1 0 10" />}
          {shown === 0 && <path d="m15.400 9.600 4.800 4.800m0-4.800-4.800 4.800" />}
        </svg>
      </button>
    </div>
  );
}
