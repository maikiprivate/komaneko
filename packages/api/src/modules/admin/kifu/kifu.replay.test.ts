/**
 * 棋譜を盤で再生する局面の並びのテスト
 */

import { describe, expect, it } from 'vitest'

import { HIRATE_SFEN } from './kifu.classify.js'
import { buildReplay } from './kifu.replay.js'

describe('buildReplay', () => {
  it('はじめの局面と、手ごとの書き方・局面を返す', () => {
    const steps = buildReplay(HIRATE_SFEN, ['7g7f', '3c3d', '8h2b+'])
    expect(steps.map((s) => [s.ply, s.usi, s.label])).toEqual([
      [0, null, '開始局面'],
      [1, '7g7f', '▲７六歩'],
      [2, '3c3d', '△３四歩'],
      [3, '8h2b+', '▲２二角成'],
    ])
    expect(steps[0]?.sfen).toBe(HIRATE_SFEN)
    expect(steps[1]?.sfen.split(' ').slice(0, 3).join(' ')).toBe(
      'lnsgkgsnl/1r5b1/ppppppppp/9/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL w -',
    )
    expect(steps[3]?.sfen.startsWith('lnsgkgsnl/1r5+B1/')).toBe(true)
  })

  it('指し手がなければ、はじめの局面だけ', () => {
    expect(buildReplay(HIRATE_SFEN, [])).toEqual([
      { ply: 0, usi: null, label: '開始局面', sfen: HIRATE_SFEN },
    ])
  })
})
