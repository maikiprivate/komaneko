# 駒猫 - Claude Code 開発ガイド

このファイルは Claude Code がプロジェクトを理解するための参照情報です。
開発ルールは `.cursorrules` を参照してください。

---

## 開発の前提

| 項目 | 内容 |
|------|------|
| 開発体制 | **一人開発** |
| ブランチ戦略 | feature/* → main（PRなし、直接マージ） |
| ローカルDB | Postgres.app（Docker不使用） |
| CI/CD | 後回し（必要になったら追加） |
| Pre-commit | 後回し（必要になったら追加） |

---

## プロジェクト概要

| 項目 | 内容 |
|------|------|
| 名前 | 駒猫（こまねこ / Komaneko） |
| コンセプト | 将棋をゲーム感覚で学べるアプリ |
| ターゲット | 将棋初心者〜中級者 |
| メインプラットフォーム | モバイルアプリ |
| サブプラットフォーム | Web管理画面 |

### コア機能（優先順）

| 順位 | 機能 | 表示名 | 内部名 | 説明 |
|------|------|--------|--------|------|
| 1 | 将棋学習 | 駒塾 | lesson | 駒の動かし方、基本の考え方 |
| 2 | 詰将棋 | 詰将棋 | tsumeshogi | レベル別の詰将棋問題 |
| 3 | 定跡 | 定跡 | joseki | 戦型別の定跡学習（データ量多く後回し） |

### ゲーミフィケーション
- **ハート（hearts）**: 残機システム
- **ストリーク（streak）**: 連続学習記録
- **進捗（progress）**: 学習進捗管理

---

## 技術スタック

| 項目 | 選択 |
|------|------|
| ランタイム | Node.js 22 LTS |
| フレームワーク | Fastify |
| ORM | Prisma |
| データベース | PostgreSQL |
| バリデーション | Zod |
| テスト | Vitest |
| リンター | Biome |
| ログ | Pino |

### 後から追加予定（YAGNI）
- Redis（水平スケール時）
- Sentry（本番運用安定後）
- Swagger（外部API公開時）

---

## プロジェクト構造

```
komaneko/
├── .cursorrules          # 開発ルール（AIが自動読込）
├── CLAUDE.md             # このファイル
├── mise.toml             # ツールバージョン管理
├── packages/
│   ├── api/              # バックエンドAPI（Fastify）【優先度1】
│   │   ├── prisma/       # スキーマ・マイグレーション
│   │   ├── scripts/      # import-tsumeshogi.ts など
│   │   └── src/
│   │       ├── modules/  # 機能モジュール
│   │       │   ├── admin/       # 管理者用（lesson/, backup/）
│   │       │   ├── auth/
│   │       │   ├── lesson/      # 駒塾（将棋学習）
│   │       │   ├── tsumeshogi/
│   │       │   ├── hearts/
│   │       │   ├── learning/    # 学習記録・ストリーク
│   │       │   ├── joseki/      # 【未着手・当面やらない】ディレクトリなし
│   │       │   └── views/       # 【未着手・当面やらない】BFF。ディレクトリなし
│   │       └── shared/
│   │           ├── errors/
│   │           ├── middleware/
│   │           └── utils/       # JWT、パスワード等
│   ├── app/              # モバイルアプリ（React Native）【優先度2】
│   ├── admin/            # 管理画面（React + Vite）【優先度3】
│   └── shared/           # 共有型定義
└── docs/
    ├── ROADMAP.md        # 開発計画書（What: 何を作るか）
    ├── designs/          # 設計ドキュメント（How: どう作るか）
    │   ├── README.md     # ガイドライン
    │   └── *.md          # 機能ごとの詳細設計
    └── CODING_STANDARDS.md  # 詳細な規約（Phase 1後に作成）
```

---

## 設計ドキュメント（docs/designs/）

複雑なロジックの詳細設計を管理するディレクトリ。

### このディレクトリに入れるもの
- 複雑なロジックの詳細設計
- 複数コンポーネントにまたがる機能
- アーキテクチャ決定の背景と理由

### このディレクトリに入れないもの（ROADMAP.mdで十分）
- 単純なCRUD機能
- 小規模なUI修正
- バグ修正

### 命名規則
- `{機能名}.md`（ケバブケース）
- 日付は入れない（Gitで履歴管理）

---

## アーキテクチャ

### レイヤー構造
```
Router → Service → Repository（一方向のみ）
```
- **Router**: HTTP処理、入力検証、レスポンス整形
- **Service**: ビジネスロジック、認可チェック、TDDで実装
- **Repository**: Prismaによるデータアクセス

### BFFパターン（未着手・当面やらない）
画面ごとに必要なデータをまとめて返すエンドポイント（構想のみ。現状は未実装）：
- `GET /api/home/status` - ホーム画面用
- `GET /api/lesson/:id/study` - 駒塾学習画面用
- `GET /api/tsumeshogi/:id/play` - 詰将棋プレイ画面用

### API設計
- バージョンレス（`/api/lesson`、`/api/v1/lesson` ではない）
- 浅いURL階層（`/api/hearts`、`/api/learning/hearts` ではない）

---

## APIレスポンス形式

```typescript
// 成功
{
  "data": { ... },
  "meta": { "timestamp": "2025-01-01T00:00:00Z" }
}

// エラー
{
  "error": {
    "code": "LESSON_NOT_FOUND",
    "message": "指定されたレッスンが見つかりません"
  }
}

// ページネーション（従来のページ指定方式）
{
  "data": [...],
  "pagination": {
    "page": 1,
    "perPage": 20,
    "total": 100,
    "totalPages": 5
  }
}

// 無限スクロール（offset/limit方式）
{
  "data": [...],
  "pagination": {
    "total": 100,
    "limit": 50,
    "offset": 0,
    "hasMore": true
  }
}
```

---

## 主要エンティティ

```
users ─────┬──── sessions（匿名対応）
           │
           ├──── hearts（残機）
           │
           └──── learning_records（学習記録）
                      │
                      ├──── tsumeshogi_records（詰将棋詳細）
                      │
                      ├──── lesson_records（駒塾詳細）← 将来
                      │
                      └──── joseki_records（定跡詳細）← 将来
```

**ストリーク**: learning_recordsのcompletedDateから導出（テーブルなし）

---

## 将棋用語集

| 用語 | 読み | 説明 |
|------|------|------|
| SFEN | エスフェン | 局面を文字列で表現する形式 |
| 詰将棋 | つめしょうぎ | 王手の連続で詰ませるパズル |
| 定跡 | じょうせき | 序盤の決まった手順 |
| 戦型 | せんけい | 駒組みのパターン（矢倉、振り飛車等） |
| 手数 | てすう | 詰みまでの手の数 |
| 居飛車 | いびしゃ | 飛車を初期位置で使う戦法 |
| 振り飛車 | ふりびしゃ | 飛車を左側に移動させる戦法 |

---

## 現在の開発状況

| 項目 | 内容 |
|------|------|
| フェーズ | Phase 18（リリース範囲 合意済み 2026-12-25） |
| 最終更新 | 2026-12-25 |
| 開発方針 | **機能単位で「モック画面 → API → 連携」を繰り返す** |

### Phase 18（作業中）- リリース範囲（合意済み 2026-12-25）

詳細: `docs/ROADMAP.md` の Phase 18

**リリース前に必要:**
- [ ] 駒塾の最小コース（駒8種の動き＋基本ルール、約14レッスン・約50問）
  - レッスン自動生成スクリプト（型から盤面を組み立て、正解は合法手の生成で計算、lessonFullExport 形式の JSON を出力して管理画面から取り込む）
  - 1手詰めは3手詰めから2手進めて作る
  - 取り込み時の moveTree・sfen の検証を強化
- [x] 入門向けのAI対局（`feature/ai-game`、端末内。合法手＋簡単な評価＋重み付きの乱択。強さ3〜5段階。手番・投了・千日手）
  - CPU の強化（`feature/cpu-strength` → main にマージ済み 2026-12-28）: `lib/cpu/engine/` に αβ探索（反復深化・静止探索・置換表）。7段階（はじめて・やさしい・ふつう・ちょっとつよい・つよい・とてもつよい・ほんき）。隣の段どうしは上の段が7〜8割勝つように合わせた。読む深さ・局面の数・評価のゆらぎに加え、ほんき以外は「見落とし」（ときどき相手の駒打ちと遠くからの飛び駒の利きを読まない）で弱くする。1手は最大2秒（Expo Go のシミュレータで約4万局面/秒）。勝率の表は `STRENGTH_GAMES=20 npx vitest run lib/cpu/strength.test.ts`。弱い段の乱択は「人間が考えそうな手」に絞る（`engine/natural.ts`）。駒猫と対局の終局演出（紙吹雪・駒猫の反応）も同じブランチで追加
- [x] レッスン結果画面の「次のレッスンへ」（`feature/release-finish`。同じコースの次のレッスン、ユニットをまたぐ。最後のレッスンは「終了する」だけ。`lib/lesson/nextLesson.ts`）
- [ ] プライバシーポリシー・利用規約と、設定からのリンク
- [ ] ストア提出準備（eas.json、buildNumber/versionCode、supportsTablet の見直し、Bundle ID の確認、強制アップデートのストアURL差し替え）
- [ ] 本番環境を Fly.io（東京）に移す（決定 2026-12-28。Railway は停止中、データは作り直し）。手順書 `docs/designs/deployment-fly.md`
  - `feature/fly-deploy`（`fly.toml`、ルートの `.dockerignore`、`.github/workflows/fly-deploy.yml`、アプリの本番 URL）。2026-12-28 にアプリ `komaneko-api`（`https://komaneko-api.fly.dev`）と MPG `komaneko-db` を作り、初回デプロイ済み。残り: GitHub の `FLY_API_TOKEN`、管理者アカウント、データの取り込み
  - 残り: バックアップファイルの保存先（マシンの中なのでデプロイで消える）
- [ ] 詰将棋の問題数を増やす（`feature/tsumeshogi-import`。ソルバーで確かめて簡単な順に選ぶ。ローカルに3・5・7手を100問ずつ追加済み 2026-12-28。本番はオーナーが中身を見てから）
- [x] ログインなしで始める（`feature/guest-account`。Apple 5.1.1(v) のため、リリース後から前に移した 2026-12-31）: はじめの画面の「ログインせずに始める」でサーバーにゲスト（`users.is_anonymous`）を作る。あとで登録すると同じアカウントのまま本物になる（`POST /api/auth/upgrade`）。`POST /api/auth/guest` は IP ごと1時間10回。ゲストのままログインすると、確かめてからゲストを消して切りかえる。使われないゲストは180日で消す（`pnpm --filter @komaneko/api guests:cleanup`、既定は数えるだけ）。管理画面のユーザー一覧に「ゲスト」の印と絞り込み。詳細 `docs/designs/guest-account.md`
- [x] レッスンのハート消費（`feature/release-finish`）: `lessons.heart_cost`（0〜10、NULL は自動＝座学・おさらいは0、ほかは1）。管理画面のレッスンの「編集」で決める。API は `heartCost`（と古いアプリ向けの `usesHearts`）を返し、完了の記録でその数を使う。アプリは数だけハートを見て、0 なら見ない。バックアップは決めたときだけ `heartCost` を書く（今までのファイル・自動生成のファイルは自動）。詳細 `docs/designs/lesson-heart-cost.md`

**リリース後:**
- パスワードリセット
- 詰将棋の解答表示
- 標準コース（約22レッスン）、クイズ型の問題、後手番のレッスン
- 管理画面の詰将棋管理、統計、プレビュー
- 9手・11手の詰将棋
- セクション・レッスンごとの公開状態

**やらない（当面）:**
- 定跡
- 強いエンジン（やねうら王など）を使った対局
- LLMによる解説
- BFF の views
- Redis、プッシュ通知、ソーシャル機能（Sentry は入れる。2026-12-31）
- ソーシャルログイン、トークンリフレッシュ

### ロードマップ外で実装済みの機能

- **強制アップデート**（`feature/force-update`）: iPhone・Android ごとの最低・推奨バージョン・ストアの URL・文を DB（`app_version_settings`）に置き、管理画面「アプリの版」で変える（保存の前に「前 → 後」の確認）。アプリは起動したとき・前面に戻ったときに `GET /api/app-version?platform=`（ログイン不要）を読み、最低より古いと閉じられない画面、推奨より古いと1日1回のお知らせ。値がない・通信できないときは止めない。比べるのはビルドの版（`nativeApplicationVersion`）。Expo Go・開発中は飛ばす（`EXPO_PUBLIC_FORCE_UPDATE_CHECK=1` で確かめる）。前の `X-Min-App-Version` ヘッダと `MIN_APP_VERSION` はやめた。詳細 `docs/designs/force-update.md`
- **駒猫の動的セリフシステム**（`ae6a5e1`、`c9988c7`、`fa71865`）: `packages/app/lib/dialogue/`。時間帯・ストリーク・状況でセリフを選択（ホーム・詰将棋・レッスン）
- **詰将棋のカーソル型ページネーション**（`problemNumber` + `afterNumber`）、**ステータスフィルタ**（`statusFilter`: solved / in_progress / unsolved）、**後手番対応**（SFEN の手番から視点を決定）
- **詰将棋の問題選び・インポート**（`feature/tsumeshogi-import`）: 元データ（実戦の終盤の局面）をソルバーで確かめ、簡単な順に選んで `packages/api/scripts/tsumeshogi/output/selected/` に出し、`pnpm import:tsumeshogi` で DB に追加する。詳細 `docs/designs/tsumeshogi-import.md`
- **レッスンの復習モード**: 間違えた問題だけを解き直す（API記録はスキップ）
- **今日の1問**（`feature/daily-problem`）: ホームの週間カード（連続記録）の一番下の段から、日本時間の0時に入れ替わる詰将棋（1・3手）を1日1回解く。ハートなし、正解ならストリークに数える。`GET /api/daily/today`、`POST /api/daily/record`。詳細 `docs/designs/daily-problem.md`
- **ご意見**（`feature/user-feedback`）: 設定画面の「ご意見・ご要望を送る」と、レッスンの終わりの「よかった・わかりにくかった」（ワンタップ。ひとことは任意）。`POST /api/feedback`、`PATCH /api/feedback/:id`、管理者用 `GET /api/admin/feedback`。管理画面の「ご意見」で種類・評価・レッスンで絞り込んで読む。詳細 `docs/designs/user-feedback.md`
- **詰将棋の管理画面**（`feature/tsume-admin`）: 管理画面の「詰将棋」で、手数ごとに盤面の図つきで一覧、追加・編集（盤・SFEN・正解手順・解説）、公開・下書き、並べ替え、削除（遊んだ記録があれば不可）、取り込み（差分を見てから。本番は「本番」と打つ）・書き出し。保存の前にアプリの将棋エンジンで詰み・正解手順・余詰を確かめ、詰将棋のルール（無駄合を数えない）でも確かめる。全問を2通り（将棋エンジンと総当たり）で確かめ直すスクリプト `packages/admin/scripts/tsumeshogi/recheck.cts`。2026-12-31 に余詰・無駄合の54問を直した（seed の17問は本番も直す必要あり。取り込みファイル `packages/api/scripts/tsumeshogi/output/fixes/seed-fixes-2026-12-31.json`）。`tsumeshogis` に `solution`・`explanation` を追加。`/api/admin/tsumeshogi`。詳細 `docs/designs/tsumeshogi-admin.md`
- **おさらい（復習）レッスン**（`feature/review-lessons`）: レッスンに種類 `kind`（normal / review）。解説ユニットの3レッスン目のあとに全員共通のおさらいを1つ入れ、ハートを使わない。最初に要点スライド「ここまでのおさらい」を1枚、そのあと問題8問（クイズと盤の問題がだいたい半々）。出どころは約6割が1つ前のユニット、約3割が2〜3つ前、約1割がそれより前。盤の問題は同じ型で局面を作り直す。生成は `packages/admin/scripts/lesson-autogen/review.ts` の `withReviewLessons`（使い方は同じフォルダの README）。第1章「駒とルール」に7つ。詳細 `docs/designs/lesson-review.md`
- **管理画面のユーザー画面とダッシュボード**（`feature/admin-users`）: ユーザーの一覧・検索・1人の中身（見るだけ）と、ホームの数字。`GET /api/admin/users`、`GET /api/admin/users/:userId`、`GET /api/admin/dashboard`。「最後に使った時刻」を `users.last_active_at` に記録（認証ミドルウェアが5分に1回まで書く）。詳細 `docs/designs/admin-users.md`

- **レッスンのやねうら王の点検**（`feature/yaneuraou-lesson-fix`）: 駒塾の盤の問題をやねうら王（水匠5）で読み、正解が最善から離れていないか・正解でない手のほうがよくないか・相手の応手が自然かを見る。`pnpm --filter @komaneko/admin audit:yaneuraou`（読んでいない問題だけ読む。直すべき・要確認を出す）。判定は `content-audit/yaneuraou/verdicts.json`、人が決めた扱いは `decisions.json`（どちらもコミットする）。問題作り（`soundness.ts`）がこれを読み、直すべき問題を差し替える。実行ファイル・評価ファイルはリポジトリの外（`YANEURAOU_BIN`・`YANEURAOU_EVAL_DIR`。既定 `~/.komaneko/yaneuraou/`）。2026-12-31 に18問を差し替えた。2027-01-01 に厳しい点検 `audit:strict`（勝ち負けが大きくても正解と2番目の差を見る・正解で負けない・成/不成の別解）と文の点検 `audit:text`（決まり文句の解説が盤と合うか）を足した（`feature/kojuku-fixes`）。詳細 `docs/designs/lesson-yaneuraou-check.md`、調査 `docs/research/yaneuraou-lesson-check.md`

- **参考棋譜**（`feature/admin-kifu-collection`、段階1）: 管理画面「参考棋譜」で、Floodgate の 2025 年の棋譜（127,778 局）を戦型・囲い・手数・レーティング（両者とも。レーティングのない対局は指定すると出ない）・対局日・勝敗で絞り込み、盤で再生する。1局の貼り付け・ファイル取り込みも。**手元だけ**: 別の DB（`KIFU_DATABASE_URL`、スキーマは `packages/api/prisma/kifu/`）に置き、本番では API もメニューも出さない（本番の DB にテーブルも作らない）。棋譜を読むのは tsshogi。取り込みは `pnpm --filter @komaneko/api kifu:import-floodgate`。詳細 `docs/designs/kifu-collection.md`
  - **やねうら王で作る棋譜**（`feature/yaneuraou-opening-kifu`）: 戦法を1ファイルずつ決め（`packages/api/scripts/kifu/yaneuraou/strategies/`、14戦法）、やねうら王どうしで序盤を戦法の手にしぼって指させ、自動の判定（戦型・囲い・攻め方＝棒銀・斜め棒銀・早繰り銀・４五歩早仕掛け・腰掛け銀）で期待と違う局を捨てる。出典「やねうら王（自作）」で参考棋譜の DB に入れ、一覧で出典・戦法・攻め方で絞り、再生画面に戦法・作り方・エンジンを出す。エンジンと評価ファイル（水匠5）はリポジトリの外（`~/.komaneko/yaneuraou/`、`kifu:yaneuraou:setup`）。結果の表 `docs/research/yaneuraou-strategies.md`

- **駒塾を解いて確かめる**（`feature/admin-lesson-player`）: 管理画面の「駒塾の中身」の「▶ 解いて確かめる」「▶ ここから解く」と問題編集の「▶ プレビュー」から、スマホの枠の中でアプリと同じように解く（`/lessons/play/:lessonId?step=N`）。動きはアプリの `useLessonGame` をそのまま使い（expo-router を外して `onShowResult`・`startIndex` を足した）、見た目は管理画面で描き直した（react-native-web は使わない）。前・次のステップ、解き直す、正解の手、アプリに出ないステップの印、前・次のレッスン。ハートも記録も使わない。詳細 `docs/designs/admin-lesson-player.md`

- **正解ごとの解説**（`feature/per-answer-explanation`）: 盤の問題の moveTree の自分の手に `explanation` を書くと、その正解を指した人にだけ共通の解説のかわりに出る（手順のいちばん後ろの解説が勝つ）。ふだんは問題の共通の解説だけを書く。moveTree の JSON の中なので migration なし。管理画面は手順ツリーの「この正解だけの解説」（ふだんは閉じる）。audit:text は解説ごとに、その解説が出る手順だけを見る。詳細 `docs/designs/lesson-per-answer-explanation.md`

- **駒塾の「近日公開」**（`feature/kojuku-coming-soon`）: コースを切り替えるシートの下と、最後の章の道の下に「初級」「中級」＋「近日公開」（押せない見た目。押すと「準備中だにゃ。もうすぐ増えるにゃ」）。最後の章を終えたら下のフッターと結果画面に「次のコースは準備中」。アプリに固定（`lib/lesson/comingSoon.ts`。DB・API は変えない。下書きのコースは今までどおり出ない）。詳細 `docs/designs/lesson-coming-soon.md`

- **管理画面の安全装置**（`feature/admin-safety`）: コースのアーカイブ（API に `archived`。アプリでは下書きと同じく出さない）、削除の確認に影響（`GET /api/admin/lesson/{courses|sections|lessons}/:id/impact`）、接続先の帯（本番なら赤。戻せない操作は「本番」と打って確認）、取り込みの差分（バックアップ・飛び級の取り込みに dry run）、取り込み直しで記録を戻す（コース・セクション・レッスンに変わらない `key`。消したレッスンは `lesson_tombstones` に ID を控え、同じ key で取り込むと同じ ID で作り直す）、アプリで消えたレッスンを案内（「このレッスンはなくなりました」→ 一覧へ）。詳細 `docs/designs/admin-safety.md`

- **レッスンの中の対局**（`feature/lesson-match`）: レッスンのステップ「対局」（`type = 'match'`、migration なし）。途中の局面・後手番から、駒猫（動かしてよい駒・はじめの決まった手でしぼる）と短く指し、目的（詰ます／駒を取る／守りきる／マスへ・成る／形を作る）を手数の上限までに果たす。やり直しでハートは減らない、1回失敗でヒント・2回でお手本・3回でとばす。記録は問題ごとの記録、飛び級の勧めには数えない、完了画面に「駒猫に勝った！」。古いアプリは `moveTree: []` なのでとばす。管理画面の問題編集で作り、保存の前に局面・お手本・CPU 同士の達成率を確かめる。入門の各章に1本（`packages/admin/scripts/lesson-autogen/matches.ts`、`pnpm add:matches`）。詳細 `docs/designs/lesson-match.md`

### Phase 17（完了）- 管理画面バックアップ機能

**目標**: 管理画面にデータのインポート/エクスポート機能を実装

詳細設計: `docs/designs/admin-backup.md`

**用途:**
- 環境間データ移行（ローカル→本番）
- 災害復旧（バックアップ・リストア）

**実装内容:**
- [x] 詰将棋エクスポート（バックエンド）
- [x] 詰将棋インポート（バックエンド）
- [x] 詰将棋バックアップUI（フロントエンド）
- [x] レッスンエクスポート（バックエンド）
- [x] レッスンインポート（バックエンド）
- [x] レッスンバックアップUI（フロントエンド）

**関連コミット:** `72f6da5`、`4387f4f`、`53ca4dc` → `4535499` で main にマージ。`97e1c86`（詰将棋インポートの重複判定修正）

**実装済みエンドポイント（管理者用）:**
| メソッド | パス | 説明 |
|---------|------|------|
| GET | /api/admin/backup/files | バックアップファイル一覧 |
| DELETE | /api/admin/backup/files/:filename | ファイル削除 |
| GET | /api/admin/backup/files/:filename/download | ファイルダウンロード |
| POST | /api/admin/backup/tsumeshogi/export | 詰将棋エクスポート |
| POST | /api/admin/backup/tsumeshogi/import | 詰将棋インポート（サーバー上のファイルから） |
| POST | /api/admin/backup/tsumeshogi/import/upload | 詰将棋インポート（ファイルアップロード）※計画外で追加 |
| POST | /api/admin/backup/lesson/export | レッスンエクスポート |
| POST | /api/admin/backup/lesson/import | レッスンインポート（サーバー上のファイルから） |
| POST | /api/admin/backup/lesson/import/upload | レッスンインポート（ファイルアップロード）※計画外で追加 |

### Phase 16（完了）- 機能改善・UX向上

**目標**: レッスン機能の品質向上と管理画面の効率化

**実装内容:**
- [x] レッスン進捗ロック機能（前のレッスン完了が必要）
- [x] レッスン解説機能（正解後に駒猫が解説表示）
- [x] 管理画面: 初期配置ワンクリックボタン
- [x] 管理画面: クリックで駒移動（初期配置モード）
- [x] 管理画面: 「手順設定」→「解答設定」ラベル変更

### Phase 15.5（完了）- アプリ側レッスンAPI連携

**目標**: アプリのレッスン画面をモックデータからAPIに切り替え

**実装内容:**
- [x] ユーザー向けレッスン取得API作成（バックエンド）
- [x] アプリ側APIクライアント関数追加
- [x] コース一覧画面をAPI連携に変更
- [x] セクション一覧画面をAPI連携に変更
- [x] レッスンプレイ画面をAPI連携に変更
- [x] モックデータ削除（型定義のみ残す）
- [x] 動作確認・テスト
- [x] 駒打ち対応（P*5e形式のSFEN手）
- [x] 複数手順対応（自分→相手→自分のシーケンス）
- [x] ストリーク画面遷移バグ修正
- [x] コース進捗率表示

**実装済みエンドポイント（ユーザー向け）:**
| メソッド | パス | 説明 | 認証 |
|---------|------|------|------|
| GET | /api/lesson/courses | コース一覧（進捗含む） | 必須 |
| GET | /api/lesson/courses/:courseId | コース詳細（completedLessonIds含む） | 必須 |
| GET | /api/lesson/lessons/:lessonId | レッスン詳細（問題含む） | 必須 |

### Phase 15（完了）- 管理画面レッスン管理

**目標**: レッスンのコンテンツ管理画面を実装

詳細設計:
- `docs/designs/admin-panel.md` - 管理画面全体設計
- `docs/designs/lesson-admin-ui.md` - レッスン管理UI設計

**技術スタック:**
- React + Vite + React Router + TailwindCSS

**実装内容:**
- [x] 管理画面プロジェクト初期化
- [x] レッスン管理UIモック（将棋盤、問題編集、一覧）
- [x] 管理者認証ミドルウェア
- [x] レッスンDBスキーマ（Course, Section, Lesson, LessonProblem）
- [x] レッスン管理API（CRUD + 並び替え）
- [x] レッスン管理UI（API連携）
- [x] コードレビュー指摘対応（MUST/SHOULD項目）

**実装済みエンドポイント（管理者用）:**
| メソッド | パス | 説明 |
|---------|------|------|
| GET | /api/admin/lesson/courses | コース一覧 |
| POST | /api/admin/lesson/courses | コース作成 |
| PUT | /api/admin/lesson/courses/:id | コース更新 |
| DELETE | /api/admin/lesson/courses/:id | コース削除 |
| PUT | /api/admin/lesson/courses/reorder | コース並び替え |
| POST | /api/admin/lesson/sections | セクション作成 |
| PUT | /api/admin/lesson/sections/:id | セクション更新 |
| DELETE | /api/admin/lesson/sections/:id | セクション削除 |
| PUT | /api/admin/lesson/sections/reorder | セクション並び替え |
| POST | /api/admin/lesson/lessons | レッスン作成 |
| PUT | /api/admin/lesson/lessons/:id | レッスン更新 |
| DELETE | /api/admin/lesson/lessons/:id | レッスン削除 |
| PUT | /api/admin/lesson/lessons/reorder | レッスン並び替え |
| GET | /api/admin/lesson/problems/:id | 問題詳細取得 |
| POST | /api/admin/lesson/problems | 問題作成 |
| PUT | /api/admin/lesson/problems/:id | 問題更新 |
| DELETE | /api/admin/lesson/problems/:id | 問題削除 |
| PUT | /api/admin/lesson/problems/reorder | 問題並び替え |

### Phase 14（完了）- 駒塾API連携

**目標**: レッスン機能を詰将棋と同様の新APIパターンに移行

詳細設計: `docs/designs/lesson-api.md`

- [x] LessonRecord, LessonProblemAttemptテーブル追加
- [x] POST /api/lesson/record エンドポイント追加
- [x] 問題ごとの詳細記録（isCorrect, usedHint, usedSolution）
- [x] 完了時間（completionSeconds）保存
- [x] 復習モードではAPI記録スキップ
- [x] 古いコード削除（useHeartsGate, useHeartsConsume, recordLearningCompletion）

**実装済みエンドポイント:**
| メソッド | パス | 説明 | 認証 |
|---------|------|------|------|
| POST | /api/lesson/record | レッスン学習記録 | 必須 |

### Phase 13（完了）- 学習API連携

**目標**: 詰将棋の学習記録をサーバーAPIに統合

詳細設計: `docs/designs/learning-record.md`

**実装内容:**
- [x] POST /api/tsumeshogi/record エンドポイント追加
- [x] サーバー側でハート消費・ストリーク計算
- [x] アプリAPI関数（recordTsumeshogi, getStreak）
- [x] saveStreakFromApi()でAsyncStorageキャッシュ更新
- [x] tsumeshogi/[id].tsx を新API呼び出しに変更
- [x] アプリ起動時にサーバーからストリーク同期
- [x] 将来削除予定のコードに@deprecated TODO追加

**実装済みエンドポイント:**
| メソッド | パス | 説明 | 認証 |
|---------|------|------|------|
| GET | /api/learning/streak | ストリーク状態取得 | 必須 |
| POST | /api/tsumeshogi/record | 詰将棋学習記録 | 必須 |

### Phase 12.5（完了）- 詰将棋アプリ-API連携

**目標**: 詰将棋画面をモックデータからAPIに切り替え

- [x] lib/api/tsumeshogi.ts 作成（getTsumeshogiList, getTsumeshogi）
- [x] 一覧画面をAPI連携に変更（キャッシュ、リトライ機能付き）
- [x] プレイ画面をAPI連携に変更
- [x] モックデータ削除
- [x] API呼び出し最適化（paramsでキャッシュデータ渡し）

**実装ファイル:**
```
packages/app/lib/api/
└── tsumeshogi.ts          # getTsumeshogiList(), getTsumeshogi()
```

### Phase 12（完了）- 詰将棋API

**目標**: 詰将棋問題データのAPI（GET）を実装

詳細設計: `docs/designs/tsumeshogi-api.md`

- [x] Prismaスキーマにtsumeshogisテーブル追加
- [x] マイグレーション実行
- [x] シードデータ作成・投入（既存モック13問）
- [x] tsumeshogi.repository.ts
- [x] tsumeshogi.service.ts（TDD）
- [x] tsumeshogi.router.ts
- [x] app.tsにルーター登録
- [x] フッター固定ボタン追加（やり直し↔次の問題へ切り替え）

**実装済みエンドポイント:**
| メソッド | パス | 説明 | 認証 |
|---------|------|------|------|
| GET | /api/tsumeshogi | 一覧取得（moveCountフィルタ対応） | 不要 |
| GET | /api/tsumeshogi/:id | 詳細取得 | 不要 |

### Phase 11.5（完了）- ハート機能 - アプリ-API連携

**目標**: ホーム画面のハート表示をAPIに接続し、詰将棋・レッスン完了時にハート消費

詳細設計: `docs/designs/hearts.md`

- [x] lib/api/hearts.ts 作成（getHearts, consumeHearts）
- [x] lib/hearts/heartsUtils.ts 作成（回復計算）
- [x] lib/hearts/useHearts.ts 作成（状態管理フック + 1分カウントダウン）
- [x] lib/hearts/useHeartsGate.ts 作成（開始時チェック + 完了時消費）
- [x] lib/hearts/useHeartsConsume.ts 作成（消費ロジック共通化）
- [x] lib/hearts/checkHeartsAvailable.ts 作成（残量チェック）
- [x] ホーム画面のハート表示をAPI連携
- [x] 詰将棋にハート消費機能を統合
- [x] レッスンにハート消費機能を統合
- [x] バックグラウンド復帰時の即座再計算（AppState監視）
- [x] 画面フォーカス時のAPIコール最適化（キャッシュ再計算）
- [x] コードレビュー指摘対応（MUST/SHOULD項目）

**実装ファイル:**
```
packages/app/lib/
├── api/
│   └── hearts.ts              # getHearts(), consumeHearts()
└── hearts/
    ├── heartsUtils.ts         # 回復計算（サーバーと同じロジック）
    ├── useHearts.ts           # 状態管理フック（1分更新、AppState監視）
    ├── useHeartsGate.ts       # 開始時チェック + 完了時消費の一括管理
    ├── useHeartsConsume.ts    # 消費ロジック共通化
    └── checkHeartsAvailable.ts # 残量チェック（アラート表示）
```

**設計ポイント:**
- 初回のみAPI取得、以降はキャッシュから再計算（APIコール削減）
- 回復計算はクライアント側で実行（1分ごとに表示更新）
- バックグラウンド復帰時にAppStateで即座再計算
- ハート消費失敗時は完了扱いにしない（不正防止）
- 詰将棋: 正解時に消費 + 次問題遷移前にcheckAvailable()
- レッスン: 最終問題完了時にonComplete()で消費

### Phase 11（完了）- ハートAPI

**目標**: ハートシステム（残機）のバックエンドAPIを実装

詳細設計: `docs/designs/hearts.md`

- [x] Prismaスキーマのデフォルト値を10に変更
- [x] エラーコード確認（NO_HEARTS_LEFT既存）
- [x] Zodスキーマ作成
- [x] Heartsリポジトリ実装
- [x] Heartsサービス実装（TDD）
- [x] Heartsルーター実装
- [x] テスト実行・動作確認（52件パス）

**実装済みエンドポイント:**
| メソッド | パス | 説明 | 認証 |
|---------|------|------|------|
| GET | /api/hearts | ハート状態取得 | 必須 |
| POST | /api/hearts/consume | ハート消費 | 必須 |

**設計ポイント（manabi-shogiの教訓）:**
- 取得時はDB更新なし（新規ユーザーの初回を除く）
- 回復計算はクライアント側で実行（APIコール削減）
- 消費時のみDB更新
- 1時間で1ハート回復、最大10ハート

**ファイル構成:**
```
packages/api/src/modules/hearts/
├── hearts.router.ts        # エンドポイント
├── hearts.service.ts       # ビジネスロジック
├── hearts.service.test.ts  # サービステスト（12件）
├── hearts.repository.ts    # DBアクセス
└── hearts.schema.ts        # Zodスキーマ
```

### Phase 10（完了）- 本番デプロイ（Railway）

**目標**: 本番環境をRailwayで構築し、アプリからAPIを利用可能にする

詳細設計: `docs/designs/deployment.md`

- [x] Dockerfile作成（マルチステージビルド）
- [x] .dockerignore作成
- [x] Railway設定（GUI操作）
  - アカウント作成
  - プロジェクト作成（Asia-Southeast: Singapore）
  - PostgreSQL追加（Singapore）
  - GitHub連携
  - 環境変数設定
- [x] 初回デプロイ確認
- [x] アプリ側のAPI URL更新
- [x] 動作確認

**本番環境:**
| 項目 | 値 |
|------|-----|
| API URL | `https://komaneko-production.up.railway.app` |
| リージョン | シンガポール（API・DB共に） |
| レスポンス時間 | 280-450ms |

### Phase 9（完了）- 認証機能 - アプリ-API連携

**目標**: アプリのモック認証を実際のAPIに接続

詳細設計: `docs/designs/auth.md`

- [x] APIクライアント設定（fetch）
- [x] 新規登録のAPI連携
- [x] ログインのAPI連携
- [x] ログアウトのAPI連携
- [x] アカウント削除のAPI連携
- [x] トークン管理（SecureStore / AsyncStorageフォールバック）
- [x] エラーハンドリングUI
- [x] ローディング状態UI
- [x] バリデーション共通化（@komaneko/shared）

**実装ファイル:**
```
packages/app/lib/
├── api/
│   ├── config.ts      # API設定（BASE_URL）
│   ├── client.ts      # fetch wrapper、エラーハンドリング
│   └── auth.ts        # 認証API関数
└── auth/
    ├── tokenStorage.ts   # JWT保存（SecureStore/AsyncStorage）
    ├── authStorage.ts    # 認証状態保存
    └── AuthContext.tsx   # 認証コンテキスト

packages/shared/src/validation/
└── auth.ts            # 共通バリデーションルール
```

### Phase 8（完了）- 認証機能 - API

**目標**: バックエンドの認証APIを実装

詳細設計: `docs/designs/auth.md`

- [x] Userモデルに認証フィールド追加（email, username, passwordHash）
- [x] 認証ユーティリティ（JWT, パスワードハッシュ）
- [x] 認証サービス（register, login, logout, getCurrentUser, deleteAccount）
- [x] 認証リポジトリ（Prismaによるデータアクセス）
- [x] 認証ミドルウェア（JWT + DBセッション二重検証）
- [x] preHandlerフックによるデフォルト認証（PUBLIC_ROUTES例外パターン）
- [x] 保護エンドポイント（/logout, /me, DELETE /me）
- [x] レースコンディション対策（Prisma P2002エラーハンドリング）
- [x] ユニットテスト（40件）

**実装済みエンドポイント:**
| メソッド | パス | 説明 | 認証 |
|---------|------|------|------|
| POST | /api/auth/register | 新規登録 | 不要 |
| POST | /api/auth/login | ログイン | 不要 |
| POST | /api/auth/logout | ログアウト | 必須 |
| GET | /api/auth/me | ユーザー情報取得 | 必須 |
| DELETE | /api/auth/me | アカウント削除 | 必須 |

### Phase 7（完了）- 認証機能 - アプリUI

**目標**: アプリ起動時のウェルカム画面とログイン/新規登録のモック実装

詳細設計: `docs/designs/auth.md`

- [x] 認証状態管理（AsyncStorage + AuthContext）
- [x] ウェルカム画面（splash.png背景 + ボタン）
- [x] ログイン画面（モック認証）
- [x] 新規登録画面（モック登録）
- [x] ルートレイアウト修正（Redirectパターンによる認証フロー）
- [x] 入力バリデーション（validation.ts）

### Phase 6（完了）- ストリーク更新画面

詳細設計: `docs/designs/streak.md`

### Phase 5（完了）- 駒塾画面

詳細設計: `docs/designs/lesson.md`

### Phase 4（完了）- 詰将棋画面

詳細設計: `docs/designs/tsumeshogi-logic.md`

### Phase 3（完了）- 将棋盤共通コンポーネント

```
packages/app/
├── components/shogi/    # ShogiBoard, Piece, PieceStand
├── lib/shogi/           # types, sfen, perspective, pieceImages
├── mocks/tsumeshogiData.ts
└── assets/images/pieces/
```

**重要**: `perspective.ts` で先手/後手視点の切り替えを集約（manabi-shogiの教訓）

### Phase 2（完了）- アプリ基盤 + ホーム画面
### Phase 1（完了）- API基盤
### Phase 0（完了）- ドキュメント

---

## 設計判断の背景

### なぜこの技術スタックか
- **Node.js**: 情報量最多、AIの学習データ豊富
- **Fastify**: Express並の情報量 + 高速
- **Prisma**: 型安全、AIが詳しい、ドキュメント充実

### なぜレイヤー構造を厳守するか
前身プロジェクト（manabi-shogi）で発生した問題を防ぐため：
- 複雑性の増大 → レイヤー分離で責務を明確化
- 統一感のなさ → 全モジュールで同じパターンを強制
- スパゲッティコード → 一方向依存でクリーンな構造を維持

### なぜYAGNIを重視するか
- 初期から複雑な構成にすると保守コストが増大
- 必要になってから追加する方が適切な設計ができる
- Redis、Sentry、Swagger等は後から追加で十分

---

## 注意事項

### やるべきこと
- 既存のパターンに従う
- Service層・将棋ロジックはTDD（テスト先行）
- 1機能 = 1コミット、ユーザー許可を得てからコミット

### やってはいけないこと
- レイヤーを飛ばした呼び出し
- raw SQL（Prismaのみ使用）
- 認可チェックなしのデータアクセス
- ユーザー許可なしのコミット

---

## 参照ファイル

### 常に参照
- `.cursorrules` - 開発ルール
- `CLAUDE.md` - このファイル
- `docs/ROADMAP.md` - 開発計画書

### 実装時に参照（manabi-shogiから移植時）
- `/Users/maikishinbo/Projects/manabi_shogi_web/manabi-shogi-backend/prisma/schema.prisma`
- `/Users/maikishinbo/Projects/manabi_shogi_web/manabi-shogi-backend/src/utils/SfenProcessor.ts`
