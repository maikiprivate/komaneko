# 駒猫（Komaneko）リビルド計画

## 概要

manabi-shogi-backend（31,800行）のコア機能を抽出し、komanekoプロジェクトにシンプルで拡張性の高いアーキテクチャで再構築する。将棋をゲーム感覚で学べるアプリとして長期的にスケールできる設計を目指す。

### コア機能（優先順）

| 順位 | 機能 | 表示名 | 内部名 | 説明 |
|------|------|--------|--------|------|
| 1 | 将棋学習 | 駒塾 | lesson | 駒の動かし方、基本の考え方 |
| 2 | 詰将棋 | 詰将棋 | tsumeshogi | レベル別の詰将棋問題 |
| 3 | 定跡 | 定跡 | joseki | 戦型別の定跡学習（データ量多く後回し） |

### プラットフォーム（優先順）

| 順位 | プラットフォーム | 説明 |
|------|-----------------|------|
| 1 | API | バックエンド（Fastify） |
| 2 | モバイルアプリ | メインプラットフォーム（React Native） |
| 3 | 管理画面 | コンテンツ管理用（React + Vite）|

### 開発の前提

| 項目 | 内容 |
|------|------|
| 開発体制 | **一人開発** |
| ブランチ戦略 | feature/* → main（PRなし、直接マージ） |
| ローカルDB | Postgres.app（Docker不使用） |
| CI/CD | 後回し（必要になったら追加） |
| Pre-commit | 後回し（必要になったら追加） |

---

## 1. 設計原則・開発ルール（最重要）

### 1.1 アーキテクチャ原則

```
┌─────────────────────────────────────────────────────────┐
│                    基本方針                              │
├─────────────────────────────────────────────────────────┤
│ 1. シンプルさを保つ - 必要になるまで抽象化しない          │
│ 2. 一貫性を保つ - 同じパターンを全モジュールで使う        │
│ 3. 明示的にする - 暗黙の依存や動作を避ける               │
│ 4. テスト可能にする - モック可能な設計                   │
└─────────────────────────────────────────────────────────┘
```

### 1.2 レイヤー構造（厳守）

```
┌──────────────────────────────────────┐
│           Router Layer               │  ← HTTPリクエスト処理のみ
│   (入力検証、レスポンス整形)           │
├──────────────────────────────────────┤
│           Service Layer              │  ← ビジネスロジックのみ
│   (ユースケース、ドメインルール)        │
├──────────────────────────────────────┤
│         Repository Layer             │  ← データアクセスのみ
│   (DB操作、外部API呼び出し)            │
└──────────────────────────────────────┘

 ルール:
- Router → Service → Repository の一方向依存
- 同レイヤー間の直接呼び出し禁止
- ビジネスロジックはService層に集約
```

### 1.3 コーディング規約

```typescript
// ファイル命名規則
feature.router.ts      // ルーター
feature.service.ts     // サービス
feature.repository.ts  // リポジトリ
feature.schema.ts      // Zodスキーマ（入出力型定義）
feature.types.ts       // 内部型定義
feature.test.ts        // テスト

// 関数命名規則
// Router: HTTP動詞ベース
handleGetJoseki(), handleCreateJoseki()

// Service: ユースケースベース
getJosekiById(), createJoseki(), updateJosekiVisibility()

// Repository: データ操作ベース
findById(), findMany(), insert(), update(), delete()

// エラーハンドリング
// - 独自エラークラスを使用
// - エラーコードを定義（文字列比較禁止）
throw new NotFoundError('JOSEKI_NOT_FOUND', 'Joseki not found')
throw new ValidationError('INVALID_SFEN', 'Invalid SFEN format')
```

### 1.4 ディレクトリ構造ルール

```
src/
├── modules/           # 機能モジュール（ドメイン単位）
│   └── [feature]/     # 1機能 = 1ディレクトリ
│       ├── *.router.ts
│       ├── *.service.ts
│       ├── *.repository.ts
│       ├── *.schema.ts
│       └── *.test.ts
├── shared/            # 共有コード（慎重に追加）
│   ├── errors/        # エラー定義
│   ├── middleware/    # 共通ミドルウェア
│   └── utils/         # 純粋関数のみ
└── db/                # データベース関連

ルール:
- sharedへの追加は3箇所以上で使用する場合のみ
- utilsは副作用のない純粋関数のみ
- 循環依存禁止（eslintで強制）
```

### 1.5 Git・コミット規約（厳守）

```
# ブランチ戦略
- main: 本番環境（直接コミット禁止）
- feature/*: 機能開発（例: feature/phase0-docs）
- fix/*: バグ修正

# ワークフロー（必須）
1. 新しい作業を始める前に必ずブランチを作成
2. 1機能 = 1コミット（細かすぎる分割禁止）
3. コミット前に必ずユーザーに許可を求める
4. 勝手にコミットしない（AIへの重要ルール）

# コミットメッセージ
feat: 新機能追加
fix: バグ修正
refactor: リファクタリング（機能変更なし）
docs: ドキュメント
test: テスト追加・修正
chore: ビルド・設定変更

# PR作成ルール
- 1PR = 1機能 or 1修正
- WIP PRを活用（早めにレビュー依頼）
- テスト必須
```

### 1.6 セキュリティ原則

```
1. 入力は常にバリデーション（Zodスキーマ必須）
2. 出力はサニタイズ（XSS防止）
3. SQLはPrisma経由のみ（インジェクション防止）
4. 認証トークンはHTTPOnly Cookie
5. シークレットは環境変数（.envはコミット禁止）
6. レート制限を全エンドポイントに適用
7. 認可はService層で実装（Prisma使用のため）
   - 全Serviceメソッドでユーザー権限チェック必須
   - 他ユーザーのデータへのアクセス禁止をテストで検証
```

### 1.7 テスト原則

```
テストピラミッド:
- Unit Tests: 70%（ドメインロジック中心）
- Integration Tests: 20%（API + DB）
- E2E Tests: 10%（クリティカルパス）

カバレッジ目標:
- コアドメイン（将棋ルール、学習ロジック）: 90%以上
- Service層: 80%以上
- Router層: 60%以上
```

---

## 2. 技術スタック（再検討版）

| 項目 | 選択 | 理由 |
|------|------|------|
| ランタイム | **Node.js 22 LTS** | 情報量最多、AI学習データ豊富、安定性 |
| フレームワーク | **Fastify** | Express並の情報量、高速、TypeScript対応良好 |
| ORM | **Prisma** | 情報量最多、型安全、AI対応良好、エコシステム充実 |
| DB | **PostgreSQL**（統一） | 開発・本番同一環境で差異リスク排除 |
| デプロイ | **Fly.io（東京）** | API と DB を東京に置ける。2026-12-28 に Railway から移行（Phase 18） |
| 認証 | **セッション + JWT** | Web=セッション、アプリ=JWT |
| バリデーション | **Zod** | 型推論、Prismaと相性良好 |
| テスト | **Vitest** | 高速、ESM対応 |
| Linter | **Biome** | ESLint+Prettierより高速 |
| ログ | **Pino** | Fastify標準、構造化JSON出力 |

### 後から追加（必要になったら）
- **Redis** - 水平スケール時にセッション・キャッシュ用
- **Sentry** - 本番ユーザー増加後にエラー監視
- **Swagger** - 外部API公開時に自動生成

### 技術選定の理由詳細

**Node.js（Bunではなく）:**
- ネット上の情報量が圧倒的に多い
- AIの学習データが豊富（Claude/GPTが詳しい）
- 本番環境での実績と安定性
- npm エコシステムとの完全互換

**Fastify（Honoではなく）:**
- Expressに次ぐ情報量とコミュニティ
- JSON Schema/TypeBox統合で型安全
- プラグインシステムで拡張性高い
- Node.js最速クラスのパフォーマンス

**Prisma（Drizzleではなく）:**
- 情報量とドキュメントが充実
- AIが詳しい（クエリ例が豊富）
- マイグレーションが堅牢
- Prisma Studioでデータ確認容易

**PostgreSQL統一:**
- 開発と本番の環境差異によるバグを防止
- Docker Composeで簡単にローカル起動
- RailwayでもPostgreSQL標準サポート

---

## 3. プロジェクト構造（モノレポ）

```
komaneko/
├── package.json              # ルート（pnpm workspaces）
├── pnpm-workspace.yaml
├── biome.json
├── tsconfig.base.json
├── mise.toml                 # ツールバージョン管理（Node.js等）
├── docker-compose.yml        # ローカルPostgreSQL
├── .env.example
│
├── .cursorrules              # AI自動読込ルール（必須・最初に作成）
├── CLAUDE.md                 # Claude Code向けガイド（最初に作成）
├── ARCHITECTURE.md           # 設計原則（Phase 1後に作成）
│
├── packages/
│   ├── api/                  # バックエンドAPI
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed.ts       # シードデータ
│   │   └── src/
│   │       ├── index.ts
│   │       ├── app.ts        # Fastifyアプリ + プラグイン登録
│   │       ├── db/
│   │       │   └── client.ts
│   │       ├── modules/
│   │       │   ├── auth/
│   │       │   ├── lesson/       # 駒塾（将棋学習）【優先】
│   │       │   ├── tsumeshogi/
│   │       │   ├── joseki/       # 定跡【未着手・当面やらない】
│   │       │   ├── hearts/
│   │       │   ├── streak/
│   │       │   └── views/    # BFF（画面用API）【未着手・当面やらない】
│   │       │       ├── home.router.ts
│   │       │       └── home.service.ts
│   │       ├── shared/
│   │       │   ├── errors/   # AppError クラス
│   │       │   ├── middleware/ # 認証、レート制限、CORS
│   │       │   ├── utils/
│   │       │   └── shogi/    # 将棋固有ロジック（SFEN処理等）
│   │       └── test/
│   │           └── fixtures/ # テストデータファクトリ
│   │       # ※ テストファイルは実装ファイルと同階層に配置
│   │       # 例: joseki.service.ts → joseki.service.test.ts
│   │
│   ├── app/                  # モバイルアプリ（React Native / Expo）【優先度2】
│   │   └── src/
│   │
│   ├── admin/                # 管理画面（React + Vite + React Router）【優先度3】
│   │   └── src/
│   │       ├── main.tsx      # エントリーポイント
│   │       ├── router.tsx    # React Routerルート定義
│   │       ├── pages/        # ページコンポーネント
│   │       │   ├── Dashboard.tsx
│   │       │   ├── LessonList.tsx
│   │       │   ├── LessonEdit.tsx
│   │       │   └── TsumeshogiList.tsx
│   │       ├── components/   # 共有コンポーネント（フラット構造）
│   │       └── api/          # APIクライアント
│   │
│   └── shared/               # 共有型定義・ユーティリティ
│       └── src/
│           ├── types/        # API型定義
│           ├── constants/    # 共通定数
│           └── brand/        # ブランド情報
│               ├── index.ts
│               ├── app.ts    # アプリ名、バージョン
│               ├── colors.ts # カラーパレット
│               └── messages.ts # 共通メッセージ（猫キャラなど）
│
└── docs/
    ├── ROADMAP.md            # 開発計画書（本ファイル）
    ├── CODING_STANDARDS.md   # コーディング規約（1ファイルに統合）
    └── CHANGELOG.md          # 機能変更履歴
```

### ブランド情報（packages/shared/src/brand/）

```typescript
// packages/shared/src/brand/app.ts
export const APP_NAME = 'こまねこ'
export const APP_NAME_EN = 'Komaneko'
export const APP_TAGLINE = '将棋をもっと楽しく学ぼう'
export const APP_VERSION = '0.1.0'

// packages/shared/src/brand/colors.ts
export const COLORS = {
  primary: '#...',
  secondary: '#...',
  background: '#...',
  // ...
}
```

### CLAUDE.md（AI継続開発用）

```markdown
# Claude Code 開発ガイド

## 最初に読むべきファイル
1. ARCHITECTURE.md - 設計原則（必読）
2. docs/CODING_STANDARDS.md - コーディング規約

## 現在の開発状況
- 現在のフェーズ: Phase X
- 最後のセッション: YYYY-MM-DD
- 作業中の機能: ○○

## 重要な設計判断
- レイヤー構造を厳守（Router → Service → Repository）
- BFF（views/）はドメインServiceを呼び出すだけ
- エラーは AppError クラスを使用
- 全APIエンドポイントにテスト必須

## 注意事項
- 既存のパターンに従う
- 新しいパターンを導入する前に相談
```

### .cursorrules（AI自動読込ルール）

CursorやClaude Codeが自動的に読み込むファイル。開発中に常に参照されるルールを記載。

```
# Komaneko Development Rules

## Project Structure
- Monorepo with pnpm workspaces
- packages/api: Fastify backend
- packages/admin: React admin panel
- packages/shared: Shared types and utilities

## Coding Standards
- TypeScript strict mode
- Functional programming patterns
- 日本語でコミュニケーション

## Naming Conventions
- Components: PascalCase (JosekiList.tsx)
- Functions: camelCase (getJosekiById)
- Files: kebab-case or dot notation (joseki.service.ts)

## Layer Rules (STRICT)
- Router → Service → Repository (one-way only)
- No cross-layer imports
- Business logic in Service layer only

## Database & Authorization
- Use Prisma only, no raw SQL
- Authorization logic in Service layer (not DB level)
- Always check user ownership before data access

## Testing
- All API endpoints must have tests
- Service layer: 80%+ coverage
```

### mise.toml（ツールバージョン管理）

開発環境を統一するためのツールバージョン管理。

```toml
[tools]
node = "22"

[tasks]
dev = "pnpm dev"
build = "pnpm build"
test = "pnpm test"
lint = "pnpm lint"
```

---

## 4. API設計（バージョンレス）

### バージョニング方針

```
❌ 避ける: /api/v1/joseki, /api/v2/joseki
✅ 採用: /api/joseki

理由:
- v1/v2の並行運用は保守コスト増大
- 破壊的変更は新エンドポイント追加で対応
- 例: /api/joseki/legacy (旧仕様維持が必要な場合のみ)
```

### エンドポイント設計

```
# ========== 画面統合エンドポイント（BFFパターン）==========
# 画面ごとに必要な情報をまとめて返す
GET /api/home/status          # ホーム画面用（hearts, streak, progress, todayGoal）
GET /api/lesson/:id/study     # 駒塾学習画面用（lesson, steps, userProgress）
GET /api/tsumeshogi/:id/play  # 詰将棋プレイ画面用（problem, solutions, userRecord）

# ========== 認証 ==========
POST /api/auth/register
POST /api/auth/login
POST /api/auth/logout
GET  /api/auth/me
POST /api/auth/session/anonymous

# ========== 駒塾（将棋学習）==========【優先】
GET    /api/lesson
GET    /api/lesson/:id
POST   /api/lesson                  # 管理者
PATCH  /api/lesson/:id              # 管理者
DELETE /api/lesson/:id              # 管理者

# ========== 詰将棋 ==========
GET    /api/tsumeshogi
GET    /api/tsumeshogi/:id
POST   /api/tsumeshogi              # 管理者
PATCH  /api/tsumeshogi/:id          # 管理者
DELETE /api/tsumeshogi/:id          # 管理者

# ========== 定跡 ==========【後回し】
GET    /api/joseki
GET    /api/joseki/:id
POST   /api/joseki
PATCH  /api/joseki/:id
DELETE /api/joseki/:id
POST   /api/joseki/:id/moves
POST   /api/joseki/:id/tags

# ========== ゲーミフィケーション（シンプル命名）==========
GET  /api/hearts                    # ハート状態
POST /api/hearts/consume            # ハート消費
GET  /api/streak                    # 連続記録
POST /api/progress                  # 学習記録保存

# ========== システム ==========
GET /api/health
```

### API設計原則

```
1. 画面単位の統合エンドポイントを優先
   - N+1リクエスト問題を回避
   - モバイルアプリのパフォーマンス向上

2. 個別エンドポイントは管理画面・デバッグ用に残す

3. URL階層は浅く保つ
   ❌ /api/learning/hearts
   ✅ /api/hearts
```

### レスポンス形式統一

```typescript
// 成功
{
  "data": { ... },
  "meta": { "timestamp": "..." }
}

// エラー
{
  "error": {
    "code": "JOSEKI_NOT_FOUND",
    "message": "指定された定跡が見つかりません"
  }
}

// ページネーション
{
  "data": [...],
  "pagination": {
    "page": 1,
    "perPage": 20,
    "total": 100,
    "totalPages": 5
  }
}
```

---

## 5. 運用・インフラストラクチャ（YAGNI原則）

### 5.1 初期実装（必須）

```
ログ（Pino）:
- JSON構造化ログ
- リクエストID（correlation ID）で追跡
- ログレベル: error > warn > info > debug
- 含める情報: userId, sessionId, lessonId

ヘルスチェック:
- GET /api/health → DB接続確認のみ（1種類で十分）

セキュリティ:
- レート制限（@fastify/rate-limit）
  - 認証エンドポイント: 5 req/min
  - 一般API: 100 req/min
  - ゲーム操作: 30 req/min
- CORS（@fastify/cors）
  - 許可オリジンをホワイトリスト
  - credentials: true（Cookie送信用）
- 入力バリデーション
  - 全入力をZodスキーマで検証
  - Router層で検証、Service層に到達前にエラー

セッション管理:
- インメモリセッション（初期）
- Cookie-based認証

DBインデックス:
- users(email) - UNIQUE
- user_progress(user_id, lesson_id) - 複合
- game_history(user_id, created_at) - 履歴クエリ
```

### 5.2 信頼性（初期実装）

```
グレースフルシャットダウン:
- SIGTERM/SIGINT ハンドリング
- 新規接続の受付停止
- 進行中リクエストの完了待機（30秒）
- DB接続のクローズ

タイムアウト:
- リクエスト: 30秒
- DBクエリ: 10秒
```

### 5.3 後から追加（スケール時）

```
水平スケール対応時:
- Redis（セッション・キャッシュ）
- レスポンス圧縮（@fastify/compress）

本番運用安定後:
- Sentry（エラー監視）
- メトリクス収集（Prometheus）
- E2Eテスト（Playwright）

さらに後（ローンチ後）:
- 分散トレーシング（OpenTelemetry）
- 国際化（i18n）
```

---

## 6. データベース設計

### テーブル一覧

| カテゴリ | テーブル | 説明 | 優先度 |
|---------|---------|------|--------|
| コア | users | ユーザー | 高 |
| コア | sessions | セッション（匿名対応） | 高 |
| コア | positions | 局面（SFEN） | 高 |
| 駒塾 | lessons | レッスン（駒の動かし方等） | 高 |
| 駒塾 | lesson_steps | レッスンのステップ | 高 |
| 詰将棋 | tsumeshogis | 詰将棋問題 | 中 |
| 詰将棋 | tsumeshogi_solutions | 解答 | 中 |
| 定跡 | josekis | 定跡 | 低（後回し） |
| 定跡 | joseki_moves | 手順 | 低 |
| 定跡 | tags | タグ | 低 |
| 定跡 | joseki_tags | 定跡-タグ関連 | 低 |
| 定跡 | formations | 戦型 | 低 |
| ゲーミフィケーション | hearts | ハート（残機） | 高 |
| ゲーミフィケーション | streaks | 連続記録 | 高 |
| ゲーミフィケーション | learning_records | 学習記録 | 高 |

※ Prismaスキーマの詳細は実装時に作成

---

## 7. 実装フェーズ

### 開発方針
```
機能単位で「モック画面 → API → 連携」を繰り返す

理由:
- 画面を先に作ることで仕様が明確になる
- 不要なAPIを作らずに済む
- 機能単位で完結させることで動くものが早く確認できる
```

### MVP定義
**ホーム画面 + 駒塾 + 詰将棋**（ゲーミフィケーション含む）

---

### ⚠️ 重要：共通化ルール（manabi-shogiの教訓）

**原則:**
- 2画面以上で使う → 共通化を検討
- ビジネスルールに関わる → 必ず共通化
- 画面ごとに別実装を絶対に作らない

```
packages/app/src/
│
├── shogi/                      # 🎯 将棋コア
│   ├── components/
│   │   └── ShogiBoard.tsx      # 将棋盤（1つだけ！）
│   ├── logic/
│   │   ├── rules.ts            # 将棋ルール（合法手判定等）
│   │   ├── sfen.ts             # SFEN変換
│   │   └── cpu.ts              # CPUロジック（将来）
│   └── assets/
│       └── pieces/             # 駒画像
│
├── core/                       # 🎯 アプリコア
│   ├── gamification/
│   │   ├── hearts.ts           # ハート消費・回復ロジック
│   │   ├── streak.ts           # 連続学習日数計算
│   │   └── useHeartGuard.ts    # ハートなし時の制御
│   ├── learning/
│   │   ├── progress.ts         # 進捗管理
│   │   └── records.ts          # 学習記録
│   └── ui/
│       ├── LoadingState.tsx    # 共通ローディング
│       └── ErrorBoundary.tsx   # エラーハンドリング
│
└── screens/                    # 画面（共通モジュールを使う側）
```

**今後も増える可能性があるため、新機能追加時は:**
1. まず既存の共通モジュールで対応できないか確認
2. 新規作成する場合は shogi/ または core/ に配置
3. 画面固有のロジックは最小限に

---

### Phase 0: ドキュメント（完了）
- [x] .cursorrules 作成
- [x] mise.toml 作成
- [x] CLAUDE.md 作成
- [x] docs/ROADMAP.md 作成
- [x] README.md 作成

### Phase 1: API基盤（完了）
- [x] モノレポ初期化（pnpm workspaces）
- [x] 共通設定（biome.json, tsconfig）
- [x] PostgreSQL セットアップ（Postgres.app）
- [x] Prismaセットアップ・初期マイグレーション
- [x] Fastifyアプリ基本構成
- [x] エラーハンドリング基盤（AppError）
- [x] 構造化ログ設定（Pino）
- [x] ヘルスチェックエンドポイント
- [x] レート制限・CORS設定

### Phase 2: アプリ基盤 + ホーム画面（完了）
- [x] Expo (Managed) プロジェクト初期化
- [x] Expo Router セットアップ
- [x] ナビゲーション構造（Tab / Stack）
- [x] テーマ・カラー定義
- [x] 駒猫キャラクター表示
- [x] ホーム画面（モックデータ）
  - ハート表示（ゲージ形式）
  - ストリーク表示（週カレンダー + 連続日接続線）
  - ヘッダーロゴ
- [x] 📱 Expo Go で動作確認

### Phase 3: 将棋盤共通コンポーネント（完了）

**目標**: 詰将棋・駒塾で共通利用する将棋盤コンポーネントを作成

#### ディレクトリ構造
```
packages/app/
├── components/
│   └── shogi/
│       ├── ShogiBoard.tsx      # 盤面 + ラベル + 視点対応
│       ├── Piece.tsx           # 駒表示
│       └── PieceStand.tsx      # 駒台
│
├── lib/
│   └── shogi/
│       ├── types.ts            # 型 + 定数
│       ├── sfen.ts             # SFEN解析
│       ├── perspective.ts      # 視点変換（テスト容易）
│       └── pieceImages.ts      # 駒画像マッピング
│
├── mocks/
│   └── tsumeshogiData.ts       # 詰将棋モックデータ
│
└── assets/images/pieces/       # 駒画像14枚
```

#### 視点変換（perspective.ts）の役割
manabi-shogiで問題になった先手/後手視点の切り替えを集約：
- `transformBoardForPerspective()` - 盤面の180度回転
- `getFileLabels()` / `getRankLabels()` - 座標ラベル生成
- `getPieceStandOrder()` - 駒台表示順序

**原則**: データは常にSFEN標準（先手視点）、変換は表示時のみ

#### 完了タスク
- [x] 駒画像アセット（14枚）
- [x] lib/shogi/types.ts（型定義）
- [x] lib/shogi/sfen.ts（SFEN解析）
- [x] lib/shogi/perspective.ts（視点変換）
- [x] lib/shogi/pieceImages.ts（画像マッピング）
- [x] components/shogi/Piece.tsx
- [x] components/shogi/ShogiBoard.tsx
- [x] components/shogi/PieceStand.tsx
- [x] mocks/tsumeshogiData.ts
- [x] 詰将棋画面に統合
- [x] 駒塾画面に統合
- [x] 📱 Expo Go でフィードバック取得

#### 将来追加（今は作らない）
- lib/shogi/engine.ts（エンジン連携）

#### 実装済み（Phase 4で追加）
- lib/shogi/moveGenerator.ts（合法手生成）
- lib/shogi/rules.ts（王手・詰み判定）
- lib/shogi/ai.ts（AI応手）
- lib/shogi/pieceValue.ts（駒価値）

### Phase 4: 詰将棋画面（完了）

**目標**: 詰将棋機能のモック画面を完成させる

詳細設計: `docs/designs/tsumeshogi-logic.md`

#### 完了タスク
- [x] 詰将棋一覧画面（手数タブ、ステータスフィルタ）
- [x] 詰将棋プレイ画面
- [x] 駒の移動ロジック（moveGenerator.ts）
- [x] 王手・詰み判定ロジック（rules.ts）
- [x] ゲームフック（useTsumeshogiGame.ts）
- [x] 成りダイアログ
- [x] ヒント機能
- [x] 解答再生機能
- [x] AI応手ロジック（ai.ts）
- [x] コード品質改善（デッドコード削除、早期リターン最適化）

### Phase 5: 駒塾画面（完了）

**目標**: Duolingo風の将棋学習システムを実装

詳細設計: `docs/designs/lesson.md`

#### 画面構成
- コース一覧（`/lesson` タブ）
- セクション一覧（`/lesson/[courseId]`）- タイムライン風UI
- レッスン画面（`/lesson/[courseId]/[lessonId]`）- 盤面操作
- 結果画面（正答数、復習機能）

#### 実装済み
- [x] コース一覧・セクション一覧画面
- [x] レッスン画面（問題進行、正解判定、ヒント、解答再生）
- [x] 結果画面（正答率、完了時間、次のレッスン）
- [x] useLessonGameフック（ゲームロジック分離）
- [x] モックデータ・型定義

### Phase 6: ストリーク更新画面（完了）

**目標**: 連続学習のゲーミフィケーション

詳細設計: `docs/designs/streak.md`

- [x] AsyncStorage + ストリーク保存（streakStorage.ts）
- [x] recordLearningCompletion 共通関数
- [x] ストリーク更新画面（`/streak-update`）
- [x] レッスン結果画面への統合
- [x] 詰将棋画面への統合
- [x] ホーム画面のストリーク表示更新
- [x] WeeklyStreakProgressコンポーネント
- [x] アニメーション演出

### Phase 7: 認証機能 - アプリUI（完了）

**目標**: アプリ起動時のウェルカム画面とログイン/新規登録のモック実装

詳細設計: `docs/designs/auth.md`

- [x] 認証状態管理（AsyncStorage + AuthContext）
- [x] ウェルカム画面（splash.png背景 + ボタン）
- [x] ログイン画面（モック認証 + バリデーション）
- [x] 新規登録画面（モック登録 + バリデーション）
- [x] ルートレイアウト修正（Redirectパターンによる認証フロー）
- [x] 入力バリデーション（validation.ts）
- [x] 共通スタイル（authFormStyles.ts）

### Phase 8: 認証機能 - API（完了）

**目標**: バックエンドの認証APIを実装

詳細設計: `docs/designs/auth.md`

- [x] Userモデルに認証フィールド追加（email, username, passwordHash）
- [x] 認証ユーティリティ（JWT生成・検証、パスワードハッシュ）
- [x] 認証スキーマ（Zodバリデーション）
- [x] 認証サービス（register, login, logout, getCurrentUser, deleteAccount）
- [x] 認証リポジトリ（Prismaによるデータアクセス）
- [x] 認証ミドルウェア（JWT + DBセッション二重検証）
- [x] preHandlerフックによるデフォルト認証（PUBLIC_ROUTES例外パターン）
- [x] 保護エンドポイント（/logout, /me, DELETE /me）
- [x] レースコンディション対策（Prisma P2002エラーハンドリング）
- [x] Fastify型拡張（fastify.d.ts）
- [x] ユニットテスト（40件）

**実装済みエンドポイント:**
| メソッド | パス | 説明 | 認証 |
|---------|------|------|------|
| POST | /api/auth/register | 新規登録 | 不要 |
| POST | /api/auth/login | ログイン | 不要 |
| POST | /api/auth/logout | ログアウト | 必須 |
| GET | /api/auth/me | ユーザー情報取得 | 必須 |
| DELETE | /api/auth/me | アカウント削除 | 必須 |

**ファイル構成:**
```
packages/api/src/
├── modules/auth/
│   ├── auth.router.ts        # エンドポイント + preHandlerフック
│   ├── auth.router.test.ts   # ルーターテスト
│   ├── auth.service.ts       # ビジネスロジック
│   ├── auth.service.test.ts  # サービステスト
│   ├── auth.repository.ts    # DBアクセス
│   └── auth.schema.ts        # Zodスキーマ
├── shared/
│   ├── middleware/
│   │   ├── auth.middleware.ts      # 認証ミドルウェア
│   │   └── auth.middleware.test.ts
│   └── utils/
│       ├── jwt.ts            # JWT生成・検証
│       ├── jwt.test.ts
│       ├── password.ts       # bcrypt
│       └── password.test.ts
└── types/
    └── fastify.d.ts          # FastifyRequest型拡張
```

**未実装（将来）:**
- [ ] 匿名ユーザー作成（POST /api/auth/session/anonymous）
- [ ] トークンリフレッシュ

### Phase 9: 認証機能 - アプリ-API連携（完了）

**目標**: アプリのモック認証を実際のAPIに接続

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

### Phase 10: 本番デプロイ（Railway）（完了）

> 2026-12-28: Railway が止まったため、本番は Fly.io（東京）に移す。Phase 18 と `docs/designs/deployment-fly.md` を参照。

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

### Phase 11: ハートAPI（完了）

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

### Phase 11.5: ハート機能 - アプリ-API連携（完了）

**目標**: ホーム画面のハート表示をAPIに接続し、クライアント側で回復計算を行う

詳細設計: `docs/designs/hearts.md`

- [x] lib/api/hearts.ts 作成（getHearts, consumeHearts）
- [x] lib/hearts/heartsUtils.ts 作成（回復計算）
- [x] lib/hearts/useHearts.ts 作成（状態管理フック + 1分カウントダウン）
- [x] lib/hearts/useHeartsGate.ts 作成（開始時チェック + 完了時消費）
- [x] ホーム画面のハート表示をAPI連携
- [x] 詰将棋にハート消費機能を統合
- [x] レッスンにハート消費機能を統合
- [x] バックグラウンド復帰時の即座再計算（AppState監視）
- [x] 画面フォーカス時のAPIコール最適化（グローバルキャッシュ）

### Phase 12: 詰将棋API（完了）

**目標**: 詰将棋問題データのAPI（GET）を実装し、アプリと連携

詳細設計: `docs/designs/tsumeshogi-api.md`

- [x] Prismaスキーマにtsumeshogisテーブル追加
- [x] マイグレーション実行
- [x] シードデータ作成・投入（13問）
- [x] tsumeshogi.repository.ts / service.ts / router.ts
- [x] アプリ側API連携
- [x] API呼び出し最適化（paramsでキャッシュデータ渡し）

### Phase 13: 学習API連携（完了）

**目標**: 詰将棋の学習記録をサーバーAPIに統合

詳細設計: `docs/designs/learning-record.md`

**設計変更**:
- Streakテーブル廃止 → LearningRecordから導出
- 週間カレンダー対応（completedDates配列）
- 苦手分析対応（間違えた記録も保存）

**実装内容:**
- [x] Prismaスキーマ（LearningRecord + TsumeshogiRecord）
- [x] learning-record.repository.ts（DBアクセス）
- [x] learning.service.ts 書き換え（TDD）
- [x] POST /api/tsumeshogi/record エンドポイント追加
- [x] learning.router.ts 新規（GET /api/learning/streak）
- [x] Streakテーブル・モジュール削除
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

**設計ポイント:**
- LearningRecord: 全学習を記録（正解・不正解問わず）
- TsumeshogiRecord: 詰将棋固有の詳細
- ストリークは毎回LearningRecordから計算
- サーバー側でハート消費量を決定（セキュリティ向上）

### Phase 14: 駒塾API連携（完了）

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

### Phase 15: 管理画面レッスン管理（完了）

**目標**: レッスンのコンテンツ管理画面を実装

詳細設計:
- `docs/designs/admin-panel.md` - 管理画面全体設計
- `docs/designs/lesson-admin-ui.md` - レッスン管理UI設計

**技術スタック:** React + Vite + React Router + TailwindCSS

**実装内容:**
- [x] User.role追加
- [x] 管理画面プロジェクト初期化
- [x] レッスン管理UIモック（将棋盤GUI + 問題編集）
- [x] 管理者認証ミドルウェア
- [x] レッスンDBスキーマ（Course, Section, Lesson, LessonProblem）
- [x] レッスン管理API（CRUD + 並び替え）
- [x] レッスン管理UI（API連携）
- [x] コードレビュー指摘対応（MUST/SHOULD項目）
- [x] moveTreeUtils.tsテスト追加（27件）

**実装済みエンドポイント（管理者用）:**
```
GET/POST/PUT/DELETE /api/admin/lesson/courses
GET/POST/PUT/DELETE /api/admin/lesson/sections
GET/POST/PUT/DELETE /api/admin/lesson/lessons
GET/POST/PUT/DELETE /api/admin/lesson/problems
PUT /api/admin/lesson/*/reorder（各種並び替え）
```

**ファイル構成:**
```
packages/api/src/modules/admin/lesson/
├── lesson.router.ts
├── lesson.service.ts
├── lesson.service.test.ts（38件）
├── lesson.repository.ts
└── lesson.schema.ts

