/**
 * 参考棋譜の戦型・囲いの自動判定のテスト
 */

import { Position } from 'tsshogi'
import { describe, expect, it } from 'vitest'

import { HIRATE_SFEN, attackOf, castleOf, classifyKifu, matchupOf } from './kifu.classify.js'

/** 先手四間飛車（片美濃 → 本美濃）vs 後手の居飛車舟囲い・棒銀（23手目 ▲６七銀まで） */
const SHIKEN_VS_FUNE = [
  '7g7f',
  '3c3d',
  '6g6f',
  '8c8d',
  '2h6h',
  '8d8e',
  '8h7g',
  '7a7b',
  '5i4h',
  '5c5d',
  '4h3h',
  '5a4b',
  '3h2h',
  '4b3b',
  '3i3h',
  '6a5b',
  '6i5h',
  '1c1d',
  '1g1f',
  '7b8c',
  '7i7h',
  '8c8d',
  '7h6g',
]

const at = (sfen: string) => {
  const p = Position.newBySFEN(sfen)
  if (!p) throw new Error(`SFEN が読めない: ${sfen}`)
  return p
}

describe('classifyKifu', () => {
  it('先手四間飛車・本美濃と、後手の居飛車・舟囲いを見分ける', () => {
    expect(classifyKifu(HIRATE_SFEN, SHIKEN_VS_FUNE)).toEqual({
      senteStyle: 'shiken',
      goteStyle: 'ibisha',
      matchup: 'taikou',
      senteCastle: 'hon_mino',
      goteCastle: 'fune',
      senteCastlePly: 17,
      goteCastlePly: 16,
      senteAttack: null,
      goteAttack: 'bougin',
    })
  })

  it('先手中飛車（５八飛）', () => {
    const r = classifyKifu(HIRATE_SFEN, [
      '5g5f',
      '8c8d',
      '2h5h',
      '8d8e',
      '7g7f',
      '3c3d',
      '5i4h',
      '7a6b',
      '4h3h',
      '5a4b',
      '3h2h',
    ])
    expect(r.senteStyle).toBe('naka')
    expect(r.goteStyle).toBe('ibisha')
  })

  it('後手四間飛車（４二飛）は盤を回して見る', () => {
    const r = classifyKifu(HIRATE_SFEN, [
      '7g7f',
      '3c3d',
      '2g2f',
      '4c4d',
      '2f2e',
      '2b3c',
      '3i4h',
      '8b4b',
      '5i6h',
      '5a6b',
      '6h7h',
      '6b7b',
    ])
    expect(r.goteStyle).toBe('shiken')
    expect(r.senteStyle).toBe('ibisha')
    expect(r.matchup).toBe('taikou')
  })

  it('飛車を振らなければ相居飛車', () => {
    const r = classifyKifu(HIRATE_SFEN, [
      '2g2f',
      '8c8d',
      '2f2e',
      '8d8e',
      '6i7h',
      '4a3b',
      '2e2d',
      '2c2d',
      '2h2d',
      '8e8f',
      '8g8f',
      '8b8f',
    ])
    expect(r).toMatchObject({ senteStyle: 'ibisha', goteStyle: 'ibisha', matchup: 'aiibisha' })
  })

  it('浮き飛車から横へ動いても振り飛車にしない（自陣の２段目だけを見る）', () => {
    const r = classifyKifu(HIRATE_SFEN, [
      '2g2f',
      '8c8d',
      '2f2e',
      '8d8e',
      '7g7f',
      '3c3d',
      '2h2f',
      '4a3b',
      '2f6f',
      '8e8f',
      '8g8f',
      '8b8f',
    ])
    expect(r.senteStyle).toBe('ibisha')
  })

  it('短すぎる棋譜（10手未満）で飛車を振っていなければ戦型を決めない', () => {
    const r = classifyKifu(HIRATE_SFEN, ['7g7f', '3c3d'])
    expect(r).toMatchObject({ senteStyle: null, goteStyle: null, matchup: null })
  })

  it('平手でない局面からの棋譜は決めない', () => {
    const r = classifyKifu('lnsgkgsnl/7b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1', [
      '3c3d',
    ])
    expect(r.senteStyle).toBeNull()
    expect(r.senteCastle).toBeNull()
  })

  it('読めない手があれば、そこまでで 30 手に足りないので決めない', () => {
    const r = classifyKifu(HIRATE_SFEN, [...SHIKEN_VS_FUNE, '9a9a', '1a1b', '1b1c', '1c1d', '1d1e'])
    expect(r.senteStyle).toBeNull()
    expect(r.senteCastle).toBe('hon_mino') // 囲いは読めたところまでで見る
  })

  it('途中で通っただけの筋は数えない（後手が１二を通って６二へ行くのは居飛車）', () => {
    const r = classifyKifu(HIRATE_SFEN, [
      '7g7f',
      '3c3d',
      '2g2f',
      '4c4d',
      '3i4h',
      '3a3b',
      '5i6h',
      '2b3c',
      '4g4f',
      '3b4c',
      '7i7h',
      '8b1b',
      '9g9f',
      '9c9d',
      '4h4g',
      '7a7b',
      '4g5f',
      '6c6d',
      '4i5h',
      '1b6b',
    ])
    expect(r.goteStyle).toBe('ibisha')
  })

  it('振り直したら、最後にいた筋（四間飛車から三間飛車）', () => {
    const r = classifyKifu(HIRATE_SFEN, [
      '7g7f',
      '3c3d',
      '6g6f',
      '8c8d',
      '2h6h',
      '7a6b',
      '5i4h',
      '5a4b',
      '4h3h',
      '4b3b',
      '6h7h',
      '1c1d',
    ])
    expect(r.senteStyle).toBe('sankan')
  })
})

