# 素材の作り方

`public/img` と `public/audio` は、ここのスクリプトから書き出したものです。
**アプリの開発・公開には必要ありません。** 絵や曲を作り直したいときだけ使います。

途中のファイルは `tools/assets/.work/`（Git 管理外）に置かれます。場所は環境変数 `NY_WORK`、書き出し先は `NY_PUBLIC` で変えられます。

```sh
pip install numpy scipy pillow numba soundfile bpy        # ほかに ffmpeg

# 富士山（標高データを取得 → 立体として描画）
python3 fuji/fetch_dem.py 12 5
python3 fuji/render_fuji.py --az 92 --dist 15600 --eye 900 --W 2560 --Hpx 512 --ss 2 --span 26000 --top 4000 --bot 900 --out fuji

# 梅の枝（Blender / Cycles。1枚あたり数十分）
python3 plum/plum.py --variant A --seed 14 --res 1240 --spp 110 --color white --out plumA
python3 plum/plum.py --variant B --seed 16 --res 1240 --spp 110 --color red   --out plumB

python3 export_plates.py            # → public/img/*.webp

# 音楽「初光」（音源は CC0。合わせて数 GB）
mkdir -p .work/samples/vsco .work/samples/vcsl
curl -L -o .work/samples/vsco/vsco.zip https://codeload.github.com/sgossner/VSCO-2-CE/zip/refs/heads/master
curl -L -o .work/samples/vcsl/vcsl.zip https://codeload.github.com/sgossner/VCSL/zip/refs/heads/master
cd music
python3 extract.py && python3 index.py     # 使う音だけ取り出し、音程を調べる
python3 score.py && python3 mixdown.py     # 演奏 → ミックス
python3 extras.py                          # → public/audio/*.mp3
```

- 楽譜は `music/score.py`、音のバランスは `music/mixdown.py` にあります。
- 場面の切り替わりは曲の拍に合わせています。曲の長さや拍を変えたら `src/film/timeline.ts` もそろえてください。
- 画面の文言（`src/copy.ts`）を変えたら、`python3 tools/build_fonts.py` で書体を作り直してください。
- 共有プレビュー画像とアイコンは `node tools/dev/render_og.cjs`、閃光の安全性の計測は `node tools/dev/flash_check.cjs` です。
