import { describe, expect, it } from 'vitest'

import { parseSfenMove } from '@/lib/lesson/convertProblem'
import { parseSfen } from '@/lib/shogi/sfen'
import { chooseRefutation, usi } from './refutation'

function refute(sfen: string, wrong: string) {
  const m = parseSfenMove(wrong)
  if (!m) throw new Error(wrong)
  return chooseRefutation(parseSfen(sfen), m)
}

describe('chooseRefutation（間違えた手をとがめる相手の手）', () => {
  it('取られる所へ進めた歩を取る', () => {
    const r = refute('9/9/9/4p4/9/4P4/9/9/9 b - 1', '5f5e')
    expect(r && usi(r.move)).toBe('5d5e')
    expect(r?.kind).toBe('capture')
    expect(r?.message).toBe('歩を歩に取られちゃったにゃ。')
  })

  it('守られた駒を取ったら、取り返す', () => {
    const r = refute('9/5s3/4g4/9/9/9/9/9/4R4 b - 1', '5i5c')
    expect(r && usi(r.move)).toBe('4b5c')
    expect(r?.kind).toBe('recapture')
    expect(r?.message).toBe('飛車を銀で取り返されちゃったにゃ。')
  })

  it('ねらわれた駒を、取られない所へ逃がす', () => {
    const r = refute('9/9/4s4/9/9/9/8P/9/4R4 b - 1', '1g1f')
    expect(r?.kind).toBe('escape')
    expect(r?.message).toBe('銀に逃げられちゃったにゃ。')
    if (r?.move.type !== 'move') throw new Error('move')
    expect(r.move.from).toEqual({ row: 2, col: 4 })
    // 逃げた先は5筋でない（飛車に取られない）
    expect(r.move.to.col).not.toBe(4)
  })

  it('王手が詰みでなければ、玉が逃げる', () => {
    const r = refute('4k4/9/9/9/9/9/9/9/R8 b - 1', '9i9a')
    expect(r?.kind).toBe('king-escape')
    expect(r?.message).toBe('玉に逃げられちゃったにゃ。')
    expect(r?.move.type === 'move' && r.move.piece).toBe('ou')
  })

  it('玉が逃げられなければ、王手を防ぐ', () => {
    const r = refute('3sks3/3s1s3/9/9/8R/9/9/9/9 b - 1', '1e5e')
    expect(r?.kind).toBe('block')
    expect(r?.message).toBe('銀で王手を防がれちゃったにゃ。')
  })

  it('王手をほうっておくと、玉を取る', () => {
    // 5九の玉に 5一の香が王手。玉を逃がさず歩を進める
    const r = refute('4l4/9/9/9/9/9/P8/9/4K4 b - 1', '9g9f')
    expect(r?.kind).toBe('king-capture')
    expect(r?.message).toBe('王手をほうっておくと、玉を香に取られちゃうにゃ。')
  })

  it('相手の駒の利きに玉を動かすと、玉を取る', () => {
    const r = refute('4l4/9/9/9/9/9/9/9/3K5 b - 1', '6i5i')
    expect(r?.kind).toBe('king-capture')
    expect(r?.message).toBe('そこは香の利きにゃ。玉を取られちゃうにゃ。')
  })

  it('意味のある手がなければ null', () => {
    expect(refute('8p/9/9/9/9/9/4P4/9/9 b - 1', '5g5f')).toBeNull()
    // 相手の駒がない
    expect(refute('9/9/9/9/9/9/4P4/9/9 b - 1', '5g5f')).toBeNull()
  })

  it('同じ局面なら必ず同じ手を選ぶ', () => {
    const a = refute('9/9/4s4/9/9/9/8P/9/4R4 b - 1', '1g1f')
    const b = refute('9/9/4s4/9/9/9/8P/9/4R4 b - 1', '1g1f')
    expect(a).toEqual(b)
  })
})
