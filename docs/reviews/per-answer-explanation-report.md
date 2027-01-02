# 盤の問題の「正解ごとの解説」（最後の手段）の報告

ブランチ: `feature/per-answer-explanation`（origin/main から切った）。**main には入れていない。本番には触れていない。**

- オーナーの方針どおり、ふだんは今までどおり1つの共通の解説で動く。正解ごとの解説は「書いたときだけ、その正解を指した人に出る」上書き。
- 途中で `origin/feature/kojuku-fixes` を merge した（rebase ではない。コーディネーターの指示。audit:text の `textCheck.ts` がまだ main になかったため）。報告の前に origin/main（a11f353、eas.json の2コミット）も merge した。kojuku-fixes はまだ main に入っていない。あとで origin/main を merge すれば同じものになるはず。
- 章の中身（lesson-autogen の出力）は変えていない。

設計: `docs/designs/lesson-per-answer-explanation.md`

## まとめ

| 項目 | 内容 |
|---|---|
| データの持ち方 | moveTree の**自分の手**に `explanation` を書ける（`{ "move": "5h7f", "explanation": "…" }`）。`instruction` と同じ書き方 |
| どの解説が出るか | 正解した手順の自分の手のうち、**いちばん後ろ**に書かれた解説。なければ問題の共通の解説 |
| 3手の手順で2手目以降が分かれる場合 | 3手目に書けば、その3手目を指した人だけに出る。1手目に書けば、その先の手順すべてに効く（3手目の解説があれば3手目が勝つ） |
| migration | **なし**（下に理由） |
| 後方互換 | 今のデータはそのまま通り、共通の解説が出る。古いアプリも崩れない（下に確かめ） |

### migration なしにした理由

- `LessonProblem.moveTree` は `Json`。解説は「木のどの手か」に結びつくので、木の中に置くのがいちばんずれない。
- 指示文（`instruction`）も同じ置き方で、API・取り込み・書き出し（バックアップ）・管理画面の変換が全部そのまま使える。別の表にすると、手順を直したときに解説の行がどの手を指すか分からなくなる。
- 管理 API の `moveTreeSchema` と取り込みの `lessonFullExportSchema` は shared の `validateMoveTree` で検査するので、shared を直すだけで通る。ユーザー向け API は moveTree をそのまま返す。

## 変えたところ

### shared（`packages/shared/src/lesson/moveTree.ts`）
- `MoveTreeStep`・`NormalizedMoveStep` に `explanation?`
- `validateMoveTree`: 自分の手番だけに書ける。同じ手（そこまでの手順 + その手）の解説は、手順どうしで同じ（片方だけ書くのは可）。文字列でなければエラー
- `normalizeMoveTree`: `explanation` を読む（空白だけなら「なし」）
- `serializeMoveStep(move, instruction?, explanation?)`: どちらもなければ文字列のまま
- `findPathExplanation(path, fallback)`: 正解した手順の解説を求める（新しい関数）

### API
- コードの変更なし（shared の検査を使っているため）。テストを足した: `lesson.schema.test.ts`（受け入れ・相手の手番は拒否）、`backup.schema.test.ts`（取り込みでそのまま戻る）

### アプリ
- `lib/lesson/convertProblem.ts`: 自分の手の `explanation` を `SequenceStep` に持たせる
- `lib/lesson/sequence.ts`: `getSolvedExplanation`（正解した手順の解説。なければ共通の解説）
- `hooks/useLessonGame.ts`: 解説のシートの文と「解説があるか」の判定をこれに替えた（共通の解説が空で、正解ごとの解説だけの問題でも出る）
- `mocks/lessonData.ts`: 型

