import { Position } from 'tsshogi'
import { describe, expect, it } from 'vitest'

import { HIRATE_SFEN, classifyKifu } from '../../../src/modules/admin/kifu/kifu.classify.js'
import { expectationProblems, genMethodLabel, marginOf, rookGuardViolation } from './generate.js'
import { findStrategy } from './strategies/index.js'
import type { StrategyDef } from './strategy.js'

const played = (moves: string[]) => {
  const p = Position.newBySFEN(HIRATE_SFEN) as Position
  for (const m of moves)
    p.doMove(p.createMoveByUSI(m) as NonNullable<ReturnType<Position['createMoveByUSI']>>)
  return p
}

describe('rookGuardViolation（30手目までは飛車を振り直さない）', () => {
  it('四間飛車の飛車を自陣の奥でほかの筋へ動かす手はだめ。前へ出る手・ほかの駒はよい', () => {
    const p = played(['7g7f', '3c3d', '6g6f', '8c8d', '2h6h', '8d8e'])
    expect(rookGuardViolation(p, '6h7h', 'sente', 'shiken')).toBe(true)
    expect(rookGuardViolation(p, '6h5h', 'sente', 'shiken')).toBe(true)
    expect(rookGuardViolation(p, '6h6g', 'sente', 'shiken')).toBe(false)
    expect(rookGuardViolation(p, '7i7h', 'sente', 'shiken')).toBe(false)
  })

  it('居飛車は５〜９筋の奥へ飛車を動かす手がだめ。後手は盤を回して見る', () => {
    const p = played(['7g7f', '3c3d'])
    expect(rookGuardViolation(p, '2h5h', 'sente', 'ibisha')).toBe(true)
    expect(rookGuardViolation(p, '2h3h', 'sente', 'ibisha')).toBe(false)
    const q = played(['7g7f', '3c3d', '2g2f'])
    expect(rookGuardViolation(q, '8b4b', 'gote', 'ibisha')).toBe(true)
    expect(rookGuardViolation(q, '8b4b', 'gote', 'shiken')).toBe(false)
  })
})

describe('marginOf（しぼるのをやめる点数）', () => {
  const settings = {
    nodes: 1,
    margin: 150,
    randomUntil: 60,
    window: 40,
    maxPly: 256,
  }
  const base = findStrategy('yagura') as StrategyDef
  it('戦法に書いてなければ --margin、数なら両方の側、側ごとならその側だけ', () => {
    expect(marginOf({ ...base, margin: undefined }, settings, 'sente')).toBe(150)
    expect(marginOf({ ...base, margin: 250 }, settings, 'gote')).toBe(250)
    expect(marginOf({ ...base, margin: { gote: 40 } }, settings, 'gote')).toBe(40)
    expect(marginOf({ ...base, margin: { gote: 40 } }, settings, 'sente')).toBe(150)
    expect(genMethodLabel({ ...base, margin: { gote: 40 } }, settings)).toContain(
      '先手150点・後手40点',
    )
  })
})

describe('expectationProblems', () => {
  it('戦型・囲い・攻め方が期待と違えば、その理由を返す', () => {
    const def = findStrategy('ibisha-bougin-vs-shiken')
    const moves = ['7g7f', '3c3d', '2g2f', '4c4d', '2f2e', '8b4b', '3i3h', '5a6b', '5i6h', '6b7b']
    const c = classifyKifu(HIRATE_SFEN, moves)
    expect(expectationProblems(def, c, { sente: [], gote: [] })).toEqual([
      '先手の囲いができない',
      '先手の攻め方がなし',
      '後手の囲いができない',
    ])
    expect(
      expectationProblems(
        def,
        { ...c, senteAttack: 'bougin' },
        { sente: ['fune'], gote: ['kata_mino'] },
      ),
    ).toEqual([])
  })
})
