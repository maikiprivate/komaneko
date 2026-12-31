# 参考の棋譜を集める（管理画面）

管理画面（packages/admin）に、**レッスンを作るときの裏づけ**に使う実戦の棋譜を集めて、見て、数える場所を作るための設計。

- **状態（2026-12-31）**: オーナーの答え（「5. 決めたこと」）に合わせて、**段階1を作った**（「0. 段階1で作ったもの」）。メニュー名は「参考棋譜」。出典は Floodgate だけで、**手元の DB だけ**に置く（本番には置かない）

- きっかけ: 駒塾 第7章「戦法」（棒銀・美濃・四間飛車など）の中身が正しいか、出典が少ないことをオーナーが心配していた。「参考になる棋譜を集める仕組みが管理画面にあってもよさそう」
- いまのやり方: 第7章の事実確認表（`docs/content-plan/senpo-fact-check.md`、`feature/course-senpo`）では、本・連盟の記事（S）、プロの動画講座（V）に加えて、**Floodgate の 2025 年の棋譜 118,235 局を作業用のプログラムで数えた（K1〜K6）**。プログラムはリポジトリに入れていないので、数え直しや別の形を数えるたびに作り直しになる
- この仕組みでやりたいこと: 「この戦法は実戦でこう指されている」を、**いつでも管理画面で確かめられる**ようにする。数えた結果をレッスンの問題と結びつけて残す
- 見せるのは**管理画面だけ**。アプリの利用者には棋譜そのものを見せない（ここが、使ってよい棋譜の範囲を決めるときの大事な前提）

画面: 作った画面のスクリーンショットは `docs/designs/images/kifu-collection/screen-*.png`。設計のときの見本（数字はすべて見本）は同じフォルダの `list.png`・`import.png`・`view.png`（元の HTML は `mock.html`）

---

## 0. 段階1で作ったもの

### できること
- **Floodgate の 2025 年の棋譜をまとめて取り込む**スクリプト（手元の DB へ。途中で止めても続きから。同じ棋譜は飛ばす）
- 管理画面「参考棋譜」（手元だけ）
  - **一覧と絞り込み**: 戦型（先手・後手・どちらか）、形（相居飛車・対抗形・相振り飛車）、囲い（先手・後手・どちらか）、手数（以上・以下）、レーティング（両者とも R◯◯ 以上・以下）、対局日（日本時間）、勝敗、出典、対局者の名前。並びは新しい順・古い順・手数の多い順・少ない順。条件は URL に残る
  - **盤で再生**: 1手ずつ・最初・最後、← → キー、指し手の一覧から選ぶ、盤を回す。囲いが完成した手数へ飛べる。その局面の SFEN を出す
  - **1局の取り込み**（貼り付け・ファイル。KIF・KI2・CSA・USI・JKF。Shift_JIS のファイルも読む）。「読み取る」で中身（手数・結果・戦型・囲い・同じ棋譜があるか）を見てから保存。出典は必須。オーナーの答えで出典は Floodgate だけなので、今は使わなくてよい（作るのが軽かったので入れた）
- 戦型・囲いの自動判定（下の「戦型・囲いの決め方」）

### レーティングで絞る
- 「両者とも R◯◯ 以上」「両者とも R◯◯ 以下」。先手・後手の**両方**がその範囲に入る対局だけを出す
- **レーティングのない対局**（Floodgate の記録に `black_rate` / `white_rate` がないもの。片方でもない対局）は、レーティングを指定すると**出ない**。指定しなければ出る。画面の絞り込み欄の下にもそう書いた
- 手元の DB の分布（127,778 局。**低いほうの R** で数えた）:

| 低いほうの R | 局数 |
|---|---|
| 〜2000 | 30,917 |
| 2000〜3000 | 13,518 |
| 3000〜4000 | 44,600 |
| 4000〜 | 15,628 |
| 片方または両方なし | 23,115（先手なし 12,449・後手なし 12,418・両方なし 1,752） |

  1人ずつで見ると R の最小は −796、最大は 4787

### 本番に出さない仕組み（どちらにしたか）
**本番に影響しない形**にした。本番の DB にはテーブルも作らない。

- 参考棋譜は**別の DB**（`KIFU_DATABASE_URL`。例 `komaneko_kifu`）に置く。Prisma のスキーマ・移行も別（`packages/api/prisma/kifu/`）。本番の移行（`fly.toml` の `release_command = pnpm prisma migrate deploy`）は `prisma/schema.prisma` と `prisma/migrations` だけを見るので、参考棋譜の移行は流れない
- API（`/api/admin/kifu/*`）は、`KIFU_DATABASE_URL` があり、本番でない（`NODE_ENV` が production でなく、Fly の上 `FLY_APP_NAME` でもない）ときだけ登録する（`kifu.enabled.ts`）。本番では 404
- 参考棋譜の API のコードは本番のビルド（`packages/api/tsconfig.json` の `exclude`）に入れない。`app.ts` は文字列の変数で動的に読み込む。棋譜を読む部品 tsshogi は API の devDependencies
- 管理画面は、本番の API につないでいるとき（`lib/safety/apiEnv.ts` の判定）はメニューと画面（`/kifu`）を出さない。手元の API でも `KIFU_DATABASE_URL` がなければ、画面に「この API では参考棋譜を使えません」と出す

