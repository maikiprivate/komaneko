# レッスンの座学ステップ（説明・クイズ）

レッスンのステップに「説明」と「選択クイズ」を足し、指す問題と好きな順で混ぜられるようにする。

## 決めたこと（オーナー）

- 1つのレッスンに 説明・クイズ・指す問題 を好きな順で入れてよい
- 指す問題を1つも含まないレッスン（座学）はハートを使わない。開始時のチェックも完了時の消費もしない。完了時はサーバーも判定する
- クイズの間違いではハートを減らさない
- 最後のステップまで進めば完了。ストリークにも数える
- クイズの点数は記録しない

## データ

`LessonProblem`（テーブル `lesson_problems`）に2列を足す（マイグレーション `20261228000000_add_lesson_step_type`）。

| 列 | 型 | 説明 |
|----|----|------|
| `type` | TEXT NOT NULL DEFAULT `'move'` | `move`（指す問題）/ `slide`（説明）/ `quiz`（選択クイズ） |
| `content` | JSONB NULL | 説明・クイズの中身。`move` では null |

`move` 以外でも `sfen`・`moveTree` などの既存の列はそのまま（空でよい）。型と検証は `@komaneko/shared` の `lesson/lessonStep.ts` に置き、API・管理画面・アプリで共有する。

```ts
type BoardDiagram = {
  sfen: string;                         // 盤面
  range?: { fileMin; fileMax; rankMin; rankMax }; // 表示する範囲（1〜9）。省略で盤全体
  highlights?: { square: '7h'; tone: 'strong' | 'soft' }[];
  arrows?: { from: '7g'; to: '7f' }[];  // 最大12本
};

type SlideStepContent = { title: string; body: string; diagram?: BoardDiagram };

type QuizStepContent = {
  question: string;
  diagram?: BoardDiagram;
  choices: string[];     // 2〜4個
  answerIndex: number;
  explanation: string;
};
```

文字数の上限は `LESSON_STEP_LIMITS`（タイトル60・本文500・問い200・選択肢40・解説1000）。範囲外のマスへの強調・矢印はエラー。

## API

- 管理者用の問題の作成・更新で `type`・`content` を受け付ける（`content` は型に合わせて検証）
- `GET /api/lesson/courses/:courseId` のレッスンに `stepCounts`（種類ごとの数）と `usesHearts` を足す
- `GET /api/lesson/lessons/:lessonId` の各問題に `type`・`content` を足す
- `POST /api/lesson/record` は、そのレッスンに指す問題があるときだけハートを消費する（`lessonService.lessonUsesHearts`）
- バックアップのエクスポート・インポートも `type`・`content` を扱う（`type` がない古いファイルは `move` として読む）

## アプリ

- 説明: タイトル・本文・盤の図。「次へ」で進む
- クイズ: 問いと盤の図、選択肢。答えると下からシートが出て正誤と解説。間違いは選んだ選択肢を赤い枠、正解を緑で示す
- 盤の図（`components/shogi/BoardDiagram.tsx`）: 範囲だけを切り出し、強調（濃い・淡いオレンジ）と矢印を描く
- 進捗の「◯問中◯問」は指す問題だけを数える。座学だけのレッスンは結果画面で正答数を出さない
- コース一覧で、座学のレッスンは本のアイコンと「ハートなし」を出す
- 古いアプリは `type` を知らないので、説明・クイズを入れたレッスンは新しいアプリが出るまで公開しない

## 管理画面

- 問題一覧に種類のバッジと「＋指す問題」「＋説明」「＋クイズ」。並べ替えは既存のまま
- 説明・クイズは右側で盤の図（範囲・強調・矢印）を盤をクリックして作る。駒の配置は既存の盤エディタを使う
- 保存の前に全ステップを検証し、1つでもだめなら何も送らない

## サンプル

`pnpm --filter @komaneko/api seed:lecture-sample`（`--remove` で消す）で、ローカルの `komaneko_dev` に「座学のサンプル」コースを入れる。localhost の `komaneko_dev` 以外では動かない。
