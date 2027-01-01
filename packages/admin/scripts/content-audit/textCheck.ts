/**
 * 解説・指示文の文の点検（盤と合っているか）
 *
 *   pnpm --filter @komaneko/admin audit:text [--all]
 *
 * 駒塾の盤の問題の解説・指示文を、盤と照らして確かめる。決まり文句のまちがい（レビュー 2026-12-31 の「すぐ直す」）を
 * もう出さないための点検。第2章は別のブランチで直しているので、既定では数に入れずに表だけ出す（--all で数に入れる）。
 *
 *  1. 使わない決まり文句（盤によってはうそになる文）
 *  2. 「味方の◯をとびこえ」の◯が、盤の上の自分の駒にある
 *  3. 馬・龍を動かす問題の解説が、角・飛車の文になっていない
 *  4. 解説が「両取り」と言う問題は、1手目の駒が相手の駒2つに直接利いている
 *  5. 解説が「逃げ道がない」「逃げられない」と言う問題は、ねらわれた駒に安全な逃げ先がない（escapeText と同じ見方）
 *  6. 解説の「成らずのままだと、玉に届かなくて王手にもならない」は、成らない手が本当に王手でない
 *
 * 指摘があれば終了コード 1。
 */
import { parseArgs } from 'node:util'
import { applyMove, getPossibleMoves } from '../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../src/lib/shogi/rules'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Position } from '../../src/lib/shogi/types'
import { legalMoves } from '../lesson-autogen/board'
import { type AuditItem, loadLessonItems, loadSkipItems, stepMove } from './sources'

/** 使わない決まり文句と、その理由 */
export const BANNED: { re: RegExp; why: string }[] = [
  {
    re: /取り返される駒はやめ/,
    why: '取り返されても得なことがある。もらう駒と渡す駒を点数でくらべる',
  },
  { re: /1マス以上離して打てば取られない/, why: '離しても、ほかの駒に取られることがある' },
  {
    re: /逃げようとしても、?次に取れる/,
    why: '逃げ先があることが多い。逃げ先と取る駒を盤から言う',
  },
  {
    re: /逃げても、?こちらの駒を取りに来ても/,
    why: '動けない駒にも使っていた。動けない理由を盤から言う',
  },
  { re: /逃げても助からない/, why: '逃げて助かる駒にも使っていた' },
  { re: /まっすぐ前に出るだけでは、角の道/, why: '角は斜めに利く。まっすぐ前に出れば角の道は開く' },
  { re: /角がまっすぐ/, why: '角は斜めに利く駒' },
  { re: /飛車は歩のうしろなので、まだ利いていない/, why: '取り合えば、うしろの飛車も数に入る' },
]

const LABEL: Record<string, PieceType[]> = {
  歩: ['fu'],
  香: ['kyo'],
  桂: ['kei'],
  銀: ['gin'],
  金: ['kin'],
  角: ['kaku'],
  飛車: ['hi'],
  玉: ['ou'],
}

export interface TextFinding {
  rule: string
  text: string
}

const stateOf = (sfen: string): BoardState => parseSfen(sfen)

function firstMove(state: BoardState, usi: string) {
  return legalMoves(state, state.turn).find((m) => m.sfen === usi)
}

function piecesOf(
  state: BoardState,
  owner: 'sente' | 'gote',
): { pos: Position; type: PieceType }[] {
  const out: { pos: Position; type: PieceType }[] = []
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) {
      const p = state.board[row][col]
      if (p?.owner === owner) out.push({ pos: { row, col }, type: p.type })
    }
  return out
}

/** 相手（後手）の駒 at が、取られずに動けるマスがあるか（盤の上の手だけ。成りは区別しない） */
function hasSafeEscape(state: BoardState, at: Position): boolean {
  const piece = state.board[at.row][at.col]
  if (!piece) return false
  const gState: BoardState = { ...state, turn: 'gote' }
  const moves = legalMoves(gState, 'gote').filter(
    (m) => m.move.type === 'move' && m.move.from.row === at.row && m.move.from.col === at.col,
  )
  return moves.some((m) => {
    const next = applyMove(gState, m.move)
    const to = m.move.to
    return !piecesOf(next, 'sente').some(({ pos }) => {
      const p = next.board[pos.row][pos.col]
      return (
        p && getPossibleMoves(next.board, pos, p).some((q) => q.row === to.row && q.col === to.col)
      )
    })
  })
}