### 手元での使い方
```sh
# 1) DB を作る（Postgres.app など。名前は自由）
createdb komaneko_kifu
# 2) packages/api/.env に書く（コミットしない）
#    KIFU_DATABASE_URL="postgresql://$(whoami)@localhost:5432/komaneko_kifu?schema=public"
# 3) テーブルを作る・クライアントを作る（packages/api/generated/kifu-client。コミットしない）
npx pnpm@9.14.2 --filter @komaneko/api kifu:migrate
npx pnpm@9.14.2 --filter @komaneko/api kifu:generate
# 4) Floodgate の棋譜を落として確かめ、展開する（リポジトリの外に置く）
mkdir -p ~/Downloads/floodgate && cd ~/Downloads/floodgate
curl -LO https://wdoor.c.u-tokyo.ac.jp/shogi/archive/wdoor2025.7z
shasum -a 256 wdoor2025.7z   # 423504903f211316ec40f9c3d8dcc2e5faf392fc4d1334ede1489242a9d09baa（ダウンロードのページの値）
bsdtar -xf wdoor2025.7z      # 2025/ に 128,843 ファイル（2.2GB）
# 5) 取り込む（--dir で別のフォルダ、--limit 1000 で試しに少しだけ）
npx pnpm@9.14.2 --filter @komaneko/api kifu:import-floodgate
# 6) API と管理画面を起動すると、左のメニューに「参考棋譜」が出る
```
- 取り込みのスクリプトは、`KIFU_DATABASE_URL` が localhost でなければ動かない
- API の `pnpm test`・`pnpm typecheck` は、はじめに参考棋譜のクライアントを作る（DB はいらない。`KIFU_DATABASE_URL` がなくても動く）
- 参考棋譜を含めた型チェックは `pnpm --filter @komaneko/api typecheck`（`tsconfig.kifu.json`。tsshogi の型定義は NodeNext では読めないので、ここだけ Bundler で読む）

### 取り込んだ結果（2026-12-31、手元の Mac mini）
| 項目 | 値 |
|---|---|
| 元のファイル | `wdoor2025.7z`（351,630,898 バイト。sha256 はページの値と一致）。展開して 128,843 ファイル・2.2GB |
| 入れた棋譜 | **127,778 局**（対局日 2025-01-01〜2025-12-31 日本時間。平均 111 手） |
| 入れなかった棋譜 | 1,065 局（指し手が 1 つもない。始まる前に終わったもの）。読めなかった棋譜は 0 |
| かかった時間 | 約 125 秒（読む・戦型と囲いを決める・入れる。もう一度動かすと全部飛ばして 0.4 秒） |
| DB の大きさ | `komaneko_kifu` 全体で 199MB（`kifus` 192MB。うち索引 36MB） |
| 一覧の速さ | 絞り込みつきで 0.1 秒以内（手元の API） |
| 結果 | 先手勝ち 67,114・後手勝ち 57,318・引き分け 3,346 |
| 形 | 相居飛車 92,292・対抗形 33,709・相振り飛車 1,648・決めない 129（10手未満） |
| 先手の戦型 | 居飛車 111,105・四間飛車 4,944・中飛車 3,786・向かい飛車 3,786・三間飛車 3,362・その他の振り飛車 666 |
| 囲い（先手と後手を合わせて） | 舟囲い 12,484・本美濃 4,971・穴熊 4,652・片美濃 4,469・銀冠 2,615・矢倉 2,481・高美濃 2,303・木村美濃 925・金無双 22・なし 220,634 |

コンピュータどうしの対局なので、居飛車が多く、決まった囲いに組まない対局がほとんど（「なし」が多い）。人の実戦の割合の目安にはならない（「1. 棋譜をどこから集めるか」）。

### 戦型・囲いの決め方（`packages/api/src/modules/admin/kifu/kifu.classify.ts`）
平手からの棋譜だけを見る。目安なので、一覧・画面では「自動」と書いている。
- **戦型**: はじめからいた飛車が、**30手目までに自陣の２段目（先手なら８段目）で最後にいた筋**。先手は５八＝中飛車、６八＝四間飛車、７八＝三間飛車、８八＝向かい飛車、９八＝その他の振り飛車、１〜４筋＝居飛車（後手は盤を回して同じ）。浮き飛車（２六飛から横へ など）や、途中で通っただけの筋は数えない。10手未満の棋譜と、30手目までに読めない手がある棋譜は決めない
- **形**: 両方居飛車＝相居飛車、片方だけ振り飛車＝対抗形、両方振り飛車＝相振り飛車
- **囲い**: 80手目までに、決めたマスに決めた駒がそろった形のうち、いちばん進んだもの（と、初めてそうなった手数）。先手から見た形（後手は盤を回す）:

| 囲い | 形 | 進み具合 |
|---|---|---|
| 舟囲い | 玉７八・金５八・金６九 | 1 |
| 片美濃 | 玉２八・銀３八・金４九（５八・４七に金がない） | 2 |
| 金無双 | 玉２八・銀３八・金４八・金５八 | 2 |
| 本美濃 | 片美濃＋金５八 | 3 |
| 木村美濃 | 玉２八・銀４七・金３八 | 3 |
| 矢倉（金矢倉） | 玉８八・銀７七・金７八・金６七 | 3 |
| 高美濃 | 玉２八・銀３八・金４九・金４七・歩４六 | 4 |
| 銀冠 | 玉２八・銀２七・金３八 | 5 |
| 穴熊 | 玉９九・香９八・銀８八、または 玉１九・香１八・銀２八 | 5 |

