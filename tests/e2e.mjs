// 本番ビルドを実際のブラウザで動かし、指示書の検証12項目を確かめる。
//   npm run build && npm run e2e            すべて
//   npm run e2e -- film share               一部だけ
// Playwright が必要（npm i -D playwright、または環境に用意されたもの）。
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const shots = process.env.SHOTS || `${root}/test-results`;
mkdirSync(shots, { recursive: true });

const PORT = Number(process.env.PORT || 4179);
const BASE = process.env.BASE_URL || `http://localhost:${PORT}/`;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? `  … ${detail}` : ''}`);
};
/** その人の名前で始まる URL */
const gift = (name) => `${BASE}#to=${Buffer.from(name).toString('base64url')}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let browser;
const problems = [];

/** iPhone 相当の画面を開く。出力される音を測れるように、最終出力の手前へ計測器をはさむ */
async function open({ width = 393, height = 852, dpr = 1, ua = IPHONE, init, slow, permissions, to } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true, locale: 'ja-JP', userAgent: ua, permissions });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('console', (m) => {
    // ソフトウェア描画の性能通知はアプリの誤りではないので除く
    if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|GL Driver Message|Automatic fallback to software WebGL/.test(m.text())) problems.push(`${m.type()}: ${m.text().slice(0, 300)}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${String(e).slice(0, 300)}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`HTTP ${r.status()}: ${r.url()}`));
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...rest) {
      if (target === this.context.destination && !(this instanceof AnalyserNode)) {
        const meter = this.context.createAnalyser();
        meter.fftSize = 8192;
        connect.call(this, meter);
        window.__meter = meter;
        window.__audio = this.context;
      }
      return connect.call(this, target, ...rest);
    };
    window.__level = () => {
      if (!window.__meter) return 0;
      const d = new Float32Array(window.__meter.fftSize);
      window.__meter.getFloatTimeDomainData(d);
      return Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length);
    };
  });
  if (init) await page.addInitScript(init);
  if (slow) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: slow.latency, downloadThroughput: slow.down / 8, uploadThroughput: slow.down / 16 });
  }
  const started = Date.now();
  await page.goto(to === undefined ? BASE : gift(to), { waitUntil: 'commit' });
  return { context, page, started };
}

const toName = async (page) => {
  await page.locator('.opening button:enabled').click();
  await page.locator('input[name=recipient]').waitFor();
};
const play = async (page, name) => {
  await toName(page);
  await page.locator('input[name=recipient]').fill(name);
  await page.locator('form button:enabled').click();
  await page.locator('.phase-film').waitFor({ state: 'attached' });
  return Date.now();
};
/** 描画結果に絵が出ているか（明るさの平均と散らばり） */
const picture = async (page, clip) => {
  const png = await page.screenshot({ clip, timeout: 30000 });
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(80, 160).getContext('2d');
    c.drawImage(img, 0, 0, 80, 160);
    const d = c.getImageData(0, 0, 80, 160).data;
    let sum = 0, sq = 0, gold = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      sum += l; sq += l * l;
      if (d[i] > 150 && d[i + 1] > 100 && d[i] - d[i + 2] > 40) gold++;
    }
    const n = d.length / 4;
    return { mean: sum / n, dev: Math.sqrt(sq / n - (sum / n) ** 2), gold: gold / n };
  }, png.toString('base64'));
};

/** 映像を通しで流し、各場面の文字とボタンが画面からはみ出さないことを確かめる */
async function stages(cases, title, tag) {
  const spill = (page) =>
    page.evaluate(() => [...document.querySelectorAll('.end p:not(.toast), .end a, .end button, .caption .line, .caption .ch, .seal')].filter((e) => getComputedStyle(e).visibility !== 'hidden' && !e.closest('.toast')).map((e) => [`${e.className}${e.textContent.slice(0, 6)}`, e.getBoundingClientRect()]).filter(([, r]) => r.width && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)).map(([c, r]) => `${c}(${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)})`));
  await Promise.all(
    cases.map(async ([width, height, name], i) => {
      const { context, page } = await open({ width, height });
      const begun = await play(page, name);
      const at = async (t) => sleep(Math.max(0, begun + t * 1000 - Date.now()));
      const found = [];
      await at(3.2); found.push(...(await spill(page)));
      await at(7.8); found.push(...(await spill(page)));
      await at(16.8);
      await page.screenshot({ path: `${shots}/${tag}-name-${width}x${height}.png` });
      // 名前の金文字が画面の縁に掛かっていないか
      const edge = await picture(page, width < height ? { x: 0, y: 0, width: 5, height } : { x: 0, y: 0, width, height: 5 });
      await at(24.8); found.push(...(await spill(page)));
      await page.locator('.phase-end').waitFor({ state: 'attached', timeout: 40000 });
      await sleep(1800); found.push(...(await spill(page)));
      await page.screenshot({ path: `${shots}/${tag}-end-${width}x${height}.png` });
      check(`${title}「${name}」(${width}×${height}) で崩れない`, !found.length && edge.gold < 0.02, found.join(' '));
      await context.close();
    }),
  );
}

/** 山頂の少し下が、周りの空より暗い山肌になっているか（素材が届いていないと、ここは明るい空のまま） */
const fujiVisible = async (page) => (await picture(page, { x: 165, y: 385, width: 65, height: 55 })).mean < 125;

const suites = {
  /** 1, 2, 9, 11 */
  async opening() {
    const { context, page, started } = await open();
    await page.locator('.opening button:enabled').waitFor();
    check('1. オープニングが表示される', await page.getByText('あなたに、特別な贈り物が届いています。').isVisible(), `ボタンが押せるまで ${((Date.now() - started) / 1000).toFixed(1)} 秒`);
    await sleep(1500);
    const pic = await picture(page);
    check('1. 背景と金の 2027 が描かれている', pic.dev > 8 && pic.gold > 0.004, `金色の割合 ${(pic.gold * 100).toFixed(1)}%`);
    await page.screenshot({ path: `${shots}/1-opening.png` });

    await toName(page);
    const input = page.locator('input[name=recipient]');
    const button = page.locator('form button[type=submit]');
    check('2. 空欄では再生できない', await button.isDisabled());
    await input.fill('　  ');
    check('2. 空白だけでも再生できない', await button.isDisabled());
    await input.press('Enter');
    check('2. 空白で Enter を押しても始まらない', await page.locator('.phase-name').count());
    await input.fill('翔太');
    check('2. 名前を入れると押せる', await button.isEnabled());
    check('2. 映る形を先に見せる', await page.getByText('映像には「翔太さんへ」と映ります').isVisible());
    const size = await input.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    check('2. iPhone で勝手に拡大されない文字サイズ', size >= 16, `${size}px`);
    await page.screenshot({ path: `${shots}/2-name.png` });

    await page.reload();
    await page.locator('.opening button:enabled').waitFor();
    check('9. 再読み込みすると最初から始まる', await page.getByText('あなたに、特別な贈り物が届いています。').isVisible());
    const kept = await page.evaluate(() => ({ url: location.href, local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }));
    check('9. 入力した名前を、開いている URL にも端末にも残さない', kept.url === BASE && !kept.local && !kept.session && !kept.cookie, JSON.stringify(kept));
    await context.close();
  },

  /** 2: 日本語入力（変換中の文字を壊さない） */
  async ime() {
    const { context, page } = await open();
    await toName(page);
    const input = page.locator('input[name=recipient]');
    await input.focus();
    const cdp = await context.newCDPSession(page);
    for (const text of ['s', 'しょ', 'しょうt', 'しょうた']) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    check('2. 変換中の文字がそのまま見える', (await input.inputValue()) === 'しょうた', await input.inputValue());
    await cdp.send('Input.insertText', { text: '翔太' });
    check('2. 変換を確定した名前が入る', (await input.inputValue()) === '翔太', await input.inputValue());
    await input.fill('あ'.repeat(60));
    check('4. 長すぎる入力は20文字で止まる', (await input.inputValue()).length === 20 && (await page.getByText('お名前は20文字までです').isVisible()));
    await context.close();
  },

  /** 3, 5, 6, 7, 11, 12: 通しで一本見る */
  async film() {
    const { context, page } = await open();
    const begun = await play(page, '翔太');
    const clock = () => (Date.now() - begun) / 1000;
    const until = async (t) => sleep(Math.max(0, begun + t * 1000 - Date.now()));
    const levels = {};
    const shown = async (selector) => page.locator(selector).evaluate((e) => getComputedStyle(e).visibility === 'visible');

    await until(3.4);
    levels.night = await page.evaluate(() => window.__level());
    check('5. 0–4秒「一年の終わり。そして、新しい始まり。」', await shown('.caption-eve'));
    await until(7.6);
    levels.dawn = await page.evaluate(() => window.__level());
    check('5. 4–9秒「新しい一年が、始まります。」', (await shown('.caption-dawn')) && !(await shown('.caption-eve')));
    const dawn = await picture(page);
    check('5. 日の出で画面が明るくなる', dawn.mean > 45, `明るさ ${dawn.mean.toFixed(0)}`);
    check('5. 富士山が描かれている', await fujiVisible(page));
    await until(11);
    levels.gates = await page.evaluate(() => window.__level());
    const gates = await picture(page);
    check('5. 9–14秒 花びらと鳥居の幻想風景', gates.dev > 20, `明暗の幅 ${gates.dev.toFixed(0)}`);
    await until(16.2);
    levels.name = await page.evaluate(() => window.__level());
    const named = await picture(page, { x: 90, y: 90, width: 213, height: 640 });
    check('3. 14–20秒 日本語の名前が金色で現れる', named.gold > 0.05, `中央の金色の割合 ${(named.gold * 100).toFixed(1)}%`);
    check('3. 読み上げにも「翔太さんへ」と伝わる', (await page.locator('.film-text [role=status]').textContent()) === '翔太さんへ');
    await page.screenshot({ path: `${shots}/3-name.png` });
    // ---- 音量
    const loud = levels.name;
    await page.getByRole('button', { name: '音量を調整' }).click();
    const slider = page.getByRole('slider', { name: '音量' });
    await slider.fill('30');
    await sleep(900);
    const soft = await page.evaluate(() => window.__level());
    check('7. つまみを下げると音が小さくなる', soft < loud * 0.45 && soft > 0, `${loud.toFixed(3)} → ${soft.toFixed(3)}`);
    await page.getByRole('button', { name: '消音にする' }).click();
    await sleep(700);
    const mute = await page.evaluate(() => window.__level());
    check('7. 消音にできる', mute < 0.0005, mute.toFixed(5));
    await page.getByRole('button', { name: '音を出す' }).click();
    await slider.fill('85');
    await sleep(400);
    const back = await page.evaluate(() => window.__level());
    check('7. 音を戻せる', back > soft, back.toFixed(3));
    await until(24.6);
    levels.letter = await page.evaluate(() => window.__level());
    check('5. 20–26秒「あけましておめでとうございます。」と願いの言葉', (await shown('.caption-letter')) && /2027年が、あなたにとって笑顔と幸せに満ちた一年になりますように。/.test((await page.locator('.caption-letter').textContent()).replace(/\u00a0/g, ' ')));
    await page.screenshot({ path: `${shots}/5-letter.png` });
    await page.locator('.phase-end').waitFor({ state: 'attached', timeout: 30000 });
    const length = clock();
    levels.finale = await page.evaluate(() => window.__level());
    check('12. 映像が最後まで再生される', length > 28.5 && length < 33, `${length.toFixed(1)} 秒`);
    check('6. 音楽が全編で鳴っている', Object.values(levels).every((v) => v > 0.004), Object.entries(levels).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(' / '));
    check('6. 名前の場面で最も盛り上がる', levels.name === Math.max(...Object.values(levels)));
    await sleep(1500);
    check('5. 26–30秒 HAPPY NEW YEAR / 2027 と贈り物の完成', (await page.locator('.happy').isVisible()) && (await page.getByText('翔太さんへの').isVisible()));
    for (const label of ['LINEで贈る', 'URLをコピー', 'その他の方法で共有', 'もう一度見る', '別の人に贈る']) {
      const box = await page.getByText(label, { exact: true }).locator('xpath=ancestor-or-self::*[self::a or self::button]').boundingBox();
      check(`8. 「${label}」が押せる大きさで見えている`, box && box.height >= 43.5 && box.y >= 0 && box.y + box.height <= 852, box && `高さ ${Math.round(box.height)}px`);
    }
    await page.screenshot({ path: `${shots}/8-share.png` });
    // ---- 見終えたあと
    await page.getByRole('button', { name: '別の人に贈る' }).click();
    await page.locator('input[name=recipient]').waitFor();
    check('9. 続けて別の名前を入れられる（前の名前は残らない）', (await page.locator('input[name=recipient]').inputValue()) === '');
    await context.close();
  },

  /** 8 */
  async share() {
    const run = async (init, permissions, ua) => {
      const o = await open({ init, permissions, ua });
      await play(o.page, 'さくら');
      return o;
    };
    const message = ['あけましておめでとう！', 'あなたにも特別な新年の贈り物を用意しました。', 'ここから開いてみてね！', gift('さくら')].join('\n');
    const withShare = run(() => {
      window.__shared = [];
      navigator.share = async (d) => { window.__shared.push(d); };
    }, ['clipboard-read', 'clipboard-write']);
    const noShare = run(() => {
      delete Navigator.prototype.share;
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('denied'); } } });
      document.execCommand = (c) => { window.__copied = document.activeElement.value; return c === 'copy'; };
    });
    const [a, b] = await Promise.all([withShare, noShare]);
    await Promise.all([a, b].map((o) => o.page.locator('.phase-end').waitFor({ state: 'attached', timeout: 60000 })));
    const href = await a.page.getByRole('link', { name: 'LINEで贈る' }).getAttribute('href');
    check('8. LINE: 送る相手を本人が選ぶ画面へ、本文とURLを渡す', href === `https://line.me/R/share?text=${encodeURIComponent(message)}`);
    check('8. 名前は URL の # より後ろにだけ入る（サーバーに送られない）', !decodeURIComponent(href).split('#')[0].includes('さくら'));
    await a.page.getByRole('button', { name: 'URLをコピー' }).click();
    check('8. URL をコピーできる', (await a.page.evaluate(() => navigator.clipboard.readText())) === gift('さくら') && (await a.page.getByText('URLをコピーしました').isVisible()));
    await a.page.getByRole('button', { name: 'その他の方法で共有' }).click();
    check('8. 端末の共有メニューに本文とURLを渡す', (await a.page.evaluate(() => JSON.stringify(window.__shared))) === JSON.stringify([{ text: message }]));
    await b.page.getByRole('button', { name: 'その他の方法で共有' }).click();
    check('8. 共有メニューのない環境では本文とURLをコピーする', (await b.page.evaluate(() => window.__copied)) === message && (await b.page.getByText('メッセージとURLをコピーしました').isVisible()));
    await Promise.all([a.context.close(), b.context.close()]);
  },

  /** 受け取った人の体験: 自分の名前で始まり、見終えてから次の人へ贈る */
  async gift() {
    const whole = async () => {
      const { context, page } = await open({ to: '翔太', height: 659 });
      await page.locator('.opening button:enabled').waitFor();
      check('贈り物: 開いた瞬間に受け取った人の名前が出る', await page.getByText('翔太さんに、').isVisible());
      await sleep(1200);
      await page.screenshot({ path: `${shots}/g1-opening.png` });
      await page.locator('.opening button').click();
      await page.locator('.phase-film').waitFor({ state: 'attached' });
      const begun = Date.now();
      check('贈り物: 名前を聞かずに映像が始まる', !(await page.locator('input[name=recipient]').count()));
      await sleep(16500);
      check('贈り物: 映像にその人の名前が出る', (await page.locator('.film-text [role=status]').textContent()) === '翔太さんへ' && (await picture(page, { x: 90, y: 60, width: 213, height: 540 })).gold > 0.05);
      check('贈り物: 音楽が鳴っている', (await page.evaluate(() => window.__level())) > 0.004);
      await sleep(Math.max(0, begun + 32500 - Date.now()));
      check('贈り物: 見終えてから、次の人へ誘う', (await page.getByRole('button', { name: '大切な人に贈る' }).isVisible()) && !(await page.getByText('LINEで贈る').count()));
      await page.screenshot({ path: `${shots}/g2-invite.png` });
      await page.getByRole('button', { name: '大切な人に贈る' }).click();
      await page.locator('input[name=recipient]').fill('美咲');
      await sleep(1800);
      await page.screenshot({ path: `${shots}/g3-name.png` });
      await page.getByRole('button', { name: '贈り物を用意する' }).click();
      const link = page.getByRole('link', { name: 'LINEで贈る' });
      await link.waitFor();
      await sleep(2200);
      await page.screenshot({ path: `${shots}/g4-share.png` });
      const text = new URL(await link.getAttribute('href')).searchParams.get('text');
      check('贈り物: 次の人の名前の URL ができる（自分の名前は渡らない）', text.endsWith(gift('美咲')) && (await page.getByText('美咲さんへの').isVisible()), text.split('\n').pop());
      await page.goto('about:blank');
      await page.goto(text.split('\n').pop());
      await page.locator('.opening button:enabled').waitFor();
      check('贈り物: その URL を開くと、次の人の名前で始まる', await page.getByText('美咲さんに、').isVisible());
      await context.close();
    };
    const edge = async (to, width, height, label, text) => {
      const { context, page } = await open({ to, width, height });
      await page.locator('.opening button:enabled').waitFor({ timeout: 40000 });
      await sleep(1300);
      const bad = await page.evaluate(() => [...document.querySelectorAll('.opening p, .opening .to, .opening button')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || (e.tagName !== 'BUTTON' && e.scrollWidth > e.clientWidth + 2); }).map((e) => `${e.className}:${JSON.stringify(e.getBoundingClientRect())}:${e.scrollWidth}/${e.clientWidth}`));
      await page.screenshot({ path: `${shots}/g-${width}x${height}.png` });
      check(`贈り物: ${label}`, !bad.length && (await page.locator('.opening-foot p').textContent()).startsWith(text), bad.join(' '));
      await context.close();
    };
    const broken = async () => {
      const { context, page } = await open({ to: '' });
      await toName(page);
      check('贈り物: 名前が読めない URL では、名前の入力から始まる', true);
      await context.close();
    };
    await Promise.all([whole(), broken(), edge('長谷川小太郎之助衛門ひかりのみこと', 320, 454, '長い名前でも小さな画面に収まる', '長谷川小太郎'), edge('WWWWWWWWWWWWWWWWWWWW', 667, 331, '長い英字の名前でも横向きに収まる', 'WWWW')]);
  },

  /** 4, 10: いろいろな大きさの画面 */
  async sizes() {
    // Safari のアドレスバーを除いた、実際に見えている大きさ
    const list = [[320, 454, 'iPhone SE 初代'], [375, 553, 'iPhone SE'], [375, 629, 'iPhone mini'], [393, 659, 'iPhone 16'], [440, 763, 'iPhone Pro Max'], [844, 342, '横向き'], [667, 331, 'SE 横向き'], [430, 932, 'ホーム画面から全画面']];
    /** 画面からはみ出した文字・ボタンを列挙する */
    const spill = (page) =>
      page.evaluate(() => {
        const bad = [];
        const w = innerWidth, h = innerHeight;
        for (const e of document.querySelectorAll('main h1, main p, main button, main a, main input, .volume-button')) {
          const s = getComputedStyle(e);
          if (e.closest('.sr, .toast, .volume-panel, .preparing') || s.visibility === 'hidden' || !e.textContent.trim() && e.tagName !== 'INPUT') continue;
          const r = e.getBoundingClientRect();
          if (r.width && (r.left < -1 || r.top < -1 || r.right > w + 1 || r.bottom > h + 1)) bad.push(`${e.className || e.tagName}(${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)})`);
        }
        return bad.concat(document.documentElement.scrollWidth > w ? ['横スクロール'] : []);
      });
    await Promise.all(
      list.map(async ([width, height, label]) => {
        const { context, page } = await open({ width, height });
        const found = {};
        await page.locator('.opening button:enabled').waitFor({ timeout: 40000 });
        found.opening = await spill(page);
        await toName(page);
        await sleep(2200);
        found.name = await spill(page);
        await context.close();
        check(`10. ${label} ${width}×${height} でオープニングと名前入力が収まる`, Object.values(found).every((v) => !v.length), JSON.stringify(found) === '{"opening":[],"name":[]}' ? '' : JSON.stringify(found));
      }),
    );
  },
  async longest() {
    await stages([[320, 454, '長谷川小太郎之助衛門ひかりのみこと'], [844, 342, 'Maximilian Alexander'], [375, 553, 'WWWWWWWWWWWWWWWWWWWW']], '4. 長い名前', 'long');
  },
  /** 10: いろいろな大きさの画面で、映像と共有画面が崩れないか */
  async stages() {
    await stages([[393, 659, '翔太'], [440, 763, '佐々木 花子'], [667, 331, 'Emma 2027']], '10. 映像から共有まで', 'stage');
  },

  /** 遅い回線（3G 相当） */
  async slow() {
    const { context, page, started } = await open({ slow: { latency: 300, down: 1_600_000 } });
    await page.locator('.opening button:enabled').waitFor({ timeout: 40000 });
    check('遅い回線: オープニングが使えるまで', (Date.now() - started) / 1000 < 14, `${((Date.now() - started) / 1000).toFixed(1)} 秒（1.6Mbps・遅延300ms）`);
    await toName(page);
    await page.locator('input[name=recipient]').fill('翔太');
    const pressed = Date.now();
    await page.locator('form button:enabled').click();
    await page.locator('.phase-film').waitFor({ state: 'attached', timeout: 40000 });
    check('遅い回線: 再生を押してから始まるまで', (Date.now() - pressed) / 1000 < 11, `${((Date.now() - pressed) / 1000).toFixed(1)} 秒`);
    await sleep(8700); // 日の出の強い光が引いて、山肌が見える頃
    const peak = await picture(page, { x: 165, y: 385, width: 65, height: 55 });
    await page.screenshot({ path: `${shots}/slow-dawn.png` });
    check('遅い回線: 富士山も間に合っている', peak.mean < 125, `山肌の明るさ ${peak.mean.toFixed(0)}`);
    check('遅い回線: 音楽が合流している', (await page.evaluate(() => window.__level())) > 0.004);
    await context.close();
  },

  /** 途中で描画機能が失われたり、壊れていたりする端末 */
  async rescue() {
    const broken = async () => {
      const { context, page } = await open({ init: () => { const g = WebGL2RenderingContext.prototype.getProgramParameter; WebGL2RenderingContext.prototype.getProgramParameter = function (p, k) { return k === 0x8b82 ? false : g.call(this, p, k); }; } });
      await page.locator('.opening button:enabled').waitFor();
      check('描画が壊れている端末: 簡易版に切り替わって始められる', await page.locator('.app.no-gl').count());
      await context.close();
    };
    const lost = async () => {
      const { context, page } = await open();
      const begun = await play(page, '翔太');
      await sleep(4000);
      await page.evaluate(() => { const e = document.querySelector('canvas.screen').getContext('webgl2').getExtension('WEBGL_lose_context'); e.loseContext(); setTimeout(() => e.restoreContext(), 700); });
      await sleep(Math.max(0, begun + 16800 - Date.now()));
      const pic = await picture(page, { x: 90, y: 90, width: 213, height: 640 });
      check('途中で描画機能が失われても、復帰して名前が現れる', pic.gold > 0.05 && !(await page.locator('.app.no-gl').count()), `中央の金色の割合 ${(pic.gold * 100).toFixed(1)}%`);
      await context.close();
    };
    const gone = async () => {
      const { context, page } = await open();
      const begun = await play(page, '翔太');
      await sleep(4000);
      await page.evaluate(() => document.querySelector('canvas.screen').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
      await sleep(Math.max(0, begun + 16800 - Date.now()));
      check('描画機能が戻らなくても、簡易版で名前が現れる', await page.locator('.fallback-name.is-on').isVisible());
      await context.close();
    };
    const hasty = async () => {
      const { context, page } = await open();
      await page.locator('.opening').waitFor();
      await sleep(900);
      const t = Date.now();
      await page.mouse.click(196, 300);
      await page.locator('.opening button:enabled').waitFor();
      check('待ちきれずに触ると、オープニングが早送りになる', Date.now() - t < 2900, `${((Date.now() - t) / 1000).toFixed(1)} 秒でボタンが出る`);
      await context.close();
    };
    const call = async () => {
      const { context, page } = await open();
      const begun = await play(page, '翔太');
      await sleep(5000);
      // 着信のように、外から音を止める
      await page.evaluate(() => { const a = window.__audio; const resume = a.resume.bind(a); a.resume = async () => undefined; void a.suspend(); window.__release = () => { a.resume = resume; return resume(); }; });
      await page.locator('.resume').waitFor({ timeout: 6000 });
      check('着信などで音が止まると、映像も待つ', await page.getByText('タップして続ける').isVisible());
      await page.evaluate(() => { window.__release(); });
      await page.locator('.phase-end').waitFor({ state: 'attached', timeout: 45000 });
      const took = (Date.now() - begun) / 1000;
      check('再開すると、続きから最後まで見られる', took > 30 && !(await page.locator('.resume').count()), `${took.toFixed(1)} 秒で完了`);
      await context.close();
    };
    await Promise.all([broken(), lost(), gone(), hasty(), call()]);
  },

  /** WebGL2 が使えない端末 */
  async nogl() {
    const { context, page } = await open({ init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; } });
    const begun = await play(page, '翔太');
    await sleep(Math.max(0, begun + 16500 - Date.now()));
    check('WebGL2 なし: 名前が現れる', await page.locator('.fallback-name.is-on').isVisible());
    await page.screenshot({ path: `${shots}/x-nogl.png` });
    await page.locator('.phase-end').waitFor({ state: 'attached', timeout: 30000 });
    await sleep(1500);
    check('WebGL2 なし: 最後まで届き、共有できる', await page.getByRole('link', { name: 'LINEで贈る' }).isVisible());
    await context.close();
  },
};

const wanted = process.argv.slice(2).filter((a) => suites[a]);
const names = wanted.length ? wanted : Object.keys(suites);
let server;
if (!process.env.BASE_URL) {
  server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore', detached: true });
  for (let i = 0; i < 60; i++) {
    if (await fetch(BASE).then((r) => r.ok, () => false)) break;
    await sleep(150);
  }
}
browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const name of names) {
    console.log(`\n[${name}]`);
    await suites[name]().catch((e) => check(`${name} を最後まで実行できる`, false, String(e).slice(0, 400)));
  }
} finally {
  await browser.close();
  if (server) process.kill(-server.pid);
}
check('11. コンソールエラーなし', !problems.length, [...new Set(problems)].slice(0, 6).join(' | '));
const failed = results.filter((r) => !r.ok);
writeFileSync(`${shots}/results-${names.join('-')}.json`, JSON.stringify({ at: new Date().toISOString(), base: BASE, results }, null, 1));
console.log(`\n${results.length - failed.length} / ${results.length} 合格`);
process.exit(failed.length ? 1 : 0);
