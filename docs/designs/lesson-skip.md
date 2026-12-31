# 飛び級（駒塾の章の飛び級テスト）

将棋を知っている人が、わかる章のレッスンをとばして先に進めるようにする。章（Course）ごとに「飛び級テスト」を置き、合格するとその章までのレッスンが「飛び級」の印つきで開く。

## 決まり（オーナー決定）

| 項目 | 内容 |
|------|------|
| 単位 | 章（Course）。第N章に合格すると、第1〜N章のレッスンが全部開く |
| 対象の章 | リリース時は第1〜3章（駒とルール・王手と詰み・損をしない）。管理画面「飛び級」で章ごとに切り替える（`courses.skip_test_enabled`） |
| 問題 | その章の練習ユニットと同じ型の盤の問題を、新しい局面で10問。ヒント・解説なし |
| 合格 | 10問中9問（`SKIP_TEST_PASS_COUNT`） |
| ハート | はじめるときに5つ使う（最大10）。5つ未満なら受けられない。合格・不合格にかかわらず戻らない |
| 回数 | 章ごとに1日1回。日本時間の0時で切り替わる（毎日出題と同じ境目） |
| 途中でやめる | 不合格（ハートは戻らない）。はじめてから60分たっても終わっていなければ不合格として扱う |
| 合格したあと | 開いたレッスンは「飛び級」の印。完了の扱いではない（もう一度学ぶとふつうにハートを使い、完了も記録される）。合格した日にストリークを1回数える |
| 経験の質問 | 新規登録のあとに「将棋はどのくらい知ってる？」（はじめて／ルールは知っている／対局したことがある）。後ろの2つなら駒塾の最初に飛び級の案内を出す |

数の決まりは `@komaneko/shared` の `lesson/skipTest.ts`（`SKIP_TEST_QUESTION_COUNT`・`SKIP_TEST_PASS_COUNT`・`SKIP_TEST_HEART_COST`・`SKIP_TEST_TIME_LIMIT_MINUTES`）にまとめ、API・アプリ・管理画面で同じ値を使う。

## サーバーが決めること

ハート・1日1回・合否・レッスンを開くことは、すべてサーバーが決める。アプリには正解を送らない。

- はじめるとき（`POST /api/skip-test/start`）にサーバーが問題を選ぶ。章の蓄え（30問以上）から型（`patternId`）ごとに分けて順に1問ずつ取り、やさしい順に並べる（`pickSkipTestProblems`）。毎回同じ10問にはならない
- アプリに返すのは局面（`sfen`）・手番・指示文だけ。`moveTree` は返さない
- アプリは指した手を1問ずつ送る（`POST /api/skip-test/attempts/:id/answer`、`{ problemIndex, moves }`）。サーバーが `moveTree` と照らし合わせ（`judgeSkipTestMoves`。アプリのレッスンの判定 `sequence.ts` と同じ考え方）、正解・不正解・続き（相手の応手）を返す
  - 2手以上の問題は、続きのときに相手の応手を返す。アプリはそれを盤に反映して次の手を待つ
  - 答えは順番どおりにしか受け付けない（`answeredCount` を条件にした更新。同時に2回送っても二重に数えない）
- 10問目に答えたとき、トランザクションの中で合否を決める
  - 合格: `lesson_skip_unlocks` に開いた章を入れ、`learning_records` に `contentType: 'skip_test'` を1件入れる（ストリークを数える。ハートはここでは使わない）
  - 不合格: 記録だけ
- 途中でやめる: `POST /api/skip-test/attempts/:id/abandon`（不合格）

### どの章が開くか

合格した章の `order` 以下の、公開中の章を全部開く（`findPublishedCourseIdsUpTo`）。章の並びは管理画面のコースの並び順。

ローカルの DB には古いコース（駒の動かし方・勝ち方の基本・囲いを覚えよう）が order 1〜3 に残っているため、ローカルで「王手と詰み」（order 4）に合格すると、それらも開く。本番は入門の6章だけを入れ直すので、第1〜N章がそのまま開く。

## API

### ユーザー向け（認証必須）

| メソッド | パス | 説明 |
|---------|------|------|
| GET | /api/skip-test/courses | 対象の章と自分の状態（`available`・`unlocked`・今日の受験 `today`）と決まり（`rules`） |
| POST | /api/skip-test/start | `{ courseId }`。ハートを5つ使い、10問（局面だけ）を返す |
| POST | /api/skip-test/attempts/:id/answer | `{ problemIndex, moves }`。`result: correct / wrong / continue`。10問目なら `outcome`（合否・開いた章・ストリーク） |
| POST | /api/skip-test/attempts/:id/abandon | 途中でやめる（不合格） |