describe('castleOf', () => {
  it('片美濃と本美濃・高美濃を分ける', () => {
    // 片美濃: 玉２八・銀３八・金４九（金６九のまま）
    expect(castleOf(at('9/9/9/9/9/9/9/6SK1/3G1G3 b - 1'), 'sente')).toBe('kata_mino')
    // 本美濃: ＋ 金５八
    expect(castleOf(at('9/9/9/9/9/9/9/4G1SK1/5G3 b - 1'), 'sente')).toBe('hon_mino')
    // 高美濃: 金４七・歩４六
    expect(castleOf(at('9/9/9/9/9/5P3/5G3/6SK1/5G3 b - 1'), 'sente')).toBe('taka_mino')
  })

  it('銀冠・木村美濃・金無双', () => {
    expect(castleOf(at('9/9/9/9/9/9/7S1/6GK1/9 b - 1'), 'sente')).toBe('gin_kanmuri')
    expect(castleOf(at('9/9/9/9/9/9/5S3/6GK1/9 b - 1'), 'sente')).toBe('kimura_mino')
    expect(castleOf(at('9/9/9/9/9/9/9/4GGSK1/9 b - 1'), 'sente')).toBe('kin_musou')
  })

  it('舟囲い・矢倉・穴熊（居飛車・振り飛車）', () => {
    expect(castleOf(at('9/9/9/9/9/9/9/2K1G4/3G5 b - 1'), 'sente')).toBe('fune')
    expect(castleOf(at('9/9/9/9/9/9/2SG5/1KG6/9 b - 1'), 'sente')).toBe('yagura')
    expect(castleOf(at('9/9/9/9/9/9/9/LS7/K8 b - 1'), 'sente')).toBe('anaguma')
    expect(castleOf(at('9/9/9/9/9/9/9/7SL/8K b - 1'), 'sente')).toBe('anaguma')
  })

  it('後手は盤を回して同じ形で見る（後手の美濃: 玉８二・銀７二・金６一・金５二）', () => {
    expect(castleOf(at('3g1g3/1ks1g4/9/9/9/9/9/9/9 b - 1'), 'gote')).toBe('hon_mino')
    // 先手の駒では後手の囲いにならない
    expect(castleOf(at('3G1G3/1KS1G4/9/9/9/9/9/9/9 b - 1'), 'gote')).toBeNull()
  })

  it('形がなければ null', () => {
    expect(castleOf(at(HIRATE_SFEN), 'sente')).toBeNull()
  })
})

