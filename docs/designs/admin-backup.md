# 管理画面バックアップ機能 設計書

## 概要

管理画面にデータベースのインポート/エクスポート機能を追加する。

### 用途
1. **環境間データ移行**: ローカルで作成したレッスン・詰将棋データを本番DBにインポート
2. **災害復旧**: バックアップ・リストア機能

### 対象データ
| 対象 | テーブル |
|------|---------|
| **エクスポート対象** | Tsumeshogi, Course, Section, Lesson, LessonProblem |
| **対象外** | User, Session, Hearts, LearningRecord, 各種Record |

### バックアップファイル保存先
- **保存場所**: 既定はサーバーのファイルシステム（`packages/api/backups/`。`BACKUP_DIR` で変えられる）
- 保存先は `backup.storage.ts` の `BackupStorageDriver` で差し替えられる（`BACKUP_STORAGE`: `local`（既定）か `s3`）
- **本番（Fly.io）は Tigris（`BACKUP_STORAGE=s3`）。** バケットの `backups/` の下に置く（`backup.storage.s3.ts`）。
  `fly storage create` が入れる `BUCKET_NAME`・`AWS_ACCESS_KEY_ID`・`AWS_SECRET_ACCESS_KEY`・`AWS_ENDPOINT_URL_S3`・`AWS_REGION` を使う。
  `BACKUP_STORAGE` がなければ、AWS_* があってもローカルに書く

---

## API設計

### エンドポイント一覧

| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/admin/backup/files` | バックアップファイル一覧取得 |
| DELETE | `/api/admin/backup/files/:filename` | バックアップファイル削除 |
| POST | `/api/admin/backup/tsumeshogi/export` | 詰将棋エクスポート（ファイル作成） |
| POST | `/api/admin/backup/tsumeshogi/import` | 詰将棋インポート |
| POST | `/api/admin/backup/lesson/export` | レッスンエクスポート（ファイル作成） |
| POST | `/api/admin/backup/lesson/import` | レッスンインポート |
| GET | `/api/admin/backup/files/:filename/download` | バックアップファイルダウンロード |

### エクスポート形式

```json
{
  "meta": {
    "version": "1.0",
    "exportedAt": "2026-01-10T10:00:00.000Z",
    "type": "tsumeshogi",
    "count": 30
  },
  "items": [
    {
      "sfen": "lns+R4l/...",
      "moveCount": 3,
      "problemNumber": 1,
      "status": "published"
    }
  ]
}
```

### ファイル命名規則
- 詰将棋: `tsumeshogi-YYYY-MM-DD-HHmmss.json`
- レッスン: `lesson-YYYY-MM-DD-HHmmss.json`

### インポートオプション

| オプション | 詰将棋 | レッスン | 説明 |
|-----------|--------|---------|------|
| `skip` | ✓ | ✓ | 重複をスキップ（デフォルト、安全） |
| `overwrite` | ✓ | ✓ | 重複を上書き |

**識別子:**
- 詰将棋: `sfen` (ユニーク)
- レッスン: `Course.order` (ユニーク)

### インポート方法
1. **サーバー上のファイルから**: `POST /…/import` に `{ "filename": "tsumeshogi-2026-01-10.json", "options": { "duplicateAction": "skip" } }`
2. **アップロードファイルから**: `POST /…/import/upload?duplicateAction=skip|overwrite` に、ファイルの中身を **JSON の本文（`application/json`）** で送る。
   管理画面はブラウザでファイルを読み、`JSON.stringify` して送っている（`packages/admin/src/api/backup.ts`）
   - multipart/form-data は受け付けない（415 `UNSUPPORTED_MEDIA_TYPE`）。送り手が管理画面だけで、
     multipart にすると `@fastify/multipart` を足し、ファイルを読んでから JSON として検証し直すことになるため
   - 本文の上限は 10 MiB（Fastify の既定 1 MiB から上げた。こえると 413 `PAYLOAD_TOO_LARGE`）
   - `duplicateAction` が skip・overwrite 以外なら 400（以前は黙って skip になっていた）

### 上書き（overwrite）の動き

- **詰将棋**: `sfen` または (`moveCount`, `problemNumber`) が同じものを、ID を変えずに更新する
- **レッスン**: `Course.order` が同じコースの中身を、**セクション・レッスンの ID を変えずに**入れ替える
  - 学習記録（`LessonRecord.lessonId`）とご意見（`Feedback.lessonId`）はレッスンの ID を外部キーなしで持つ。
    以前の「コースを消して作り直す」では ID が変わり、利用者の「完了したレッスン」とロックの状態が消えていた
  - セクション・レッスンの対応づけ（`backup.merge.ts`）: ① タイトルが同じもの（両方でそのタイトルが1つだけのとき）
    → ② 残りで順番が同じもの → ③ どちらにもなければ新しく作る。DB 側で余ったものは消す
  - 問題（LessonProblem）はレッスンごとに消して作り直す（問題の ID は学習記録の明細 `LessonProblemAttempt.problemId` にしか残らない）
  - 全体を1つのトランザクションで行う（上限60秒）

---

## 本番の保存先（案）

2026-12 時点の作り:

| 項目 | 内容 |
|------|------|
| 書く場所 | `packages/api/backups/`（コンテナでは `/app/packages/api/backups`）。`backup.storage.ts` |
| 書くもの | エクスポートした JSON（整形あり）。`tsumeshogi-YYYYMMDD-HHmmss.json`・`lesson-YYYYMMDD-HHmmss.json` |
| 使う画面 | 管理画面の「バックアップ」: エクスポート → 一覧 → ダウンロード・削除・サーバー上のファイルから取り込み |
| 大きさ | レッスン4章（約1100ステップ）で約 1.0 MB、詰将棋330問で数十 KB。1回のエクスポートで多くても数 MB |
| 困ること | Fly ではデプロイ・マシンの作り直しのたびに消える。エクスポートしたらすぐダウンロードすれば実害はない |

| | A. Fly Volume | B. DB に保存 | C. Tigris（S3 互換） |
|--|--|--|--|
| 費用 | 1 GB で月 $0.15（スナップショットは別） | 0（MPG の容量の中） | 月 5 GB まで無料、そのあと $0.02/GB・月。転送料なし |
| コードの手間 | なし（`BACKUP_DIR` を向けるだけ） | 中（テーブルと migration、ドライバー） | 中（`@aws-sdk/client-s3` を足してドライバー） |
| 本番で要る作業 | `fly volumes create`、`fly.toml` に `[mounts]`、`BACKUP_DIR` | migration（`release_command` で流れる） | `fly storage create`（secrets が自動で入る）、`BACKUP_STORAGE` |
| 災害復旧になるか | △ マシンのある1台のホストに結びつく。ボリュームのスナップショット頼み | × DB が壊れるとバックアップも一緒に消える | ○ DB ともマシンとも別の場所 |
| ほかの影響 | ボリュームがあるとマシンを2台にしづらい。デプロイは同じホストで入れ替え | DB が大きくなる（数 MB×回数。古いものは消す運用） | なし |

**おすすめ: C（Tigris）。→ 2026-12-30 オーナーが C に決定。** 費用はほぼ0で、DB とマシンのどちらが壊れても残るので「災害復旧」の目的に合う。
本番の作業も `fly storage create` 1回で、secrets（`AWS_ACCESS_KEY_ID` など）は Fly が入れる。
コードは `BackupStorageDriver` の S3 版を足すだけで、サービス・ルーター・管理画面は変えなくてよい。

急ぎでなければ、当面は「エクスポートしたらすぐダウンロードして手元に置く」でも困らない（MPG にも DB のバックアップがある）。
A は今日のコードのまま使えるが、ボリュームはマシン1台に結びつくので、のちにマシンを増やすときに外すことになる。

---

## ファイル構成

### バックエンド

```
packages/api/
├── backups/                      # バックアップファイル保存先（.gitignore）
│   ├── tsumeshogi-2026-01-10-120000.json
│   └── lesson-2026-01-10-120000.json
└── src/modules/admin/backup/
    ├── backup.router.ts          # エンドポイント
    ├── backup.service.ts         # ビジネスロジック
    ├── backup.service.test.ts    # テスト
    ├── backup.repository.ts      # DB操作
    ├── backup.schema.ts          # Zodスキーマ
    └── backup.storage.ts         # ファイルストレージ操作
```

### フロントエンド

```
packages/admin/src/
├── api/
│   └── backup.ts             # APIクライアント
└── pages/
    └── Backup.tsx            # バックアップ管理ページ