エラーコード: `SKIP_TEST_NOT_AVAILABLE`（対象外・問題が足りない）、`SKIP_TEST_ALREADY_TAKEN`（今日はもう受けた）、`SKIP_TEST_ALREADY_UNLOCKED`（もう開いている）、`SKIP_TEST_ATTEMPT_NOT_FOUND`、`SKIP_TEST_ATTEMPT_FINISHED`、`SKIP_TEST_ATTEMPT_EXPIRED`、`SKIP_TEST_ANSWER_OUT_OF_ORDER`、ハート不足は既存の `NO_HEARTS_LEFT`。

既存の API に足したもの（形は変えず、項目を足しただけ）:

- `GET /api/lesson/courses` の各コースに `skipUnlocked`
- `GET /api/lesson/courses/:courseId` に `skipUnlocked`・`skippedLessonIds`（飛び級で開いていて、まだ完了していないレッスン）

### 管理者用

| メソッド | パス | 説明 |
|---------|------|------|
| GET | /api/admin/skip-test/courses | 章ごとの設定（対象か・問題数） |
| PUT | /api/admin/skip-test/courses/:courseId | `{ enabled }` で対象を切り替える |
| POST | /api/admin/skip-test/import | 問題の取り込み（下の形式）。章のタイトルで照らし合わせ、その章の問題を入れ替える |
| GET | /api/admin/skip-test/attempts | 結果の一覧（`status`・`courseId` で絞り込み、`limit`/`offset`） |

## テーブル

マイグレーション `20261230000000_add_skip_test`。既存のテーブルは `courses.skip_test_enabled`（既定 false）を足しただけ。マイグレーションの中で、第1〜3章（タイトル一致）を対象にする。

| テーブル | 中身 |
|---------|------|
| `skip_test_problems` | 章ごとの問題の蓄え（`sfen`・`player_turn`・`move_tree`・`instruction`・`pattern_id`・`difficulty`）。`(course_id, sfen)` で一意 |
| `skip_test_attempts` | 受験（人・章・日付 JST・状態・出した問題 ID・答え・正解数・使ったハート・はじめた/終わった時刻・ストリークの記録）。`(user_id, course_id, date)` で一意（1日1回をDBでも守る） |
| `lesson_skip_unlocks` | 飛び級で開いた章（人・章・合格した受験）。`(user_id, course_id)` で一意 |

## 問題の作り方と取り込み

- レッスン自動生成（`packages/admin/scripts/lesson-autogen/skipTest.ts`）で章ごとに36問作る。その章の練習ユニットの型（P のユニット。難しさ1の型は除く）を使い、レッスンと同じ局面は避ける。`generate-lesson.ts` を実行すると `output/skip-test.json`（取り込み用）と `output/skip-test.md`（中身の確認用）ができる
- 選ぶ方針（オーナーの感想「相手の手番で単に金に歩を取られるだけの問題がある」「簡単すぎる」を受けて、経験者だけが通れる難しさにした）:
  - 使う型は4種類だけ（`skipTestKindOf`）: 詰み（mate）、1手で取る（single）、2手以上で取る（seq）、受け（defend-）。ルールを見せるだけの型（打つ・二歩・成る・王手をかける・行き所のない駒など）は、得もねらいもないので使わない
  - 相手の応手まで読む: 詰み以外は、正解の手を指したあと、相手のいちばん良い応手（取り返し・別の駒を取る）とこちらの次の1手まで読んで、得が1点以上（受けは0点以上）の局面だけにする（`material.ts` の `seqGain`）。テストではアプリのルール（`appCheck.ts` の `appSeqGain`）でも同じことを確かめる
  - まぎらわしい手（decoys）: 正解ではないのに目につく手（取る・王手・駒を当てる）。詰みは詰まない王手が3つ以上、ほかは1つ以上（`SKIP_TEST_MIN_DECOYS`）。1手・2手以上で取る型は、取ると損をする手（取れそうに見えて取り返される。traps）が1つ以上あること
  - 取ると損をする駒を足す（`withTrapPieces`）: 型の局面に、先手の大きい駒で取れる相手の小駒と、それを守る相手の駒を置く。型が足した駒をはねる場合があるので、足す局面と足さない局面を交互に試す
  - 1つの型から2つ候補を作り、まぎらわしさ（取ると損をする手×3＋まぎらわしい手）の大きい方を採る。候補が作れない型は2回でやめる
  - 章のすべての練習ユニットから出す（テストで、練習ユニットがどれも出ていること・練習レッスンの8割以上の型が出ていることを確かめる）。サーバーは型ごとに順に選ぶので、10問は別々の型になりやすい
