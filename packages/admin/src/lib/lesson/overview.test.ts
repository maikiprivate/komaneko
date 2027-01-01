import { describe, expect, it } from 'vitest'

import { INITIAL_SFEN } from '../shogi/sfen'
import {
  buildBoardGrid,
  describeDiagramRange,
  describeHint,
  diagramToOverlay,
  formatMoveSequence,
  formatMoveTree,
  formatSquares,
  heartCostLabel,
  rankToKanji,
  summarizeLesson,
} from './overview'

const labels = (sfen: string, turn: 'black' | 'white', moves: string[]) =>
  formatMoveSequence(
    sfen,
    turn,
    moves.map((move) => ({ move })),
  ).map((m) => m.label)

describe('formatMoveSequence', () => {
  it('初期局面からの手を棋譜の表記にする', () => {
    expect(labels(INITIAL_SFEN, 'black', ['7g7f', '3c3d', '8h2b+'])).toEqual([
      '▲7六歩',
      '△3四歩',
      '▲2二角成',
    ])
  })

  it('直前の手と同じマスは「同」にする', () => {
    expect(labels(INITIAL_SFEN, 'black', ['7g7f', '3c3d', '8h2b+', '3a2b'])).toEqual([
      '▲7六歩',
      '△3四歩',
      '▲2二角成',
      '△同銀',
    ])
  })

  it('駒打ちは「打」をつける。取った駒を打てる', () => {
    expect(labels(INITIAL_SFEN, 'black', ['7g7f', '3c3d', '8h2b+', '3a2b', 'B*4e'])).toEqual([
      '▲7六歩',
      '△3四歩',
      '▲2二角成',
      '△同銀',
      '▲4五角打',
    ])
  })

  it('成れるのに成らない手は「不成」', () => {
    // 先手の銀が三段目に入る
    const sfen = '4k4/9/9/3S5/9/9/9/9/4K4 b - 1'
    expect(labels(sfen, 'black', ['6d6c'])).toEqual(['▲6三銀不成'])
    expect(labels(sfen, 'black', ['6d6c+'])).toEqual(['▲6三銀成'])
  })

  it('相手が指さない手（pass）', () => {
    const result = formatMoveSequence(INITIAL_SFEN, 'black', [
      { move: '7g7f' },
      { move: 'pass' },
      { move: '7f7e', instruction: 'もう一度にゃ' },
    ])
    expect(result.map((m) => m.label)).toEqual(['▲7六歩', '△（指さない）', '▲7五歩'])
    expect(result[1].isPass).toBe(true)
    expect(result[2]).toMatchObject({ isPlayer: true, instruction: 'もう一度にゃ' })
  })

  it('後手番の問題は △ から始まる', () => {
    expect(labels(INITIAL_SFEN, 'white', ['3c3d', '7g7f'])).toEqual(['△3四歩', '▲7六歩'])
  })

  it('玉は先手「玉」・後手「王」', () => {
    expect(labels(INITIAL_SFEN, 'black', ['5i4h', '5a4b'])).toEqual(['▲4八玉', '△4二王'])
  })

  it('盤に合わない手から先は SFEN のまま invalid', () => {
    const result = formatMoveSequence(INITIAL_SFEN, 'black', [{ move: '5e5d' }, { move: '3c3d' }])
    expect(result.map((m) => m.label)).toEqual(['▲5e5d', '△3c3d'])
    expect(result.every((m) => m.invalid)).toBe(true)
  })

  it('持っていない駒は打てない', () => {
    const result = formatMoveSequence(INITIAL_SFEN, 'black', [{ move: 'P*5e' }])
    expect(result[0]).toMatchObject({ label: '▲P*5e', invalid: true })
  })

  it('相手の駒は動かせない', () => {
    const result = formatMoveSequence(INITIAL_SFEN, 'black', [{ move: '3c3d' }])
    expect(result[0].invalid).toBe(true)
  })
})

describe('formatMoveTree', () => {
  it('分岐ごとに1本の手順にする。空のパスは捨てる', () => {
    const tree = [['7g7f'], [{ move: '2g2f', instruction: '飛車先にゃ' }], []]
    const result = formatMoveTree(INITIAL_SFEN, 'black', tree)
    expect(result.map((p) => p.map((m) => m.label))).toEqual([['▲7六歩'], ['▲2六歩']])
    expect(result[1][0].instruction).toBe('飛車先にゃ')
  })

  it('形が違う値は空', () => {
    expect(formatMoveTree(INITIAL_SFEN, 'black', null)).toEqual([])
  })
})

describe('describeHint', () => {
  it('最初の手の駒', () => {
    expect(describeHint(INITIAL_SFEN, [['7g7f']])).toBe('7七の歩')
  })

  it('駒打ちは持ち駒', () => {
    expect(describeHint('4k4/9/9/9/9/9/9/9/4K4 b G 1', [['G*5b']])).toBe('持ち駒の金')
  })

  it('手順がなければ null', () => {
    expect(describeHint(INITIAL_SFEN, [])).toBeNull()
  })
})