```

---

## 実装ステップ

### Step 1: 詰将棋エクスポート（バックエンド）
**対象ファイル:**
- `packages/api/src/modules/admin/backup/backup.schema.ts` (新規)
- `packages/api/src/modules/admin/backup/backup.storage.ts` (新規)
- `packages/api/src/modules/admin/backup/backup.repository.ts` (新規)
- `packages/api/src/modules/admin/backup/backup.service.ts` (新規)
- `packages/api/src/modules/admin/backup/backup.router.ts` (新規)
- `packages/api/src/app.ts` (ルーター登録)
- `packages/api/.gitignore` (backups/ 追加)

**実装内容:**
1. Zodスキーマ定義（エクスポート形式）
2. Storage: `saveFile()`, `listFiles()`, `deleteFile()`, `readFile()`
3. Repository: `findAllTsumeshogi()`
4. Service: `exportTsumeshogi()`
5. Router: `POST /tsumeshogi/export`, `GET /files`

### Step 2: 詰将棋インポート（バックエンド）
**対象ファイル:**
- `packages/api/src/modules/admin/backup/backup.schema.ts`
- `packages/api/src/modules/admin/backup/backup.repository.ts`
- `packages/api/src/modules/admin/backup/backup.service.ts`
- `packages/api/src/modules/admin/backup/backup.router.ts`

**実装内容:**
1. インポートスキーマ定義
2. Repository: `findTsumeshogiBySfen()`, `upsertTsumeshogi()`
3. Service: `importTsumeshogi(data, options)`
4. Router: `POST /tsumeshogi/import`

### Step 3: 詰将棋バックアップUI（フロントエンド）
**対象ファイル:**
- `packages/admin/src/api/backup.ts` (新規)
- `packages/admin/src/pages/Backup.tsx` (新規 or 既存プレースホルダー更新)
- `packages/admin/src/router.tsx`

**実装内容:**
1. APIクライアント関数
2. バックアップファイル一覧表示
3. エクスポートボタン → サーバーにファイル作成
4. インポート: ファイル選択（サーバー上 or アップロード）→ プレビュー → 実行
5. ファイルダウンロード・削除機能

### Step 4: レッスンエクスポート（バックエンド）
**対象ファイル:**
- `packages/api/src/modules/admin/backup/backup.schema.ts`
- `packages/api/src/modules/admin/backup/backup.repository.ts`
- `packages/api/src/modules/admin/backup/backup.service.ts`
- `packages/api/src/modules/admin/backup/backup.router.ts`

**実装内容:**
1. レッスン用スキーマ（階層構造: Course→Section→Lesson→Problem）
2. Repository: `findAllCoursesWithNested()`
3. Service: `exportLesson()`
4. Router: `POST /lesson/export`

### Step 5: レッスンインポート（バックエンド）
**対象ファイル:**
- `packages/api/src/modules/admin/backup/backup.repository.ts`
- `packages/api/src/modules/admin/backup/backup.service.ts`
- `packages/api/src/modules/admin/backup/backup.router.ts`

**実装内容:**
1. Repository: `createCourseWithNested()`, `deleteCourseById()`, `findCourseByOrder()`
2. Service: `importLesson(data, options)`
3. Router: `POST /lesson/import`
4. 重複処理: skip（スキップ）, overwrite（ID を変えずに中身を入れ替える。上の「上書きの動き」）

### Step 6: レッスンバックアップUI（フロントエンド）
**対象ファイル:**
- `packages/admin/src/api/backup.ts`
- `packages/admin/src/pages/Backup.tsx`

**実装内容:**
1. レッスンエクスポート/インポート機能
2. 階層構造のプレビュー表示
3. 重複時オプション選択UI

---

## UI設計

```
+----------------------------------------------------------+
| バックアップ管理                                          |
+----------------------------------------------------------+
|                                                           |
| [バックアップファイル]                                     |
| +-------------------------------------------------------+ |
| | ファイル名                    | 日時       | 操作     | |
| |-------------------------------|------------|----------| |
| | tsumeshogi-2026-01-10.json   | 01/10 12:00| [DL] [削]| |
| | lesson-2026-01-09.json       | 01/09 15:30| [DL] [削]| |
| +-------------------------------------------------------+ |
|                                                           |
| [詰将棋]                                                  |
| +-------------------------------------------------------+ |
| | エクスポート                    [エクスポート]         | |
| | 現在30問のデータをバックアップ                         | |
| +-------------------------------------------------------+ |
| | インポート                                            | |
| | ○ サーバー上のファイル: [選択 v]                      | |
| | ○ ファイルをアップロード: [ファイルを選択]            | |
| |                                                       | |
| | プレビュー:                                           | |
| | - 3手詰め: 10問                                       | |
| | - 5手詰め: 10問                                       | |
| |                                                       | |
| | 重複時: [スキップ v]  [インポート実行]                 | |
| +-------------------------------------------------------+ |
|                                                           |
| [レッスン]                                                |
| +-------------------------------------------------------+ |
| | (同様の構成)                                          | |
| +-------------------------------------------------------+ |
+----------------------------------------------------------+
```

---

## 参照ファイル

| ファイル | 参照目的 |
|---------|---------|
| `packages/api/src/modules/admin/lesson/lesson.router.ts` | 管理者APIパターン |
| `packages/api/src/modules/admin/lesson/lesson.repository.ts` | リポジトリパターン |
| `packages/api/prisma/seed.ts` | upsertパターン（SFEN重複判定） |
| `packages/admin/src/api/client.ts` | APIクライアント基盤 |
| `packages/admin/src/router.tsx` | ルーティング（/backup既存） |

---

## 注意事項

- 全エンドポイントで管理者認証必須
- Zodによる厳密な入力バリデーション
- インポート時はトランザクションで実行（部分失敗を防ぐ）
- `id`, `createdAt`, `updatedAt` はエクスポートから除外（新しく作るものはインポート時に生成。上書きでは既存の ID を残す）
- `backups/` ディレクトリは `.gitignore` に追加
- 保存先は `BackupStorageDriver` で差し替える（`BACKUP_STORAGE`・`BACKUP_DIR`。設定が間違っていれば起動時に止まる）