- テスト（`skipTest.test.ts`）: 第4章の `appCheck.ts` と同じく、アプリのルール（合法手・王手・詰み・駒得）で全問を確かめ、サーバーの判定（`judgeSkipTestMoves`）で正解手が正解になることも確かめる。シードを変えても通ること
- 取り込み: 管理画面「飛び級」の「問題を取り込む（JSON）」、または `POST /api/admin/skip-test/import`。形式:

```json
{
  "meta": { "version": "1.0", "type": "skipTest", "count": 1 },
  "items": [
    {
      "courseTitle": "駒とルール",
      "problems": [
        { "order": 1, "sfen": "...", "playerTurn": "black", "moveTree": [["7g7f"]], "instruction": "...", "patternId": "...", "difficulty": 2 }
      ]
    }
  ]
}
```

章はタイトルで探す（レッスンのバックアップの取り込みでコース ID が変わっても使えるように）。取り込むと、その章の問題は全部入れ替わる（受験の記録の問題 ID は残るが、結果の一覧には影響しない）。

## アプリ

- 駒塾（`app/(tabs)/lesson.tsx`）: 選んでいる章が対象なら、コースの帯の下に入口（`components/lesson/SkipTestEntry.tsx`）。状態は `lib/skipTest/skipTest.ts` の `skipEntryState`（受けられる／ハートが足りない／今日はもう受けた／開いている）
- 経験者への案内（`SkipTestGuide`）: 経験の答えが「ルールは知っている」「対局したことがある」で、まだどの章も開いておらず、閉じていなければ、駒塾のいちばん上に出す
- テストの画面（`app/skip-test/[courseId].tsx`）: はじめに（決まり・ハート・受けられるか）→ テスト中（10問。間違えても次へ進む）→ 合格（紙吹雪）／不合格。合格してストリークがのびたらストリークの画面を通って駒塾へ
- 下のレッスンまでスクロールしている人にも気づけるように（オーナーの感想「飛び級の導線に気づかなそう」を受けて）:
  - 鍵つきのレッスンを押すと、案内のシート（`components/lesson/SkipTestSheet.tsx`）。「（レッスン名）は、飛び級テストに合格すると開くにゃ」と、合格・ハート・1日1回の条件、いまのハートを見せる。受けられるときは「ハートを5つ使ってはじめる」でそのまま始まる（`/skip-test/[courseId]?start=1`。決まりの画面をとばす）。ハート不足・今日はもう受けたときは理由を出す
  - 入口のカードがスクロールで見えなくなったら、上に細い帯（`SkipTestBar`）を出す。今の章の名前と小さな「飛び級」ボタン（押すと同じシート）。受けられないときはボタンを灰色にする
  - どちらも、まだ開いていない対象の章だけ（`showsSkipShortcut`）。ほかの章の鍵つきのレッスンは今までどおり押せない
- 飛び級で開いたレッスンは、道の上で「飛」の印とオレンジの丸（`pathLayout.ts` の `skipped`）。押すとふつうに学べる
- 合格したあとの章（オーナーの感想「終わったのかどうかがわからない」「進み具合が0のままでわかりにくい」を受けて）:
  - 章の帯（`CourseBanner`）とコースの切り替えのシートで、進み具合のバーの代わりに「飛 飛び級で合格」と出し、数を「0 / 41 クリア」と書く（`lib/lesson/chapterDone.ts` の `chapterProgressText`）。入口のカードの「飛び級で開いている」は帯と重なるので出さない
  - 章が終わったら（飛び級で合格した、またはレッスンをぜんぶクリアした。`chapterDoneState`）、画面の下（タブの上）に固定で「次の章へ：（章の名前）」（`components/lesson/NextChapterFooter.tsx`）。次の章はコースの並び順で次のもの（`nextChapter`）。最後の章では出さない。押すと次の章を選び、いちばん上から見せる
- 経験の質問（`app/onboarding/experience.tsx`）: 新規登録したら `markExperienceQuestionPending()` で印を付け、タブの画面（`app/(tabs)/_layout.tsx`）が開く。答えは端末（AsyncStorage）に残すだけで、サーバーには送らない（合否やレッスンを開くことには関わらない）。オンボーディングの流れはほかにないので、ここに置いた

## 管理画面

- 「飛び級」（`packages/admin/src/pages/SkipTest.tsx`）: 章ごとの設定（対象の切り替え・問題数）、問題の取り込み、結果の一覧（日時・ユーザー・章・正解数・合否・ハート。合否と章で絞り込み）

## やっていないこと

- 経験の答えをサーバーに残すこと（統計に使うなら足す）
- 途中で閉じたテストの続き（もう一度開いても続きからにはならない。1日1回なので、その日は受けられない）
- 飛び級を取り消す機能（必要なら `lesson_skip_unlocks` を消す）