describe('盤の図', () => {
  const diagram = {
    sfen: INITIAL_SFEN,
    range: { fileMin: 6, fileMax: 9, rankMin: 6, rankMax: 9 },
    highlights: [{ square: '7g', tone: 'strong' as const }],
    arrows: [{ from: '7g', to: '7f' }],
  }

  it('重ね描きの形にする', () => {
    expect(diagramToOverlay(diagram)).toEqual({
      range: diagram.range,
      highlights: [{ pos: { row: 6, col: 2 }, tone: 'strong' }],
      arrows: [{ from: { row: 6, col: 2 }, to: { row: 5, col: 2 } }],
    })
  })

  it('範囲の表記。盤全体なら null', () => {
    expect(describeDiagramRange(diagram)).toBe('9〜6筋・六〜九段')
    expect(describeDiagramRange({ sfen: INITIAL_SFEN })).toBeNull()
    expect(
      describeDiagramRange({
        sfen: INITIAL_SFEN,
        range: { fileMin: 1, fileMax: 9, rankMin: 1, rankMax: 9 },
      }),
    ).toBeNull()
  })

  it('マスの表記', () => {
    expect(formatSquares(['7g', '2b'])).toBe('7七・2二')
  })
})

describe('summarizeLesson', () => {
  it('種類ごとの数とハート', () => {
    const s = summarizeLesson([{ type: 'slide' }, { type: 'slide' }, { type: 'quiz' }])
    expect(s).toMatchObject({ total: 3, usesHearts: false, countsText: '説明 2・クイズ 1' })
  })

  it('指す問題があればハートを使う（type なしは指す問題）', () => {
    const s = summarizeLesson([{ type: 'slide' }, {}])
    expect(s).toMatchObject({ usesHearts: true, countsText: '説明 1・指す問題 1' })
  })

  it('おさらいのレッスンは、指す問題があってもハートを使わない', () => {
    expect(summarizeLesson([{ type: 'move' }], 'review').usesHearts).toBe(false)
    expect(summarizeLesson([{ type: 'move' }], 'normal').usesHearts).toBe(true)
  })

  it('決めたハートの数があればそれを使う', () => {
    expect(summarizeLesson([{ type: 'move' }], 'normal', 2)).toMatchObject({
      heartCost: 2,
      usesHearts: true,
    })
    expect(summarizeLesson([{ type: 'move' }], 'normal', 0)).toMatchObject({
      heartCost: 0,
      usesHearts: false,
    })
    expect(summarizeLesson([{ type: 'move' }], 'normal', null).heartCost).toBe(1)
  })
})

describe('heartCostLabel', () => {
  it('決めた数はそのまま、決めていなければ自動の数', () => {
    expect(heartCostLabel([{ type: 'move' }], 'normal', 2)).toBe('ハート 2')
    expect(heartCostLabel([{ type: 'move' }], 'normal', 0)).toBe('ハート 0')
    expect(heartCostLabel([{ type: 'move' }], 'normal', null)).toBe('ハート 1（自動）')
    expect(heartCostLabel([{ type: 'slide' }], 'normal', null)).toBe('ハート 0（自動）')
    expect(heartCostLabel([{ type: 'move' }], 'review', undefined)).toBe('ハート 0（自動）')
  })
})

describe('buildBoardGrid', () => {
  it('盤全体を先手から見る: 左上が9一、右下が1九', () => {
    const g = buildBoardGrid(undefined)
    expect(g.files).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1])
    expect(g.ranks).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(g.cells).toHaveLength(81)
    expect(g.cells[0]).toEqual({ displayRow: 0, displayCol: 0, pos: { row: 0, col: 0 } })
    expect(g.cells[80]).toEqual({ displayRow: 8, displayCol: 8, pos: { row: 8, col: 8 } })
  })

  it('範囲だけを切り出す', () => {
    const g = buildBoardGrid({ fileMin: 6, fileMax: 9, rankMin: 7, rankMax: 9 })
    expect(g.files).toEqual([9, 8, 7, 6])
    expect(g.ranks).toEqual([7, 8, 9])
    expect(g.cells).toHaveLength(12)
    // 左上は9七
    expect(g.cells[0].pos).toEqual({ row: 6, col: 0 })
    // 右下は6九
    expect(g.cells[11]).toEqual({ displayRow: 2, displayCol: 3, pos: { row: 8, col: 3 } })
  })

  it('後手から見ると左上が1九', () => {
    const g = buildBoardGrid(undefined, 'gote')
    expect(g.files[0]).toBe(1)
    expect(g.ranks[0]).toBe(9)
    expect(g.cells[0].pos).toEqual({ row: 8, col: 8 })
  })

  it('段の漢数字', () => {
    expect(rankToKanji(1)).toBe('一')
    expect(rankToKanji(9)).toBe('九')
  })
})