片美濃・本美濃・高美濃は第7章の事実確認（`senpoFactCheck.ts`）と、舟囲い・矢倉・穴熊は囲いのレッスン（`castleBuild.ts`）と同じ形。

- **攻め方**（居飛車の側だけ）: はじめから３九（後手は７一）にいた銀が、**50手目までに通ったマス**で決める（先手から見たマス）。

| 攻め方 | 決め方 |
|---|---|
| 棒銀 | 銀が２筋の６段目より前、または１筋の５段目より前へ出た |
| 斜め棒銀 | 銀が５七に出て、そのあと４六へ |
| 早繰り銀 | 銀が３七に出て、そのあと４六へ |
| ４五歩早仕掛け | 相手が振り飛車で、自分の歩が４五に立ったことがある（銀はどちらでもよい。早仕掛けは５七銀**左**なので右の銀では決めない） |
| 腰掛け銀 | 銀が５六に出た |

上から順に見て、最初に当たったものにする。どれでもなければ空。

### ファイル
| 場所 | 中身 |
|---|---|
| `packages/api/prisma/kifu/` | 参考棋譜の DB のスキーマ・移行・Prisma の設定 |
| `packages/api/src/modules/admin/kifu/` | API（router・service・repository・schema）、棋譜を読む `kifu.parse.ts`、戦型・囲いの `kifu.classify.ts`、再生の `kifu.replay.ts`、出すかどうかの `kifu.enabled.ts` |
| `packages/api/scripts/kifu/import-floodgate.ts` | Floodgate の一括取り込み |
| `packages/api/scripts/kifu/yaneuraou/` | やねうら王で戦法を決めた棋譜を作る（用意・戦法の定義・生成・結果の表・取り込み）。できた棋譜は `output/` |
| `packages/admin/src/pages/kifu/` | 一覧 `KifuList`・再生 `KifuView`・取り込み `KifuImport` |
| `packages/admin/src/lib/kifu/kifu.ts`・`src/api/kifu.ts` | 名前の表・URL の条件・メニューを出すか、API クライアント |

### API（管理者だけ・手元だけ）
| メソッド | パス | 説明 |
|---|---|---|
| GET | /api/admin/kifu | 一覧（`style`・`styleSide`・`matchup`・`castle`・`castleSide`・`attack`・`attackSide`・`strategy`・`minMoves`・`maxMoves`・`minRate`・`maxRate`・`from`・`to`・`result`・`source`・`q`・`sort`・`page`・`perPage`）。ページ指定方式 |
| GET | /api/admin/kifu/counts | 件数（出典ごと） |
| GET | /api/admin/kifu/strategies | やねうら王で作った棋譜の戦法と局数 |
| GET | /api/admin/kifu/:id | 1局（手ごとの局面 `replay` つき） |
| POST | /api/admin/kifu/preview | 棋譜を読むだけ（保存しない） |
| POST | /api/admin/kifu | 1局を取り込む（出典は必須。同じ棋譜は 409） |
| DELETE | /api/admin/kifu/:id | 消す（画面では手で入れた棋譜だけに出す） |

### やねうら王で作った棋譜（`packages/api/scripts/kifu/yaneuraou/`）
実戦の棋譜（Floodgate）とは別に、**戦法を決めて**やねうら王どうしで指させた棋譜を作り、出典「やねうら王（自作）」（`source = 'yaneuraou'`）として同じ DB に入れる。レッスンの見本にしたい戦法（第7章「戦法」・初級「急戦と受け」）の棋譜が、実戦からは選びにくいため。調べた経緯は `docs/research/yaneuraou-selfplay.md`、使い方・戦法の書き方は同じフォルダの `README.md`、作った結果の表は `docs/research/yaneuraou-strategies.md`。

- **やり方**: 戦法ごとに1ファイル（`strategies/*.ts`）。両方の側の「指したい手」（枝分かれも書ける）を書く。はじめの数手は決めた手を指し、そのあと決めた手数まではやねうら王に「残りの指したい手のうち、いま指せる手」だけを読ませる。自由に読んだ手が大きく（既定 150 点。戦法ごと・側ごとに変えられる）よければ、その手で外れてよい。そこから先は自由。60手目までは、よい手の近くから重みつきで選ぶ。30手目までは飛車を振り直さない
- **捨てる**: 指し終えた棋譜を上の決め方で分け、戦法ファイルの「期待」（戦型・囲い・攻め方）と違えば捨てる。捨てた数と理由は `state.json` と出力に出る
- **続きから**: `state.json` に作った局と試した種を書く。同じコマンドで足りない分だけ作る
- **棋譜に残すもの**: 戦法（`strategy`・`strategyLabel`）、作り方（`genMethod`）、エンジンと評価ファイル（`genEval`）、1手の読み（`genNodes`）、種（`genSeed`）。再生画面の「やねうら王で作った棋譜」の欄に出す
- **やねうら王と評価ファイルはリポジトリに入れない**（`~/.komaneko/yaneuraou/`。`setup.sh` が決めたコミットで作り、水匠5 の nn.bin を落として sha256 を確かめる）。できた棋譜はエンジンの出力で、GPL は出力にはふつう及ばない（くわしくは `docs/research/yaneuraou-selfplay.md`）
- 一覧で「出典」と「戦法（やねうら王）」で絞れる

