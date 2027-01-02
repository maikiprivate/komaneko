# レッスンの問題のやねうら王の点検

駒塾の盤の問題を、やねうら王（評価は水匠5）で読み、「正解の手が最善から離れていないか」「正解でない手のほうがよくないか」「相手の応手が自然か」を確かめる。問題作り（`pnpm generate:lesson`）のいつもの点検のひとつ。

はじめに全部の問題を調べた結果と、判定の目安のくわしい説明は [docs/research/yaneuraou-lesson-check.md](../research/yaneuraou-lesson-check.md)。

## 使い方

```bash
cd packages/admin
npx pnpm@9.14.2 generate:lesson -- --seed 42   # 問題を作る（エンジンは使わない）
npx pnpm@9.14.2 audit:yaneuraou                # やねうら王で点検する
```

`audit:yaneuraou` は、`lesson-autogen/output` の入門 第1〜7章と飛び級テストの盤の問題のうち、まだ読んでいない問題だけを読む（2つ並べて、1局面 300万局面。全部で約770問、全部読み直すと 2つ並べて約1時間）。終わると次を出す。

- 画面: 直すべき問題・要確認の問題・このままでよいと決めた問題の数と場所
- `scripts/content-audit/output/yaneuraou-audit.md`: 同じ一覧に、盤の図・SFEN・正解・指摘をつけたもの
- 終わりのコード: 直すべき問題か、扱いを決めていない要確認の問題があれば 1

オプション: `--all`（キャッシュを使わず全部読み直す）、`--jobs 2`（並べて動かすエンジンの数。ほかの作業と CPU を分けるので 2 まで）、`--nodes 3000000`。

### 問題が出たら

1. **直すべき**: もう一度 `generate:lesson` を回す。問題作りの確かめ（`lesson-autogen/soundness.ts`）が判定のキャッシュを読み、その問題を同じ型の別の局面に差し替える（ほかの問題は変わらない）。差し替えた問題はまだ読んでいないので、`audit:yaneuraou` をもう一度回す。直すべきが 0 になるまでくり返す
2. **要確認**: 一覧を見て、`scripts/content-audit/yaneuraou/decisions.json` に扱いを書く。かぎ（一覧の「かぎ」）ごとに
   ```json
   "1a2b3c4d5e6f7a8b": { "decision": "keep", "reason": "指示文が動かす駒を決めている。差は160点で序盤では小さい", "where": "第4章…", "sfen": "…" }
   ```
   `fix`（直す）なら次の `generate:lesson` で差し替わる。`keep`（このままでよい）なら、次からは数えない
3. 型そのものに無理があって、差し替えてもまた直すべきになるときは、型（`lesson-autogen/patterns/*.ts`）を直す

## 厳しい点検と文の点検（2027-01-01 に追加）

いつもの点検は「どちらも2000点以上の勝ちなら差を問わない」「玉が両方ないときは参考」なので、正しい手が×になる問題・受けても負ける問題・盤と合わない決まり文句の解説を見のがした（レビュー `docs/reviews/kojuku-intro-review.md` の「すぐ直す」）。そこで2つ足した。

```bash
npx pnpm@9.14.2 audit:strict   # 厳しい点検（やねうら王）。第2章は数えない（--chapters で選べる）
npx pnpm@9.14.2 audit:text     # 解説・指示文を盤と照らす（エンジンは使わない。--all で第2章も数える）
```

- **厳しい点検**（`content-audit/yaneuraou/strict.ts`、読みは `strict.json`）: 盤の問題ごとに、正解が正解でないどの手より150点以上よいか・正解で負け（-1500より悪い）になっていないかを、勝ち負けの大きさにかかわらず見る。両方が詰むときは詰みの手数でくらべる。正解を成る・成らないに変えた手も読み、150点以内なら「成・不成の別解がない」とする。玉が両方ない局面は、駒の損得の読み（`auditCore.ts`、5手）で「同じだけ得な手」「もっと得な手」「正解で損」「得が残らない」を見る（手は指示文が言う駒・打つ手にしぼる）。
  - 差を問えない型は数えない（詰ます問題・詰めろ／必至をかける問題・指示文が棋譜の手や動かす駒と向きを決めている問題・王手をかける手の中から選ぶ問題・駒の動かし方や囲いの形を作る問題）。一覧は `output/yaneuraou-strict.md` の「差を問えない型」
  - 問題作り（`soundness.ts` の `strictIssue`）も `strict.json` を読み、引っかかった問題を差し替える。玉のない局面の駒の損得は、その場で読む。人が「このままでよい」と決めるときは `decisions.json` に `strict:<かぎ>` で `keep` を書く
  - 第6章の受けの問題（`yose-uke`）は、問題作りの中でやねうら王に読ませ（`choice.ts`・`choiceWorker.ts`、読みは `choice.json`）、受けで負けず、ほかのどの手より300点以上よい局面だけ使う（読む局面の数が違うと100点ほどずれるので、150点より広く取る）
