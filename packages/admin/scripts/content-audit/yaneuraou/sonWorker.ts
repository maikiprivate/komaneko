/**
 * son.ts から別のプロセスで呼ぶ: 1局面の、ある手順のあとの局面を読んで JSON を1行出す
 * 引数: sfen（玉は置いてあるもの） はじめからの手（USI をカンマでつないだもの。なければ -） 正解の USI（カンマ） 局面の数
 *
 * 出すもの（son.ts の SonRead）:
 * - listed: 正解の手を1つずつ読んだ点数と読み筋
 * - other: 正解でない手（正解に入れていない成・不成もふくむ）だけを読んだ、いちばんよい手
 */

import { encodeUsi, parseSfen, toPosition, toUsi } from '../engine'
import { legalMoves } from '../matSearch'
import type { SonRead } from './son'
import { UsiEngine } from './usi'

const [sfen, prefixText, answerText, nodesText] = process.argv.slice(2)
const prefix = prefixText === '-' ? [] : prefixText.split(',')
const answers = answerText.split(',')
const nodes = Number(nodesText)
const pos = toPosition(parseSfen(sfen))
for (const m of prefix) pos.doMove(encodeUsi(m))
const others = legalMoves(pos as never)
  .map((m: number) => toUsi(m))
  .filter((u: string) => !answers.includes(u))
const e = new UsiEngine()
await e.init()
const listed: SonRead['listed'] = []
for (const a of answers) {
  const [r] = await e.search(sfen, prefix, { nodes, multipv: 1, searchmoves: [a] })
  listed.push({ move: a, score: r?.score ?? 0, pv: (r?.pv ?? [a]).slice(0, 10).join(' ') })
}
const [other] = others.length
  ? await e.search(sfen, prefix, { nodes, multipv: 1, searchmoves: others })
  : []
await e.quit()
const out: SonRead = {
  listed,
  other: other
    ? { move: other.move, score: other.score, pv: other.pv.slice(0, 10).join(' ') }
    : null,
  nodes,
}
console.log(JSON.stringify(out))