```sh
# 用意（1回。Apple シリコンの Mac で数分）
npx pnpm@9.14.2 --filter @komaneko/api kifu:yaneuraou:setup
# 作る（戦法を1つ、カンマ区切り、または all）
npx pnpm@9.14.2 --filter @komaneko/api kifu:yaneuraou:generate -- --strategy ibisha-bougin-vs-shiken --games 20 --parallel 2 --nodes 300000
# 結果の表（output/REPORT.md）
npx pnpm@9.14.2 --filter @komaneko/api kifu:yaneuraou:report
# 手元の参考棋譜 DB に入れる（同じ棋譜は飛ばす）
npx pnpm@9.14.2 --filter @komaneko/api kifu:import-yaneuraou
```

### 段階1でやっていないこと
- 局面の表（`KifuPosition`）・「この局面は何局・次の手」・レッスンとのつながり（段階2）
- 棋譜のバックアップ（Floodgate はスクリプトで入れ直せるので、今はいらない）
- 戦型・囲い・タグを画面で直すこと

---

## 1. 棋譜をどこから集めるか

### 先に: 棋譜と権利の考え方（やさしく）

- 将棋の棋譜（指し手の並び）は、**著作物ではない**という考えが多数派。ただし法律の扱いはまだはっきりしていない。プロの棋譜を使った動画をめぐる裁判では、大阪地裁（2024年1月）が「公表された客観的事実で、原則自由に使える」「主催者が一方的に決めたガイドラインには法的な効力がない」としたが、大阪高裁（2025年1月30日）で結論が逆になった。竜王戦の棋譜をめぐる別の裁判では、主催者（新聞社）の請求が一部認められた
- 著作権とは別に、**サービスの利用規約は「約束（契約）」として守る必要がある**。将棋ウォーズのように「棋譜はうちのもの、私的な利用だけ」と書いてあるところは、著作物かどうかに関係なく、規約で縛られる
- 本の**文章（解説）には著作権がある**。手順（何手目に何を指したか）を自分で並べて「出典: 本の名前・ページ」とメモするのはよいが、解説の文を写さない
- 数えた結果（「四間飛車の 56% が先に６六歩を指していた」のような数字）は事実なので、レッスンの裏づけに書いてよい

### 候補ごとのまとめ

| 入手先 | 使ってよいか | 取り方 | おすすめ |
|---|---|---|---|
| **オーナーが手で入れる**（自分の対局、本・動画を見ながら自分で並べた手順） | ○ 自分の対局は問題なし。本・動画の手順は「手順だけ・出典をメモ・解説文は写さない」なら、内部の参考として問題は小さい | KIF・KI2・CSA を貼る、またはファイルを上げる | **いちばんのおすすめ**。人の実戦・入門書の考え方に近い |
| **Floodgate**（コンピュータ将棋の対局場。東京大学 wdoor） | ○ トップページに「棋譜や shogi-server のログは、公開されています」。利用条件・ライセンスの文はない（禁止も書いていない）。出典として「floodgate（wdoor）」と書く | 年ごとの 7z（2008〜2026年。1つ 59〜352MB。sha256 つき、GitHub にも同じもの）。その月の分は `/shogi/x/thismonth/` に1局1ファイルの CSA | **おすすめ**。数が多く、形式がそろっていて、すでに事実確認表で使っている。ただし**コンピュータどうし**なので、人の実戦と割合がちがう（例: 四間飛車への棒銀は 0.3% しかない）。「実戦でよく指される形か」の目安にとどめ、本・連盟の出典を先にする |
| **Lishogi**（オープンソースの将棋サイト） | △ 規約では「投稿・作った内容の権利は利用者にある（Lishogi は利用の許諾を受ける）」。**オーナー自身の対局ならよい**。他人の対局をまとめて集めるのは、その人の権利なので避ける。チェスの Lichess と違い、まとめて落とせる公開データベース（CC0）は見つからなかった | 対局ページの「エクスポート」から KIF・CSA を1局ずつ。サーバーに無理な負担をかけないこと（規約） | 自分の対局を入れる手段として ○ |
| **将棋ウォーズ**（HEROZ） | × 規約（第6条3項）で「棋譜を含む」情報の権利は HEROZ にある。第7条3項で「個人としての私的使用以外の目的」での利用は許可がいる。サーバーに負担をかける・大量にアクセスする行為も禁止 | アプリで1局ずつ見られるだけ | **避ける**。他人の棋譜はもちろん、自分の対局でも、アプリ作りの資料にするのは「私的使用」を越えると読まれるおそれがある。オーナーが見て勉強するのはよいが、取り込まない |
| **将棋倶楽部24** | × **2025年12月31日に終了**（公式サイトに「将棋倶楽部２４は終了しました」）。棋譜検索はもともと有料会員だけ | もう取れない | 使えない |
| **プロの公式戦**（日本将棋連盟・新聞社などの主催） | △〜× 連盟の「棋譜利用のガイドライン」は棋戦ごと。主催者が「独占的に利用する権利および利用を許諾する権利」をもつとする。家庭内の私的利用は自由。名人戦は、個人のブログ・SNS なら1局につき盤面図1図・指し手10手まで申請なしでよい。それより多い利用・ネットサービス・商用は申請と料金がいる | 中継サイトを見て手で並べる（大量に取るのは不可） | **避ける**（集めない）。→ オーナーの答え: **入れない**。プロの考え方は本や連盟の記事を出典にする（「5. 決めたこと」） |
| 個人のまとめサイト・棋譜データベース | △ 出どころがはっきりしないものが多い | — | 避ける（事実確認表でも裏づけに数えていない） |

