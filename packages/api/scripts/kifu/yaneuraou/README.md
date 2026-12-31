# やねうら王で、戦法を決めた棋譜を作る

やねうら王どうしを対局させて、「居飛車の棒銀 vs 四間飛車」のように戦法を決めた棋譜を作り、参考棋譜（手元だけの DB）に入れる仕組み。
調べたこと・試作の結果は `docs/research/yaneuraou-selfplay.md`、仕組みの説明は `docs/designs/kifu-collection.md` の「やねうら王で作る棋譜」。

## 1. やねうら王を入れる（1回だけ）

やねうら王（GPLv3）と評価ファイル（水匠5、64MB）は**リポジトリに入れない**。手元の `~/.komaneko/yaneuraou` に入れる。

```sh
pnpm --filter @komaneko/api kifu:yaneuraou:setup
# → ~/.komaneko/yaneuraou/YaneuraOu（ソースから作る。30秒ほど）と eval/nn.bin（sha256 を確かめる）
```

- やねうら王は試して確かめたコミット（`setup.sh` の `YANEURAOU_COMMIT`）を作る。Apple シリコンは `APPLEM1`、Intel Mac は `APPLEAVX2`
- 評価ファイルは平岡さんが取り出した水匠5（[get_suisho5_nn](https://github.com/HiraokaTakuya/get_suisho5_nn)）。sha256 `768068f0…`
- 場所を変えるときは `YANEURAOU_HOME`（または `YANEURAOU_BIN`・`YANEURAOU_EVAL_DIR`）

## 2. 棋譜を作る

```sh
# 戦法の一覧
pnpm --filter @komaneko/api kifu:yaneuraou:generate --list

# 1つの戦法を 20 局（期待どおりの棋譜が 20 局になるまで。捨てた局は数えない）
pnpm --filter @komaneko/api kifu:yaneuraou:generate --strategy ibisha-bougin-vs-shiken --games 20

# すべての戦法。同時に2局（1局でエンジン2つ・1スレッドずつ）、1手30万局面
pnpm --filter @komaneko/api kifu:yaneuraou:generate --strategy all --games 20 --parallel 2 --nodes 300000

# 表を作る（output/REPORT.md）
pnpm --filter @komaneko/api kifu:yaneuraou:report

# 古い棋譜に「しぼり終わりの評価値」を足す（新しく作る棋譜には generate が書く）
pnpm --filter @komaneko/api kifu:yaneuraou:opening-eval
```

| 引数 | 既定 | 意味 |
|---|---|---|
| `--strategy` | | 戦法の key。`all` ですべて。カンマで区切って複数 |
| `--games` | 20 | 期待どおりの棋譜をこの数まで作る |
| `--parallel` | 2 | 同時に指す対局の数（CPU を使うので 2 くらいまで） |
| `--nodes` | 300000 | 1手に読む局面の数（30万で約0.3秒） |
| `--max-attempts` | games×3 | 試すのはここまで（期待どおりにならない戦法で回り続けないように） |
| `--margin` | 150 | しぼると、しぼらないときよりこの点数より悪くなるなら、しぼらずに指す |
| `--random-until` / `--window` | 60 / 40 | この手数までは、候補3手のうち、いちばんよい手からこの点数以内を確率で選ぶ |
| `--out` | `output` | 書き出すフォルダ |

- **途中から再開できる**: 止めてもう一度同じコマンドを動かすと、`output/<戦法>/state.json` を見て続きの種から作る
- **期待どおりでない局は捨てる**: 判定コード（`src/modules/admin/kifu/kifu.classify.ts`）で戦型・囲い・攻め方を見て、戦法の `expect` と違えば保存しない（捨てた数と理由は state.json と表に出る）
- 同じ種なら同じ棋譜になる（局面の数で止め、1スレッドで読むため）
- 1局は 30万局面で約25秒（同時に2局のとき）。2026-12-31 に 14 戦法 280 局を作ったときは約75分（100局で約27分）

## 3. 参考棋譜の DB に入れる

```sh
pnpm --filter @komaneko/api kifu:import-yaneuraou            # output のすべて
pnpm --filter @komaneko/api kifu:import-yaneuraou --strategy yagura
```

- 出典は `yaneuraou`（画面では「やねうら王（自作）」）。参考棋譜の一覧で、出典・戦法（やねうら王）・攻め方で絞れる
- 戦法の名前・作り方・1手の局面数・エンジンと評価ファイル・種も入れて、1局の画面に出す
- 同じ棋譜（戦法と種が同じ）は二度入れない。`KIFU_DATABASE_URL` が手元（localhost）でなければ動かない

## 4. 戦法を足す・直す

1戦法1ファイル（`strategies/<key>.ts`）。書いたら `strategies/index.ts` に並べ、`pnpm --filter @komaneko/api test scripts/kifu/yaneuraou` を通す（手順が読めて、手順どおりに指すと期待する戦型・囲い・攻め方になるかを確かめる）。

```ts
export default defineStrategy({
  key: 'ibisha-bougin-vs-shiken',        // 英小文字・数字・ハイフン。DB にも入る
  label: '居飛車の棒銀（舟囲い）vs 四間飛車（美濃）',
  group: 'taikou',                        // taikou | aiibisha | aifuri
  tags: ['入門 第7章', '棒銀'],            // 参考棋譜のタグにも入る
  sente: {
    label: '居飛車・舟囲い・棒銀',
    lines: [                              // 先手の手だけを順に。複数書くと分かれ（対局ごとに順に選ぶ）
      ['7六歩', '2六歩', '3八銀', '6八玉', '7八玉', '5六歩', '5八金右', '2五歩', '2七銀', '2六銀'],
    ],
  },
  gote: { label: '四間飛車・美濃', lines: [['3四歩', '4四歩', '4二飛', /* … */]] },
  fixedPlies: 6,          // はじめに決めて指す手数（両者合わせて）。戦型が決まるところまで
  restrictUntilPly: 40,   // この手数までは、手順に出てくる自分の手だけにしぼる
  expect: {               // できた棋譜で確かめること。違えば捨てる
    sente: { style: 'ibisha', castles: ['fune'], attack: 'bougin' },
    gote: { style: 'shiken', castles: MINO_CASTLES },
  },
})
```

- 手は KI2（`7六歩`・`5八金右`・`同銀`・`2三歩`（打））か USI（`7g7f`）で書く（1本の手順の中では混ぜない）
- 先手の手順と後手の手順を ▲△ 交互に並べて読む。分かれは全部の組み合わせが指せる手順になっていること
- しぼる手: `fixedPlies` より後ろの自分の手。順番はエンジンが選ぶが、同じマスを使う手は書いた順を守る（例: ▲６八飛 の前に ▲４八玉 は指さない）
- 期待どおりの割合が低い・勝率がどちらかに偏る戦法は、手順を見直す（`report.ts` の表）
  - まず表の「しぼり終わりの評価値」を見る。ここですでに傾いていれば、戦法の手順が片方に損（傾いていなければ、そのあとの指し方のせい）
  - 不利な側の `margin` を小さくする（`margin: { gote: 40 }`）。損な戦法の手を早めにやめるので傾きは減るが、囲いができずに捨てる局は増える
  - 定跡で指す受けの手が抜けていないかも見る（例: ゴキゲン中飛車の △３三角。抜けていると ▲２筋の歩を只で交換される）
  - 直したら、その戦法の `output/<key>/` を消して作り直す（state.json が残っていると続きから作る）

## 気をつけること

- やねうら王は GPLv3。エンジン・評価ファイルをアプリやサーバーに入れて配らない。作った棋譜（出力）はふつう GPL の対象にならない
- `go searchmoves` は定跡ファイルと一緒だと効かないことがあるので、定跡は使わない（`engine.ts`）
- 30万局面でも人間よりずっと強い。中盤からは初心者には難しい手順になる
