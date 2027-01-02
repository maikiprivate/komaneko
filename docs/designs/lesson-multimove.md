# レッスンの「何手も続く問題」

手筋・囲いのレッスンを作れるように、レッスン問題の手順（moveTree）を次の3点で広げる。

1. **自分の手が続く**: 相手の手をはさまずに、自分が2手以上続けて指す（例: 囲いを2手で組む）
2. **手ごとの指示文**: 手順の途中で、駒猫の吹き出しを切り替える
3. **途中からのやり直し**: 途中の手で間違えたら、その手の直前の局面に戻して同じ手からやり直す

背景: 試作ブランチ `feature/lesson-autogen-poc` の `docs/designs/lesson-autogen.md`「手筋と囲いで分かった課題」。

---

## 現状（変更前）

| 場所 | 中身 |
|---|---|
| DB（`LessonProblem.moveTree`） | `Json`。中身は `string[][]`（正解手順の全パス。1パス = `[自分, 相手, 自分, ...]`） |
| 管理API（`createProblemSchema` / `updateProblemSchema`） | `moveTreeSchema = z.array(z.array(SFENの手))` |
| 取り込み（`lessonProblemExportSchema`） | `moveTree: z.unknown()`（検証なし） |
| ユーザー向けAPI（`GET /api/lesson/lessons/:id`） | moveTree をそのまま返す |
| アプリ（`[lessonId].tsx` → `useLessonGame`） | パスを `SequenceMove[][]` に変換。偶数番目 = 自分、奇数番目 = 相手（自動で指す）。間違えたら盤面を最初に戻す |
| 管理画面（`moveTreeUtils.ts` / `MoveTreePanel`） | パスの配列と木（`MoveNode`）を相互変換。手番は「自分 → 相手」を交互に切り替える |

手番は「パスの中の位置の偶奇」で決まっていて、自分の手を続けて指す方法がない。指示文は問題に1つだけ。

---

## 形式（moveTree の各手）

1手（ステップ）を、次のどちらかで書けるようにする。

```jsonc
"7g7f"                                      // 今まで通り（文字列）
{ "move": "7g7f", "instruction": "..." }    // 指示文つき（自分の手番だけ）
```

相手の手番には、SFEN の手のほかに **`"pass"`**（相手は指さない）を書ける。

```jsonc
// 例1: 囲いを2手で組む（相手は待っている）
[["5i4h", "pass", "4h3h"]]

// 例2: 打つ → 相手が逃げる → 取る。3手目の前に指示文を変える
[["B*3e", "5b5c",
  { "move": "3e8b+", "instruction": "残った飛車を取るにゃ！" }]]
```

### 決めごと

| 項目 | 決めごと | 理由 |
|---|---|---|
| 手番 | 今まで通り位置の偶奇（偶数 = 自分、奇数 = 相手） | 既存データ・アプリ・管理画面の前提を変えずに済む。連続手は「相手の pass」で表す |
| `"pass"` を書ける場所 | 相手の手番（奇数番目）だけ。パスの最後には置けない | 自分の pass は意味がない。最後の pass は「何もしないで終わる」だけになる |
| 指示文を書ける場所 | 自分の手番（偶数番目）だけ | 指示文は「この手を指す前に出す言葉」。相手の手番には出す場面がない |
| 指示文が出るタイミング | その手番になったとき（相手の手・pass のあと）。指示文がない手番では、直前の指示文のまま | 「途中から変える」だけを書けばよく、毎手書かなくてよい |
| 1手目の指示文 | あれば問題の `instruction` より優先。なければ問題の `instruction` | 問題の `instruction` は今まで通り「最初の言葉」 |
| 同じ局面からの指示文 | 同じ局面（そこまでの手順が同じ）の自分の手番に書く指示文は、パスどうしで同じにする（片方だけ書くのは可） | 吹き出しは手を選ぶ前に出すので、分かれる前の局面で1つに決まっている必要がある |
| 文字列で書ける手 | 指示文がない手は、保存・書き出しのときも文字列のまま | 既存のファイル・データと見た目も同じになる |

DB は `Json` のままで足りるので、**Prisma のスキーマ・マイグレーションは変えない**。

### 後方互換

- 既存のデータ・取り込みファイル（`string[][]`、空の `[]`、moveTree なし）はそのまま通る
- 新しい形式（オブジェクト・`"pass"`）を使った問題を**古いアプリ**が読むと、その手を読めずに手順が崩れる。
  リリース後にこの形式の問題を公開するときは、先に新しいアプリを出して、管理画面「アプリの版」の最低バージョン（強制アップデート。`docs/designs/force-update.md`）を上げる。今はリリース前なので問題ない