**おすすめの組み合わせ**: オーナーが手で入れる棋譜（人の実戦・入門書の手順）＋ Floodgate（数を数える目安）。アプリには棋譜を出さず、管理画面の中だけで使う。

調べたもの（2026-12-31）: Floodgate トップ（http://wdoor.c.u-tokyo.ac.jp/shogi/ ）とダウンロードの案内（/shogi/docs/archive）、Lishogi の規約（https://lishogi.org/terms-of-service ）と開発者向けページ、将棋ウォーズの規約（https://shogiwars.heroz.jp/wars-terms.html 令和2年11月27日改定）、将棋倶楽部24（https://www.shogidojo.net/ ）、日本将棋連盟の棋譜利用のガイドライン（https://www.shogi.or.jp/kifuguideline/ ）、裁判の報道・解説（弁護士ドットコム、Westlaw Japan のコラム）。Floodgate からは形式の確認のために今月の棋譜を3局だけ読んだ（CSA。1局 600B〜34KB。コメントに読み筋が入るので大きい。手だけなら1手 7 文字ほど）。

---

## 2. 管理画面でできること（案）

左のメニューに「棋譜」を足す（レッスン・詰将棋と並べる）。

### 取り込み（`import.png`）
- **貼り付け**: KIF・KI2（KIF2）・CSA・USI（`position startpos moves ...`）。1つの欄に何局あってもよい
- **ファイル**: `.kif` `.kifu` `.ki2` `.csa`。まとめて何ファイルでも。文字コードは Shift_JIS と UTF-8 の両方を読む（KIF は Shift_JIS が多い）
- **Floodgate**: 年ごとの 7z は大きい（数百MB）ので、画面からではなく**手元のスクリプト**で取り込む（詰将棋の `pnpm import:tsumeshogi` と同じやり方）。戦型や手数で絞って入れられるようにする
- 保存の前に「読み取った結果」を見せる: 局の数、手数・結果、**全部の手がルールどおりか**（二歩・王手放置などがあれば何手目か）、自動で決めた戦型・囲い、同じ棋譜がすでにあるか
- **出典は必ず書く**（種類: 自分の対局／本の手順／動画の手順／Floodgate／そのほか。本ならページ、動画なら URL と時間）

### 一覧と絞り込み（`list.png`）
- 絞り込み: 出典、先手・後手の戦型、囲い、手数、タグ、対局者・メモの言葉
- 数の見出し: ぜんぶ／人の対局／Floodgate／レッスンにつないだ局面

### 盤で再生（`view.png`）
- いまの管理画面の盤（`components/shogi/ShogiBoardWithStands.tsx`）で、1手ずつ進める・戻す。指し手の一覧を押すとその局面へ
- KIF で書き出す（ほかのソフトで見るため）

### 「この局面は何局で出てきて、次にどう指されたか」
- 盤に出ている局面と**同じ局面**（駒の並び・持ち駒・手番が同じ。何手目かは見ない。手順がちがっても同じ局面なら数える）が、ほかの棋譜に何局あるか。次の手ごとの局数・割合・そのあと先手が勝った割合
- 出典ごとに分けて見られる（人の対局と Floodgate を混ぜない。混ぜると Floodgate の数に埋もれる）
- 「局面で探す」: SFEN を貼る、または盤で駒を並べて探す。**レッスンの問題の編集画面から「この局面を棋譜で探す」**も押せるようにする

### 「形」で探す（段階3）
- レッスンの問題の局面は、型から組み立てた局面なので、実戦と**まったく同じ局面にはまずならない**（相手の手が端歩などに置きかえてある）。そこで「先手の玉が２八・銀が３八・金が４九」のように、**決めたマスの駒だけ**で探す。事実確認表の K1〜K6 はこの数え方。これを管理画面でできるようにすると、事実確認表の数字をいつでも数え直せる

### タグとメモ
- 自由なタグ（「棒銀」「第7章」など）とメモ。自動で決めた戦型・囲いは別の欄（手で直せる）

### レッスンと結ぶ
- 棋譜の局面（または形）と、レッスンの問題をつなぐ。「何の裏づけか」の一言と、事実確認表の記号（K4 など）を書ける
- レッスンの問題の編集画面にも「この問題の裏づけ（棋譜）」として出す

### 戦型・囲いを自動で決められるか（リポジトリを見て）

