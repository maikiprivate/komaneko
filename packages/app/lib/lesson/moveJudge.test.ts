import { describe, expect, it } from 'vitest'
import { movesMatch, parseSfenMove } from './moveJudge'

describe('parseSfenMove', () => {
  it('移動の手を読める', () => {
    expect(parseSfenMove('5e5d')).toEqual({
      type: 'move',
      from: { row: 4, col: 4 },
      to: { row: 3, col: 4 },
    })
  })

  it('成る手を読める', () => {
    expect(parseSfenMove('5c5b+')).toEqual({
      type: 'move',
      from: { row: 2, col: 4 },
      to: { row: 1, col: 4 },
      promote: true,
    })
  })

  it('駒打ちを読める', () => {
    expect(parseSfenMove('G*3c')).toEqual({ type: 'drop', to: { row: 2, col: 6 }, piece: 'kin' })
  })

  it('不正な文字列は null', () => {
    expect(parseSfenMove('')).toBeNull()
    expect(parseSfenMove('0a1b')).toBeNull()
    expect(parseSfenMove('5e5z')).toBeNull()
    expect(parseSfenMove('X*5e')).toBeNull()
  })
})

/** テスト用: 読めない手なら例外 */
function mv(text: string) {
  const parsed = parseSfenMove(text)
  if (!parsed) throw new Error(`parse failed: ${text}`)
  return parsed
}

describe('movesMatch', () => {
  const move = mv('5f5e')

  it('同じ手は一致', () => {
    expect(movesMatch(move, mv('5f5e'))).toBe(true)
  })

  it('移動元・移動先・成りが違えば不一致', () => {
    expect(movesMatch(move, mv('4f5e'))).toBe(false)
    expect(movesMatch(move, mv('5f4e'))).toBe(false)
    expect(movesMatch(move, mv('5f5e+'))).toBe(false)
  })

  it('promote の undefined と false は同じ扱い', () => {
    expect(movesMatch(move, { ...move, promote: false })).toBe(true)
  })

  it('打つ手は駒の種類まで一致が必要', () => {
    expect(movesMatch(mv('G*5e'), mv('G*5e'))).toBe(true)
    expect(movesMatch(mv('G*5e'), mv('S*5e'))).toBe(false)
    expect(movesMatch(mv('G*5e'), move)).toBe(false)
  })
})
