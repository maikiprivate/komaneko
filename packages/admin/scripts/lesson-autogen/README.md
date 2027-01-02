# 駒塾レッスンの自動生成

型（何を教えるか）から盤面を組み立て、正解を合法手から計算して、管理画面で取り込める lessonFullExport の JSON を出します。
仕組みと各コースの詳細は [docs/designs/lesson-autogen.md](../../../../docs/designs/lesson-autogen.md) にあります。

```bash
cd packages/admin
pnpm generate:lesson -- --seed 42   # output/ に JSON と Markdown を出す（検証に落ちたら出さない）
pnpm test                            # 検証テスト
pnpm typecheck:scripts               # 型チェック
```

出力のコース・セクション・レッスンには、タイトルから決まった `key`（`ag:<コース>/<セクション>/<レッスン>`）を付けます（`stableKeys.ts`）。取り込みは key で照らし合わせるので、作り直したファイルを取り込んでも同じレッスンは同じ ID のままで、利用者の記録は残ります。くわしくは [docs/designs/admin-safety.md](../../../../docs/designs/admin-safety.md) の5。

## やねうら王の点検

問題を作ったら、やねうら王でも点検します（実行ファイル・評価ファイルはリポジトリの外。ないときは入れ方を出して飛ばします）。

```bash
pnpm audit:yaneuraou   # 読んでいない問題を読み、直すべき・要確認を出す（一覧 scripts/content-audit/output/yaneuraou-audit.md）
```

- 直すべき問題は、次の `generate:lesson` で同じ型の別の局面に差し替わります（`soundness.ts` が判定のキャッシュ `content-audit/yaneuraou/verdicts.json` を読む）。差し替えた問題をもう一度 `audit:yaneuraou` で読み、直すべきが 0 になるまでくり返します
- 要確認の問題は `content-audit/yaneuraou/decisions.json` に fix（直す）か keep（このままでよい）と理由を書きます
- 仕組み・入れ方・判定の目安: [docs/designs/lesson-yaneuraou-check.md](../../../../docs/designs/lesson-yaneuraou-check.md)

## おさらい（復習）レッスンを入れる

`review.ts` の `withReviewLessons` で、コースの定義を包みます。解説ユニット（L）の3レッスン目のあとに、おさらいのレッスン（`kind: 'review'`、ハートを使わない）が1つずつ入ります。

```ts
import { withReviewLessons } from '../review'

export const baseCourse: CourseSpec = { ... }
export const course: CourseSpec = withReviewLessons(baseCourse, {
  units: ['L', 'L', 'P', 'L'],             // セクションと同じ順のユニットの種類（L = 解説、P = 練習）
  titles: { 0: 'ここまでのおさらい' },     // セクションの番号（0 始まり）→ レッスン名。省略時は「おさらい」
  summaries: { 0: { headline: '…', items: [{ icon: 'check', title: '…', text: '…', lesson: 0 }, ...] } },
  //   ユニットの要点（必須）。最初の要点スライド「ここまでのおさらい」に使う。大事な順に3つ以上
  // after: 3（何レッスン目のあとか）、count: 8（問題の数。5〜8。要点スライドと合わせて10ステップまで）
})
```

- 最初に要点スライドが1枚（ポイントカード）。出題したユニットの要点を3つ並べます
- 問題は 約6割が1つ前のユニット、約3割が2〜3つ前、約1割がそれより前。クイズと盤の問題はだいたい半々で、交互に並べます。足りない分は、いまのユニットのそれまでのレッスンなどで埋めます
- 指す問題は元と同じ型で局面を作り直し、コースのほかの問題と同じ局面は出しません。クイズはそのまま使います
- おさらいは、ほかのレッスンをすべて作ってから作るので、足してもほかのレッスンの問題は変わりません

決まりとデータの形: [docs/designs/lesson-review.md](../../../../docs/designs/lesson-review.md)。例: `patterns/komaRules.ts`（第1章）・`patterns/sonWoShinai.ts`（第3章）・`patterns/jobanSakusen.ts`（第4章）・`patterns/chuban.ts`（第5章）・`patterns/shuban.ts`（第6章）・`patterns/senpo.ts`（第7章）と、`komaRules.test.ts`・`sonWoShinai.test.ts`・`jobanSakusen.test.ts`・`chuban.test.ts`・`shuban.test.ts`・`senpo.test.ts` の「おさらい（復習）レッスン」のテスト。

## 難しさの段階（基本・応用・実戦）

計画書 [docs/plans/lesson-volume-up.md](../../../../docs/plans/lesson-volume-up.md) の4。型（Pattern）に `level: 'applied' | 'real'` を付けると、その型は「応用」「実戦」の問題になります（付けなければ基本）。

