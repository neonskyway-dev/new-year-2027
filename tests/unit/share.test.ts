import { describe, expect, it } from 'vitest';
import { giftName, giftUrl, isMobile, lineHref, shareMessage, shareUrl } from '../../src/lib/share';

const at = (href: string) => {
  const u = new URL(href);
  return { origin: u.origin, pathname: u.pathname, href } as Location;
};

describe('共有する URL', () => {
  it('クエリもハッシュも残さない（名前が漏れる余地をなくす）', () =>
    expect(shareUrl(at('https://example.com/new-year-2027/?name=%E7%BF%94%E5%A4%AA#x'), undefined)).toBe('https://example.com/new-year-2027/'));
  it('index.html を省く', () => expect(shareUrl(at('https://example.com/a/index.html'), undefined)).toBe('https://example.com/a/'));
  it('設定した公開 URL を優先する', () => expect(shareUrl(at('http://localhost:4173/'), 'https://example.com/card')).toBe('https://example.com/card/'));
  it('不正な設定は無視する', () => expect(shareUrl(at('https://example.com/'), 'javascript:alert(1)')).toBe('https://example.com/'));
});

describe('贈る URL', () => {
  const base = 'https://example.com/card/';
  it.each(['翔太', '佐々木 花子さんへ', 'Emma 2027', '👨‍👩‍👧と𠮷田', '~?>ÿ', '長谷川小太郎之助衛門ひかりのみこと'])('「%s」が往復する', (name) => {
    const url = new URL(giftUrl(base, name));
    expect(url.hash).toMatch(/^#to=[\w-]+$/);
    expect(url.origin + url.pathname + url.search).toBe(base); // サーバーに届く部分には入らない
    expect(giftName(url.hash)).toBe(name);
  });
  it('長すぎる名前や見えない文字は整える', () => {
    const code = (t: string) => '#to=' + btoa(String.fromCharCode(...new TextEncoder().encode(t)));
    expect(giftName(code('あ'.repeat(500)))).toBe('あ'.repeat(20));
    expect(giftName(code('\u202e\n '))).toBe('');
  });
  it.each(['', '#', '#to=', '#to=%%%', '#to=_', '#to=____', '#x=1'])('壊れた「%s」は名前なしとして扱う', (hash) => expect(giftName(hash)).toBe(''));
});

describe('共有文', () => {
  const url = 'https://example.com/card/';
  it('指定どおりの文面', () =>
    expect(shareMessage(url)).toBe('あけましておめでとう！\nあなたにも特別な新年の贈り物を用意しました。\nここから開いてみてね！\nhttps://example.com/card/'));
  it('スマートフォンでは LINE の送信画面を開く', () => {
    const link = new URL(lineHref(url, true));
    expect(link.origin + link.pathname).toBe('https://line.me/R/share');
    expect(link.searchParams.get('text')).toBe(shareMessage(url));
  });
  it('PC では LINE 公式の共有ページを使う', () => {
    const link = new URL(lineHref(url, false));
    expect(link.host).toBe('social-plugins.line.me');
    expect(link.searchParams.get('url')).toBe(url);
  });
  it('iPadOS も携帯端末として扱う', () => {
    expect(isMobile({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 })).toBe(true);
    expect(isMobile({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 })).toBe(false);
  });
});