| やりたいこと | 使えるもの | できるか |
|---|---|---|
| 棋譜（KIF・KI2・CSA）を読む | リポジトリには**読む部品はない**（書き出す `toKif` は `packages/api/scripts/tsumeshogi/analyze.ts` にある）。外の部品 **tsshogi**（MIT ライセンス、依存なし。将棋ソフト ShogiHome の作者のもの。KIF・KI2・CSA・JKF・USEN・SFEN を読み書き）が使える | ○。tsshogi を使えばすぐ。自分で書くと KI2 の「同」「右・左・上・引・寄・直」「成・不成」などで2〜3日かかる |
| 手がルールどおりか | 管理画面の `lib/shogi/rules.ts`（`getAllLegalMoves`）、アプリの `lib/cpu/engine/position.ts`（速い合法手生成）。tsshogi にもある | ○ |
| 同じ局面を見分ける | SFEN（`lib/shogi/sfen.ts` の `boardStateToSfen`）から手数を外した文字。アプリのエンジンには局面のハッシュ（`position.ts` の hashLo/hashHi）もある | ○ |
| 戦型（四間飛車・中飛車・三間・向かい・居飛車・相振り） | 事実確認表と同じ決め方: 「飛車が 30 手目までにどの筋へ行ったか」（先手は５八＝中飛車、６八＝四間飛車、７八＝三間、８八＝向かい。後手は５二・４二・３二・２二）。作るときに「自陣の２段目で最後にいた筋」にした（１二を通って６二へ行く手順を振り飛車と数えないため） | ○（段階1で作った）。角交換・早石田などの細かい名前は段階3、または手でタグ |
| 囲い（片美濃・本美濃・高美濃・木村美濃・舟囲い・矢倉・穴熊・銀冠・金無双など） | 決めたマスに決めた駒がいるか。`packages/admin/scripts/lesson-autogen/patterns/castleBuild.ts` の `CASTLES`（美濃・舟・矢倉・穴熊の完成形）と、`feature/course-senpo` の `senpoFactCheck.ts`（片美濃・木村美濃の形）がそのまま使える。後手は盤を回して同じ表で見る | ○。「初めてその形になった手数」も残す |
| 棒銀・斜め棒銀・６五歩のような「手の特徴」 | 「どの駒（初めにいたマスで見分ける）がどこへ行ったか」。事実確認表の数え方と同じ | ○（段階2で決まったものだけ。自由な形は段階3） |
| 形勢（どちらがよいか） | アプリの CPU エンジン（αβ探索）はあるが、入門向けの強さなので評価はあてにならない | ×（使わない。誤解のもと） |

自動の判定は**目安**として出し、一覧では「（自動）」と書く。手で直したものは直したほうを使う。

---

## 3. データの持ち方

### Prisma のモデル案

段階1で作ったのは `Kifu` の表だけ（実際のスキーマは `packages/api/prisma/kifu/schema.prisma`。下の案から `features` などを外し、レーティング・形・囲いの手数を足した）。`KifuPosition`・`KifuLessonLink` は段階2の案。置き場所は本番の DB ではなく、手元だけの参考棋譜の DB。

```prisma
// 参考の棋譜（管理画面だけで使う。アプリには出さない）
model Kifu {
  id          String    @id @default(uuid())
  sourceKind  String    @map("source_kind")   // own（自分の対局）| book（本の手順）| video（動画の手順）| floodgate | lishogi | other
  sourceNote  String    @default("") @map("source_note") // 本の名前とページ、URL など（必ず書く）
  sourceRef   String?   @unique @map("source_ref")      // 出どころの目印（Floodgate の対局名など）。同じ棋譜を二度入れない
  startSfen   String    @map("start_sfen")    // はじめの局面（平手ならふつうの初期配置）
  moves       String[]                         // 指し手（USI）
  moveCount   Int       @map("move_count")
  result      String    @default("unknown")   // sente | gote | draw（千日手など）| unfinished（途中まで）| unknown
  endReason   String    @default("")  @map("end_reason") // 投了・千日手・時間切れ など
  senteName   String    @default("")  @map("sente_name")
  goteName    String    @default("")  @map("gote_name")
  playedAt    DateTime? @map("played_at")
  isHuman     Boolean   @default(true) @map("is_human") // 人の対局か（Floodgate は false）
  // 自動で決めたもの（手で直したら manual に true）
  senteStyle  String?   @map("sente_style")   // shiken | naka | sankan | mukai | ibisha | ...
  goteStyle   String?   @map("gote_style")
  senteCastle String?   @map("sente_castle")  // kata-mino | hon-mino | taka-mino | fune | ...
  goteCastle  String?   @map("gote_castle")
  features    Json      @default("{}")        // { "bogin": 22, "6g6f-first": 3, ... } 特徴とそれが出た手数
  manual      Boolean   @default(false)       // 戦型・囲いを手で直したか
  tags        String[]  @default([])
  note        String    @default("")
  rawText     String?   @map("raw_text")      // 手で入れたときの元の文（Floodgate は入れない）
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")

  positions KifuPosition[]

  @@index([sourceKind])
  @@index([senteStyle, goteStyle])
  @@map("kifus")
}

// 棋譜の各局面（「この局面は何局で出たか・次に何が指されたか」を数えるため）
model KifuPosition {
  kifuId      String  @map("kifu_id")
  ply         Int                              // 何手目のあとの局面か（0 = はじめ）
  positionKey String  @map("position_key")    // SFEN から手数を外したもの（駒の並び＋手番＋持ち駒）
  nextMove    String? @map("next_move")       // 次に指された手（USI）。最後の局面は null

  kifu Kifu @relation(fields: [kifuId], references: [id], onDelete: Cascade)

  @@id([kifuId, ply])
  @@index([positionKey])
  @@map("kifu_positions")
}

// レッスンの裏づけ（棋譜の局面とレッスンの問題を結ぶ）
model KifuLessonLink {
  id          String   @id @default(uuid())
  lessonKey   String   @map("lesson_key")     // Lesson.key（取り込み直しても変わらない目印）
  problemSfen String?  @map("problem_sfen")   // どの問題か（問題には変わらない目印がないので、局面で覚える）
  positionKey String?  @map("position_key")   // 結んだ棋譜の局面（局面で結ぶとき）
  pattern     Json?                            // 形で結ぶとき（{ "sente": { "2h": "K", "3h": "S", "4i": "G" } } など。段階3）
  kifuId      String?  @map("kifu_id")        // 特定の1局を挙げるとき
  claim       String   @default("")           // 何の裏づけか（「棒銀には６七銀で角の頭を守る」）
  factCheckRef String  @default("") @map("fact_check_ref") // 事実確認表の記号（K4 など）
  createdAt   DateTime @default(now()) @map("created_at")

  @@index([lessonKey])
  @@index([positionKey])
  @@map("kifu_lesson_links")
}
```

