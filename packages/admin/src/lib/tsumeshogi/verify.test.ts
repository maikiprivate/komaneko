/**
 * 詰将棋の問題の確かめ（verify.ts）のテスト
 */

import { describe, expect, it } from 'vitest'

import { parseSfen } from '../../../../app/lib/shogi/sfen'
import { parseUsi, toKifLine, verifyTsumeshogi } from './verify'

/** 3手詰め（余詰なし）: ▲８五金打 △６五玉 ▲５五金打 */
/** 3手詰め 第5問（直したあと。玉方の歩を９三から８三へ） */
const CLEAN_3 = 'l1+R5l/2pS5/1p1pp+P1pp/2k3p2/2N4P1/PP2R1P1P/2+pPP1N2/2GSG1bs1/LN1K4L b 2GSNPbp'
const CLEAN_3_SOLUTION = ['G*8e', '7d6e', 'G*5e']
/** 3手詰め（初手に余詰: ▲４一龍 のほかに ▲５一龍） */
const ALT_FIRST_3 = 'l5+R1l/4kS3/p4pnpp/2Pppb3/6p1P/P2s5/NP2+nPPR1/2+bS2GK1/L6NL b 3GSP4p'

const errors = (r: ReturnType<typeof verifyTsumeshogi>) =>
  r.issues.filter((i) => i.level === 'error').map((i) => i.message)
const warnings = (r: ReturnType<typeof verifyTsumeshogi>) =>
  r.issues.filter((i) => i.level === 'warning').map((i) => i.message)

describe('parseUsi', () => {
  it('駒を動かす手・成る手・打つ手', () => {
    const initial = parseSfen('lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b -')
    expect(parseUsi('7g7f', initial)).toEqual({
      type: 'move',
      from: { row: 6, col: 2 },
      to: { row: 5, col: 2 },
      piece: 'fu',
      promote: false,
    })
    expect(parseUsi('8h2b+', initial)).toMatchObject({ piece: 'kaku', promote: true })
    expect(parseUsi('G*5e', initial)).toEqual({
      type: 'drop',
      piece: 'kin',
      to: { row: 4, col: 4 },
    })
    expect(parseUsi('K*5e', initial)).toBeNull()
    expect(parseUsi('5e5d', initial)).toBeNull()
  })
})

