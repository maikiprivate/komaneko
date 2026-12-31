/**
 * 手を指したあとの局面で、手番の側に何手の詰みがあるか（点検で人が確かめるため）
 *   npx tsx scripts/content-audit/mateAfter.ts '<SFEN>' [手 ...]
 */
import * as solverNs from '../../../app/lib/tsumeshogi/mateSolver'
import { unwrap } from '../lesson-autogen/appLogic'
import { encodeUsi, parseSfen, toJapanese, toUsi } from './engine'
const solver = unwrap(solverNs, 'MateSolver')
const [sfen, ...moves] = process.argv.slice(2)
const sv = new solver.MateSolver(parseSfen(sfen), { nodeLimit: 3_000_000 })
for (const m of moves) sv.pos.doMove(encodeUsi(m))
const n = sv.shortestMate(7)
console.log(`手番: ${sv.pos.side === 0 ? '先手' : '後手'} 最短の詰み: ${n ?? 'なし（7手以内）'}`)
if (n)
  console.log(
    `詰ませる手: ${sv
      .matingMoves(n)
      .map((m) => `${toJapanese(sv.pos, m)}(${toUsi(m)})`)
      .join(' ')}`,
  )