- 戦型・囲いの名前は文字の ID で持ち、表示名は管理画面の表で決める（あとで種類を足しやすい）
- `KifuPosition` は数を数えるためだけの表。**どこまでの手数を入れるか**で大きさが大きく変わる（下）
- レッスンとのつながりは `Lesson.key`（取り込み直しても変わらない）で持つ。問題には変わらない目印がないので、問題の局面（SFEN）で覚える。問題の局面が変わったら「つながりが切れた」と出す

### 容量の見積もり

1局の棋譜（`kifus` の1行）は、手が USI で 1手 5 文字ほど・平均 110 手として **約 1KB**。

| 入れる量 | 棋譜（kifus） | 局面（kifu_positions。SFEN の目印と索引込みで1行 約 250B） |
|---|---|---|
| 手で入れる 100 局（全部の手） | 0.1MB | 約 3MB |
| Floodgate から戦型で絞って 1 万局（はじめの 60 手） | 10MB | 約 150MB |
| Floodgate の 2025 年ぜんぶ 11.8 万局（はじめの 60 手） | 120MB | 約 1.8GB |
| 同じ（全部の手。平均 110 手） | 120MB | 約 3.3GB |

- **実際（段階1）**: Floodgate の 2025 年 127,778 局で、`kifus` は 192MB（指し手を USI の配列で持つ。索引 36MB）。上の見積もり（1局 約 1KB）より大きいのは、Postgres の配列と行の見出しの分
- 本番の DB は Fly の Managed Postgres の **Developer プラン（いちばん小さい）**。Floodgate をまとめて入れる量ではない
- そこで、**Floodgate はオーナーの手元の DB だけ**に入れ、本番には入れない案をすすめた（オーナーの答えは、さらに進めて全部手元）。管理画面は手元でも動くので、手元で数えて、結果（数字とレッスンとのつながり）だけ本番へ持っていけば足りる
- 局面の目印を SFEN の文字でなく 64 ビットのハッシュにし、棋譜の ID を数字にすると、局面の表はおよそ半分以下になる。まずはわかりやすい SFEN で始め、大きくなってから考える

### いまのコンテンツとのつながり

- **レッスン**: 上の `KifuLessonLink`。レッスンの問題の編集画面（`pages/lesson/ProblemEdit.tsx`）に「この局面を棋譜で探す」「この問題の裏づけ」を足す。バックアップ（レッスンの書き出し・取り込み）には入れず、棋譜の書き出しに入れる（`{ meta, items }` の JSON。ほかのバックアップと同じ形）
- **詰将棋**: 直接はつながない。将来、棋譜の終盤から詰みの局面を探して詰将棋の候補にする（いまの元データ `mate3.sfen` なども実戦の終盤）ことはできるが、今回はやらない
- **事実確認表**: 表の K の数字を、この仕組みで数え直せるようにする（段階3）。表には「管理画面の棋譜で数えた（数えた日・条件）」と書けばよくなる
- **アプリ**: 何もしない（棋譜はアプリに出さない）

---

## 4. 段階案

作業量は、Claude といっしょに作ったときの目安（いままでの機能、例えば詰将棋の管理画面との比較）。

### 段階1（最小）: 手で貼って、見られる — 約 3〜4 日 → **作った（2026-12-31）。中身はオーナーの答えに合わせて変えた（「0. 段階1で作ったもの」）**
- `Kifu` の表（`KifuPosition` はまだ）と管理者用 API（一覧・1局・取り込み・編集・削除）
- 棋譜を読む部品（tsshogi）を管理画面と API の両方に入れる。管理画面で読み取って見せ、API でもう一度読んで確かめてから保存
- 画面: 一覧（出典・手数・タグ・言葉で絞り込み）、取り込み（貼り付け・ファイル。出典は必須）、盤で再生、タグ・メモ
- 戦型・囲いはこの段階では**手でつけるタグ**だけ（自動の判定は段階2）
- できるようになること: 本や動画の手順、自分の対局を「出典つきで」残して、いつでも盤で見返せる

### 段階2（次）: 数える・レッスンと結ぶ — 約 5〜7 日
- `KifuPosition` と `KifuLessonLink` の表
- 戦型・囲い・決まった「手の特徴」の自動判定（将棋のロジックなのでテスト先行で作る。`castleBuild.ts`・`senpoFactCheck.ts` の形を使う）
- 「この局面は何局・次の手は何か」（出典ごとに分けて）、局面で探す
- レッスンの問題の編集画面から探す・結ぶ。棋譜の画面に「つながっているレッスン」
- Floodgate の年ごとの棋譜を手元の DB に入れるスクリプト（戦型・手数で絞る。はじめの 60 手まで）
- 棋譜の書き出し・取り込み（バックアップ）
- できるようになること: 「第7章のこの説明は、実戦で何局・何%」を管理画面で見て、問題に結びつけて残せる

