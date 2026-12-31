# やねうら王どうしで戦法を決めた棋譜を作る（試作）

> これは最初の試作（`docs/research/yaneuraou-selfplay.md` の調査用）。くり返し使う仕組みは **`packages/api/scripts/kifu/yaneuraou/`**（戦法を1ファイルずつ定義・再開・捨てる・参考棋譜に取り込む）。

調べた結果と使い方の説明は `docs/research/yaneuraou-selfplay.md`。このフォルダは pnpm のワークスペースの外（`npm install` で入れる）。

## 用意

やねうら王の実行ファイルと評価ファイルは**リポジトリに入れない**。

```sh
# 1. やねうら王を作る（Apple シリコンの Mac。30秒ほど）
git clone --depth 1 https://github.com/yaneurao/YaneuraOu.git ~/yaneuraou-src
cd ~/yaneuraou-src/source
make -j4 normal TARGET_CPU=APPLEM1 YANEURAOU_EDITION=YANEURAOU_ENGINE_NNUE COMPILER=clang++
# → YaneuraOu-by-gcc ができる

# 2. 評価ファイル（水匠5、64MB）
mkdir -p ~/yaneuraou-eval
curl -L -o ~/yaneuraou-eval/nn.bin https://github.com/HiraokaTakuya/get_suisho5_nn/raw/master/suisho5_nn/nn.bin

# 3. このフォルダ
cd scripts/yaneuraou-selfplay && npm install
export YANEURAOU_BIN=~/yaneuraou-src/source/YaneuraOu-by-gcc YANEURAOU_EVAL_DIR=~/yaneuraou-eval
```

## 対局させる

```sh
npx tsx selfplay.ts --matchup shiken-vs-bougin --method C --games 5 --nodes 300000 --parallel 2 \
  --out ../../docs/research/yaneuraou-selfplay-kifu
npx tsx analyze.ts ../../docs/research/yaneuraou-selfplay-kifu   # RESULTS.md を作る
```

| 引数 | 意味 |
|---|---|
| `--matchup` | `shiken-vs-bougin` / `naka-vs-ibisha` / `yagura`（`plans.ts`） |
| `--method` | A = 序盤の手順を決めてから指させる。B = 序盤は手順に出てくる自分の手だけにしぼる。C = 最初の数手だけ決め、そのあと B |
| `--nodes` | 1手に読む局面の数（30万で約0.3秒） |
| `--parallel` | 同時に指す対局の数（1局でエンジン2つ、1スレッドずつ） |
| `--margin` | B・C で、しぼるとこの点数より悪くなるならしぼらない（既定 150） |
| `--random-until` / `--window` | この手数までは、いちばんよい手から window 点以内の手を確率で選ぶ（既定 60手・40点） |

## ほかの道具

- `make-book.ts`: `plans.ts` の手順から、やねうら王の定跡ファイル（`user_book1.db`）を作る。ShogiHome の連続対局などで、エンジン自身に手順どおり指させたいとき
- `board-svg.ts`: KIF の何手目かを盤面の図（SVG）にする。PNG にするなら `qlmanage -t -s 720 -o <フォルダ> <svg>`
- `classify.ts`: main の参考棋譜の戦型・囲いの判定（`kifu.classify.ts`）を写したもの
