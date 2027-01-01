# ストア用の縦型画像

App Store の「操作感がわかる縦型の画像」（iPhone 6.9 インチ、1320×2868、透明なし）。

- `slides.mjs` … 順番・見出し・説明・使う画面
- `screens/` … アプリの本物の画面（シミュレーターで本番の API・ゲストで撮ったもの。個人の情報は写っていない）
- `build.mjs` … HTML にしてヘッドレスの Chrome で撮り、`out/` に出す。`out/overview.png` は全部を並べた縮小の一覧

```sh
node docs/store/images/build.mjs
```

- 書体はアプリと同じ Zen Maru Gothic（`packages/app` の依存から読む。先に `pnpm install`）、色は `packages/app/constants/Colors.ts` と同じ
- 駒猫の絵は `packages/app/assets/images/character/`
- スマホの枠は CSS で描いたもの（実在の製品の写真・他社のロゴは使わない）
- 透明を落とすのに macOS の `sips` を使う。Chrome の場所は `CHROME` で変えられる
- 画面を撮り直すときは、時刻 9:41・電池満タンに揃え、昼の時間帯（朝のあいさつ）で撮る
