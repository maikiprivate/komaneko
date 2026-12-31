# 本番 API の Fly.io（東京）への移行 手順書

前の構成（Railway、シンガポール）は止まっているため、本番の API と DB を Fly.io に移す。
比較と Railway の構成は `deployment.md`（履歴として残す）。

## 今の本番（2026-12-28 構築）

| 項目 | 値 |
|------|-----|
| アプリ | `komaneko-api`（組織 `personal`） |
| URL | `https://komaneko-api.fly.dev` |
| マシン | 1台、shared-cpu-1x・512MB、nrt |
| DB | MPG `komaneko-db`（クラスタ ID `w76geop4g7noplk4`）、Developer（dev-256）、nrt、Postgres 17 |
| IP | 共有 IPv4 と専用 IPv6（どちらも無料）。専用 IPv4 はなし |
| secret | `DATABASE_URL`（attach）、`JWT_SECRET`、`ALLOWED_ORIGINS=http://localhost:5173` |
| デプロイ用トークン | `komaneko github actions`（アプリ単位、2027-12-28 まで）。GitHub の `FLY_API_TOKEN` に入れる |
| 応答時間 | `/api/health` が約 40〜50ms（Railway のシンガポールは 280〜450ms） |

同じ組織には別のサービス（`pokemon-school`、`pokemon-app-db`）がある。触らない。

シェルの変数はこれ:

```sh
APP=komaneko-api; ORG=personal; DB_NAME=komaneko-db; DB_CLUSTER=w76geop4g7noplk4
```

## 決まっていること（2026-12-28 オーナー決定）

| 項目 | 内容 |
|------|------|
| API | Fly Machines、リージョン `nrt`（東京）、`shared-cpu-1x`・メモリ 512MB、常時1台 |
| DB | Fly Managed Postgres（MPG）Developer プラン、`nrt` |
| データ | 今の本番データは捨てる（作り直し） |
| アプリ名 | 仮に `komaneko-api`（URL は `https://komaneko-api.fly.dev`）。Fly 全体で重ならない名前にする（下の「変数」） |
| 組織 | オーナーの返事待ち（今の組織か、駒猫用の別の組織か）。下の「変数」の `ORG` |
| デプロイ | main への push で GitHub Actions から自動（`.github/workflows/fly-deploy.yml`） |

## リポジトリ側の準備（feature/fly-deploy、済み）

| ファイル | 内容 |
|----------|------|
| `fly.toml`（ルート） | アプリ名・リージョン・VM・health check・release_command・常時起動 |
| `.dockerignore`（ルート） | `packages/api/.dockerignore` から移した（下の「build context」参照） |
| `packages/api/Dockerfile` | pnpm を 9.14.2 に固定。起動時の移行をやめ、`node dist/index.js` で起動 |
| `packages/api/scripts/start.sh` | 削除（移行は release_command に移った） |
| `.github/workflows/fly-deploy.yml` | main への push で `flyctl deploy --remote-only`。`FLY_API_TOKEN` がなければ飛ばす |
| `packages/app/lib/api/config.ts` | `PRODUCTION_API_URL` を `https://komaneko-api.fly.dev` に変更 |
| `.gitignore` | `backups/` を追加 |

### build context

- `packages/api/Dockerfile` は `pnpm-lock.yaml`・`pnpm-workspace.yaml`・`packages/shared` をコピーするので、build context は **リポジトリのルート**。`fly.toml` をルートに置き、`[build] dockerfile = "packages/api/Dockerfile"` とした。`fly deploy` はルートで打つ。
- Docker が読む `.dockerignore` は context のルートのものだけ。これまでの `packages/api/.dockerignore` は効いていなかったので、ルートに移した。パターンはルートからの相対なので、`packages/*/node_modules` などは `**/` を付けて外している。こうしないと、手元から `fly deploy` したときに Mac 用の `node_modules` がイメージに入ってしまう。

### 移行（prisma migrate deploy）

- `fly.toml` の `[deploy] release_command = "pnpm prisma migrate deploy"`。新しいイメージで一時マシンを立てて流し、失敗したらデプロイは止まる（今のマシンはそのまま動き続ける）。
- 起動のたびに移行を流すのはやめた（マシンを増やしたときに同時に走るのを避けるため）。

