import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const TITLE = 'NEW YEAR 2027 — あなたに、特別な贈り物が届いています。';
const DESCRIPTION = '新しい一年の始まりに、あなたへ贈る特別なメッセージ。お名前を入れると、あなただけの30秒の映像が始まります。';

/**
 * LINE や SNS に貼ったときの見え方（OGP）を index.html に入れる。
 * 画像は絶対 URL でないと表示されないため、公開先の URL をビルド時に決める。
 * VITE_SITE_URL を優先し、なければ各ホスティングが自動で渡してくる値を使う。
 */
function shareCard(env: Record<string, string>): Plugin {
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  const raw = [env.VITE_SITE_URL, env.CF_PAGES_URL, env.URL, vercel].find((v) => v && /^https?:\/\//.test(v)) ?? '';
  const site = raw && raw.replace(/\/*$/, '/');
  return {
    name: 'share-card',
    configResolved(config) {
      if (config.command === 'build' && !site) config.logger.warn('VITE_SITE_URL が未設定です。動作はしますが、LINE などのプレビュー画像は表示されません（README「環境変数」参照）。');
    },
    transformIndexHtml() {
      const meta = (key: 'property' | 'name', name: string, content: string) => ({ tag: 'meta', attrs: { [key]: name, content }, injectTo: 'head' as const });
      return [
        meta('property', 'og:type', 'website'),
        meta('property', 'og:locale', 'ja_JP'),
        meta('property', 'og:site_name', 'NEW YEAR 2027'),
        meta('property', 'og:title', TITLE),
        meta('property', 'og:description', DESCRIPTION),
        ...(site ? [meta('property', 'og:url', site), { tag: 'link', attrs: { rel: 'canonical', href: site }, injectTo: 'head' as const }] : []),
        meta('property', 'og:image', `${site}og.jpg`),
        meta('property', 'og:image:width', '1200'),
        meta('property', 'og:image:height', '630'),
        meta('property', 'og:image:alt', '夜明け前の湖に、金色の「2027」が浮かぶ'),
        meta('name', 'twitter:card', 'summary_large_image'),
      ];
    },
  };
}

// 相対パスで書き出すので、サブディレクトリ（GitHub Pages など）でもそのまま動く
export default defineConfig(({ mode }) => ({
  base: './',
  build: { target: ['es2020', 'safari15', 'chrome94', 'firefox100'] },
  plugins: [react(), shareCard({ ...process.env, ...loadEnv(mode, process.cwd(), '') } as Record<string, string>)],
}));
