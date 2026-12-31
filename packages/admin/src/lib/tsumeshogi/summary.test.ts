import { describe, expect, it } from 'vitest'

import { moveCountTabs, moveItem, summarizeVerify } from './summary'
import type { VerifyResult } from './verify'

const result = (issues: VerifyResult['issues']): VerifyResult => ({
  ok: !issues.some((i) => i.level === 'error'),
  issues,
  mateLength: 3,
  bookLine: [],
  solutionLine: [],
  nodes: 0,
})

describe('summarizeVerify', () => {
  it('エラーがいちばん強い', () => {
    const s = summarizeVerify(
      result([
        { level: 'warning', message: '余詰' },
        { level: 'error', message: '詰みません' },
      ]),
    )
    expect(s).toEqual({ grade: 'error', label: 'エラー', detail: '詰みません' })
  })
  it('警告は種類ごとに数を出す。info だけなら OK', () => {
    expect(
      summarizeVerify(
        result([
          { level: 'warning', kind: 'alternative', message: 'a' },
          { level: 'warning', kind: 'alternative', message: 'b' },
        ]),
      ).label,
    ).toBe('余詰 2')
    expect(
      summarizeVerify(
        result([
          { level: 'warning', kind: 'futile', message: 'a' },
          { level: 'warning', kind: 'alternative', message: 'b' },
          { level: 'warning', message: 'c' },
        ]),
      ).label,
    ).toBe('余詰 1・無駄合? 1・注意 1')
    expect(summarizeVerify(result([{ level: 'info', message: 'x' }])).grade).toBe('ok')
  })
})

describe('moveCountTabs', () => {
  it('1・3・5・7 と、ほかにある手数', () => {
    expect(moveCountTabs([3, 9, 3])).toEqual([1, 3, 5, 7, 9])
  })
})

describe('moveItem', () => {
  it('となりと入れ替える。はみ出すなら null', () => {
    expect(moveItem(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moveItem(['a', 'b', 'c'], 2, 1)).toBeNull()
    expect(moveItem(['a', 'b', 'c'], 0, -1)).toBeNull()
  })
})