### 管理画面
- 手順ツリー（`MoveTreePanel.tsx`）: 自分の手を選ぶと、指示文の下に「**この正解だけの解説（最後の手段）**」。ふだんは閉じている（書いてある手だけ開いて出る）。開くと「ふだんは問題の「解説」欄に、どの正解にも合う文を書いてください。どうしても正解ごとに分けたいときだけ使います」と出る。書いた手には「解説」の印
- `moveTreeUtils.ts`: 木と保存の形の変換で `explanation` を通す。`setExplanationAtPath`
- 駒塾の中身（`StepPreview.tsx`・`overview.ts`）: 共通の解説の下に「正解ごとの解説（この手で正解したときは、上の解説のかわりに出る）」と、その手までの手順
- 解いて確かめる（`/lessons/play`）: アプリの `useLessonGame` をそのまま使うので、変更なしで指した正解の解説が出る

### 文の点検（audit:text、`textCheck.ts`）
- 確かめ7の b・b2（解説が一部の正解だけを言う）は今のまま。正解ごとの解説を書いていない問題は、今までと同じ結果
- 正解ごとの解説を書いた問題は、手順を「出る解説」ごとに分け、解説ごとに、その解説が出る手順だけに合っているかを見る（共通の解説は、正解ごとの解説のない手順にだけ合えばよい）
- 足した b3: 正解ごとの解説が、その解説の出ない手順にしかない手（ほかの正解の手）を言うと「正解ごとの解説」で指摘する
- 全章 `audit:text --all`: **指摘 0**（今の章には正解ごとの解説がないので、結果は前と同じ）

### ドキュメント
- `docs/designs/lesson-per-answer-explanation.md`（新規）、`docs/designs/lesson-multimove.md`（関数の表に1行）、`CLAUDE.md`（ロードマップ外で実装済みに1項目）

## 後方互換の確かめ

| 確かめ | 結果 |
|---|---|
| 今の形（`string[][]`、`{ move, instruction }`）の検査・そろえ・書き戻し | 変わらない（shared・admin のテスト。文字列の手は文字列のまま往復する） |
| 今のデータで出る解説 | 共通の解説（アプリのテスト `今までのデータ（文字列だけ）は共通の解説`。画面でも、解説を書いていない ▲３六角 で共通の解説が出た） |
| 古いアプリが正解ごとの解説つきの問題を読む | 古い `normalizeMoveTree` は `move`・`instruction` だけを読み、ほかの項目は無視する。手順は崩れず、どの正解でも共通の解説が出る（コードを読んで確かめた） |
| 古い管理画面で保存し直す | 正解ごとの解説は消える（木に項目がないため）。リリース前なので問題ないが、設計書に書いた |
| 確認用の DB の問題を管理画面から保存 | `{"move": "5h7f", "explanation": "…"}` だけがオブジェクトになり、ほかの手は文字列のまま保存された |

## 確かめ

- テスト
  - shared: 97 件すべて通った
  - app: 390 件通った（1 件は前から skip）
  - api: 599 件すべて通った（一時的な DB をマイグレーションから作って回し、消した）
  - admin: `src` と `scripts/content-audit` の 261 件すべて通った。`scripts` のほかのテスト（lesson-autogen など14ファイル、564件）もすべて通った。`outeTsumi.test.ts`（30シードで2時間近くかかるもの。今回は変えていない）だけは回していない
- 型チェック: shared（build）・app・admin（`tsc -b` と `tsconfig.scripts.json`）・api（`pnpm typecheck`）すべて通った
- biome: 変えたファイルに新しいエラーはない（残っている14件は、origin/main の同じファイルにもともとあるもの。数を比べて確かめた）

### 画面での確かめ

- 確認用の管理画面（localhost:5200・API 3029）は止めていない。DB（`komaneko_lesson_ch2`）にも触れていない。
- 自分用に DB のコピー（`komaneko_per_answer`）を作り、API を 3041、管理画面を 5241、Expo を 8111、自分用のシミュレーター（`komaneko-per-answer`）で確かめた。終わったら自分の PID だけを止め、シミュレーターと DB のコピーを消した。**試しのデータは残っていない。**
- 試した問題: 第1章「駒とルール」 練習: ルール／練習: 取る の6問目（正解 ▲３六角・▲７六角、1手目で分かれる3手の手順）。管理画面の手順ツリーから、▲７六角 の1手目に「【試し】…（▲７六角を指した人だけに出る解説）」を書いて保存した。
- アプリは、この問題まで5問を解く代わりに、DB のコピーの中だけで、コースを公開にし、この問題を1問目に並べかえた（コピーは消した）。

