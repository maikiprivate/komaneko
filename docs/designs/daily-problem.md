# 今日の1問（毎日出題）

ホームの「◯日連続・今週」のカードの一番下の段に「今日の1問」を出す（解くと連続記録がのびることが分かるように、連続記録の表示にくっつけている）。日本時間（Asia/Tokyo）の0時に入れ替わり、その日は全員が同じ問題を解く。ハートは使わない。過去の問題の一覧は作らない。

## 問題の選び方（API）

- 問題の蓄え: 公開済みの詰将棋のうち、1手詰め・3手詰め（`DAILY_TSUMESHOGI_MOVE_COUNTS`）
- その日はじめて `GET /api/daily/today` が呼ばれたときに選び、`daily_problems` に日付（JST の `YYYY-MM-DD`）ごとに保存する。以後は保存したものを返す
  - 蓄えがあとで増減しても、過去の日の問題は変わらない
  - 同時に呼ばれて二重に保存しようとしたら、日付の一意制約（P2002）で片方が失敗し、先に保存したほうを返す
- 選び方（`daily.selector.ts`）: 日付と問題IDの sha256 から決まるスコアがいちばん高い問題（rendezvous hashing）
  - 同じ日付・同じ蓄えなら何度計算しても同じ。蓄えの並び順にもよらない
  - 蓄えが増えても、新しい問題がその日いちばん高いスコアにならない限り結果は変わらない
  - 過去60日（`RECENT_EXCLUSION_DAYS`）に出た問題は外す。全部外れるときは前の日の問題だけ外す
- 種類を足すとき: `DailyProblem.contentType`（今は `tsumeshogi` だけ）に種類を足し、中身の列（または関連）を足す。アプリは `contentType` で画面を分ける

## 解答の記録

- `POST /api/daily/record`（`{ dailyProblemId, isCorrect }`）
- ハートは使わない（`LearningService.recordCompletion` を `consumeHeart: false`、`contentType: 'daily'` で呼ぶ）
- 1人1日1回だけ記録する。`daily_problem_records` の `(user_id, daily_problem_id)` の一意制約。2回目以降は記録せず、最初の結果と今のストリーク（`updated: false`）を返す（`alreadyRecorded: true`）
- ストリーク: 詰将棋と同じく、正解のときだけ `learning_records.completed_date` を入れて数える。間違えたときは記録は残すがストリークには数えない。ストリークは完了日の重複を除いて数えるので、同じ日にほかの学習をしていても1日1回
- 日付の境目をまたいで解いた人のため、前の日の問題も受け付ける（ストリークは送った日に数える）。2日以上前は `DAILY_PROBLEM_EXPIRED`

## アプリ

- ホームの週間カードの一番下の段（`app/(tabs)/index.tsx` の `DailyStreakRow`。文言は `lib/daily/dailyState.ts` の `getDailyCardState`）→ `app/daily/index.tsx`
- 盤・駒台・成り選択・○× は詰将棋の画面と同じ部品。`useTsumeshogiGame` を使う
- 間違えたら、端末のソルバーで求めた正しい手順（`lib/tsumeshogi/solution.ts`）を再生して終わる
- 結果はメモリのキャッシュ（`lib/daily/dailyCache.ts`）に入れ、ホームの段を「今日の1問 クリア」（間違えたときは「今日の1問 おしまい」）にする。日付（JST）が変わったら取り直す。ログイン・ログアウトで消す（連続記録の端末のキャッシュも一緒に消し、前のアカウントの連続記録が一瞬出ないようにしている）