describe('verifyTsumeshogi', () => {
  it('正しい問題と正しい正解手順なら ok（エラー・余詰なし）', () => {
    const r = verifyTsumeshogi(CLEAN_3, 3, CLEAN_3_SOLUTION)
    expect(r.ok).toBe(true)
    expect(errors(r)).toEqual([])
    expect(warnings(r)).toEqual([])
    expect(r.mateLength).toBe(3)
    expect(r.solutionLine.map((m) => m.kif)).toEqual(['▲８五金打', '△６五玉', '▲５五金打'])
  })

  it('正解手順が未入力なら、将棋エンジンの手順を返す', () => {
    const r = verifyTsumeshogi(CLEAN_3, 3)
    expect(r.ok).toBe(true)
    expect(r.bookLine.map((m) => m.usi)).toEqual(CLEAN_3_SOLUTION)
    expect(r.issues.some((i) => i.message.includes('未入力'))).toBe(true)
  })

  it('もっと短く詰む・手数以内に詰まないはエラー', () => {
    expect(errors(verifyTsumeshogi(CLEAN_3, 5))[0]).toContain('3手で詰みます')
    expect(errors(verifyTsumeshogi(CLEAN_3, 1))[0]).toContain('1手以内では詰みません')
  })

  it('攻め方の手が詰まない手ならエラー', () => {
    // ▲８五金打 のかわりに ▲７五金打（王手だが詰まない、または王手でない）
    const r = verifyTsumeshogi(CLEAN_3, 3, ['G*7e', '7d6e', 'G*5e'])
    expect(r.ok).toBe(false)
    expect(errors(r)[0]).toMatch(/1手目/)
  })

  it('指せない手・読めない手・長さちがいはエラー', () => {
    expect(errors(verifyTsumeshogi(CLEAN_3, 3, ['9a9b', '7d6e', 'G*5e']))[0]).toContain(
      '指せない手',
    )
    expect(errors(verifyTsumeshogi(CLEAN_3, 3, ['xx', '7d6e', 'G*5e']))[0]).toContain('読めないか')
    expect(errors(verifyTsumeshogi(CLEAN_3, 3, ['G*8e']))[0]).toContain('正解手順が1手')
  })

  it('余詰があれば警告（最後の1手のほかの詰ませ方は info）', () => {
    const r = verifyTsumeshogi(ALT_FIRST_3, 3)
    expect(r.ok).toBe(true)
    expect(warnings(r)).toHaveLength(1)
    expect(warnings(r)[0]).toContain('1手目 ▲４一龍')
    expect(warnings(r)[0]).toContain('▲５一龍')
  })

  it('無駄合を数えないともっと短く詰む問題を警告する（詰将棋のルール）', () => {
    // ▲５一龍 △４一飛打 ▲同龍 まで。△４一飛打は取られるだけの合駒で、ルールでは ▲５一龍 までの1手詰め
    const r = verifyTsumeshogi(
      'l+R2s1knl/4S1g2/2pgpppPb/p2N5/4B1P1p/1+psP1P3/P3PSN1P/1p1K5/LNG2G2L b 2Prp',
      3,
    )
    expect(r.bookLine.map((m) => m.kif)).toEqual(['▲５一龍', '△４一飛打', '▲同龍'])
    expect(warnings(r)).toHaveLength(1)
    expect(warnings(r)[0]).toContain(
      '無駄合（取られるだけの合駒）を手数に数えないと1手で詰みます（▲５一龍）',
    )
    expect(r.issues.find((i) => i.level === 'warning')?.kind).toBe('futile')
  })

  it('無駄合を数えなければほかの手でも詰む（余詰）を警告する', () => {
    // 作意 ▲８五金打 △６五玉 ▲５五金打。▲７二龍 にも、玉方は取られるだけの合駒しかできず3手で詰む
    const r = verifyTsumeshogi(
      'l1+R5l/2pS5/p2pp+P1pp/2k3p2/2N4P1/PP2R1P1P/2+pPP1N2/2GSG1bs1/LN1K4L b 2GSNPbp',
      3,
      ['G*8e', '7d6e', 'G*5e'],
    )
    expect(warnings(r)).toHaveLength(1)
    expect(warnings(r)[0]).toContain(
      '1手目 ▲８五金打: 無駄合を数えなければ、ほかの手でも詰みます（余詰: ▲７二龍）',
    )
  })

  it('無駄合を数えなければもっと長く粘る応手があれば、手順を直すように言う', () => {
    // アプリの将棋エンジンは △３三玉 と △４三玉 を同じ長さと読むが、△３三玉 の筋は無駄合があるので本当は短い
    const r = verifyTsumeshogi(
      'l2+R4l/6ks1/3sg2pp/p1pbp1p2/3pbp1P1/2P2PN2/P3G1P1P/4GKSR1/LN5NL b GSPn3p',
      7,
      ['S*2a', '3b3c', 'G*3b', '3c4c', '6a4a', 'N*4b', '4a4b'],
    )
    expect(warnings(r)).toHaveLength(1)
    expect(warnings(r)[0]).toContain(
      '2手目 △３三玉: 無駄合を数えなければ、△４三玉のほうが長く粘ります',
    )
    const fixed = verifyTsumeshogi(
      'l2+R4l/6ks1/3sg2pp/p1pbp1p2/3pbp1P1/2P2PN2/P3G1P1P/4GKSR1/LN5NL b GSPn3p',
      7,
      ['S*2a', '3b4c', '6a4a', 'N*4b', 'G*3c', '2b3c', '2a3b'],
    )
    expect(warnings(fixed)).toEqual([])
  })

  it('局面の形がおかしければエラー（玉なし・二歩・行き所のない駒・はじめから王手）', () => {
    expect(errors(verifyTsumeshogi('9/9/9/9/9/9/9/9/9 b G', 1))[0]).toContain('玉が')
    expect(errors(verifyTsumeshogi('4k4/9/9/9/9/4P4/4P4/9/9 b G', 1))[0]).toContain('二歩')
    expect(errors(verifyTsumeshogi('P3k4/9/9/9/9/9/9/9/9 b G', 1))[0]).toContain('行き所のない駒')
    expect(errors(verifyTsumeshogi('4k4/4G4/9/9/9/9/9/9/9 b G', 1))[0]).toContain('王手がかかって')
    // 攻め方の玉に王手がかかっている（実戦の終盤から取った局面にあった）
    expect(
      errors(
        verifyTsumeshogi(
          'l3+R3+P/1R1g5/p+S1p1pg2/3k3p1/2nsp3p/1PKP2P2/P3PL1+n1/1BGS1+p3/LN6L b Bgsn5p',
          3,
        ),
      )[0],
    ).toContain('攻め方の玉に王手')
  })

  it('SFEN が読めなければエラー', () => {
    expect(verifyTsumeshogi('xyz', 1).ok).toBe(false)
  })
})

describe('toKifLine', () => {
  it('日本語の表記にする（同じマスは「同」）。読めない手からあとは USI のまま', () => {
    expect(toKifLine(CLEAN_3, CLEAN_3_SOLUTION)).toEqual(['▲８五金打', '△６五玉', '▲５五金打'])
    expect(toKifLine(CLEAN_3, ['G*8e', '5e5d', 'G*5e'])).toEqual(['▲８五金打', '5e5d', 'G*5e'])
  })
})