### 常時起動

- MPG の Developer プランは、つながっているクライアントがないと止まる。API を止めないよう `auto_stop_machines = "off"`、`min_machines_running = 1` にしている。

## API の環境変数

| 名前 | 置き場所 | 必須 | 内容 |
|------|----------|------|------|
| `NODE_ENV` | `fly.toml` [env] | ○ | `production`。CORS と JWT の挙動が本番用になる |
| `HOST` | `fly.toml` [env] | ○ | `0.0.0.0` |
| `PORT` | `fly.toml` [env] | ○ | `3000`（`internal_port` と合わせる） |
| `DATABASE_URL` | secret | ○ | `fly mpg attach` が設定する |
| `JWT_SECRET` | secret | ○ | 本番で未設定だとログイン・登録が `MISSING_JWT_SECRET` で失敗する |
| `ALLOWED_ORIGINS` | secret（または [env]） | 管理画面を使うなら○ | CORS で許すオリジン。カンマ区切り |
| `JWT_EXPIRES_IN` | [env] | － | 既定 `30d` |
| `MIN_APP_VERSION` | [env] | － | 強制アップデート。既定 `0.0.0`（無効） |
| `BACKUP_STORAGE`・`BACKUP_DIR` | [env] | － | 管理画面のバックアップの保存先。既定は `local`・`packages/api/backups`（デプロイで消える）。本番は secret で `BACKUP_STORAGE=s3`（Tigris。`fly storage create` が `BUCKET_NAME`・`AWS_*` を入れる）。`docs/designs/admin-backup.md` の「本番の保存先（案）」 |
| `SENTRY_DSN` | secret | － | エラー収集（Sentry）。あるときだけ、予期しないエラー（500）を送る（`shared/monitoring/errorReporter.ts`）。DSN は秘密ではないが、本番だけに入れたいので secret にする |
| `FLY_APP_NAME` | Fly が自動で入れる | － | これがあるときだけ、利用回数の制限で `Fly-Client-IP` を利用者の IP として使う（`shared/utils/clientIp.ts`） |

- `.env.example` の `SESSION_SECRET` はコードから読んでいないので不要。
- `ADMIN_EMAIL`・`ADMIN_PASSWORD` はシード（管理者の作成）を流すときだけ使う。secret には入れない。

### secret の作り方（値はどこにも書かない）

`$APP`・`$ORG`・`$DB_CLUSTER` は「担当がやるコマンド」の「変数」で決めるもの。

| secret | 作り方 |
|--------|--------|
| `DATABASE_URL` | `fly mpg attach` で自動設定（自分で打たない） |
| `JWT_SECRET` | `openssl rand -base64 48` の出力。1Password などに控える |
| `ALLOWED_ORIGINS` | 下の「管理画面と CORS」を参照 |
| `FLY_API_TOKEN`（GitHub 側） | `fly tokens create deploy -a "$APP" -x 8760h` の出力（駒猫のアプリだけをデプロイできるトークン） |

`JWT_SECRET` は端末の履歴やコマンドの引数に残さないよう、標準入力から渡す（`fly secrets import` は `名前=値` の行を標準入力から読む）:

```sh
printf 'JWT_SECRET=%s\n' "$(openssl rand -base64 48 | tr -d '\n')" | fly secrets import --stage -a "$APP"
```

（`fly secrets set` の出力にも値は出ない。`fly secrets list` はダイジェストだけを出す）

## 管理画面と CORS

- 管理画面（`packages/admin`）はどこにもホストしておらず、手元の Vite（`http://localhost:5173`）から本番 API を叩く使い方。
- 向け先はビルド時の `VITE_API_URL`（`src/lib/safety/apiEnv.ts`。未設定なら `http://localhost:3000`）。本番に向けるときは:
  ```sh
  cd packages/admin
  VITE_API_URL=https://komaneko-api.fly.dev npx pnpm@9.14.2 dev
  ```
  毎回打つのが面倒なら `packages/admin/.env.production.local`（git に入らない）に `VITE_API_URL=...` を書いて `vite --mode production`。