- **文の点検**（`content-audit/textCheck.ts`）: 使わない決まり文句（「取り返される駒はやめ」「逃げようとしても次に取れる」「逃げても助からない」「1マス以上離して打てば取られない」「角がまっすぐ」「飛車は歩のうしろなので、まだ利いていない」ほか）、「味方の◯」が盤にあるか、馬・龍の問題に角・飛車の文、「両取り」と言う問題で1手目の駒が2つに直接利いているか、「逃げ道がない」と言うのに逃げ先がないか、「成らずは王手にならない」が本当か、同じマスを2回書いていないか。正解が2つ以上ある問題（同じ手順のあとで自分の手が2通り以上）では、どの正解も指示文の駒・「打つ」「成る」「成らず」に合っているか、解説が一部の正解にしかない手を名前で言っていないか（アプリは1問に解説を1つしか持てず、どの正解を指しても同じ解説が出るため。全部の正解を書くか、手の名前を言わない）

## しくみ

| ファイル | すること |
|---------|---------|
| `content-audit/yaneuraou/usi.ts` | やねうら王を子プロセスで動かす（USI）。実行ファイル・評価ファイルの場所 |
| `content-audit/yaneuraou/kings.ts` | 玉がない局面に玉を置く（読むため。置いた玉は問題にはない） |
| `content-audit/yaneuraou/read.ts` | 1問を読む。moveTree を木にして手番ごとに MultiPV で読む |
| `content-audit/yaneuraou/judge.ts` | 読みから判定（問題なし・要確認・直すべき）と指摘を作る |
| `content-audit/yaneuraou/cache.ts` | 判定のキャッシュ（`verdicts.json`）と人が決めた扱い（`decisions.json`）。問題のかぎ |
| `content-audit/yaneuraou/audit.ts` | `pnpm audit:yaneuraou` の本体 |
| `lesson-autogen/soundness.ts` | 問題作りの確かめ。`yaneuraouIssue` で、直すべき・直すと決めた問題を落とす |
| `content-audit/yaneuraou/evasion.ts`・`evasionWorker.ts` | 第2章の王手のかわし方（応用・実戦）だけは、問題作りの中でやねうら王に読ませる。正解が、正解でないどの手より150点以上よく、正解でもう負け（-1500より悪い）でないものだけ使う。結果は `evasion.json`（リポジトリに入れる） |

- **問題のかぎ**: 局面（SFEN）・正解の手順（moveTree の手）・指示文から作る（sha1 の頭16文字）。どれかが変われば別の問題として読み直す
- **キャッシュ**: `verdicts.json` と `decisions.json` はリポジトリに入れる。問題作りはこの2つだけを読み、エンジンを動かさないので、やねうら王のない Mac でも同じシードなら同じ問題ができる
- **かわし方の読み（`evasion.json`）**: かわし方は「どちらも2000点以上の勝ち」の局面で差を問わないと、正解でない手のほうがよい問題が通ってしまった（第2章の 6-1[2]）。そこで、かわし方だけは勝ち負けの大きさにかかわらず差を見る。候補の局面ごとに1回（3秒ほど）読み、`evasion.json` に残す。問題作りはまずこれを読むので、残っている局面ならやねうら王がなくても同じ問題ができる。残っていない局面は、やねうら王がなければ確かめない（そのときは `audit:yaneuraou` で見る）
- **キャッシュを消すとき**: いまの問題にない「問題なし」の判定は `audit:yaneuraou` が消す。直すべき・要確認の判定と、`decisions.json` は消さない（作り直したときに同じ問題が戻らないように）
- **判定の目安**（水匠5、歩 ≒ 100点）: 最善と正解の差が 150点以内は問題なし、150〜300点は要確認、300点以上は直すべき。詰み（7手以内・王手の連続）は、正解で詰むか、正解でない王手で同じ速さ・より速く詰むか。相手の応手も同じ目安。どちらも 2000点以上の勝ち（負け）なら差は問わない。くわしくは `judge.ts` と調査の報告
- **玉のない局面**: 片方の玉がないときは置く場所を3通りにして読み、3つともに出る指摘だけを残す。両方の玉がないときは点数をあてにせず「参考」にする（判定は自作の駒の損得の読み `content-audit/auditCore.ts`）

## やねうら王を入れる

実行ファイルと評価ファイルは GPL なので、リポジトリには入れない。場所は環境変数で渡す（なければ既定の場所）。

| 環境変数 | 既定 | 中身 |
|---------|------|------|
| `YANEURAOU_BIN` | `~/.komaneko/yaneuraou/YaneuraOu` | やねうら王の実行ファイル（NNUE 版） |
| `YANEURAOU_EVAL_DIR` | `~/.komaneko/yaneuraou/eval` | 水匠5 の `nn.bin` のあるフォルダ |

入れ方（Apple Silicon の Mac。くわしくは ribboneel の `docs/research/yaneuraou-selfplay.md`）:

- 実行ファイル: GitHub の [YaneuraOu](https://github.com/yaneurao/YaneuraOu) のソースを `source/` で `make normal TARGET_CPU=APPLEM1` で作る（約25秒）か、リリースにある Mac 用の実行ファイルを使う。`~/.komaneko/yaneuraou/YaneuraOu` に置く
- 評価ファイル: 水匠5 の `nn.bin`（[get_suisho5_nn](https://github.com/HiraokaTakuya/get_suisho5_nn) で取り出す。64MB）を `~/.komaneko/yaneuraou/eval/nn.bin` に置く。`FV_SCALE=24` で読む（`usi.ts` が設定する）

ないときは、`audit:yaneuraou` は入れ方を出して、この点検だけ飛ばす（終わりのコード 0）。キャッシュにある判定の一覧は出す。

## 設定

Threads 1、USI_Hash 256、定跡なし、`GenerateAllLegalMoves`（歩・角・飛の不成も読む）。点数は手番の側から。
