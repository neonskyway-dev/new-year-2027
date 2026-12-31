// 共有プレビュー画像（public/og.jpg）とホーム画面アイコン（public/apple-touch-icon.png）を、映像エンジンから書き出す。
//   npm run dev -- --port 5199   を起動した状態で   node tools/dev/render_og.cjs   （要: playwright, ffmpeg）
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');

(async () => {
  const out = process.env.OUT || resolve(__dirname, '../../public');
  const tmp = mkdtempSync(join(tmpdir(), 'og-'));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 720 }, deviceScaleFactor: 1 });
  await page.goto(process.env.URL || 'http://localhost:5199/tools/dev/og.html');
  await page.waitForFunction(() => window.ready, null, { timeout: 40000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(tmp, 'og.png'), clip: { x: 0, y: 0, width: 1200, height: 630 } });
  await page.evaluate(() => window.show('icon'));
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(tmp, 'icon.png'), clip: { x: 0, y: 0, width: 720, height: 720 } });
  await browser.close();
  const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
  ffmpeg('-i', join(tmp, 'og.png'), '-q:v', '3', join(out, 'og.jpg'));
  // 太陽と山頂を中心に切り出す
  ffmpeg('-i', join(tmp, 'icon.png'), '-vf', 'crop=430:430:145:105,scale=180:180:flags=lanczos', '-frames:v', '1', join(out, 'apple-touch-icon.png'));
  console.log('書き出しました', out);
})();
