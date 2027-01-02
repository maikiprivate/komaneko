/**
 * choice.ts から別のプロセスで呼ぶ: 1局面の、正解の手を1つずつと、正解でない手のいちばんよい手を読んで JSON を1行出す
 * 引数: sfen（玉は置いてあるもの） 正解のUSIをカンマでつないだもの 局面の数
 */

import { parseSfen, toPosition, toUsi } from '../engine'
import { legalMoves } from '../matSearch'
import type { ChoiceRead } from './choice'
import { UsiEngine } from './usi'

const [sfen, answerText, nodesText] = process.argv.slice(2)
const answers = answerText.split(',')
const nodes = Number(nodesText)
const pos = toPosition(parseSfen(sfen))
const base = (u: string) => u.replace('+', '')
const others = legalMoves(pos as never)
  .map((m: number) => toUsi(m))
  .filter((u: string) => !answers.some((a) => base(a) === base(u)))
const e = new UsiEngine()
await e.init()
const out: ChoiceRead = { answers: [], other: null, nodes }
for (const a of answers) {
  const [r] = await e.search(sfen, [], { nodes, multipv: 1, searchmoves: [a] })
  if (r) out.answers.push({ move: a, score: r.score, pv: r.pv.slice(0, 6) })
}
if (others.length > 0) {
  const [o] = await e.search(sfen, [], { nodes, multipv: 1, searchmoves: others })
  if (o) out.other = { move: o.move, score: o.score, pv: o.pv.slice(0, 6) }
}
await e.quit()
console.log(JSON.stringify(out))