describe('matchupOf', () => {
  it('相居飛車・対抗形・相振り飛車', () => {
    expect(matchupOf('ibisha', 'ibisha')).toBe('aiibisha')
    expect(matchupOf('shiken', 'ibisha')).toBe('taikou')
    expect(matchupOf('ibisha', 'naka')).toBe('taikou')
    expect(matchupOf('sankan', 'mukai')).toBe('aifuri')
    expect(matchupOf(null, 'ibisha')).toBeNull()
  })
})

describe('攻め方（右の銀の使い方）', () => {
  it('後手の棒銀（７二→８三→８四）。振り飛車の側は攻め方を決めない', () => {
    const r = classifyKifu(HIRATE_SFEN, SHIKEN_VS_FUNE)
    expect(r.goteAttack).toBe('bougin')
    expect(r.senteAttack).toBeNull()
  })

  it('先手の斜め棒銀（４八→５七→４六）vs 後手四間飛車', () => {
    const r = classifyKifu(HIRATE_SFEN, [
      '7g7f',
      '3c3d',
      '2g2f',
      '4c4d',
      '3i4h',
      '8b4b',
      '5i6h',
      '5a6b',
      '6h7h',
      '6b7b',
      '4i5h',
      '7b8b',
      '5g5f',
      '7a7b',
      '4h5g',
      '6a5b',
      '5g4f',
    ])
    expect(r.senteStyle).toBe('ibisha')
    expect(r.goteStyle).toBe('shiken')
    expect(r.senteAttack).toBe('naname_bougin')
  })

  it('先手の４五歩早仕掛け（４五に歩）vs 後手四間飛車', () => {
    const r = classifyKifu(HIRATE_SFEN, [
      '7g7f',
      '3c3d',
      '2g2f',
      '4c4d',
      '5g5f',
      '8b4b',
      '3i4h',
      '5a6b',
      '4h5g',
      '6b7b',
      '4g4f',
      '7b8b',
      '4f4e',
    ])
    expect(r.senteAttack).toBe('hayashikake')
  })

  it('先手の早繰り銀（３八→３七→４六）と腰掛け銀（４七→５六）', () => {
    const hayakuri = classifyKifu(HIRATE_SFEN, [
      '2g2f',
      '8c8d',
      '3g3f',
      '8d8e',
      '3i3h',
      '4a3b',
      '3h3g',
      '7a7b',
      '3g4f',
      '3c3d',
      '7g7f',
    ])
    expect(hayakuri.senteAttack).toBe('hayakuri')
    const koshikake = classifyKifu(HIRATE_SFEN, [
      '2g2f',
      '8c8d',
      '4g4f',
      '8d8e',
      '3i4h',
      '3c3d',
      '4h4g',
      '7a7b',
      '4g5f',
      '9c9d',
    ])
    expect(koshikake.senteAttack).toBe('koshikake')
    expect(koshikake.goteAttack).toBeNull()
  })

  it('attackOf: 通ったマスから決める', () => {
    const p = (...sq: [number, number][]) => sq.map(([file, rank]) => ({ file, rank }))
    expect(attackOf(p([3, 8], [2, 7], [2, 6]), false, true)).toBe('bougin')
    expect(attackOf(p([3, 8], [2, 7], [1, 6], [1, 5]), false, false)).toBe('bougin')
    expect(attackOf(p([4, 8], [5, 7], [4, 6], [3, 5]), false, true)).toBe('naname_bougin')
    expect(attackOf(p([3, 8], [3, 7], [4, 6]), false, false)).toBe('hayakuri')
    expect(attackOf(p([4, 8], [5, 7]), true, true)).toBe('hayashikake')
    expect(attackOf(p(), true, true)).toBe('hayashikake')
    expect(attackOf(p([4, 8], [5, 7]), true, false)).toBeNull()
    expect(attackOf(p([4, 8], [4, 7], [5, 6]), false, false)).toBe('koshikake')
    expect(attackOf(p([3, 8]), false, false)).toBeNull()
  })
})
