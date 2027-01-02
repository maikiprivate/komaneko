# 確認用の管理画面（オーナーが見るときの決まり）

作業者が作ったもの（レッスン・詰将棋など）をオーナーに見てもらうときは、毎回同じ URL とアカウントにする。
ポートやアカウントが毎回変わると、ブラウザにパスワードを保存できないため（2026-12-31 決定）。

| 項目 | 値 |
|---|---|
| URL | **http://localhost:5200**（127.0.0.1 ではなく localhost。ポート 5200 は確認用に予約） |
| アカウント | **review@komaneko.local / KomanekoReview2026**（手元の DB だけの試験用の管理者） |
| API | 作業者の手元の API（例: http://127.0.0.1:3029）。管理画面の `VITE_API_URL` で向ける |

- 5200 は一度に1つだけ。ほかのプロセスが 5200 を使っていたら止めずに、コーディネーター（オーナー）に知らせる
- 本番の DB・API・CORS は使わない・変えない。この決まりは手元だけ

## 手順

```bash
# 1. 手元の DB（作業ごとに別の名前でよい）
createdb -h localhost komaneko_<作業名>
export DATABASE_URL="postgresql://$(whoami)@localhost:5432/komaneko_<作業名>"
cd packages/api
npx prisma migrate deploy
npx prisma generate
npx tsx prisma/seed.ts                 # 詰将棋などの初期データ（任意）

# 2. 確認用アカウント（なければ作る。あればパスワードと管理者の権限をそろえる）
npx pnpm@9.14.2 account:review         # = npx tsx scripts/create-review-account.ts
#   DATABASE_URL が localhost / 127.0.0.1 でなければ何もせずに止まる

# 3. API（手元の設定だけ。CORS に確認用の管理画面を足す）
DATABASE_URL=$DATABASE_URL JWT_SECRET=<手元用の長い文字列> PORT=3029 HOST=127.0.0.1 \
  NODE_ENV=development ALLOWED_ORIGINS=http://localhost:5200 npx tsx src/index.ts

# 4. 管理画面（5200 が空いているか先に確かめる: lsof -nP -iTCP:5200 -sTCP:LISTEN）
cd ../admin
VITE_API_URL=http://127.0.0.1:3029 npx vite --port 5200 --strictPort --host localhost
```

- `NODE_ENV=development` の API はどの Origin も通すが、`ALLOWED_ORIGINS` も付けておく（本番と同じ形で確かめるため）
- レッスンの中身は管理画面の「バックアップ」から取り込む（取り込む前に書き出しておくと、「駒塾の中身」の「くらべる相手」で NEW の印が見られる。[lesson-autogen の README](../../packages/admin/scripts/lesson-autogen/README.md)）
- 見終わったら、自分で起動した API と管理画面だけを止める（ほかの作業者のプロセスは止めない）
