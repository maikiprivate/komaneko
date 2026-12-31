/**
 * 戦法の定義のテスト: 手順が読めること、手順どおりに指せば期待する戦型・囲い・攻め方になること
 */

import { Position } from 'tsshogi'
import { describe, expect, it } from 'vitest'

import {
  HIRATE_SFEN,
  castleOf,
  classifyKifu,
} from '../../../src/modules/admin/kifu/kifu.classify.js'
import { STRATEGIES } from './strategies/index.js'
import {
  dependencies,
  interleave,
  squaresOf,
  strategyLines,
  strategyProblems,
  toUsiLine,
} from './strategy.js'

describe('戦法の定義', () => {
  it('key が重ならない', () => {
    const keys = STRATEGIES.map((s) => s.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  for (const def of STRATEGIES) {
    describe(def.key, () => {
      it('決まりに合っていて、分かれの組み合わせが全部読める', () => {
        expect(strategyProblems(def)).toEqual([])
      })

      it('手順どおりに指すと、期待する戦型・囲い・攻め方になる', () => {
        const lines = strategyLines(def)
        if (lines instanceof Error) throw lines
        for (const line of lines) {
          const c = classifyKifu(HIRATE_SFEN, line.moves)
          expect(
            c.senteStyle,
            `先手の戦型（分かれ ${line.senteBranch + 1}-${line.goteBranch + 1}）`,
          ).toBe(def.expect.sente.style)
          expect(c.goteStyle, '後手の戦型').toBe(def.expect.gote.style)
          if (def.expect.sente.attack) expect(c.senteAttack).toBe(def.expect.sente.attack)
          if (def.expect.gote.attack) expect(c.goteAttack).toBe(def.expect.gote.attack)
          // 囲いは、手順のどこかでなっていればよい
          const pos = Position.newBySFEN(HIRATE_SFEN) as Position
          const seen = { sente: new Set<string>(), gote: new Set<string>() }
          for (const m of line.moves) {
            pos.doMove(
              pos.createMoveByUSI(m) as NonNullable<ReturnType<Position['createMoveByUSI']>>,
            )
            for (const side of ['sente', 'gote'] as const) {
              const k = castleOf(pos, side)
              if (k) seen[side].add(k)
            }
          }
          for (const side of ['sente', 'gote'] as const) {
            const want = def.expect[side].castles
            if (want)
              expect(
                want.some((k) => seen[side].has(k)),
                `${side} の囲い`,
              ).toBe(true)
          }
        }
      })
    })
  }
})

describe('手順を読む道具', () => {
  it('KI2（左右・同・打）を USI にする', () => {
    expect(toUsiLine(['7六歩', '3四歩', '2二角成', '同銀'])).toEqual([
      '7g7f',
      '3c3d',
      '8h2b+',
      '3a2b',
    ])
    expect(toUsiLine(['7g7f', '3c3d'])).toEqual(['7g7f', '3c3d'])
    expect(toUsiLine(['7六歩', '3c3d'])).toBeInstanceOf(Error)
    expect(toUsiLine(['7六歩', '5五角'])).toBeInstanceOf(Error)
  })

  it('先手・後手を交互に並べる', () => {
    expect(interleave(['a', 'c', 'e'], ['b', 'd'])).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(interleave(['a', 'c'], ['b', 'd'])).toEqual(['a', 'b', 'c', 'd'])
  })

  it('飛車を振る手（２八→６八）は途中のマスも使い、そのマスへ行く手はあとにする', () => {
    expect(squaresOf('2h6h')).toEqual(['2h', '6h', '3h', '4h', '5h'])
    expect(squaresOf('P*5e')).toEqual(['5e'])
    // 先手: ▲６八飛（0）、▲４八玉（2）。▲４八玉は ▲６八飛 のあと
    expect(dependencies(['2h6h', '3c3d', '5i4h', '8c8d'])).toEqual([[], [], [0], []])
  })
})