packages/admin/src/
├── api/lesson.ts
├── pages/lesson/
│   ├── LessonList.tsx
│   └── ProblemEdit.tsx
├── components/lesson/
└── lib/lesson/
    ├── moveTreeUtils.ts
    └── moveTreeUtils.test.ts（27件）
```

### Phase 15.5: アプリ側レッスンAPI連携（完了）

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

### Phase 16: 機能改善・UX向上（完了）

**目標**: レッスン機能の品質向上と管理画面の効率化

**実装内容:**
- [x] レッスン進捗ロック機能
  - 前のレッスン完了が次のレッスン開放の条件
  - セクションをまたいでも正しく進捗を追跡
  - completedLessonIds をコース詳細APIに追加
- [x] レッスン解説機能
  - 問題に explanation フィールド追加
  - 正解後に駒猫が解説を表示
  - ExplanationOverlay コンポーネント
- [x] 管理画面効率化
  - 平手初期配置ワンクリックボタン
  - クリックで駒移動（初期配置モード）
  - 「手順設定」→「解答設定」ラベル変更

### Phase 17: 管理画面バックアップ機能（完了）

**目標**: 管理画面にデータのインポート/エクスポート機能を実装

詳細設計: `docs/designs/admin-backup.md`

**用途:**
- 環境間データ移行（ローカル→本番）
- 災害復旧（バックアップ・リストア）

**実装内容:**
- [x] 詰将棋エクスポート/インポート（バックエンド）
- [x] 詰将棋バックアップUI（フロントエンド）
- [x] レッスンエクスポート/インポート（バックエンド）
- [x] レッスンバックアップUI（フロントエンド）
- [x] セキュリティ・品質改善（コードレビュー対応）
- [x] 詰将棋インポートの重複判定修正

**関連コミット:** `72f6da5`（API）、`4387f4f`（UI）、`53ca4dc`（セキュリティ・品質改善）→ `4535499` で main にマージ。その後 `97e1c86`（重複判定修正）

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

---

### ロードマップ外で実装済みの機能

フェーズ計画に載せずに実装・マージ済みの機能。

**詰将棋の改善**
- [x] カーソル型ページネーション（`problemNumber` 列を追加し、offset 方式から `afterNumber` 方式へ変更。`521b27d`）
- [x] ステータスフィルタ（solved / in_progress / unsolved をサーバー側で絞り込み。`statusFilter` パラメータ）
- [x] 後手番の詰将棋対応（SFEN の手番から視点を決定し、玉方を動的に決定。`b2c87f7`）
- [x] 詰将棋インポートスクリプト（`packages/api/scripts/import-tsumeshogi.ts`、`pnpm import:tsumeshogi --count N [--replace]`。3・5・7手詰めに対応。`df6c97d`）

**レッスンの改善**
- [x] 復習モード（間違えた問題だけを解き直す。復習時は API 記録をスキップ。`6ac7e40`、`4be8c25`）

**強制アップデート**（`e3f1c2b`、`8c28a3f`）
- [x] サーバーが全 API レスポンスに `X-Min-App-Version` ヘッダを付与（環境変数 `MIN_APP_VERSION`、既定値 `0.0.0` で無効）
- [x] アプリがヘッダを見て、バージョン不足時に `ForceUpdateModal` を表示
- [x] バージョン比較ロジックを `@komaneko/shared` に追加（テスト付き）
- [x] ストア URL が仮の値（App Store の ID が未定）→ `feature/force-update` で DB と管理画面「アプリの版」に置きかえ（ヘッダと `MIN_APP_VERSION` はやめた。`docs/designs/force-update.md`）。リリースのときに管理画面でストアの URL を入れる

**駒猫の動的セリフシステム**（`ae6a5e1`、`c9988c7`、`fa71865`）
- [x] `packages/app/lib/dialogue/`: 時間帯・ストリーク・状況に応じてセリフを選ぶ（条件マッチング＋レアリティ重み付け、重複回避）
- [x] ホーム画面（挨拶、復帰ユーザー向け）、詰将棋画面（開始・正解・不正解）、レッスン画面（相手の番）に組み込み
- [x] テスト追加

---

### Phase 18: リリース範囲（合意済み 2026-12-25）

オーナーと合意した初回リリースの範囲。「リリース前に必要」「リリース後」「やらない（当面）」の3つに分ける。

#### リリース前に必要

**駒塾の最小コース**
- 駒塾のコンテンツ全体の計画書: [docs/content-plan/](content-plan/content-plan.md)（他の学習コンテンツとの量の比較: [content-volume-research.md](content-plan/content-volume-research.md)）
- [x] 入門 7章・35ユニット（193レッスン・盤の問題 675問。第7章「戦法」も main に入った）。中身は docs/content-plan/content-plan.md
- [ ] 入門 第1〜7章を少し難しく、数も多くする（盤の問題 675問 → 約1,200問。第2章は `feature/lesson-volume-ch2` で作業中）。計画は `docs/plans/lesson-volume-up.md`（同じブランチ）
- [x] レッスン自動生成スクリプト（`packages/admin/scripts/lesson-autogen/`）
  - 型（テンプレート）から盤面を組み立てる
  - 正解は合法手の生成で計算する
  - `lessonFullExport` 形式の JSON を出力し、管理画面のバックアップ機能から取り込む
  - 1手詰めは、3手詰めの問題から2手進めて作る
- [ ] 取り込み時の `moveTree`・`sfen` の検証を強化する

**入門向けのAI対局**（`feature/ai-game`。ホームの「駒猫と対局」→ 強さ・先後の選択 → 対局）
- [x] 端末内で動かす（サーバー不要。API 変更なし、ハート消費なし）
- [x] 合法手生成＋簡単な評価関数＋重み付きの乱択（`packages/app/lib/cpu/`）
  - 評価: 駒得（持ち駒は1割増し）、前進、玉の周りの金銀・近くの敵駒・玉の位置
  - 考える時間は1手 800ms まで。数ミリ秒ごとに UI に処理を返す（シミュレータで最長 80ms 程度）
- [x] 強さは4段階（はじめて: 乱択＋タダの駒は取る / やさしい・ふつう: 1手読み＋動かした駒の安全確認、気まぐれさが違う / つよめ: 2手読み）
- [x] 対局画面: 手番表示、持ち駒、成り選択、王手の表示、投了、詰み、千日手（同一局面4回で引き分け、連続王手は王手側の負け）、待った、終局後の「もう一度」「やめる」（`packages/app/lib/shogi/game.ts`）
- [x] 対局中の駒猫のセリフを場面ごとに（`feature/komaneko-lines`。`packages/app/lib/dialogue/gameLines.ts`）: 対局開始・駒を取った／取られた（飛車・角は特別）・成った・王手をかけた／かけられた・優勢／劣勢（評価値で）・長考・終局（勝ち・負け・投了・千日手）・待った。各場面3〜5種から選び、同じ場面で前と同じセリフは避ける。はじめて・やさしいは教えるように、ほんきは少し得意げに

**レッスン**
- [ ] レッスン結果画面に「次のレッスンへ」ボタン
- [x] 飛び級（`feature/lesson-skip`）: 章のはじめの飛び級テスト（盤の問題10問、9問で合格、ハート5つ、1日1回）に合格すると、その章までのレッスンが「飛び級」で開く。対象の章は管理画面で切り替える。詳細 `docs/designs/lesson-skip.md`

**毎日出題**
- [x] 毎日出題（ホームに1日1問）。今日の1問（`feature/daily-problem`）。詳細 `docs/designs/daily-problem.md`

**規約まわり**
- [x] プライバシーポリシー・利用規約・アカウントの削除のページ（`site/`、GitHub Pages `https://maikiprivate.github.io/komaneko/`）
- [x] 設定画面・ログイン前の画面からのリンク（`packages/app/lib/legal/links.ts`）
- [x] ご意見・最後に使った日時・エラー収集（Sentry）を書き足す（`feature/release-prep`）

