/**
 * 飛び級テストのスキーマのテスト
 */

import { describe, expect, it } from 'vitest'

import {
  answerSkipTestSchema,
  listSkipTestAttemptsQuerySchema,
  skipTestExportSchema,
} from './skip-test.schema.js'

const exportData = {
  meta: { version: '1.0', exportedAt: '2026-01-01T00:00:00.000Z', type: 'skipTest', count: 1 },
  items: [
    {
      courseTitle: '王手と詰み',
      problems: [
        {
          order: 1,
          sfen: '4k4/9/4P4/9/9/9/9/9/9 b G 1',
          playerTurn: 'black',
          moveTree: [['G*5b']],
          instruction: '詰ますにゃ',
          patternId: 'mate-atama-kin-drop',
          difficulty: 1,
        },
      ],
    },
  ],
}

describe('answerSkipTestSchema', () => {
  it('SFEN の手を1つ以上', () => {
    expect(answerSkipTestSchema.safeParse({ problemIndex: 0, moves: ['7g7f'] }).success).toBe(true)
    expect(answerSkipTestSchema.safeParse({ problemIndex: 0, moves: ['P*5e'] }).success).toBe(true)
    expect(answerSkipTestSchema.safeParse({ problemIndex: 0, moves: [] }).success).toBe(false)
    expect(answerSkipTestSchema.safeParse({ problemIndex: 0, moves: ['pass'] }).success).toBe(false)
    expect(answerSkipTestSchema.safeParse({ problemIndex: -1, moves: ['7g7f'] }).success).toBe(
      false,
    )
  })
})

describe('listSkipTestAttemptsQuerySchema', () => {
  it('既定は50件・0から。状態は3つのどれか', () => {
    expect(listSkipTestAttemptsQuerySchema.parse({})).toEqual({ limit: 50, offset: 0 })
    expect(listSkipTestAttemptsQuerySchema.safeParse({ status: 'passed' }).success).toBe(true)
    expect(listSkipTestAttemptsQuerySchema.safeParse({ status: 'x' }).success).toBe(false)
    expect(listSkipTestAttemptsQuerySchema.safeParse({ limit: '101' }).success).toBe(false)
  })
})

describe('skipTestExportSchema', () => {
  it('レッスン自動生成の出力の形を通す', () => {
    expect(skipTestExportSchema.safeParse(exportData).success).toBe(true)
  })

  it('種類が skipTest でないもの・手順が空・SFEN が読めないものは通さない', () => {
    const bad = (patch: (d: typeof exportData) => void) => {
      const d = structuredClone(exportData)
      patch(d)
      return skipTestExportSchema.safeParse(d).success
    }
    expect(bad((d) => Object.assign(d.meta, { type: 'lesson' }))).toBe(false)
    expect(bad((d) => Object.assign(d.items[0]?.problems[0] ?? {}, { moveTree: [] }))).toBe(false)
    expect(bad((d) => Object.assign(d.items[0]?.problems[0] ?? {}, { moveTree: [['x']] }))).toBe(
      false,
    )
    expect(bad((d) => Object.assign(d.items[0]?.problems[0] ?? {}, { sfen: 'nope' }))).toBe(false)
  })
})