- 本番につないでいると、画面の上に赤い帯「本番につないでいます」が出て、消す・上書きの前にもう一度「本番」と打つよう聞かれる（`docs/designs/admin-safety.md`）。
- API 側は `NODE_ENV=production` のとき `ALLOWED_ORIGINS` にあるオリジンしか CORS を通さない（未設定なら全部拒否）。管理画面は Bearer トークンなので Cookie の問題はない。
  - 今の使い方なら `ALLOWED_ORIGINS=http://localhost:5173`
  - 将来ホストする（例: Cloudflare Pages）なら、そのオリジンをカンマ区切りで足す
- モバイルアプリ（ネイティブ）は CORS の対象外なので、アプリのために設定するものはない。

## オーナーがやること（最初の一回）

1. Fly.io のアカウントを作る（https://fly.io/app/sign-up）。クレジットカードを登録する（MPG に必要）。
2. flyctl を入れる: `brew install flyctl`
3. ログインする: `fly auth login`
4. （任意）支払いの上限・通知を設定する（Dashboard → Billing）

## 担当がやるコマンド（オーナーのログイン後）

リポジトリのルート（`feature/fly-deploy` か、マージ後の main）で打つ。

### 同じアカウントに別のサービスがある

オーナーの Fly.io アカウントには、駒猫とは別のサービスがすでにある。そちらに触らないために:

- **fly のコマンドには必ず `-a "$APP"` をつける。** MPG のコマンドは対象のクラスタ（`"$DB_CLUSTER"`）を必ず指定する。`fly.toml` があるディレクトリで打つと app を推し量ってくれるが、それに頼らない。
- **自動デプロイの鍵は、アプリ単位のデプロイ用トークン**（`fly tokens create deploy -a "$APP"`）。アカウント全体のトークン（`fly auth token`）は GitHub に入れない。
- 打つ前に `fly apps list --org "$ORG"`、`fly mpg list --org "$ORG"` で、相手が駒猫のものかを確かめる。消すコマンド（`destroy`）は特に。

### 変数

最初にシェルで決めておく。以下のコマンドはこれを使う。

```sh
APP=komaneko-api        # アプリ名（Fly 全体で一意。*.fly.dev の名前になる）
ORG=personal            # 組織のスラッグ。オーナーの返事待ち（今の組織 / 駒猫用に作る組織）。fly orgs list で確認
DB_NAME=komaneko-db     # MPG クラスタの名前
# DB_CLUSTER は手順2でクラスタを作ってから入れる
```

- **アプリ名は Fly 全体で重なってはいけない。** `komaneko-api` が使われていたら、`komaneko-shogi-api` → `komaneko-api-nrt` → `komaneko-app-api` の順で試す（`fly launch` が「名前が取られている」と言ったら次へ）。
- 名前を変えたら、`fly.toml` の `app`、`packages/app/lib/api/config.ts` の `PRODUCTION_API_URL`（`https://<APP>.fly.dev`）、この手順書の URL を直してコミットする。GitHub Actions は `fly.toml` の `app` にデプロイするので、ここがずれると別のアプリには行かず失敗する（トークンがそのアプリ専用のため）。
- 駒猫用に別の組織を作るなら: `fly orgs create <名前>`（支払い方法はその組織にも要る）。

### 1. アプリを作る（デプロイはしない）

```sh
fly apps create "$APP" --org "$ORG"
```

- `fly.toml` はリポジトリにあるので、`fly launch` ではなく `fly apps create` でアプリだけを作る（実際にこうした）。`fly launch` は名前が取られていると勝手に後ろに文字を足し、`fly.toml` も書き換えうる。`fly apps create` は名前が取られていれば失敗するので、次の名前で打ち直せばよい。

- 既存の `fly.toml` を使うかを聞かれたら「使う」。終わったら `git diff fly.toml` で、書き換えられたところがないか確かめる。Postgres・Redis を足すかを聞かれたら「いいえ」（DB は次で別に作る）。
- 名前が取られていたら、上の「変数」の代わりの名前で打ち直す。
- 専用 IPv4（月 $2）は要らない。共有 IPv4 と IPv6 で足りる。`fly ips list -a "$APP"` で確認し、専用 IPv4 が付いていたら `fly ips release <IP> -a "$APP"` で外す。

### 2. DB を作ってつなぐ

