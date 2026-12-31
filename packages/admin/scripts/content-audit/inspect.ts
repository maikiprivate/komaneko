/**
 * 1局面を詳しく読む（点検で気になった問題を、人が確かめるため）
 *
 *   npx tsx scripts/content-audit/inspect.ts '<SFEN>' [手 手 ...] [--depth 7]
 *
 * 盤面図と、その局面の手番の側の手の点（駒の損得の読み。上位10手）と、読み筋を出す。
 * 手を並べると、その手を指したあとの局面を読む（例: 正解の手を指して、相手の最善の応手を見る）
 */

import { parseArgs } from 'node:util'
import { encodeUsi, parseSfen, scoreAll, toJapanese, toPosition, toUsi } from './engine'
import { fromState, principalVariation, rootScores, senteMaterial } from './matSearch'

const { values, positionals } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: { depth: { type: 'string', default: '6' } },
  allowPositionals: true,
})
const depth = Number(values.depth)
const [sfen, ...moves] = positionals
const state = parseSfen(sfen)
const pos = fromState(state)
const ep = toPosition(state)
for (const m of moves) {
  pos.doMove(encodeUsi(m))
  ep.doMove(encodeUsi(m))
}

const NAME = [
  '',
  '歩',
  '香',
  '桂',
  '銀',
  '金',
  '角',
  '飛',
  '玉',
  'と',
  '杏',
  '圭',
  '全',
  '馬',
  '龍',
]
const HAND = ['', '歩', '香', '桂', '銀', '金', '角', '飛']
const hand = (s: number) =>
  HAND.slice(1)
    .map((n, i) => (pos.hands[s * 8 + i + 1] ? `${n}${pos.hands[s * 8 + i + 1]}` : ''))
    .join('') || 'なし'
console.log(`後手の持ち駒: ${hand(1)}`)
console.log('  ９ ８ ７ ６ ５ ４ ３ ２ １')
for (let r = 0; r < 9; r++) {
  let line = ''
  for (let c = 0; c < 9; c++) {
    const x = pos.board[r * 9 + c]
    line += x ? `${x & 16 ? 'v' : ' '}${NAME[x & 15]}` : ' ・'
  }
  console.log(`${line} ${'一二三四五六七八九'[r]}`)
}
console.log(`先手の持ち駒: ${hand(0)}`)
console.log(
  `手番: ${pos.side === 0 ? '先手' : '後手'}  駒の損得（先手−後手）: ${senteMaterial(pos)}`,
)

const sign = pos.side === 0 ? 1 : -1
const scores = [...rootScores(pos, depth).entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
console.log(`\n駒の損得の読み（深さ ${depth}、手番の側から見た駒の損得）:`)
for (const [m, s] of scores) console.log(`  ${toJapanese(pos, m)} (${toUsi(m)}): ${s}`)
const pv = principalVariation(pos, depth)
const text: string[] = []
for (const m of pv) {
  text.push(`${pos.side === 0 ? '▲' : '△'}${toJapanese(pos, m)}`)
  pos.doMove(m)
}
console.log(`読み筋: ${text.join(' ')}`)
void sign

if (ep.kingSq[0] >= 0 && ep.kingSq[1] >= 0) {
  console.log('\nCPU の探索（深さ 6。歩 ≒ 90）:')
  for (const x of scoreAll(ep, 6).slice(0, 8))
    console.log(`  ${toJapanese(ep, x.move)} (${toUsi(x.move)}): ${x.score}`)
}
