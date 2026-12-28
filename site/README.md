# site/ — プライバシーポリシー・利用規約のページ

GitHub Pages（`https://maikiprivate.github.io/komaneko/`）で公開する静的なページ。
アプリの設定画面・ログイン前の画面からは `packages/app/lib/legal/links.ts` の URL で開く。

| ファイル | 中身 |
| --- | --- |
| `index.html` | トップ（各ページへのリンク） |
| `privacy.html` | プライバシーポリシー |
| `terms.html` | 利用規約 |
| `account-deletion.html` | アカウントの削除方法（Google Play の「アプリを入れていなくても削除を頼めるページ」） |
| `style.css` | 見た目（色はアプリと同じ） |
| `config.json` | 【 】に入れる値（公開しない） |
| `build.mjs` | `_site/` を作る（公開しない） |

## 【 】を埋める

`config.json` の `value` に書く（問い合わせ用メールアドレス・制定日・地方裁判所）。
ページの中の【 】が全部置き換わる。メールアドレスは mailto のリンクになる。

## 手元で確かめる

```sh
node site/build.mjs
open _site/index.html
```

## 公開

`main` に push して `site/` が変わっていると、`.github/workflows/pages.yml` が `_site/` を作って GitHub Pages に出す。
初回だけ、リポジトリの Settings → Pages → Source を「GitHub Actions」にしておく。
