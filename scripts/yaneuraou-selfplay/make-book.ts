/**
 * 序盤の手順（plans.ts の line）から、やねうら王の定跡ファイル（やねうら王標準定跡フォーマット）を作る
 *
 *   npx tsx make-book.ts --matchup shiken-vs-bougin --out /path/to/book/user_book1.db
 *
 * やねうら王に BookFile=user_book1.db を指定すると、手順のあいだはエンジン自身が定跡どおりに指す。
 * ShogiHome などの連続対局（エンジンどうし）で、戦法を決めた対局を作るときに使える。
 * 1つの局面に複数の手を書くと、出てきた回数（count）の重みでエンジンが選ぶ（ばらつきが出せる）。
 */

import { writeFileSync } from 'node:fs'
import { Record } from 'tsshogi'
import { MATCHUPS, findMatchup } from './plans.ts'

const i = process.argv.indexOf('--matchup')
const keys = i >= 0 ? [process.argv[i + 1] as string] : MATCHUPS.map((m) => m.key)
const o = process.argv.indexOf('--out')
const out = o >= 0 ? (process.argv[o + 1] as string) : 'user_book1.db'

const entries = new Map<string, Map<string, number>>()
for (const key of keys) {
  const m = findMatchup(key)
  const record = Record.newByUSI(`position startpos moves ${m.line.join(' ')}`)
  if (record instanceof Error) throw record
  record.goto(0)
  for (let ply = 0; ply < m.line.length; ply++) {
    // 手数は 1 からにする（sfen の最後の数）
    const sfen = record.position.getSFEN(ply + 1)
    const moves = entries.get(sfen) ?? new Map<string, number>()
    const mv = m.line[ply] as string
    moves.set(mv, (moves.get(mv) ?? 0) + 1)
    entries.set(sfen, moves)
    record.goForward()
  }
}

const lines = ['#YANEURAOU-DB2016 1.00']
for (const sfen of [...entries.keys()].sort()) {
  lines.push(`sfen ${sfen}`)
  // 指し手 相手の応手 評価値 深さ 出てきた回数（BookDepthLimit より深くしておく）
  for (const [mv, count] of entries.get(sfen) ?? []) lines.push(`${mv} none 0 32 ${count}`)
}
writeFileSync(out, `${lines.join('\n')}\n`)
console.log(`${entries.size} 局面 → ${out}`)