**ストア提出の準備**
- [x] Expo SDK を 58 に上げる（2026-12-26 追加）
  - SDK 54 → 55 → 56 → 57 → 58 と1世代ずつ更新（React Native 0.88、React 19.3）
  - iPhone の Expo Go（SDK 58 のみ対応）で動作確認できるようにするため
- [x] `eas.json` の作成（`feature/release-prep`。development・local-api・preview・production）
- [x] `buildNumber` / `versionCode` の設定（1。以後は EAS が管理する。`appVersionSource: remote`）
- [x] `supportsTablet` の見直し（false。iPhone だけ。オーナーの決定 2026-12-31）
- [x] Bundle ID の確認（`com.komaneko.app`。オーナーの決定 2026-12-31）
- [x] `ITSAppUsesNonExemptEncryption: false`、アイコンの透明を抜く、version 1.0.0
- [ ] 開発者アカウント（Apple・Google）、ストアの掲載物。計画は `docs/plans/release-readiness.md`
- [ ] 強制アップデートのストア URL の差し替え（`ForceUpdateModal.tsx` の App Store URL が仮の値）

**本番環境の Fly.io（東京）への移行**（決定 2026-12-28。Railway が止まっているため）
- 手順書: `docs/designs/deployment-fly.md`
- API は Fly Machines（`nrt`、shared-cpu-1x・512MB、常時1台）、DB は Fly Managed Postgres の Developer プラン（`nrt`）。今の本番データは捨てて作り直す
- [x] 設定とドキュメントの準備（`feature/fly-deploy`: `fly.toml`、ルートの `.dockerignore`、Dockerfile の修正、`.github/workflows/fly-deploy.yml`、アプリの本番 URL を `https://komaneko-api.fly.dev` に）
- [x] オーナー: Fly.io のアカウント作成、flyctl の導入、ログイン
- [x] アプリと DB の作成、secret の設定、初回デプロイ（2026-12-28。`komaneko-api`、`https://komaneko-api.fly.dev`、MPG `komaneko-db`。`/api/health` が 200、約 45ms）
- [x] GitHub の `FLY_API_TOKEN` を設定して自動デプロイを有効にする（main への push で「Fly Deploy」が動いている）
- [ ] 本番 DB の中身を作り直す（管理者、レッスン、詰将棋）
- [x] 管理画面のバックアップファイルの保存先（Tigris。`BACKUP_STORAGE=s3`。DB は MPG が毎日まるごとバックアップ）
- [x] `backups/` を `.gitignore` に追加
- [x] レート制限がプロキシの IP で数えられていないかの確認（`Fly-Client-IP` で数える。`shared/utils/clientIp.ts`）
- [x] ログイン・登録の回数制限（ログイン1分10回・登録1分5回。`feature/release-prep`）
- [ ] 死活監視の通知、エラー収集の DSN（コードは `feature/release-prep`。Sentry のアカウントはオーナー）

