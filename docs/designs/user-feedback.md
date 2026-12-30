# ご意見（ユーザーからのフィードバック）

アプリの中のフォームから意見を集め、API（`feedbacks` テーブル）に保存して、管理画面の「ご意見」で読む。外のサービスは使わない。

## 入口（アプリ）

| 種類 `kind` | 入口 | 必須 | 任意 |
|---|---|---|---|
| `general`（設定画面から） | 設定 →「このアプリについて」→「ご意見・ご要望を送る」 | 本文 | — |
| `lesson`（レッスンのあと） | レッスンの終わりの画面の「このレッスン、どうだったにゃ？」 | 評価 `rating`（`good` よかった / `confusing` わかりにくかった） | ひとこと |

- フォームは `components/feedback/FeedbackFormModal.tsx`（下からのシート）。上に駒猫のセリフ、自由に書ける欄、文字数。送ると駒猫のお礼に切りかわる。送れなかったら書いた文は残し、駒猫の言葉で理由を出す（送りすぎ・ネットなしなど）
- レッスンの終わりのカードは `components/feedback/LessonFeedbackCard.tsx`
  - 評価はワンタップで送る（押したらすぐ `POST`）。もう一方を押すと付け直す（`PATCH`）
  - 送ったあとに「ひとことも書く」が出る。ひとことは同じご意見に書き足す（`PATCH`）。一覧で1回のレッスンが1行になるように、別のご意見にはしない
  - 送らなくても下の「終了する」などでそのまま進める
- 言葉は `lib/feedback/feedback.ts` にまとめた

## API

| メソッド | パス | 説明 | 認証 |
|---|---|---|---|
| POST | /api/feedback | ご意見を送る | 必須 |
| PATCH | /api/feedback/:id | 送ったご意見に書き足す（評価の付け直し・ひとこと） | 必須（本人だけ） |
| GET | /api/admin/feedback | 一覧（新しい順。`kind`・`rating`・`lessonId`・`limit`（既定50、最大100）・`offset`） | 管理者 |
| GET | /api/admin/feedback/lessons | ご意見のあったレッスン（絞り込みの選択肢。件数と「コース / セクション」つき） | 管理者 |

- 本文の上限は 1000 文字（`FEEDBACK_MESSAGE_MAX_LENGTH`、`@komaneko/shared`）。前後の空白を落としてから数え、絵文字も1文字と数える
- 送りすぎを防ぐ
  - 1人が1時間に 20 件まで（`FEEDBACK_HOURLY_LIMIT`、DB で数える）
  - 接続元ごとに 1 分 10 回まで（`@fastify/rate-limit` のルートごとの設定）
  - どちらも `FEEDBACK_RATE_LIMITED`（429）
- 書き足しは送ってから1時間まで（`FEEDBACK_EDIT_EXPIRED`）。ほかの人のご意見は `FEEDBACK_NOT_FOUND`
- `lesson` は送るときにレッスンがあるかを確かめ、そのときのレッスン名を `lesson_title` に保存する。レッスンは取り込み直されることがあるので `lesson_id` は外部キーにしない
- 端末の情報（`appVersion`・`platform`）も保存する。どの版での話かがわかるように
- 退会するとご意見も消える（`user_id` は `ON DELETE CASCADE`）
- 今ある API の形は変えていない（新しいエンドポイントだけ）

## 管理画面

- サイドバーの「ご意見」（`/feedback`、`pages/Feedback.tsx`）
- 日時（日本時間）・種類・評価・レッスン名・本文・ユーザー（とアプリの版）を新しい順に出す。50件ずつ「もっと見る」
- 種類・評価・レッスンで絞り込める。絞り込みは URL のクエリに残る。一覧のレッスン名を押してもそのレッスンで絞り込める
