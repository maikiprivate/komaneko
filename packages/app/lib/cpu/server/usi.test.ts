import { describe, expect, it } from 'vitest'

import { createGame, currentState, playMoveUnchecked } from '../../shogi/game'
import { fromUsiMove, toUsiMove } from './usi'

function play(usis: string[]) {
  let game = createGame()
  for (const usi of usis) {
    const move = fromUsiMove(currentState(game), usi)
    if (!move) throw new Error(`指せない: ${usi}`)
    expect(toUsiMove(move)).toBe(usi)
    game = playMoveUnchecked(game, move)
  }
  return game
}

describe('USI の指し手', () => {
  it('動かす・成る・打つを行き来できる', () => {
    const game = play(['7g7f', '3c3d', '8h2b+', '3a2b', 'B*4e'])
    expect(game.moves).toHaveLength(5)
    expect(game.moves[2]).toMatchObject({ type: 'move', promote: true })
    expect(game.moves[4]).toMatchObject({ type: 'drop', piece: 'kaku' })
  })

  it('指せない手・読めない手は null', () => {
    const state = currentState(createGame())
    expect(fromUsiMove(state, '7g7e')).toBeNull()
    expect(fromUsiMove(state, '3c3d')).toBeNull()
    expect(fromUsiMove(state, 'P*5e')).toBeNull()
    expect(fromUsiMove(state, 'resign')).toBeNull()
    expect(fromUsiMove(state, '')).toBeNull()
  })
})