- 段階つきの型は、コースの乱数とは別の乱数（コースのシードとレッスン名・ステップの番号から決まる）で作ります。段階つきの問題を足しても、基本の問題は1問も変わりません
- できた問題は「難しさの確かめ」（`difficulty.ts`）に通るものだけを採ります: 候補の手が12以上・まぎれの手（取る手か王手）がある・いちばん高い駒を取れば正解、にならない・指示文が手を言っていない
- 報告（`output/*.md`）の見出しに【応用】【実戦】と書き、最初に段階ごとの数を出します
- 1レッスンは10ステップまで（`validate.ts` の `MAX_LESSON_STEPS`。超えると検証に落ちる）
- `review.ts` の `skip` で、おさらいを入れないユニットを選べます（4〜6レッスンの決まりを超えるユニットなど）

例: 第2章 `patterns/outeTsumiApplied.ts`（1手詰めの応用はソルバーで「詰む手がちょうど1つ・いちばん自然な王手では詰まない」を確かめる。王手のかわし方の応用は、駒の損得を4手読んで正解が2番目より3点以上よく、さらにやねうら王で読んでも正解がほかのどの手より150点以上よいものだけ。`content-audit/yaneuraou/evasion.json`）。

第2章の応用・実戦は、もう一段むずかしくしてあります:

- 応用の1手詰め: 盤の駒が10枚以上・玉の逃げ道がもともと2つ以上・詰まない「玉のとなりへの王手」が2つ以上・答えと同じ駒で詰まない王手がある・持ち駒が1種類だけ（打てば詰む）にしない
- 実戦の詰み（`real-mate3-castle`）は3手詰め: 両方の囲いがある20枚くらいの局面で、1手では詰まず、1手目（捨て駒か、逃げ道を先に消す王手）はちょうど1つ。相手のどの応手にも詰ませ方があり、moveTree は相手のいちばん粘る応手で進む
- ヒント（`Pattern.hint`）: 応用・実戦は、答えの駒・升を言わず、見る場所（相手の玉）と考え方だけを出す。アプリはヒントがあれば答えの駒を光らせない（lessonFullExport の指す問題の `content.hint`）
- 王手のかわし方: いちばん良いかわし方はひとつだけ（同じくらいの手が2つある局面は出さない。やねうら王でも確かめる）。盤の駒は10枚以上で、玉の近くの攻めの駒は少なめ。応用の局面にも、遠くの隅に守りのついた相手の玉を置く（玉がないと、やねうら王がどのかわし方でも「相手の玉を詰ませて勝ち」と読んでしまう）
- 解説: 正解のあとに取られる駒がないか、取られても取り返せることを書き、まぎれの手には「相手の次の手（棋譜）と、どの駒を取られるか」を書く。それが読み筋にないまぎれ・駒を取るかわし方がある局面は使わない。1手詰めは「なぜ詰みか（取れない・逃げられない）」とまぎれの王手の防がれ方、3手詰めは1手目の意味と、いきなりとなりに王手したときの防がれ方を書く
- 足した練習（ユニット「いろいろな王手とかわし方」「練習: 1手詰め②と3手詰め」と「突いた歩の詰み」）:
  - 両王手（`double-check-evade`。王手の駒が2つで、玉が動くしかない）・開き王手の1手詰め（`ap-mate-discovered`）・移動合（`move-aigoma-evade`。盤の駒を間に動かす）
  - 中くらいの「かわし方を選ぶ」（`mid-evade-escape`・`mid-evade-capture`。盤の駒9枚以上・候補8以上。答えが取るばかりにならないよう種類を決めて作る）
  - 腹金・尻金（`ap-mate-hara-kin`・`ap-mate-shiri-kin`）と、飛・角・桂・香・龍・馬の1手詰め（`ap-mate-hi` など `apMatePiece`）
  - 3手詰めの入り口（`mate3-intro`。隅の駒の少ない形の易しい3手詰め。要点スライドとクイズのあと）
  - 手の少ない型は `Pattern.minCandidates` で難しさの確かめの候補の下限（既定12、`difficulty.ts` の `MIN_CANDIDATES`）を下げる
- 確かめ: 自作の読み（型の条件・詰みのソルバー・soundness の5手読み）と、やねうら王（`pnpm audit:yaneuraou`。[docs/designs/lesson-yaneuraou-check.md](../../../../docs/designs/lesson-yaneuraou-check.md)）の両方。直すべき0・要確認0になるまで生成し直す

## 何が増えたかを見る（NEW の印）

- 一覧: `npx tsx scripts/lesson-autogen/diff-course.ts scripts/lesson-autogen/output/<コース>.json`。origin/main の同じファイルとくらべて、新しいレッスン（セクション・番号・ハート）と、前からあるレッスンに足したステップ（何問目か・【応用】【実戦】）を Markdown の表で出す。`--base <前の.json か git の ref>` でくらべる相手を変えられる
- 管理画面「駒塾の中身」: 上の「くらべる相手」で、取り込む前に書き出したバックアップか、前の JSON（例: `git show origin/main:packages/admin/scripts/lesson-autogen/output/<コース>.json`）を選ぶと、新しいレッスンと足したステップに NEW の印が付く（目次にも NEW と「+足した数」）
- くらべ方はどちらも `src/lib/lesson/compare.ts`（レッスンは key、なければセクション名＋レッスン名で照らし合わせる。ステップは中身でくらべ、解説の文と順番は見ない）