### 段階3（先）: 自動で取り込む・形で数える — 約 4〜6 日
- 「形」で探す（決めたマスの駒だけで探す。事実確認表の K1〜K6 の数え方を画面で）
- Floodgate のその月の棋譜を、決まった日に取り込む（手元で動かすスクリプトを定期実行。GitHub Actions などで本番に入れるのは、容量の点から本番に入れると決めたときだけ）
- Lishogi の自分の対局を、ユーザー名から取り込む（公開の API を、サーバーに負担をかけない間隔で）
- 事実確認表の K の数字を、画面から数え直して書き出す

---

## 5. 決めたこと（オーナーの答え 2026-12-31）

| 項目 | 決めたこと |
|---|---|
| 出典 | **Floodgate だけ** |
| 置き場所 | **全部手元だけ**（本番には置かない。本番の管理画面・API にもメニューと API を出さない） |
| プロの公式戦 | **入れない**（プロの考え方は本や連盟の記事を出典にする）。プロの公式戦を取り込む流れは作らない |
| 範囲と時期 | **段階1だけ、リリース前に** |
| Floodgate の量 | **2025 年分ぜんぶ**（約 12 万局。入れたのは 127,778 局） |
| 棋譜を読む部品 | **tsshogi**（MIT ライセンス） |
| メニューの名前 | **参考棋譜** |
| 戦型・囲いの自動判定 | **設計書の案のとおり**（戦型 6 種・形 3 種・囲い 9 種。「0. 段階1で作ったもの」の表） |

まだ決めていないこと（段階2を始めるときに聞く）: レッスンとどう結ぶか（局面・形で結ぶか、1局を挙げるか）、Floodgate を何年分にするか、手で入れる棋譜（自分の対局など）を出典に足すか。

設計のときに出した選択肢（参考）:
- 置き場所: A 手で入れた棋譜は本番・Floodgate は手元／**B 全部手元（選ばれた）**／C 全部本番
- 出典: 手で入れる／**Floodgate（選ばれた）**／Lishogi の自分の対局。将棋ウォーズ・プロ公式戦は集めない
- プロ公式戦: **A 入れない（選ばれた）**／B 数十手まで手で／C 主催者に申請
- 部品: **A tsshogi（選ばれた）**／B 自分で書く
- 範囲: **A 段階1だけ・リリース前（選ばれた）**／B 段階1と2／C 段階3まで
- Floodgate の量: A 関係する戦型だけ／**B 2025 年ぜんぶ（選ばれた）**／C 何年分も

---

## 6. 画面

### 作った画面（段階1。手元の API と Floodgate 2025 の棋譜）

| 画面 | ファイル |
|---|---|
| 一覧（何も絞り込まない。127,778 局） | `docs/designs/images/kifu-collection/screen-list.png` |
| 絞り込み（先手の四間飛車・先手の本美濃・対抗形・80手以上・2025年7〜12月・先手勝ち → 119 局） | `docs/designs/images/kifu-collection/screen-filter.png` |
| レーティング（四間飛車・両者とも R3000 以上 → 4,649 局） | `docs/designs/images/kifu-collection/screen-rating.png` |
| 盤で再生（先手四間飛車・本美濃が 21 手目で完成した局面） | `docs/designs/images/kifu-collection/screen-view.png` |
| 1局の取り込み（KIF を貼って「読み取る」を押したところ） | `docs/designs/images/kifu-collection/screen-import.png` |

![一覧](images/kifu-collection/screen-list.png)
![絞り込み](images/kifu-collection/screen-filter.png)
![レーティング](images/kifu-collection/screen-rating.png)
![盤で再生](images/kifu-collection/screen-view.png)
![1局の取り込み](images/kifu-collection/screen-import.png)

### やねうら王で作った棋譜の画面（手元の API。Floodgate 499 局と、やねうら王の棋譜を入れたところ）

| 画面 | ファイル |
|---|---|
| 一覧（出典「やねうら王（自作）」・戦法「居飛車の棒銀 vs 四間飛車」で絞る → 20 局。行に戦法の名前と、居飛車の側の攻め方「棒銀」） | `docs/designs/images/kifu-collection/yaneuraou-list.png` |
| 盤で再生（19手目 ▲２六銀。右に「やねうら王で作った棋譜」の欄: 戦法・作り方・1手の読み・エンジン・種） | `docs/designs/images/kifu-collection/yaneuraou-view.png` |

![やねうら王の棋譜の一覧](images/kifu-collection/yaneuraou-list.png)
![やねうら王の棋譜の再生](images/kifu-collection/yaneuraou-view.png)

### 設計のときの見本

数字はすべて見本（本物の集計ではない）。盤は初期配置から実際に手を指し直して描いている（23 手目 ▲６七銀。先手の四間飛車・本美濃に、後手が舟囲いから棒銀で ８四 へ出た形）。

| 画面 | ファイル |
|---|---|
| 一覧（四間飛車・美濃囲い・「棒銀」タグで絞り込んだところ） | `docs/designs/images/kifu-collection/list.png` |
| 取り込み（KIF を貼って、読み取った結果を確かめるところ） | `docs/designs/images/kifu-collection/import.png` |
| 棋譜を見る（盤・指し手・この局面の数・つながっているレッスン） | `docs/designs/images/kifu-collection/view.png` |

![一覧](images/kifu-collection/list.png)
![取り込み](images/kifu-collection/import.png)
![棋譜を見る](images/kifu-collection/view.png)

見本の作り直し: `mock.html` を Chrome で開く（`#list`・`#import`・`#view` で画面が変わる）。ヘッドレスの Chrome で `--window-size=1440,820 --screenshot` を使って PNG にした。
