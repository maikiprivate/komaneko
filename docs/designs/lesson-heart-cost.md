# レッスンごとのハートの数と、リリース前の仕上げ（`feature/release-finish`）

## レッスンごとのハートの数

オーナーの決定（2026-12-31）: 1レッスンで使うハートの数は、レッスンごとに管理画面で決める。座学だけのレッスン（盤の問題がない）は0。

| 場所 | 内容 |
|---|---|
| DB | `lessons.heart_cost INTEGER NULL`（migration `20270101000000_add_lesson_heart_cost`。列を足すだけで行は書き換えない） |
| 意味 | 0〜10 の整数ならその数。NULL は「自動」: おさらい（`kind = review`）と指す問題のない座学は0、ほかは1（今までと同じ動き） |
| 共通 | `@komaneko/shared` の `lessonHeartCost(steps, kind, heartCost)`・`defaultLessonHeartCost`・`isLessonHeartCost`・`LESSON_HEART_COST_MAX`（10） |
| 利用者の API | 一覧・詳細に `heartCost`（実際に使う数）と `usesHearts`（`heartCost > 0`。古いアプリ向け）。`POST /api/lesson/record` はサーバーがその数を使う（アプリの申告は使わない） |
| 管理の API | `POST/PUT /api/admin/lesson/lessons` に `heartCost`（0〜10 か null。null で自動に戻す） |
| 管理画面 | レッスン一覧の行に「ハート 2」「ハート 1（自動）」。「編集」のダイアログで「自動（いまは N）」か 0〜10 を選ぶ。駒塾の中身の印も数を出す |
| アプリ | 始めるときにその数のハートがあるか確かめる（足りなければ戻る。2つ以上なら必要な数も出す）。0 ならハートを見ない。見出しは、ハートを使うならハートの数、0 なら「おさらい」「ハートなし」「座学」 |
| バックアップ | 書き出しは決めたときだけ `heartCost` を書く。取り込みは省略・null を自動として読む。差分でハートの数の違いも「変わる」に数える |

古いアプリ（`heartCost` を読まない）は `usesHearts` だけを見るので、2 にしたレッスンでも始めるときは1つあるかだけを確かめる。完了の記録ではサーバーが2つ使う（足りなければ `NO_HEARTS_LEFT`）。

![管理画面の一覧](images/release-finish/06-admin-lesson-list-heart-cost.png)
![管理画面の編集](images/release-finish/07-admin-edit-lesson-heart-cost.png)

## ほかの仕上げ

- **次のレッスンへ**: 結果画面でコースの中身を読み、同じコースの並びで次のレッスン（ユニットをまたぐ）を出す。最後のレッスンなら「終了する」だけ。正答率が100%でなくても出す（「間違えた問題を復習」と並ぶ）
- **ログイン直後のハート**: 端末の時計がサーバーより少し遅れていると、回復の始まりが「これから」になり、10 が 9・回復まで1時間1分に見えていた（1分たつと 10）。回復の計算で経過時間を0より前にしない。あわせて、ログイン・登録・ゲスト・ログアウト・アカウント削除でハートのキャッシュを捨てて読み直す（`clearHeartsCache`）
- **対局をやめる確かめ**: 1手でも指して終わっていない対局で戻ると「対局をやめますか？」（`usePreventRemove`。戻るボタン・Android の戻る・スワイプ）
- **設定のバージョン**: 「このアプリについて」に「1.0.0（ビルド 1）」。app.json の `version` と `ios.buildNumber` / `android.versionCode`

## 確かめたこと（2027-01-01、手元の API と DB）

| 画像 | 内容 |
|---|---|
| [01](images/release-finish/01-home-after-login-hearts.png) | ログイン直後のホーム（体力 10） |
| [02](images/release-finish/02-result-cost2-next-lesson.png) | ハート2のレッスンの結果（10→8）と「次のレッスンへ」 |
| [03](images/release-finish/03-result-cost1.png) | 自動（1）のレッスン（8→7） |
| [04](images/release-finish/04-lesson-cost0-no-heart.png) / [05](images/release-finish/05-result-cost0-hearts-unchanged.png) | ハート0のレッスン（見出しは「ハートなし」、7 のまま） |
| [08](images/release-finish/08-result-last-lesson-no-next.png) | コースの最後のレッスン（「終了する」だけ） |
| [09](images/release-finish/09-vs-cpu-leave-confirm.png) | 対局の途中で戻る |
| [10](images/release-finish/10-settings-version.png) | 設定のバージョン |
| [11](images/release-finish/11-android-local-api-apk-home.png) | `local-api` の APK をエミュレーター（komaneko_pixel）に入れ、`adb reverse tcp:3000 tcp:<API のポート>` で手元の API につないだホーム |
