# NEW YEAR 2027

相手の名前で始まる、30秒のシネマティックな Web 年賀状です。
贈る人が相手の名前を入れると、その人専用の URL ができます。受け取った人が開くと、自分の名前が金色に灯る映像と音楽が流れ、見終えたら次の人の名前を入れて贈れます。

![NEW YEAR 2027](public/og.jpg)

- アプリのインストールも会員登録も不要。スマートフォンのブラウザだけで動きます
- 相手の名前は、贈る URL の `#` より後ろにだけ入ります。サーバーには送られませんが、URL を受け取った人は名前を読み取れます
- サーバーは不要。書き出した `dist/` を置くだけで公開できます
- 音楽・映像はすべてこの作品のために制作したものです（[素材とライセンス](public/licenses.txt)）

## 動かす

必要なもの: Node.js 22（22.12 以上）、24、または 26 以上

```sh
npm ci
npm run dev        # 開発用サーバー
npm run build      # 型検査と本番ビルド → dist/
npm run preview    # 本番ビルドを http://localhost:4173 で確認
```

同じ Wi-Fi の iPhone で見るときは `npm run dev -- --host` を使い、表示された `Network:` の URL を開きます。

## 公開する

[docs/deploy.md](docs/deploy.md) に手順があります。GitHub Pages なら、`main` に push するだけで検査・ビルド・公開まで自動です（無料）。

公開したら [公開後チェックリスト](docs/checklist.md) を上から確認してください。

## 環境変数

必須のものはありません。API キーなどの秘密の値は一切使いません。

| 名前 | 必須 | 内容 |
| --- | --- | --- |
| `VITE_SITE_URL` | 任意 | 公開先の URL（例 `https://example.com/new-year-2027/`）。LINE や SNS に貼ったときのプレビュー画像と、共有する URL に使います。GitHub Pages では自動で入ります |

`VITE_SITE_URL` がないときは、Cloudflare Pages（`CF_PAGES_URL`）、Netlify（`URL`）、Vercel（`VERCEL_PROJECT_PRODUCTION_URL`）が自動で渡す値をプレビュー画像に使います。どれもなければプレビュー画像だけが表示されず、共有する URL には開いているページの URL を使います。

## 検査する

```sh
npm test                     # 名前・組版・共有文・台本の単体テスト
npm run build && npm run e2e # 本番ビルドを実際のブラウザで通しで検査（数分）
npm run e2e -- film share    # 一部だけ
```

`e2e` には Playwright が要ります（`npm i -D playwright && npx playwright install chromium`）。
結果は [docs/verification.md](docs/verification.md) にまとめています。

## しくみ

| 場所 | 内容 |
| --- | --- |
| `src/copy.ts` | 画面に出る言葉のすべて |
| `src/film/` | 台本（`timeline.ts`）と進行（`director.ts`）。音楽の再生位置を基準に映像を進めます |
| `src/gl/` | WebGL2 の映像。湖と富士、鳥居、花びら、金文字 |
| `src/audio/` | 音楽の読み込み・再生・音量 |
| `src/components/` | 画面（React）。文字の動きは Web Animations API |
| `src/lib/` | 名前の整え方と共有 |
| `tests/` | 単体テストと通しの検査 |
| `tools/` | 書体・プレビュー画像・映像素材・音楽の制作スクリプト（公開には不要） |

端末の性能に合わせて描画の細かさを自動で調整します。WebGL2 が使えない端末では、同じ言葉と音楽を CSS だけの映像で届けます。

## 文言や素材を変えるとき

- 言葉は `src/copy.ts` を編集します。新しい漢字を使ったら `python3 tools/build_fonts.py` で書体を作り直してください
- 映像や音楽の作り直しは [tools/assets/README.md](tools/assets/README.md) を見てください
