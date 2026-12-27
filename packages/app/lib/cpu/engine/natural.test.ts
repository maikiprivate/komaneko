import { describe, expect, it } from 'vitest'

import { createGame } from '../../shogi/game'
import { parseSfen } from '../../shogi/sfen'
import type { BoardState, Move } from '../../shogi/types'
import { isNaturalMove } from './natural'
import { SearchPosition, encodeMove } from './position'

function natural(state: BoardState, move: Move): boolean {
  const pos = SearchPosition.fromBoardState(state)
  return isNaturalMove(pos, encodeMove(move))
}
const at = (file: number, rank: number) => ({ row: rank - 1, col: 9 - file })
const mv = (piece: Move['piece'], from: [number, number], to: [number, number]): Move => ({
  type: 'move',
  piece,
  from: at(...from),
  to: at(...to),
  promote: false,
})

describe('人間が考えそうな手', () => {
  const start = createGame().states[0]

  it('前に出る手は考える', () => {
    expect(natural(start, mv('fu', [7, 7], [7, 6]))).toBe(true)
    expect(natural(start, mv('gin', [3, 9], [3, 8]))).toBe(true)
  })

  it('香をただ上がる手は考えない', () => {
    expect(natural(start, mv('kyo', [1, 9], [1, 8]))).toBe(false)
  })

  it('用もない玉の移動や、飛車・金の横への移動は考えない', () => {
    expect(natural(start, mv('ou', [5, 9], [5, 8]))).toBe(false)
    expect(natural(start, mv('hi', [2, 8], [3, 8]))).toBe(false)
    expect(natural(start, mv('kin', [4, 9], [5, 8]))).toBe(true)
    const gold = parseSfen('4k4/9/9/9/4G4/9/9/9/4K4 b - 1')
    expect(natural(gold, mv('kin', [5, 5], [6, 5]))).toBe(false)
    expect(natural(gold, mv('kin', [5, 5], [5, 6]))).toBe(false)
  })

  it('駒を取る手・当たっている駒が逃げる手・王手は考える', () => {
    // 先手の銀 5五 に後手の歩 5四 が当たっている。銀の後ろへの逃げも考える
    const state = parseSfen('4k4/9/9/4p4/4S4/9/9/9/4K4 b - 1')
    expect(natural(state, mv('gin', [5, 5], [5, 4]))).toBe(true)
    expect(natural(state, mv('gin', [5, 5], [4, 6]))).toBe(true)
    // 王手になる金打ちと、何もないところへの金打ち
    const drop = parseSfen('4k4/9/9/9/9/9/9/9/4K4 b G 1')
    const gold = (file: number, rank: number): Move => ({
      type: 'drop',
      piece: 'kin',
      to: at(file, rank),
    })
    expect(natural(drop, gold(5, 2))).toBe(true)
    expect(natural(drop, gold(1, 8))).toBe(false)
  })
})
