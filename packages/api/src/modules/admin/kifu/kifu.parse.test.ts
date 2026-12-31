/**
 * 棋譜の文字を読むテスト（KIF・KI2・CSA・USI と Floodgate の CSA）
 */

import { describe, expect, it } from 'vitest'

import { HIRATE_SFEN } from './kifu.classify.js'
import { parseFloodgateCsa, parseJstDateTime, parseKifuText } from './kifu.parse.js'

const KIF = `開始日時：2026/12/20 21:03
手合割：平手
先手：オーナー
後手：相手
手数----指手---------消費時間--
   1 ７六歩(77)
   2 ３四歩(33)
   3 ６六歩(67)
   4 投了
`

const KI2 = `先手：A
後手：B

▲７六歩 △３四歩 ▲６六歩 △８四歩
まで4手で中断
`

const FLOODGATE = `V2
N+alpha
N-beta
$EVENT:wdoor+floodgate-300-10F+alpha+beta+20250102030405
$START_TIME:2025/01/02 03:04:05
P1-KY-KE-GI-KI-OU-KI-GI-KE-KY
P2 * -HI *  *  *  *  * -KA * 
P3-FU-FU-FU-FU-FU-FU-FU-FU-FU
P4 *  *  *  *  *  *  *  *  * 
P5 *  *  *  *  *  *  *  *  * 
P6 *  *  *  *  *  *  *  *  * 
P7+FU+FU+FU+FU+FU+FU+FU+FU+FU
P8 * +KA *  *  *  *  * +HI * 
P9+KY+KE+GI+KI+OU+KI+GI+KE+KY
+
'black_rate:alpha+0123:3456.7
'white_rate:beta+4567:2100
+7776FU
T1
'** 30 -3334FU
-3334FU
T2
+2726FU
T1
%TORYO
'summary:toryo:alpha win:beta lose
'$END_TIME:2025/01/02 03:10:00
`

describe('parseKifuText', () => {
  it('KIF を読む（対局者・日時・投了の結果）', () => {
    const r = parseKifuText(KIF)
    if (r instanceof Error) throw r
    expect(r).toMatchObject({
      format: 'kif',
      startSfen: HIRATE_SFEN,
      moves: ['7g7f', '3c3d', '6g6f'],
      result: 'sente', // 4手目で後手が投了
      endReason: 'resign',
      senteName: 'オーナー',
      goteName: '相手',
    })
    expect(r.playedAt?.toISOString()).toBe('2026-12-20T12:03:00.000Z')
  })

  it('KI2 を読む（中断は結果なし）', () => {
    const r = parseKifuText(KI2)
    if (r instanceof Error) throw r
    expect(r.format).toBe('ki2')
    expect(r.moves).toEqual(['7g7f', '3c3d', '6g6f', '8c8d'])
    expect(r.result).toBe('unknown')
    expect(r.senteName).toBe('A')
  })

  it('USI を読む', () => {
    const r = parseKifuText('position startpos moves 7g7f 3c3d')
    if (r instanceof Error) throw r
    expect(r.format).toBe('usi')
    expect(r.moves).toEqual(['7g7f', '3c3d'])
  })

  it('空・読めない棋譜はエラー', () => {
    expect(parseKifuText('  ')).toBeInstanceOf(Error)
    expect(parseKifuText('▲７六歩 △７六歩')).toBeInstanceOf(Error)
  })
})

describe('parseFloodgateCsa', () => {
  it('レーティングと summary の結果を読む', () => {
    const r = parseFloodgateCsa(FLOODGATE)
    if (r instanceof Error) throw r
    expect(r).toMatchObject({
      format: 'csa',
      moves: ['7g7f', '3c3d', '2g2f'],
      result: 'sente',
      endReason: 'resign',
      senteName: 'alpha',
      goteName: 'beta',
      senteRate: 3457,
      goteRate: 2100,
    })
    expect(r.playedAt?.toISOString()).toBe('2025-01-01T18:04:05.000Z')
  })

  it('王手の千日手は summary を優先する（反則で負け）', () => {
    const text = FLOODGATE.replace('%TORYO', '%SENNICHITE').replace(
      "'summary:toryo:alpha win:beta lose",
      "'summary:oute_sennichite:alpha lose:beta win",
    )
    const r = parseFloodgateCsa(text)
    if (r instanceof Error) throw r
    expect(r.result).toBe('gote')
    expect(r.endReason).toBe('sennichite')
  })
})

describe('parseJstDateTime', () => {
  it('日本時間として読む', () => {
    expect(parseJstDateTime('2025/1/2 3:04')?.toISOString()).toBe('2025-01-01T18:04:00.000Z')
    expect(parseJstDateTime('2025-01-02')?.toISOString()).toBe('2025-01-01T15:00:00.000Z')
    expect(parseJstDateTime('わからない')).toBeNull()
  })
})