**詰将棋**
- [ ] 問題数を増やす（既存のインポートスクリプトで）

**ログインなしで始める**（2026-12-31 にリリース後から前に移した。Apple の審査ガイドライン 5.1.1(v)）
- [x] ゲストのアカウント（端末だけの仮のアカウント）。あとで登録すると同じアカウントのまま本物になる（`feature/guest-account`、`docs/designs/guest-account.md`）

**レッスンのハート消費**（決定済み）
- [ ] 1レッスンで使うハートの数を、管理画面でレッスンごとに決められるようにする（Lesson に数の項目を足す。API・アプリ・管理画面・バックアップの取り込み形式にも対応させる）。いまはふつうのレッスンが1つ、おさらい（`kind = review`）が0

#### リリース後

- [ ] パスワードリセット
- [ ] 詰将棋の解答表示
- [ ] 駒塾の初級・中級のユニット（計画書を参照）、クイズ型の問題、後手番のレッスン
- [ ] 管理画面: 詰将棋管理、統計、プレビュー
- [ ] 9手・11手の詰将棋
- [ ] セクション・レッスンごとの公開状態

#### やらない（当面）

- 定跡
- 強いエンジン（やねうら王など）を使った対局
- LLM による解説
- BFF の views（画面用 API）
- Redis、プッシュ通知、ソーシャル機能（Sentry は入れることにした。2026-12-31）
- ソーシャルログイン、トークンリフレッシュ

