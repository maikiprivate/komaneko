/**
 * 最小コース「駒の動かし方」（レッスン自動生成の出力）の全問題で、
 * 画面で指せる間違いの手それぞれに、相手のとがめる手が合法な手として1つに決まるかを確かめる
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { convertApiProblemToSequenceProblem } from '@/lib/lesson/convertProblem'
import { allPathIndices, matchPlayerMove, pickOpponentStep } from '@/lib/lesson/sequence'
import { getDropPositions, getPossibleMoves, getPromotionOptions } from '@/lib/shogi/moveGenerator'
import { makeDrop, makeMove } from '@/lib/shogi/moveGenerator'
import { getAllLegalMoves, isCheck } from '@/lib/shogi/rules'
import { parseSfen } from '@/lib/shogi/sfen'
import type { BoardState, PieceType } from '@/lib/shogi/types'
import { HAND_PIECE_TYPES } from '@/lib/shogi/types'
import type { SequenceMove, SequenceProblem } from '@/mocks/lessonData'
import { type RefutationKind, chooseRefutation, usi } from './refutation'

const COURSE = join(__dirname, '../../../admin/scripts/lesson-autogen/output/minimum-course.json')

interface ExportProblem {
  sfen: string
  moveTree: unknown
  instruction: string
  explanation: string
  order: number
}
interface ExportLesson {
  title: string
  problems: ExportProblem[]
}

function lessons(): ExportLesson[] {
  const data = JSON.parse(readFileSync(COURSE, 'utf-8')) as {
    items: { sections: { lessons: ExportLesson[] }[] }[]
  }
  return data.items[0].sections.flatMap((s) => s.lessons)
}

/** 画面で先手が指せる手（駒の動ける先と、持ち駒を打てる所。成り・成らずは両方） */
function uiMoves(state: BoardState): SequenceMove[] {
  const moves: SequenceMove[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = state.board[row][col]
      if (!piece || piece.owner !== 'sente') continue
      const from = { row, col }
      for (const to of getPossibleMoves(state.board, from, piece)) {
        for (const promote of getPromotionOptions(piece.type, from, to, 'sente')) {
          moves.push({ type: 'move', from, to, ...(promote && { promote: true }) })
        }
      }
    }
  }
  for (const piece of HAND_PIECE_TYPES) {
    if (!state.capturedPieces.sente[piece]) continue
    for (const to of getDropPositions(state.board, piece, 'sente')) {
      moves.push({ type: 'drop', to, piece })
    }
  }
  return moves
}

function apply(state: BoardState, m: SequenceMove, player: 'sente' | 'gote'): BoardState {
  const turn = { ...state, turn: player }
  if (m.type === 'drop') return makeDrop(turn, m.piece as PieceType, m.to, player)
  if (!m.from) throw new Error('no from')
  return makeMove(turn, m.from, m.to, m.promote ?? false)
}

/** 先手が指す局面（1手目と、2手の問題なら相手の応手のあと）と、その局面で残っている正解の手順 */
function playerPositions(
  p: SequenceProblem,
): { state: BoardState; paths: number[]; index: number }[] {
  const start = parseSfen(p.sfen)
  const out = [{ state: start, paths: allPathIndices(p), index: 0 }]
  for (const m of uiMoves(start)) {
    const paths = matchPlayerMove(p, allPathIndices(p), 0, m)
    if (paths.length === 0) continue
    const picked = pickOpponentStep(p, paths, 1)
    if (!picked || picked.step.type === 'pass') continue
    const s = apply(apply(start, m, 'sente'), picked.step, 'gote')
    out.push({ state: s, paths: picked.activePathIndices, index: 2 })
  }
  return out
}

describe('最小コースの全問題で、間違いの手に対する相手のとがめる手', () => {
  it('合法な手が1つに決まり、一言がそろう（1手詰めで王手しても詰まなければ必ず見せる）', () => {
    const errors: string[] = []
    const kinds: Record<string, number> = {}
    let wrongCount = 0
    let slowest = 0
    for (const lesson of lessons()) {
      for (const ep of lesson.problems) {
        const label = `${lesson.title} 問${ep.order}`
        const p = convertApiProblemToSequenceProblem({ id: label, playerTurn: 'black', ...ep })
        if (!p) {
          errors.push(`${label}: 読めない`)
          continue
        }
        for (const pos of playerPositions(p)) {
          for (const m of uiMoves(pos.state)) {
            if (matchPlayerMove(p, pos.paths, pos.index, m).length > 0) continue
            wrongCount++
            const t0 = performance.now()
            const correct = pos.paths
              .map((i) => p.correctSequences[i][pos.index])
              .filter((step): step is SequenceMove => !!step && step.type !== 'pass')
            const r = chooseRefutation(pos.state, m, { correct })
            slowest = Math.max(slowest, performance.now() - t0)
            const again = chooseRefutation(pos.state, m, { correct })
            const where = `${label}（${pos.index + 1}手目）${JSON.stringify(m)}`
            if (JSON.stringify(r) !== JSON.stringify(again))
              errors.push(`${where}: 選ぶ手が毎回ちがう`)
            const after = apply(pos.state, m, 'sente')
            const checked = isCheck(after.board, 'gote')
            if (!r) {
              // 1手詰めの問題で王手して詰まなかったら、必ず相手の手を見せる
              if (lesson.title.startsWith('1手詰め') && checked) {
                errors.push(`${where}: 王手が詰まないのに、相手の手を見せない`)
              }
              kinds.none = (kinds.none ?? 0) + 1
              continue
            }
            kinds[r.kind] = (kinds[r.kind] ?? 0) + 1
            const legal = getAllLegalMoves({ ...after, turn: 'gote' }, 'gote').map(usi)
            if (!legal.includes(usi(r.move)))
              errors.push(`${where}: 相手の手 ${usi(r.move)} が合法手でない`)
            if (!/にゃ/.test(r.message))
              errors.push(`${where}: 一言が駒猫の口調でない（${r.message}）`)
            const allowed: RefutationKind[] = checked
              ? ['mate', 'king-capture', 'recapture', 'capture', 'king-escape', 'block']
              : [
                  'mate',
                  'king-capture',
                  'recapture',
                  'capture',
                  'king-escape',
                  'escape',
                  'prevent-mate',
                  'defend',
                ]
            if (!allowed.includes(r.kind)) errors.push(`${where}: 種類 ${r.kind} が局面に合わない`)
          }
        }
      }
    }
    console.info(
      `間違いの手 ${wrongCount} 通り、相手の手の種類: ${JSON.stringify(kinds)}、いちばん遅い1回 ${slowest.toFixed(1)}ms`,
    )
    expect(errors).toEqual([])
    expect(wrongCount).toBeGreaterThan(1000)
    // 取る・取り返す・逃げる・玉が逃げるのどれもが、コースのどこかで出る
    for (const kind of ['capture', 'recapture', 'escape', 'king-escape'] as const) {
      expect(kinds[kind] ?? 0, kind).toBeGreaterThan(0)
    }
  })
})
