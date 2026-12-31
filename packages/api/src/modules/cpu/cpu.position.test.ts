/**
 * 局面と指し手の確かめのテスト
 */

import { describe, expect, it } from 'vitest'

import { toUsiPosition } from './cpu.position.js'

describe('toUsiPosition', () => {
  it('平手からの正しい手順', () => {
    const r = toUsiPosition({ moves: ['7g7f', '3c3d', '8h2b+', '3a2b', 'B*4e'] })
    expect(r.position).toBe('startpos')
    expect(r.currentSfen).toBe(
      'lnsgkg1nl/1r5s1/pppppp1pp/6p2/5B3/2P6/PP1PPPPPP/7R1/LNSGKGSNL w b 1',
    )
  })

  it('はじめの局面を SFEN で渡せる（指す前の局面を送る）', () => {
    const sfen = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL w - 2'
    const r = toUsiPosition({ sfen, moves: ['3c3d'] })
    expect(r.position).toBe(`sfen ${sfen}`)
  })

  it.each([
    ['動けない手', ['7g7f', '7g7f']],
    ['手番ちがい', ['3c3d']],
    ['二歩', ['7g7f', '3c3d', '8h2b+', '3a2b', 'P*7e']],
    ['持っていない駒を打つ', ['R*5e']],
  ])('%s は CPU_ILLEGAL_POSITION', (_label, moves) => {
    expect(() => toUsiPosition({ moves })).toThrowError(
      expect.objectContaining({ code: 'CPU_ILLEGAL_POSITION' }),
    )
  })

  it('読めない SFEN は CPU_ILLEGAL_POSITION', () => {
    expect(() => toUsiPosition({ sfen: 'xyz/9 b - 1', moves: [] })).toThrowError(
      expect.objectContaining({ code: 'CPU_ILLEGAL_POSITION' }),
    )
  })
})
