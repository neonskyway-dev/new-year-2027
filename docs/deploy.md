# 公開の手順

作られるのは静的なファイル（`dist/`、約 6 MB）だけです。サーバーもデータベースも要りません。

## A. GitHub Pages（おすすめ・無料）

1. GitHub に新しいリポジトリを作ります。無料プランで Pages を使うには「Public」にします。
2. リポジトリの **Settings → Pages → Build and deployment → Source** を **GitHub Actions** にします（最初の一度だけ）。
3. このフォルダを `main` ブランチとして push します。

   ```sh
   git init -b main
   git add -A
   git commit -m "NEW YEAR 2027"
   git remote add origin https://github.com/<ユーザー名>/<リポジトリ名>.git
   git push -u origin main
   ```

4. **Actions** タブの「GitHub Pages に公開」が緑になれば完了です。
   URL は `https://<ユーザー名>.github.io/<リポジトリ名>/` です。

次からは `main` に push するたびに、検査に合格したものだけが自動で公開されます。
手順 2 より先に push して失敗したときは、設定してから Actions の **Re-run all jobs** を押してください。

## B. Cloudflare Pages（無料・リポジトリを非公開のままにしたいとき）

1. Cloudflare の **Workers & Pages → Create → Pages** でリポジトリをつなぎます。
2. Build command に `npm run build`、Build output directory に `dist` を入れます。
3. 環境変数 `VITE_SITE_URL` に公開 URL（`https://<プロジェクト名>.pages.dev/`）を入れます。

## C. フォルダを置くだけ

```sh
VITE_SITE_URL=https://公開先のURL/ npm run build
```

できあがった `dist/` の中身を、お使いのホスティングへそのまま置きます。サブフォルダでも動きます。
HTTPS で開けることが条件です（コピーや共有の機能がブラウザの制限を受けるため）。

## 取り下げる・差し替える

- 取り下げ: GitHub の **Settings → Pages** で **Unpublish site**
- 差し替え: 直して `main` に push
- LINE は一度表示したプレビューをしばらく覚えています。プレビュー画像を変えてもすぐには切り替わらないことがあります