```sh
umask 077
fly mpg create --name "$DB_NAME" --region nrt --org "$ORG" --plan Dev-256 --json > mpg.json   # 出力に接続文字列（パスワード入り）が出るので画面に出さない。使ったら消す
fly mpg list --org "$ORG"                                   # $DB_NAME のクラスタ ID を控える（別サービスの DB と取り違えない）
DB_CLUSTER=<控えたクラスタID>
fly mpg status "$DB_CLUSTER"                                # 名前・リージョン nrt・プランを確かめる
fly mpg attach "$DB_CLUSTER" -a "$APP" --hide-connection-string </dev/null   # DATABASE_URL を駒猫のアプリの secret に入れる
```

- Developer プランの名前は `Dev-256`（`fly mpg plans` で一覧）。何も付けないと Basic（月 $38）になる。
- 確かめた結果（2026-12-28）: `attach` が入れる接続文字列は `direct.<クラスタID>.flympg.net:5432` への直接の接続で、PgBouncer は通らない。`prisma migrate deploy` はそのまま通った。将来 pooled に変わったときのために:Prisma の移行は PgBouncer の transaction モードでは動かないので、pooled なら直接の接続文字列（`fly mpg status "$DB_CLUSTER"` / Dashboard の Connect）を `DATABASE_URL` に入れ直す。今のトラフィックなら直接で足りる。

### 3. secret を入れる

```sh
printf 'JWT_SECRET=%s\n' "$(openssl rand -base64 48 | tr -d '\n')" | fly secrets import --stage -a "$APP"
fly secrets set --stage -a "$APP" ALLOWED_ORIGINS=http://localhost:5173
fly secrets list -a "$APP"   # DATABASE_URL・JWT_SECRET・ALLOWED_ORIGINS があること
```

### 4. 初回デプロイ（手元から）

```sh
fly deploy --remote-only -a "$APP" --ha=false
```

- `--ha=false`: アプリの最初のデプロイでは、何も付けないと予備のマシンを足して2台にする。1台にするため付ける。

- Docker はこの PC に入っていないので、ビルドは Fly のリモートビルダーで行う。**Dockerfile のビルド確認はこのときに行う**（ローカルでは確かめていない）。
- release_command（`prisma migrate deploy`）のログで、全マイグレーションが当たったことを見る。
- 1台だけで動いていることを確かめる: `fly scale show -a "$APP"`。2台できていたら `fly scale count 1 -a "$APP"`。

### 5. GitHub Actions の自動デプロイを有効にする

```sh
(umask 077; fly tokens create deploy -a "$APP" -x 8760h -n "komaneko github actions" > ~/.komaneko-fly-token)
```

2026-12-28 に作成済みで、`~/.komaneko-fly-token`（chmod 600）に置いてある。オーナーが自分のターミナルで入れる:

```sh
gh secret set FLY_API_TOKEN < ~/.komaneko-fly-token   # リポジトリのルートで
rm ~/.komaneko-fly-token                              # 入れたら消す
```

手で入れるなら、ファイルの中身を GitHub のリポジトリ → Settings → Secrets and variables → Actions に `FLY_API_TOKEN` として入れる（オーナーがやる。`gh secret set FLY_API_TOKEN` でも可）。以降、`packages/api`・`packages/shared`・lockfile・`fly.toml` などを変えた main への push でデプロイされる。Actions の画面から手動（workflow_dispatch）でも動かせる。

### 6. データを作り直す

1. 管理者: アプリか `POST /api/auth/register` でアカウントを作り、シードで管理者にする（シードは詰将棋の初期13問も入れる）。
   ```sh
   fly ssh console -a "$APP"
   # マシンの中で（パスワードは画面に打つ。既存ユーザーなら role を admin にするだけ）
   read -r ADMIN_EMAIL; read -rs ADMIN_PASSWORD; export ADMIN_EMAIL ADMIN_PASSWORD
   pnpm db:seed
   ```
2. レッスン: 手元のバックアップ JSON を、本番に向けた管理画面の「バックアップ」からアップロードで取り込む。
3. 詰将棋: 同じくアップロードで取り込むか、`DATABASE_URL` を本番に向けて `pnpm import:tsumeshogi`（`fly mpg proxy "$DB_CLUSTER"` で手元にポートを出してから。選んだ問題を足す。`docs/designs/tsumeshogi-import.md`）。

