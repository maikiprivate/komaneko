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
