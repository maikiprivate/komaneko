# 管理画面の安全装置（アーカイブ・削除の確認・本番の帯・取り込みの差分）

`docs/admin-gaps.md` の「おすすめの順番」1 と 3（`feature/admin-safety`）。
本番のデータを作り直す・取り込む前に、取り違えや消しすぎを防ぐ。

## 1. コースのアーカイブ

**決めたこと**: API に `archived` を足し、アプリでは下書き（`draft`）と同じに扱う。

- 前は管理画面・バックアップの形式は `archived` を持ち、管理者 API（`admin/lesson/lesson.schema.ts`）だけが `draft | published` で、アーカイブで保存すると 400 になっていた。
- 「アーカイブをやめる」案もあったが、下書き（作りかけ）と「もう使わない」を見分けたい・バックアップのファイルに `archived` が入りうるので、足すほうにした。
- 公開状態の一覧は `@komaneko/shared` の `COURSE_STATUSES`（`packages/shared/src/lesson/course.ts`）。管理者 API・バックアップの形式・管理画面がこれを使う。
- アプリに出すのは `published` だけ（`isCourseVisibleToUsers`）。アプリの一覧・レッスン詳細・飛び級（一覧・受験・飛び級で開く章）はもともと `status = 'published'` で絞っているので、アーカイブは出ない。飛び級の「対象にする」が入っていても受けられない。
- DB は文字列なので migration は要らない（Prisma のコメントだけ直した）。
- 管理画面: 一覧ではアーカイブを灰色の点線の枠・箱のしるしのバッジで出し、下書き（黄色）と見分ける。「アプリに出さない・飛び級の対象にしない」と添える。編集ダイアログに状態ごとの説明。
- エラーは `alert` に「入力が不正です」だけでなく、どの項目が悪いか（API の `details.errors`）を並べて出す（`lib/safety/apiError.ts`）。

## 2. 削除の確認（影響を出す）

読み取りだけの API:

| メソッド | パス | 説明 |
|---------|------|------|
| GET | /api/admin/lesson/courses/:id/impact | コースを消したときの影響 |
| GET | /api/admin/lesson/sections/:id/impact | セクションを消したときの影響 |
| GET | /api/admin/lesson/lessons/:id/impact | レッスンを消したときの影響 |

返すもの（`lesson.impact.ts` の `DeleteImpact`）: 一緒に消えるセクション・レッスン・問題の数、学習記録の数、消えるレッスンを1つ以上終えた人（`learnersStarted`）・すべて終えた人（`learnersCompleted`）、コースなら一緒に消える飛び級の問題・受験記録・飛び級で開いた章の数、関わるご意見の数、`hasUserImpact`。

- 学習記録（`lesson_records.lesson_id`）とご意見（`feedbacks.lesson_id`）は外部キーでないので消えずに行き先がなくなる。飛び級のデータは `onDelete: Cascade` で一緒に消える。
- 管理画面は「削除」でダイアログを開き、影響を出す。利用者に関わる影響があれば「下書きかアーカイブがおすすめ」を出し、コースならその場で変えられる。

## 3. 本番と手元の取り違え防止

- 画面の上にいつも接続先を出す（`components/common/ApiEnvBanner.tsx`。共通レイアウトには1行足しただけ）。
  - 本番（`komaneko-api.fly.dev`。前の Railway も）: 赤い帯「本番につないでいます」
  - 手元（localhost・127.0.0.1・192.168.* など）: 細い灰色の帯で URL
  - ほか: 黄色の帯
- 決め方は `lib/safety/apiEnv.ts`。`VITE_API_ENV=production|local|other` で決め打ちもできる（本番のドメインを変えたとき、または本番につながずに本番の見た目を確かめるとき）。
- 本番につないでいるときの戻せない操作（コース・セクション・レッスンの削除、バックアップファイルの削除、上書きの取り込み、飛び級の問題の入れ替え）は、確認のあとにもう一度「本番」と打ってもらう（`lib/safety/confirmDanger.ts`）。

## 4. 取り込みの差分（試しに取り込む）

- バックアップの取り込みに dry run を足した。書き込まず、結果と差分だけを返す。実際に取り込んだときも同じ差分を返す。
  - ファイルから: `POST /api/admin/backup/{lesson|tsumeshogi}/import` の本文に `dryRun: true`
  - アップロード: `POST /api/admin/backup/{lesson|tsumeshogi}/import/upload?duplicateAction=...&dryRun=true`（知らない値は 400）
  - 飛び級の問題: `POST /api/admin/skip-test/import?dryRun=true`
- レッスンの差分（`backup.diff.ts`）: コース・セクション・レッスンごとに「足す・変わる・消える」の名前と、変わらない数・スキップ。上書きで消えるレッスンには学習記録を持つ人の数、全体で何人か（`deletedLessonLearnerCount`）。「変わる」は、タイトル・順番・種類・問題の中身（キーの順によらない JSON でくらべる）のどれかがちがうとき。
- 詰将棋: 足す・変わる（変わる項目: 局面・手数・問題番号・公開状態）・変わらない・スキップ。詰将棋の取り込みでは消えない。
- 飛び級: 章ごとに、いま・あと・足す・消える・残る（局面でくらべる）と、受験中の数。
- 管理画面: 「試しに取り込む（書き込まない）」→ 差分を見る →「この内容で取り込む」。上書きなら確認（本番ならもう一度「本番」）。ファイル・重複時の動作を変えると差分は消え、もう一度試す。
