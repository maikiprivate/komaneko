/**
 * evasion.ts から別のプロセスで呼ぶ: 1局面の、正解の手と正解でない手を読んで JSON を1行出す
 * 引数: sfen（玉は置いてあるもの） 正解のUSIをカンマでつないだもの 局面の数
 */

import { parseSfen, toPosition, toUsi } from '../engine'
import { legalMoves } from '../matSearch'
import type { EvasionRead } from './evasion'
import { UsiEngine } from './usi'

const [sfen, answerText, nodesText] = process.argv.slice(2)
const answers = answerText.split(',')
const nodes = Number(nodesText)
const pos = toPosition(parseSfen(sfen))
const others = legalMoves(pos as never)
  .map((m: number) => toUsi(m))
  // 成・不成のちがいだけの手は、正解と同じ手と見る
  .filter((u: string) => !answers.some((a) => a.replace('+', '') === u.replace('+', '')))
const e = new UsiEngine()
await e.init()
const [mine] = await e.search(sfen, [], { nodes, multipv: 1, searchmoves: answers })
const [other] = others.length
  ? await e.search(sfen, [], { nodes, multipv: 1, searchmoves: others })
  : []
await e.quit()
const out: EvasionRead = {
  answer: { move: mine.move, score: mine.score },
  other: other ? { move: other.move, score: other.score } : null,
  nodes,
}
console.log(JSON.stringify(out))
