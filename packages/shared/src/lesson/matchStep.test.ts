import { describe, expect, it } from 'vitest'

import {
  countLessonSteps,
  defaultLessonHeartCost,
  normalizeLessonStepType,
  validateLessonStepContent,
} from './lessonStep.js'
import {
  type MatchStepContent,
  describeMatchGoal,
  isUsiMove,
  matchSideFromPlayerTurn,
  matchSideToPlayerTurn,
  parseMatchContent,
  validateMatchContent,
} from './matchStep.js'

const base: MatchStepContent = {
  title: '頭金で詰ませよう',
  intro: '覚えた頭金で、駒猫の玉を詰ましてみるにゃ！',
  playerSide: 'sente',
  goal: { type: 'mate' },
  maxMoves: 10,
  cpuLevel: 'hajimete',
  cpuPieces: ['ou'],
  hint: { text: '玉の頭に金を打つにゃ', squares: ['5b'] },
  solution: ['G*5b'],
}

const errorsOf = (patch: Record<string, unknown>) => validateMatchContent({ ...base, ...patch })

describe('ステップの種類', () => {
  it('match は種類として読める', () => {
    expect(normalizeLessonStepType('match')).toBe('match')
  })

  it('対局だけのレッスンも、自動のハートは1（座学ではない）', () => {
    expect(defaultLessonHeartCost([{ type: 'slide' }, { type: 'match' }])).toBe(1)
    expect(defaultLessonHeartCost([{ type: 'slide' }, { type: 'match' }], 'review')).toBe(0)
  })

  it('数える', () => {
    expect(countLessonSteps([{ type: 'match' }, { type: 'move' }])).toEqual({
      move: 1,
      slide: 0,
      quiz: 0,
      match: 1,
    })
  })

  it('validateLessonStepContent は対局の検査を使う', () => {
    expect(validateLessonStepContent('match', base)).toEqual([])
    expect(validateLessonStepContent('match', null)).toEqual([
      '対局の中身はオブジェクトで指定してください',
    ])
  })
})

describe('validateMatchContent', () => {
  it('正しい中身', () => {
    expect(validateMatchContent(base)).toEqual([])
    expect(parseMatchContent(base)).toBe(base)
  })

  it('題・一言・ヒント・お手本は必須', () => {
    expect(errorsOf({ title: '' })).toContain('題を入力してください')
    expect(errorsOf({ intro: ' ' })).toContain('始める前の駒猫の一言を入力してください')
    expect(errorsOf({ hint: { text: '' } })).toContain('ヒントの文を入力してください')
    expect(errorsOf({ solution: [] }).length).toBe(1)
    expect(errorsOf({ solution: ['5b'] }).length).toBe(1)
    expect(parseMatchContent({ ...base, title: '' })).toBeNull()
  })

  it('手数の上限・強さ・側', () => {
    expect(errorsOf({ maxMoves: 0 }).length).toBe(1)
    expect(errorsOf({ maxMoves: 31 }).length).toBe(1)
    expect(errorsOf({ maxMoves: 2.5 }).length).toBe(1)
    expect(errorsOf({ cpuLevel: 'honki' }).length).toBe(1)
    expect(errorsOf({ playerSide: 'black' }).length).toBe(1)
  })

  it('手のしぼり', () => {
    expect(errorsOf({ cpuPieces: [] }).length).toBe(1)
    expect(errorsOf({ cpuPieces: ['ou', 'ou'] }).length).toBe(1)
    expect(errorsOf({ cpuPieces: ['ryu'] }).length).toBe(1)
    expect(errorsOf({ cpuPieces: undefined })).toEqual([])
    expect(errorsOf({ cpuOpening: [['5a4a', '5a6a'], ['P*5e']] })).toEqual([])
    expect(errorsOf({ cpuOpening: [[]] }).length).toBe(1)
    expect(errorsOf({ cpuOpening: [['5a']] }).length).toBe(1)
  })

  it('目的ごとの項目', () => {
    expect(errorsOf({ goal: { type: 'win' } }).length).toBe(1)
    expect(errorsOf({ goal: { type: 'mate', count: 1 } }).length).toBe(1)
    expect(errorsOf({ goal: { type: 'capture' } })).toEqual([
      '駒を取る目的は、取る数か駒得のどちらかを書いてください',
    ])
    expect(errorsOf({ goal: { type: 'capture', count: 3, pieces: ['fu', 'kyo'] } })).toEqual([])
    expect(errorsOf({ goal: { type: 'capture', material: 3 } })).toEqual([])
    expect(errorsOf({ goal: { type: 'capture', material: 0 } }).length).toBe(1)
    expect(errorsOf({ goal: { type: 'survive' } })).toEqual([])
    expect(errorsOf({ goal: { type: 'survive', maxLoss: 2 } })).toEqual([])
    expect(errorsOf({ goal: { type: 'survive', maxLoss: -1 } }).length).toBe(1)
    expect(errorsOf({ goal: { type: 'reach', piece: 'gin', squares: ['2c', '3c'] } })).toEqual([])
    expect(errorsOf({ goal: { type: 'reach', piece: 'gin', squares: [] } }).length).toBe(1)
    expect(
      errorsOf({ goal: { type: 'reach', piece: 'fu', squares: ['5c'], promote: 1 } }).length,
    ).toBe(1)
    expect(
      errorsOf({
        goal: {
          type: 'shape',
          placements: [
            { piece: 'ou', square: '2h' },
            { piece: 'gin', square: '3h' },
          ],
        },
      }),
    ).toEqual([])
    expect(
      errorsOf({
        goal: {
          type: 'shape',
          placements: [
            { piece: 'ou', square: '2h' },
            { piece: 'gin', square: '2h' },
          ],
        },
      }),
    ).toEqual(['形のマスが重なっています'])
  })

  it('知らない項目は書けない', () => {
    expect(errorsOf({ color: 'red' })).toEqual(['対局の中身に書けない項目: color'])
  })
})

describe('小さな関数', () => {
  it('USI の手', () => {
    expect(isUsiMove('7g7f')).toBe(true)
    expect(isUsiMove('2b8h+')).toBe(true)
    expect(isUsiMove('P*5e')).toBe(true)
    expect(isUsiMove('K*5e')).toBe(false)
    expect(isUsiMove('7g7')).toBe(false)
  })

  it('側と playerTurn', () => {
    expect(matchSideFromPlayerTurn('white')).toBe('gote')
    expect(matchSideFromPlayerTurn('black')).toBe('sente')
    expect(matchSideFromPlayerTurn(undefined)).toBe('sente')
    expect(matchSideToPlayerTurn('gote')).toBe('white')
  })

  it('目的の一文', () => {
    expect(describeMatchGoal({ type: 'mate' }, 10)).toBe('10手以内に駒猫の玉を詰ます')
    expect(describeMatchGoal({ type: 'capture', count: 3 }, 8)).toBe('8手以内に駒を3つ取る')
    expect(describeMatchGoal({ type: 'capture', count: 1, pieces: ['hi', 'kaku'] }, 8)).toBe(
      '8手以内に飛車か角を1つ取る',
    )
    expect(describeMatchGoal({ type: 'capture', material: 3 }, 8)).toBe(
      '8手以内に駒得を歩3枚分以上に',
    )
    expect(describeMatchGoal({ type: 'survive', maxLoss: 2 }, 10)).toBe(
      '10手のあいだ、詰まされず駒損しない',
    )
    expect(
      describeMatchGoal({ type: 'reach', piece: 'fu', squares: ['5c'], promote: true }, 6),
    ).toBe('6手以内に歩を成らせる')
  })
})
