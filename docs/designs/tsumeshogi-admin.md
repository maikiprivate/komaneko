# 詰将棋の管理画面

管理画面（packages/admin）の「詰将棋」で、問題を見る・足す・直す・公開する・並べ替える・消す・取り込む・書き出す。

## データ

- 問題は DB の `tsumeshogis`（いままでどおり）。`solution`（正解手順、USI の配列。攻め方・玉方の手を交互に。空なら未入力）と `explanation`（解説文）を足した（migration `20261231000000_add_tsumeshogi_solution`。いまある問題は手順が空・解説が空文字のまま）
- 並び順は手数ごとの `problemNumber`（1 から連番。アプリの一覧の順）。削除・手数の変更・並べ替えで詰め直す
- いまのアプリは `solution`・`explanation` をまだ使わない（解答はソルバーで読む。解説を見せる画面もない）

## API（管理者だけ）

| メソッド | パス | 説明 |
|---|---|---|
| GET | /api/admin/tsumeshogi | 一覧（`moveCount`・`status` で絞り込み）。遊んだ人・解いた人の数つき |
| GET | /api/admin/tsumeshogi/:id | 1問 |
| POST | /api/admin/tsumeshogi | 追加（その手数の最後に入る。同じ局面があれば 409） |
| PUT | /api/admin/tsumeshogi/:id | 更新（手数を変えると新しい手数の最後に移る） |
| DELETE | /api/admin/tsumeshogi/:id | 削除。遊んだ記録か今日の1問で使った記録があれば 409（記録を消さないため。アーカイブにする） |
| PUT | /api/admin/tsumeshogi/reorder | 手数ごとの並べ替え（その手数の ID をすべて） |

取り込み・書き出しはバックアップの `/api/admin/backup/tsumeshogi/*`（駒塾と同じ `{ meta, items }` の JSON）。`items` に `solution`・`explanation` を足した（どちらも省略可。省略したファイルで上書きしても、その2つは変えない）。

## 確かめ（保存の前）

`packages/admin/src/lib/tsumeshogi/verify.ts`。ブラウザの中で、アプリのソルバー（`packages/app/lib/tsumeshogi/mateSolver.ts`）と、問題選びのスクリプトの `analyzeLine`（`packages/api/scripts/tsumeshogi/analyze.ts`）をそのまま使う。

- エラー: SFEN が読めない、玉方の玉がない、二歩、行き所のない駒、はじめから王手、手数以内に詰まない、もっと短く詰む、読み切れない、アプリの玉方の応手で詰ませられない、正解手順の手が指せない・王手でない・打ち歩詰め・詰まない・玉方にもっと長く粘る手がある、手順の長さちがい
- 警告: 余詰（手順の攻め方の手で、ほかにも残りの手数以内に詰ませられる手がある。成・不成の違いは同じとみなす）
- お知らせ: 最後の1手のほかの詰ませ方（アプリはどれでも正解にする）、アプリの玉方が同じだけ粘る別の手を指す

エラーがあると公開では保存できない（下書きとしてなら保存できる）。警告は内容を見せてから保存する。