## 確認の方法

```sh
curl -s "https://$APP.fly.dev/api/health"   # {"status":"ok",...,"db":"connected"}
fly status -a "$APP"                        # 1台、checks が passing
fly logs -a "$APP"                          # エラーが出ていないこと
fly checks list -a "$APP"
fly mpg status "$DB_CLUSTER"                # DB が動いていること
```

- 作ったばかりのときは、手元の DNS が「名前がない」を覚えていて `curl` が `Could not resolve host` になることがある。少し待つか、`curl --resolve "$APP.fly.dev:443:<fly ips list の IPv4>" ...` で確かめる。
- 日本から `curl -w '%{time_total}\n' -o /dev/null -s "https://$APP.fly.dev/api/health"` で応答時間を見る（Railway のシンガポールは 280〜450ms だった）。
- アプリ: 本番ビルド（`EXPO_PUBLIC_API_URL` なし）で、登録・ログイン・ハート・詰将棋・レッスンを一通り。
- 管理画面: `VITE_API_URL` を本番にして、ログイン・レッスン一覧・バックアップの取り込み。ブラウザの開発者ツールで CORS エラーが出ないこと。

## 戻し方

| 場面 | やること |
|------|----------|
| デプロイしたら壊れた | `fly releases -a "$APP" --image` で前の版を見て、`fly deploy -a "$APP" --image <前の版のイメージ>`。またはコミットを revert して main に push |
| 移行が失敗した | release_command が失敗するとデプロイは止まり、前のマシンが動き続ける。直してから再デプロイ |
| 自動デプロイを止めたい | GitHub の `FLY_API_TOKEN` を消し、`fly tokens list -a "$APP"` → `fly tokens revoke <ID>` で無効にする（ワークフローは飛ばして成功で終わる）か、Actions でワークフローを Disable |
| Fly をやめる | アプリが `komaneko-production.up.railway.app` を見るよう `config.ts` を戻して出し直す（Railway を再開する場合）。`fly apps destroy "$APP"`、`fly mpg destroy "$DB_CLUSTER"`（DB の中身は消える。打つ前に `fly apps list --org "$ORG"`・`fly mpg list --org "$ORG"` で、別サービスのものでないことを確かめる） |

- ストアに出したアプリは URL を中に持つので、URL を変えるにはアプリの更新が要る。リリース後は `fly.dev` の URL を変えない（独自ドメインに移るなら、`fly certs add` で両方つないでから）。

## 料金の目安（2026-12 時点。実際は https://fly.io/docs/about/pricing/ で確認）

| 項目 | 月額 |
|------|------|
| API: shared-cpu-1x・512MB を常時1台（nrt） | 約 $3〜4 |
| MPG Developer（nrt） | $4 |
| 共有 IPv4・IPv6、TLS 証明書（fly.dev） | $0 |
| 転送量・リモートビルダー・release_command の一時マシン | ほぼ $0（小規模なら数十セント） |
| **合計** | **約 $8〜9** |

専用 IPv4（$2）とボリュームは使わない前提。

## 気をつけること・あとでやること

- **管理画面のバックアップファイルはマシンを作り直すと消える。** 保存先は既定で `packages/api/backups`（`backup.storage.ts`）でコンテナの中。デプロイのたびに消えるので、エクスポートしたらすぐダウンロードする。保存先の案（Volume・DB・Tigris）と比べは `docs/designs/admin-backup.md` の「本番の保存先（案）」。
- **利用回数の制限は利用者の IP ごと**（`feature/server-hardening`）。Fly の上（`FLY_APP_NAME` があるとき）は rate-limit の `keyGenerator` で `Fly-Client-IP` を使う。`X-Forwarded-For` と Fastify の `trustProxy` は使わない（利用者が送った値が残り、偽れるため）。Fly の前に Cloudflare などのプロキシを置くと `Fly-Client-IP` がそのプロキシの IP になるので、そのときは見直す。
- health check（`/api/health`）は DB に `SELECT 1` を打つ。DB が止まるとマシンが unhealthy になる。