/** 1問の文の点検 */
export function textFindings(item: AuditItem): TextFinding[] {
  const p = item.problem
  const out: TextFinding[] = []
  // クイズ・スライドの文は content の中にある
  const text = `${p.instruction}\n${p.explanation ?? ''}\n${JSON.stringify(p.content ?? {})}`
  for (const b of BANNED) {
    if (b.re.test(text)) out.push({ rule: '決まり文句', text: `「${b.re.source}」: ${b.why}` })
  }
  // 同じマスを2回続けて書いている（成る・成らないの2通りを別々に数えた）
  const dup = text.match(/([１-９][一二三四五六七八九])・\1(?![一二三四五六七八九])/)
  if (dup) out.push({ rule: '同じマス', text: `「${dup[0]}」と同じマスを2回書いている` })
  if (item.kind !== 'board' || !p.sfen || p.moveTree.length === 0) return out
  const state = stateOf(p.sfen)
  const own = piecesOf(state, state.turn)
  // 2. 味方の◯をとびこえ
  for (const m of (p.explanation ?? '').matchAll(/味方の(飛車|角|金|銀|桂|香|歩)をとびこえ/g)) {
    const types = LABEL[m[1]] ?? []
    if (!own.some((x) => types.includes(x.type)))
      out.push({ rule: '駒の名前', text: `「味方の${m[1]}」が盤にない` })
  }
  const usi = stepMove(p.moveTree[0][0])
  const first = firstMove(state, usi)
  if (!first) return out
  const mover =
    first.move.type === 'move'
      ? state.board[first.move.from.row][first.move.from.col]?.type
      : first.move.piece
  // 3. 馬・龍の問題に角・飛車の文
  const expl = p.explanation ?? ''
  if (mover === 'uma' && /角は斜めに利く駒にゃ|角が取られないか/.test(expl))
    out.push({ rule: '駒の名前', text: '馬を動かす問題に、角の文' })
  if (mover === 'ryu' && /飛車はたてと横に|飛車が取られないか/.test(expl))
    out.push({ rule: '駒の名前', text: '龍を動かす問題に、飛車の文' })
  const next = applyMove(state, first.move)
  const to = first.move.to
  const moved = next.board[to.row][to.col]
  // 4. 両取り
  if (
    moved &&
    /「両取り」|同時にねらって|一度にねらって/.test(`${p.instruction}${expl}`) &&
    !/串刺し/.test(expl)
  ) {
    const aims = getPossibleMoves(next.board, to, moved).filter((q) => {
      const x = next.board[q.row][q.col]
      return x && x.owner !== moved.owner
    })
    if (aims.length < 2)
      out.push({ rule: '両取り', text: '1手目の駒が相手の駒2つに直接利いていない' })
  }
  // 5. 逃げ道がない
  if (
    moved &&
    // 両取りの「どちらか1つしか逃げられない」は数えない
    /逃げ道がないにゃ|(?<!1つしか)逃げられないにゃ|1マスも動けない/.test(expl) &&
    !/両取り|同時にねらって|一度にねらって/.test(expl) &&
    !/玉/.test(expl.split(/逃げ道がない|逃げられない/)[0].slice(-12))
  ) {
    const targets = getPossibleMoves(next.board, to, moved)
      .map((q) => ({ q, x: next.board[q.row][q.col] }))
      .filter(({ x }) => x && x.owner !== moved.owner && x.type !== 'ou')
    if (targets.length > 0 && targets.every(({ q }) => hasSafeEscape(next, q)))
      out.push({
        rule: '逃げ道',
        text: '「逃げ道がない」と言うが、ねらった駒に取られない逃げ先がある',
      })
  }
  // 6. 成らずは王手にならない
  if (/成らずのままだと、玉に届かなくて王手にもならない/.test(expl) && first.move.type === 'move') {
    const plain = legalMoves(state, state.turn).find(
      (m) =>
        m.move.type === 'move' && first.move.type === 'move' && m.sfen === usi.replace(/\+$/, ''),
    )
    if (plain && isCheck(applyMove(state, plain.move).board, 'gote'))
      out.push({ rule: '成らず', text: '成らない手も王手になる' })
  }
  return out
}

function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((a) => a !== '--'),
    options: { all: { type: 'boolean', default: false } },
  })
  const items = [...loadLessonItems(), ...loadSkipItems()]
  const rows = new Map<string, { seen: number; hit: number }>()
  let hits = 0
  for (const item of items) {
    const f = textFindings(item)
    const r = rows.get(item.chapter) ?? { seen: 0, hit: 0 }
    r.seen++
    if (f.length > 0) {
      r.hit++
      const counted = values.all || !item.chapter.startsWith('第2章')
      if (counted) hits++
      console.log(
        `${counted ? '' : '（数えない）'}${item.chapter} ${item.unit} ${item.lesson} [${item.step}]: ${f.map((x) => `${x.rule}: ${x.text}`).join(' / ')}`,
      )
    }
    rows.set(item.chapter, r)
  }
  console.log('\n| 章 | 点検した | 指摘 |\n|---|---|---|')
  for (const [c, r] of rows) console.log(`| ${c} | ${r.seen} | ${r.hit} |`)
  console.log(`\n指摘 ${hits} 問${values.all ? '' : '（第2章を除く）'}`)
  if (hits > 0) process.exitCode = 1
}

if (process.argv[1]?.endsWith('textCheck.ts')) main()