---

## 共通の処理（`packages/shared/src/lesson/moveTree.ts`）

API・アプリ・管理画面で同じ規則を使うため、shared に置く。

| 関数 | 役目 |
|---|---|
| `validateMoveTree(value)` | 上の決めごとを検査し、エラー文の配列を返す（空なら正しい） |
| `normalizeMoveTree(value)` | 文字列とオブジェクトが混ざった形を `{ move, instruction? }[][]` にそろえる（空の指示文は「なし」） |
| `serializeMoveStep(move, instruction)` | 指示文がなければ文字列、あれば `{ move, instruction }` を返す |
| `findStepInstruction(paths, activePaths, index, fallback)` | いまの手番で出す指示文を求める（直前の指示文を引き継ぐ） |
| `findPathExplanation(path, fallback)` | 正解した手順で出す解説（正解ごとの解説。`docs/designs/lesson-per-answer-explanation.md`） |
| `isPassMove(move)` / `PASS_MOVE` | `"pass"` の判定 |

API の Zod スキーマは `z.unknown().superRefine(validateMoveTree)` で、エラー文をそのまま返す。

---

## API

| 場所 | 変更 |
|---|---|
| `admin/lesson/lesson.schema.ts` | `moveTreeSchema` を shared の検査に置きかえる（既存の `string[][]` もそのまま通る） |
| `admin/backup/backup.schema.ts` | `lessonProblemExportSchema.moveTree` を `z.unknown()` から同じ検査に（省略時は `[]`）。どの問題がだめかはパスで分かる |
| ユーザー向けAPI | 変更なし（そのまま返す） |

取り込みでの SFEN の形式チェックと、合法手の再生による検証は別の作業（Phase 18「取り込み時の moveTree・sfen の検証を強化」）に残す。
API には将棋のルールがないため、合法手の検証は生成スクリプトか管理画面で行う。

---

## アプリ

### データ

`SequenceProblem.correctSequences` を `SequenceStep[][]` にする。

```ts
type SequenceStep =
  | (SequenceMove & { instruction?: string }) // 自分・相手の手
  | { type: 'pass' }                          // 相手は指さない
```

変換（`lib/lesson/convertProblem.ts`、画面から切り出してテストを書く）は shared の `normalizeMoveTree` を通す。
読めない手が1つでもあるパスは捨てる（今までは手だけ捨てていたため、手番がずれていた）。

### 進め方（`useLessonGame`）

> **直したバグ（オーナーの指摘「駒が消えてやり直しができない」）**: 最初の版は ×の表示中（約1.2秒）も盤を操作できた。
> 「2回続けて指す」問題では、間違えた直後にもう1手指しやすく、(1) 戻す局面が2手目のあとの局面で上書きされて取られた駒が消えたままになる、
> (2) 盤は戻るのに手番の位置は進んだままになり、正しい手も×になる、が起きた。応手が自動で指される問題でも、応手のあとの手で同じことが起きた。
> ○×・解説の表示中は操作を受け付けないようにし、戻す局面に手番の位置と残っているパスも持たせた。
> 再現テストは `packages/app/hooks/useLessonGame.test.ts`（react-test-renderer でフックを動かし、画面と同じ順にタップする）。
> あわせて、最小コースから「相手はパス」の問題をなくした（[lesson-autogen.md](lesson-autogen.md)）。


| 場面 | 動き |
|---|---|
| 自分の正解のあと、次が相手の手 | 今まで通り 0.8 秒後に指す。指したあと、その手と同じパスだけを残す（今までは残していなかった） |
| 自分の正解のあと、次が pass | 待たずに次の自分の手番へ（盤も「最後の手」の印もそのまま） |
| 吹き出し | `findStepInstruction` で手番ごとに求める。相手の思考中は今まで通り「考え中」のセリフ |
| 間違えたとき | 「ちがうにゃ」を出したあと、**その手の直前の局面**（盤面・最後の手の印・手番の位置・残っているパス）に戻す。1手目の間違いなら今まで通り最初の局面。戻す局面には手番の位置と残っているパスも持たせ、盤と一緒に戻す |
| ○×・解説の表示中 | 盤・持ち駒・フッターのボタンを受け付けない（相手の思考中・解答の再生中と同じ） |
| 「やり直し」ボタン | 今まで通り最初の局面に戻す |
| 解答の再生 | pass は飛ばす（待ち時間も入れない）。手番は位置の偶奇で決める |
| ヒント | 今まで通り、いまの手番の最初のパスの手を示す |

