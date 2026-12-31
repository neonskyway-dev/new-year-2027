import type { CSSProperties } from 'react';
import { graphemes } from '../lib/name';
import { useEffect, type RefObject } from 'react';
import type { Director } from '../film/director';

export interface RevealOptions {
  each: number;
  duration: number;
  delay?: number;
  x?: number;
  y?: number;
  /** 途中から見せるとき（秒ではなくミリ秒） */
  offset?: number;
}

/** 一文字ずつ、光の中から浮かび上がらせる（Web Animations API） */
export function reveal(root: HTMLElement, o: RevealOptions): Animation[] {
  return Array.from(root.querySelectorAll<HTMLElement>('.ch')).map((el, i) => {
    const a = el.animate(
      [
        { opacity: 0, transform: `translate3d(${o.x ?? 0}px, ${o.y ?? 8}px, 0) scale(1.08)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: o.duration, delay: (o.delay ?? 0) + i * o.each, easing: 'cubic-bezier(.16,.8,.24,1)', fill: 'both' },
    );
    if (o.offset) a.currentTime = o.offset;
    return a;
  });
}

/** 金文字「2027」を、DOM の組版とぴったり同じ場所に置く */
export function useTitleRect(ref: RefObject<HTMLElement | null>, director: Director) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let live = true;
    const place = () => {
      if (!live) return;
      const r = el.getBoundingClientRect();
      if (r.width) director.setTitleRect({ left: r.left, top: r.top, width: r.width, height: r.height, fontSize: parseFloat(getComputedStyle(el).fontSize) });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    observer.observe(document.documentElement);
    window.addEventListener('resize', place);
    void document.fonts?.ready.then(place);
    return () => {
      live = false;
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [ref, director]);
}

/** 長い名前でも一行に収まるよう、文字数を CSS に渡す */
export function fit(text: string): CSSProperties {
  return { '--n': graphemes(text).length + 2 } as CSSProperties;
}
