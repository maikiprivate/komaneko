import { describe, expect, it } from 'vitest'

import { parseSfen } from '../shogi/sfen'
import {
  changeHand,
  countPieces,
  fillDefenderHand,
  normalizeSfenText,
  toStoredSfen,
} from './editor'

describe('editor', () => {
  it('SFEN の手数を外す', () => {
    expect(normalizeSfenText(' 4k4/9/9/9/9/9/9/9/9  b G 1')).toBe('4k4/9/9/9/9/9/9/9/9 b G')
    expect(toStoredSfen(parseSfen('4k4/9/9/9/9/9/9/9/9 b G'))).toBe('4k4/9/9/9/9/9/9/9/9 b G')
  })

  it('成駒はもとの駒で数える。玉は数えない', () => {
    const counts = countPieces(parseSfen('4k4/4+P4/9/9/9/9/9/9/4K4 b 2Gp'))
    expect(counts).toEqual({ fu: 2, kin: 2 })
  })

  it('残りの駒を玉方の持ち駒にする', () => {
    const state = fillDefenderHand(parseSfen('4k4/9/4G4/9/9/9/9/9/9 b G'))
    expect(state.capturedPieces.gote).toEqual({
      hi: 2,
      kaku: 2,
      kin: 2,
      gin: 4,
      kei: 4,
      kyo: 4,
      fu: 18,
    })
    expect(toStoredSfen(state)).toBe('4k4/9/4G4/9/9/9/9/9/9 b G2r2b2g4s4n4l18p')
  })

  it('持ち駒を足す・減らす（0 になったら消す）', () => {
    const s = changeHand(parseSfen('4k4/9/9/9/9/9/9/9/9 b G'), 'sente', 'kin', -1)
    expect(s.capturedPieces.sente).toEqual({})
    expect(changeHand(s, 'gote', 'fu', 1).capturedPieces.gote).toEqual({ fu: 1 })
  })
})