---

## 管理画面（問題編集）

最小限にする。

| 操作 | 画面 |
|---|---|
| 連続手 | 相手の手番のとき、手順ツリーの下に「相手はパス（自分が続けて指す）」ボタン。押すと相手の手番に `pass` を足して自分の手番に戻る。ツリーには「△ パス（相手は指さない）」と出す |
| 手ごとの指示文 | 手順ツリーで自分の手を選ぶと、その手の指示文を書く欄が出る（空なら「直前の指示文のまま」）。指示文がある手には吹き出しの印 |
| 保存 | 指示文があれば `{ move, instruction }`、なければ文字列で保存 |

`MoveNode` に `instruction?: string` を足し、`serializeMoveTree` / `deserializeMoveTree` で読み書きする。
盤の再生（`applyMoveFromSfen`）では pass を「手番だけ相手から自分に戻す」として扱う。

---

## 確認用の例題

`docs/designs/examples/lesson-multimove-sample.json`（lessonFullExport 形式）。

| 問題 | 手順 |
|---|---|
| 舟囲い（2手連続） | ▲４八玉 pass ▲３八玉（最後の手の前に「もう1手、玉を寄せるにゃ」） |
| 王手飛車（指示文が変わる3手） | ▲３五角打 △４一玉（逃げる） ▲５三角成で飛車を取る（3手目の前に「残った飛車を取るにゃ！」） |

---

## 試作の生成器（`lesson-autogen`）をこの形式に合わせるには

| 生成器 | 変更 |
|---|---|
| 囲い（`patterns/castle.ts`） | 相手の端歩突き（`9c9d` / `1c1d`）の代わりに `"pass"` を入れる。読みは「自分だけが続けて指す」探索にでき、相手の手を選ぶ処理と「端歩を突けるか」の検査が要らなくなる。指示文の「相手も1手ずつ指してくるにゃ」を「相手は待ってくれるにゃ」に |
| 手筋（`patterns/tesuji.ts`） | 3手目のステップを `{ move, instruction: "残った〇〇を取るにゃ！" }` にする（〇〇はねらった駒のうち残ったもの） |
| 検証（`validate.ts`） | shared の `validateMoveTree` を使う。合法手の再生では pass のとき盤を動かさず手番だけ戻す |
| アプリの判定テスト（`appLogic.ts`） | pass を「相手の手を指さずに次へ」として扱う。間違えたあとは直前の局面に戻る前提にする |

---

## 画面での確認（iOS シミュレータ）

例題をローカル DB（komaneko_dev）に、この形式の取り込み検証（`lessonFullExportSchema`）を通して `skip` で取り込んだ（`created: 1`、コースの order は 990）。
iPhone 18 Pro シミュレータの Expo Go で、Metro をポート 8085 で起動（`EXPO_PUBLIC_API_URL=http://localhost:3000`）して開いた。
タップは自動化できないので、レッスン画面はディープリンクで開き、コミットしない一時変更（クエリで指定した数だけ正解手順を自動で指し、そのあと決めた悪い手を指す）で途中の局面を作った。

| 画面 | ファイル |
|---|---|
| 美濃囲い: 最初の指示文 | ![](images/lesson-multimove/ios-mino-1-start.png) |
| 美濃囲い: ▲２八玉のあと（相手は pass）、すぐ自分の手番で指示文が変わる | ![](images/lesson-multimove/ios-mino-2-after-pass.png) |
| 美濃囲い: ▲３八銀で正解 | ![](images/lesson-multimove/ios-mino-3-solved.png) |
| 王手飛車: ▲５五角打のあと、相手が考え中 | ![](images/lesson-multimove/ios-oute-1-opponent.png) |
| 王手飛車: △７一玉のあと、指示文が「残った飛車を取るにゃ！」に変わる | ![](images/lesson-multimove/ios-oute-2-instruction.png) |
| 王手飛車: 3手目で間違えた（▲４四角） | ![](images/lesson-multimove/ios-oute-3-wrong.png) |
| 王手飛車: 3手目の直前の局面に戻る（最初には戻らない） | ![](images/lesson-multimove/ios-oute-4-retry.png) |
