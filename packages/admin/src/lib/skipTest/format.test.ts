import { describe, expect, it } from 'vitest'

import { buildSkipTestAttemptQuery } from '../../api/skipTest'
import { attemptStatusLabel, checkSkipTestFile, parseSkipTestFilter, scoreLabel } from './format'

describe('飛び級テストの結果一覧の表示', () => {
  it('状態: 合格・不合格・受験中。不合格で途中までなら「途中でやめた」', () => {
    const a = { answeredCount: 10, questionCount: 10 }
    expect(attemptStatusLabel({ ...a, status: 'passed' })).toBe('合格')
    expect(attemptStatusLabel({ ...a, status: 'failed' })).toBe('不合格')
    expect(attemptStatusLabel({ ...a, status: 'failed', answeredCount: 3 })).toBe(
      '不合格（途中でやめた）',
    )
    expect(attemptStatusLabel({ ...a, status: 'in_progress' })).toBe('受験中')
    expect(attemptStatusLabel({ ...a, status: 'x' })).toBe('x')
  })

  it('点数', () => {
    expect(scoreLabel({ correctCount: 9, questionCount: 10 })).toBe('9 / 10 問')
  })

  it('URL の絞り込み: 知らない状態は捨てる', () => {
    expect(parseSkipTestFilter(new URLSearchParams('courseId=c1&status=passed'))).toEqual({
      courseId: 'c1',
      status: 'passed',
    })
    expect(parseSkipTestFilter(new URLSearchParams('status=nope'))).toEqual({})
  })

  it('一覧のクエリ: 空の絞り込みは付けない', () => {
    expect(buildSkipTestAttemptQuery({}, { limit: 50, offset: 0 })).toBe('limit=50&offset=0')
    expect(buildSkipTestAttemptQuery({ status: 'failed' }, { limit: 50, offset: 50 })).toBe(
      'status=failed&limit=50&offset=50',
    )
  })

  it('取り込むファイル: skipTest の形でなければ理由を返す', () => {
    expect(checkSkipTestFile({ meta: { type: 'skipTest' }, items: [{}] })).toBeNull()
    expect(checkSkipTestFile({ meta: { type: 'lesson' }, items: [{}] })).toMatch(/skipTest/)
    expect(checkSkipTestFile({ meta: { type: 'skipTest' }, items: [] })).toMatch(/items/)
    expect(checkSkipTestFile(null)).toMatch(/JSON/)
  })
})
