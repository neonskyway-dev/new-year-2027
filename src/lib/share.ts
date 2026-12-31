// 共有。届け先は必ず本人が選ぶ。
// 贈る相手の名前は URL の # より後ろにだけ入れる。ここはブラウザの中だけで読まれ、サーバーには送られない。
import { normalizeName } from './name';

const KEY = '#to=';

/** その人の名前で始まる URL */
export function giftUrl(base: string, name: string): string {
  const bytes = new TextEncoder().encode(normalizeName(name));
  const code = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return code ? `${base}${KEY}${code}` : base;
}

/** 開かれた URL から、届け先の名前を読む。読めなければ空文字（名前なしの入口になる） */
export function giftName(hash: string = window.location.hash): string {
  if (!hash.startsWith(KEY)) return '';
  try {
    const code = hash.slice(KEY.length).replace(/[^\w-].*$/s, '').replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(code), (c) => c.charCodeAt(0));
    return normalizeName(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return '';
  }
}

const CONFIGURED = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim();

/** 共有する URL の土台。クエリやハッシュを落とし、自分に届いた名前が次の人へ渡らないようにする */
export function shareUrl(location: Pick<Location, 'origin' | 'pathname' | 'href'> = window.location, configured = CONFIGURED): string {
  if (configured && /^https?:\/\//.test(configured)) return configured.endsWith('/') || /\.\w+$/.test(configured) ? configured : `${configured}/`;
  if (!location.origin || location.origin === 'null') return location.href.split(/[?#]/)[0];
  return `${location.origin}${location.pathname.replace(/index\.html$/, '')}`;
}

export function shareMessage(url: string): string {
  return ['あけましておめでとう！', 'あなたにも特別な新年の贈り物を用意しました。', 'ここから開いてみてね！', url].join('\n');
}

export function isMobile(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator): boolean {
  return /iPhone|iPod|iPad|Android/i.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
}

/** LINE の「送る相手を選ぶ」画面を開くリンク。PC では LINE 公式の共有ページを使う */
export function lineHref(url: string, mobile = isMobile()): string {
  return mobile
    ? `https://line.me/R/share?text=${encodeURIComponent(shareMessage(url))}`
    : `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareMessage(url))}`;
}

export async function copy(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 権限がなければ昔ながらの方法へ */ }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px';
  document.body.appendChild(area);
  const focused = document.activeElement as HTMLElement | null;
  area.focus({ preventScroll: true });
  area.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch { /* noop */ }
  area.remove();
  focused?.focus({ preventScroll: true });
  return ok;
}

export type ShareResult = 'shared' | 'cancelled' | 'copied' | 'failed';

/** 端末の共有メニュー。使えない環境では本文とURLをコピーする */
export async function shareAnywhere(url: string): Promise<ShareResult> {
  const text = shareMessage(url);
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  return (await copy(text)) ? 'copied' : 'failed';
}
