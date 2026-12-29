import { describe, expect, it } from 'vitest'

import { applyMove } from '../shogi/moveGenerator'
import { parseSfen } from '../shogi/sfen'
import { judgePlayerMove } from './judge'
import { findSolutionMoves, toSolutionStep } from './solution'

/** 手順を最後まで指して、最後の手で詰んでいるか */
function endsInMate(sfen: string, moves: NonNullable<ReturnType<typeof findSolutionMoves>>) {
  let state = parseSfen(sfen)
  const defender = state.turn === 'sente' ? 'gote' : 'sente'
  for (let i = 0; i < moves.length - 1; i++) state = applyMove(state, moves[i])
  const last = moves[moves.length - 1]
  const after = applyMove(state, last)
  return judgePlayerMove(after, defender, last.type === 'drop' ? last.piece : undefined) === 'mate'
}

describe('findSolutionMoves', () => {
  it('1手詰め: 頭金', () => {
    // 5一玉、5三金、持ち駒 金
    const sfen = '4k4/9/4G4/9/9/9/9/9/9 b G 1'
    const moves = findSolutionMoves(sfen, 1)
    expect(moves).toHaveLength(1)
    expect(moves?.[0]).toMatchObject({ type: 'drop', piece: 'kin', to: { row: 1, col: 4 } })
    expect(endsInMate(sfen, moves ?? [])).toBe(true)
  })

  it('3手詰め: 攻め・受け・攻めの3手で詰む', () => {
    // 今日の1問の候補にある3手詰め（実戦の終盤の局面）
    const sfen = 'RR1lkg1nl/2Sg1s3/2nppp1p1/b1pl3bp/9/2P1PS3/1P1S1P+p1P/3KG4/+l1G6 b 2n6p'
    const moves = findSolutionMoves(sfen, 3)
    expect(moves).not.toBeNull()
    expect(moves?.length).toBe(3)
    expect(endsInMate(sfen, moves ?? [])).toBe(true)
  })

  it('詰まない局面は null', () => {
    expect(findSolutionMoves('4k4/9/9/9/9/9/9/9/9 b P 1', 3)).toBeNull()
  })
})

describe('toSolutionStep', () => {
  it('打つ手は piece、動かす手は from と promote', () => {
    expect(toSolutionStep({ type: 'drop', piece: 'kin', to: { row: 1, col: 4 } })).toEqual({
      piece: 'kin',
      to: { row: 1, col: 4 },
    })
    expect(
      toSolutionStep({
        type: 'move',
        piece: 'hi',
        from: { row: 3, col: 0 },
        to: { row: 1, col: 0 },
        promote: true,
      }),
    ).toEqual({ from: { row: 3, col: 0 }, to: { row: 1, col: 0 }, promote: true })
  })
})