スクリーンショット:

| 画面 | ファイル |
|---|---|
| 管理画面: 手順ツリーの「この正解だけの解説（最後の手段）」を開いて書いたところ（撮ったあとに、説明の「左の「解説」に」を「問題の「解説」欄に」と直した） | `/Users/maikishinbo/orca/workspaces/komaneko/catshark/docs/designs/images/per-answer-explanation/admin-edit-field.png` |
| 管理画面: 駒塾の中身。共通の解説の下に「正解ごとの解説」 | `/Users/maikishinbo/orca/workspaces/komaneko/catshark/docs/designs/images/per-answer-explanation/admin-overview.png` |
| 管理画面 /lessons/play: ▲７六角 で正解 → 正解ごとの解説 | `/Users/maikishinbo/orca/workspaces/komaneko/catshark/docs/designs/images/per-answer-explanation/admin-play-7f-per-answer.png` |
| 管理画面 /lessons/play: ▲３六角 で正解 → 共通の解説 | `/Users/maikishinbo/orca/workspaces/komaneko/catshark/docs/designs/images/per-answer-explanation/admin-play-3f-common.png` |
| アプリ（Expo Go・iOS シミュレーター）: ▲７六角 で正解 → 正解ごとの解説 | `/Users/maikishinbo/orca/workspaces/komaneko/catshark/docs/designs/images/per-answer-explanation/app-7f-per-answer.png` |
| アプリ（Expo Go・iOS シミュレーター）: ▲３六角 で正解 → 共通の解説 | `/Users/maikishinbo/orca/workspaces/komaneko/catshark/docs/designs/images/per-answer-explanation/app-3f-common.png` |

## merge のとき直した衝突

`origin/feature/kojuku-fixes` は main の最新（heartCost・解いて確かめる）より前から分かれているので、main 側の変更とぶつかった。両方を残した。
- `packages/shared/src/lesson/lessonStep.ts`: 先頭のコメントだけ（move の content にヒント、と、ハートは heartCost）
- `packages/admin/src/components/lesson/overview/StepPreview.tsx`: ヒント（kojuku）と正解ごとの解説（このブランチ）、「ここから解く」（main）と NEW の印（kojuku）
- `packages/admin/src/pages/lesson/LessonOverview.tsx`: 先頭のコメント、`summarizeLesson(…, lesson.heartCost)`（main）と NEW の印（kojuku）

いま kojuku-fixes を main に入れている作業者も同じ所でぶつかるはず。origin/main に入ったあとで merge すると、ここがもう一度ぶつかるかもしれない。

## 残り

- origin/main にはまだ kojuku-fixes が入っていない。入ったら origin/main を merge する（rebase しない）。

## 追記（2027-01-02）: 「最後の手段」の文言を外した

- オーナーの声を受けて、管理画面の欄の名前を「この正解だけの解説」にし、説明を「空のときは、問題の解説が出ます。」だけにした（ふだんは閉じておくのはそのまま）。
- 駒塾の中身の見出しも「この正解だけの解説（この手で正解したときは、上の解説のかわりに出る）」にそろえた。/lessons/play には欄の名前が出ないので変更なし。設計書・CLAUDE.md・コードのコメントからも外した（この報告の上の部分は、その時点の記録として残す）。
- origin/main（b45fe0d 以降）を merge した（衝突は LessonOverview.tsx の先頭のコメントだけ。main 側に合わせた）。
- テスト（shared 97・app 390・admin src と content-audit 261・api 599）・型チェック・biome（新しいエラーなし）を通した。
- 撮り直した欄のスクリーンショット: `/Users/maikishinbo/orca/workspaces/komaneko/catshark/docs/designs/images/per-answer-explanation/admin-edit-field.png`（DB のコピーと 3041・5241 で撮り、止めて消した）
