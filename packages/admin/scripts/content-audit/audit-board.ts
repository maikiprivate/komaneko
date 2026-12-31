/**
 * 駒塾の盤の問題を全問読む（観点1「相手の応手で損をする正解」・観点2「正解が1つでない」）
 *
 * 使い方（packages/admin で）:
 *   npx tsx scripts/content-audit/audit-board.ts [--depth 5] [--out scripts/content-audit/output] [--only 文字列]
 *
 * 読み方: 駒の損得だけを数える探索（matSearch.ts。根から depth 手は全部の手、その先は取る手だけ）。
 * 値は駒の価値（歩1・香3・桂4・銀5・金6・角8・飛10）。持ち駒が多くて局面の数の上限に当たったら深さ3で読み直す（flag depth3）。
 * 玉が両方ある局面では、CPU 対局の探索（packages/app/lib/cpu/engine）の点数も出す（歩 ≒ 90）。
 * 詰みは詰将棋のソルバー（MateSolver）で確かめる。
 *
 * 判定（flags）:
 * - P1-loss: 正解の手順のあと、相手の最善の応手で駒損になる
 * - P1-mated: 正解の手順のあと、自分の玉が詰まされる
 * - P1-coop: moveTree の相手の手が、相手の最善より COOP 以上悪い（相手が手加減しないと成り立たない）
 * - P1-nogain: 「取る・得をする」問題なのに、正解の手順のあとで得になっていない
 * - P2-mate / P2-mate-alt: 正解でない手で、より早く／同じ速さで詰む
 * - P2-mate-long: 詰ませる問題でないのに5手以内の詰みがあり、正解の手はどれも詰まない
 * - P2-better: 正解でない手の駒得が、正解より大きい
 * - P2-equal: 正解でない手の駒得が、正解と同じ（ねらいが「その他」の問題は除く）
 * - P2-better-promo: 成りの得（馬・龍）も数えると、正解でない手のほうが良い
 * - P2-engine: CPU の探索で、正解でない手が正解より ENGINE_BETTER 以上良い
 * - P2-engine-king: 第6章で自分の玉がない局面に玉を置いて読み、P2-engine と同じ判定
 * - P4-mate-exists: 指示文が「王手をしても詰まない」と言うのに、王手の連続で詰む
 *
 * 結果は <out>/board-results.json。summarize.ts で、フラグのついた問題の一覧（flagged.md）を作る。
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { type BoardResult, auditProblem } from './auditCore'
import { loadLessonItems, loadSkipItems } from './sources'

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    depth: { type: 'string', default: '5' },
    out: { type: 'string', default: 'scripts/content-audit/output' },
    only: { type: 'string' },
  },
})
/** 根で読む手数（根の手を含む）。その先は取る手だけ */
const DEPTH = Number(values.depth)
function main() {
  const items = [...loadLessonItems(), ...loadSkipItems()].filter(
    (x) => x.kind === 'board' && x.problem.moveTree.length > 0,
  )
  const targets = values.only
    ? items.filter((x) => x.chapter.includes(values.only as string))
    : items
  const results: BoardResult[] = []
  const t0 = Date.now()
  for (const [i, item] of targets.entries()) {
    const at = {
      where: `${item.chapter} / ${item.unit} / ${item.lesson} / ${item.step}`,
      chapter: item.chapter,
      unit: item.unit,
      lesson: item.lesson,
      step: item.step,
    }
    try {
      // 第6章（終盤）は自分の玉がない寄せの局面が多いので、玉を置いて CPU でも読む
      const addKing = item.chapter.startsWith('第6章')
      results.push(auditProblem(item.problem, at, DEPTH, { addKing }))
    } catch (e) {
      results.push({
        ...({} as BoardResult),
        where: `${item.chapter} / ${item.unit} / ${item.lesson} / ${item.step}`,
        sfen: item.problem.sfen,
        flags: ['ERROR'],
        error: String(e),
      })
    }
    if ((i + 1) % 50 === 0)
      console.error(`${i + 1}/${targets.length} ${((Date.now() - t0) / 1000).toFixed(0)}s`)
  }
  const out = values.out as string
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'board-results.json'), `${JSON.stringify(results, null, 1)}\n`)
  const count = new Map<string, number>()
  for (const r of results) for (const f of r.flags) count.set(f, (count.get(f) ?? 0) + 1)
  console.log(`${results.length} 問を読んだ（深さ ${DEPTH}）`, Object.fromEntries(count))
}

main()
