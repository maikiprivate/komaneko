# 駒塾を解いて確かめる（管理画面）

管理画面で、駒塾のレッスンをアプリと同じ画面・同じ動きで解いて確かめる。好きなコース・レッスン・ステップから始めて、順に進められる。

## 入口と URL

- 「駒塾の中身」の各レッスンの「▶ 解いて確かめる」（最初のステップから）と、各ステップの「▶ ここから解く」（そのステップから）。
- 問題編集の「▶ プレビュー」（選んでいるステップから。編集中の中身が消えないように別のタブで開く。解く画面は保存した中身を読むので、まだ保存していない新しいステップは番号に数えない＝`previewStepNumber`）。
- URL は `/lessons/play/:lessonId?step=N`。N は駒塾の中身・問題編集（`?step=`）と同じステップ番号（1 始まり）。解いているあいだ、いまのステップを URL に書き直す（再読み込みでそこから開く）。

## 画面

- 左: スマホの枠（iPhone 15 の 393×852。安全領域は上 54・下 34）。中はアプリのレッスン画面（`packages/app/app/lesson/[courseId]/[lessonId].tsx`）と同じ並び: ヘッダー（×・区切った進捗・ハート／おさらい／ハートなし／座学）、説明・クイズ・指す問題。窓が低いときは枠ごと縮める（中の計算は 393×852 のまま）。
- 右: 確かめるための操作。
  - いまのステップ（「3 / 8」と種類）、前・次のステップ、解き直す、最初から、このステップを編集。キー操作 ← → R。
  - 正解の手（押すまで隠す。全部の手順を棋譜で）と「盤で再生」（アプリの「答えを見る」と同じ）。
  - ステップの一覧（押すとそこから解く）。アプリに出ないステップには「アプリでは出ない」。
  - 前・次のレッスン（セクションをまたぐ）。
- レッスンを終えると「レッスン完了！」（正解の数・時間、次のレッスンへ・もう一度解く）。アプリの結果画面の代わり。

## ハートと記録

使わない。API はコース一覧（`GET /api/admin/lesson/courses`）を読むだけ。`useLessonGame` に `onComplete` を渡さないので、完了の記録（`POST /api/lesson/record`）もハートの消費も呼ばない。下書き・アーカイブのコースも解ける。

## 作り方（アプリのコードをどこまで使うか）

### 動き: アプリのものをそのまま使う

- `packages/app/hooks/useLessonGame.ts`（正解の判定・相手の応手・間違えた手をとがめる手・ヒント・答えの再生・次へ・完了）。中で使う `useSolutionPlayback`・`lib/lesson/sequence`・`refutation`・`lib/shogi/*` も同じ。
- 問題の読み込みは `lib/lesson/convertProblem.ts`（アプリが飛ばすステップもそのまま飛ぶ）、ハートの数は `lib/lesson/heartCost.ts`、盤の図は `lib/lesson/boardDiagram.ts`、ワンポイントの図は `lib/lesson/onePointDiagram.ts`、盤の大きさは `lib/shogi/boardLayout.ts`、色は `constants/Colors.ts`、駒猫の画像はアプリの `assets`、書体はアプリの依存の Zen Maru Gothic。
- そのためにアプリ側で変えたこと:
  - `useLessonGame` が expo-router を読まないようにした（結果画面への移動は `onShowResult` で画面側が行う）。`startIndex`（何番目のステップから始めるか）を足した。
  - `ProblemData`・`LessonData` の型を `lib/api/lessonTypes.ts` に分けた（管理画面の型チェックが通信のコードまで読まないように）。
- 管理画面の設定: `vite.config.ts` でアプリのコードの `@/` を `packages/app` に向け、React は管理画面のものを1つだけ使う（`dedupe`）。`tsconfig.app.json` にも同じ `@/*`。

### 見た目: 管理画面で描き直す（react-native-web は使わない）

アプリの画面の部品（`components/`）を react-native-web でそのまま出すことも調べたが、やめた。

- 部品が `require('…png')` で画像を読む（Vite は ESM なので読めない）。
- 書体を expo-font で読み、`Text` が fontFamily を差し替える。アイコン・図は react-native-svg、説明の見せ方の一部は react-native-reanimated を読む。Vite で動かすには babel の設定・別名・依存の追加が多く要る。
- アプリ（React 19.3・RN 0.88）と管理画面（React 19.2）で版が違う。
- Expo の Web（Metro）でアプリの画面を出して iframe で埋める案は、アプリに管理用の画面（ルート）を足すことになり、別のサーバーも立てる必要がある。

そこで、動き（フック・lib）は共有し、見た目（`packages/admin/src/components/lesson/player/`）はアプリの値（色・大きさ・角丸・文言・時間）に合わせて DOM で描き直した。アプリの部品の見た目を変えたら、ここも合わせる。

| アプリ | 管理画面 |
|---|---|
| `components/ui`（Raised・ボタン・吹き出し・進捗） | `player/ui.tsx` |
| `components/shogi`（ShogiBoard・PieceStand・BoardDiagram） | `player/boards.tsx` |
| FeedbackOverlay・PromotionDialog・KomanekoCutIn・ExplanationOverlay | `player/overlays.tsx` |
| LectureSlideStep・LectureQuizStep・SlideLayouts | `player/lectureSteps.tsx` |
| `app/lesson/[courseId]/[lessonId].tsx` | `player/LessonScreen.tsx` |

## アプリと違うところ

- ハートの数は出さない（「-」）。確かめるときは減らさない。
- レッスンの終わりはアプリの結果画面ではなく、簡単な「レッスン完了！」。ストリーク画面・ご意見のカード・登録のすすめは出ない。
- 吹き出しの文字を縮める（4行に入らないとき）のは、文字数でおおよそに決める（アプリは実際の行の数で縮める）。
- アニメーションは CSS の遷移で近づけた（ばねの動きは同じではない）。
- 開始時のハートの確認（足りなければ戻る）・「このレッスンはなくなりました」の案内はない。
- 端末の幅は iPhone 15 の1つだけ。