---

## 8. 将来の拡張

### YaneuraOu統合（当面やらない）

Phase 18 の合意により、強いエンジンを使った対局は当面やらない。入門向けAI対局は端末内の簡易ロジックで実装する。

```typescript
// packages/api/src/engine/client.ts
interface EngineClient {
  evaluate(sfen: string, depth?: number): Promise<Evaluation>
  solveTsumeshogi(sfen: string): Promise<Solution[]>
  getBestMove(sfen: string): Promise<string>
}
```

### 定跡モジュール（当面やらない）

- 戦型別の定跡学習
- 手順管理（joseki_moves）
- タグ・戦型設定

### 削除する機能（manabi-shogiから移植しない）

- AI生成キャッシュ
- 複雑な学習ログ
- 棋譜記法学習

---

## 9. 参照すべきファイル（実装時）

1. `/Users/maikishinbo/Projects/manabi_shogi_web/manabi-shogi-backend/prisma/schema.prisma` - 既存スキーマ
2. `/Users/maikishinbo/Projects/manabi_shogi_web/manabi-shogi-backend/src/domain/entities/` - ドメインモデル
3. `/Users/maikishinbo/Projects/manabi_shogi_web/manabi-shogi-backend/src/utils/SfenProcessor.ts` - SFEN処理
