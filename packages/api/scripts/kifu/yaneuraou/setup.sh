#!/usr/bin/env bash
# やねうら王と評価ファイル（水匠5）を、リポジトリの外（既定 ~/.komaneko/yaneuraou）に入れる
#
#   pnpm --filter @komaneko/api kifu:yaneuraou:setup
#   YANEURAOU_HOME=/path/to/dir bash scripts/kifu/yaneuraou/setup.sh
#
# できるもの:
#   $YANEURAOU_HOME/YaneuraOu      実行ファイル（ソースから作る。Apple シリコンは APPLEM1、Intel Mac は APPLEAVX2、Linux は AVX2）
#   $YANEURAOU_HOME/eval/nn.bin    評価ファイル（水匠5。64MB。sha256 を確かめる）
#
# やねうら王は GPLv3。水匠5 の評価ファイルも GPL の実行ファイルに埋め込んで配られたもの。
# どちらもリポジトリに入れない・アプリやサーバーに入れて配らない（docs/research/yaneuraou-selfplay.md）。
set -euo pipefail

HOME_DIR="${YANEURAOU_HOME:-$HOME/.komaneko/yaneuraou}"
# 試して確かめたやねうら王のコミット（2026-12-30）
YANEURAOU_COMMIT="${YANEURAOU_COMMIT:-532a60ff21344703655ea7497ed3d709e985b5e9}"
NN_URL="https://github.com/HiraokaTakuya/get_suisho5_nn/raw/master/suisho5_nn/nn.bin"
NN_SHA256="768068f0d534a0603a5d38bcd143de6bbca820d5f1c95a14d40863e5b7892d76"

mkdir -p "$HOME_DIR/eval"
cd "$HOME_DIR"

# 1. ソースを取ってくる（決めたコミット）
if [ ! -d src/.git ]; then
  git clone --quiet --filter=blob:none https://github.com/yaneurao/YaneuraOu.git src
fi
git -C src fetch --quiet origin "$YANEURAOU_COMMIT" 2>/dev/null || git -C src fetch --quiet origin
git -C src checkout --quiet "$YANEURAOU_COMMIT"

# 2. 作る
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) TARGET=APPLEM1 ;;
  Darwin-x86_64) TARGET=APPLEAVX2 ;;
  *) TARGET="${YANEURAOU_TARGET:-AVX2}" ;;
esac
if [ ! -x YaneuraOu ] || [ "${REBUILD:-0}" = 1 ]; then
  echo "やねうら王を作ります（TARGET_CPU=${TARGET}）"
  make -C src/source -j4 normal TARGET_CPU="$TARGET" YANEURAOU_EDITION=YANEURAOU_ENGINE_NNUE COMPILER=clang++ > build.log 2>&1 \
    || { echo "作れませんでした。$HOME_DIR/build.log を見てください"; exit 1; }
  cp src/source/YaneuraOu-by-gcc YaneuraOu
fi

# 3. 評価ファイル（水匠5）
sha() { if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }
if [ ! -f eval/nn.bin ] || [ "$(sha eval/nn.bin)" != "$NN_SHA256" ]; then
  echo "評価ファイル（水匠5、64MB）を取ってきます"
  curl -fsSL -o eval/nn.bin.tmp "$NN_URL"
  mv eval/nn.bin.tmp eval/nn.bin
fi
if [ "$(sha eval/nn.bin)" != "$NN_SHA256" ]; then
  echo "評価ファイルの sha256 が合いません（$(sha eval/nn.bin)）"; exit 1
fi

# 4. 動くか確かめる
out=$({ printf 'usi\nsetoption name EvalDir value %s/eval\nsetoption name FV_SCALE value 24\nsetoption name Threads value 1\nsetoption name USI_Hash value 16\nisready\nposition startpos\ngo nodes 10000\n' "$HOME_DIR"; sleep 3; echo quit; } | ./YaneuraOu 2>&1 || true)
if echo "$out" | grep -q '^bestmove'; then
  echo "OK: $HOME_DIR/YaneuraOu と $HOME_DIR/eval/nn.bin（sha256 一致）"
else
  echo "やねうら王が手を返しませんでした"; echo "$out" | tail -5; exit 1
fi
