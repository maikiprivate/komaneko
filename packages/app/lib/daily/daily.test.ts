import { beforeEach, describe, expect, it } from 'vitest'

import type { DailyProblem } from '../api/daily'
import {
  clearDailyCache,
  getCachedDailyProblem,
  setCachedDailyProblem,
  setCachedDailyResult,
} from './dailyCache'
import { getDailyCardState, getJstDateString, isDailyProblemCurrent } from './dailyState'

function problem(overrides: Partial<DailyProblem> = {}): DailyProblem {
  return {
    id: 'daily-1',
    date: '2026-12-29',
    contentType: 'tsumeshogi',
    tsumeshogi: { id: 't-1', sfen: '4k4/9/4G4/9/9/9/9/9/9 b G 1', moveCount: 3, problemNumber: 1 },
    result: null,
    ...overrides,
  }
}

describe('getJstDateString', () => {
  it('日本時間の0時で日付が変わる（端末のタイムゾーンによらない）', () => {
    expect(getJstDateString(new Date('2026-12-29T14:59:59Z'))).toBe('2026-12-29')
    expect(getJstDateString(new Date('2026-12-29T15:00:00Z'))).toBe('2026-12-30')
  })
})

describe('isDailyProblemCurrent', () => {
  it('日付が今日（JST）のときだけ true', () => {
    expect(isDailyProblemCurrent(problem(), new Date('2026-12-29T14:59:59Z'))).toBe(true)
    expect(isDailyProblemCurrent(problem(), new Date('2026-12-29T15:00:00Z'))).toBe(false)
    expect(isDailyProblemCurrent(null)).toBe(false)
  })
})

describe('dailyCache', () => {
  beforeEach(() => clearDailyCache())

  it('日付が変わったら持っている問題を返さない', () => {
    setCachedDailyProblem(problem())
    expect(getCachedDailyProblem(new Date('2026-12-29T10:00:00Z'))).not.toBeNull()
    expect(getCachedDailyProblem(new Date('2026-12-29T15:00:00Z'))).toBeNull()
  })

  it('解いた結果を入れると、カードが「今日は解いた」になる', () => {
    setCachedDailyProblem(problem())
    setCachedDailyResult('daily-1', { isCorrect: true })
    const cached = getCachedDailyProblem(new Date('2026-12-29T10:00:00Z'))
    expect(cached?.result).toEqual({ isCorrect: true })
    expect(getDailyCardState(cached, { isLoading: false, hasError: false }).status).toBe('done')
  })

  it('ちがう問題の結果は入れない', () => {
    setCachedDailyProblem(problem())
    setCachedDailyResult('daily-other', { isCorrect: true })
    expect(getCachedDailyProblem(new Date('2026-12-29T10:00:00Z'))?.result).toBeNull()
  })
})

describe('getDailyCardState', () => {
  it('まだ解いていない: 連続記録をのばそうと誘い、手数とハートを使わないことを出す', () => {
    const state = getDailyCardState(problem(), { isLoading: false, hasError: false })
    expect(state).toEqual({
      status: 'ready',
      title: '今日の1問で連続記録をのばそう',
      sub: '3手詰め ・ ハートなし',
    })
  })

  it('正解した: 連続記録がのびた', () => {
    const state = getDailyCardState(problem({ result: { isCorrect: true } }), {
      isLoading: false,
      hasError: false,
    })
    expect(state).toEqual({
      status: 'done',
      isCorrect: true,
      title: '今日の1問 クリア',
      sub: '連続記録がのびたにゃ',
    })
  })

  it('間違えた: 今日の分はおしまい。ほかの学習でも連続記録はのばせると伝える', () => {
    const state = getDailyCardState(problem({ result: { isCorrect: false } }), {
      isLoading: false,
      hasError: false,
    })
    expect(state).toEqual({
      status: 'done',
      isCorrect: false,
      title: '今日の1問 おしまい',
      sub: '駒塾や詰将棋でも連続記録はのばせるにゃ',
    })
  })

  it('取れなかった・読み込み中', () => {
    expect(getDailyCardState(null, { isLoading: false, hasError: true }).status).toBe('error')
    expect(getDailyCardState(null, { isLoading: true, hasError: false }).status).toBe('loading')
  })
})
