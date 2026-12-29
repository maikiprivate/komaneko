import { describe, expect, it } from 'vitest'

import { dailyScore, selectDailyId, shiftDate } from './daily.selector.js'

const ids = Array.from({ length: 100 }, (_, i) => `tsume-${String(i).padStart(3, '0')}`)

describe('selectDailyId', () => {
  it('同じ日付・同じ候補なら何度計算しても同じ問題になる', () => {
    const first = selectDailyId('2026-12-29', ids)
    for (let i = 0; i < 5; i++) {
      expect(selectDailyId('2026-12-29', ids)).toBe(first)
    }
  })

  it('候補の並び順によらない', () => {
    const reversed = [...ids].reverse()
    expect(selectDailyId('2026-12-29', reversed)).toBe(selectDailyId('2026-12-29', ids))
  })

  it('日付が変わると、だいたい別の問題になる', () => {
    const picks = new Set<string | null>()
    let date = '2027-01-01'
    for (let i = 0; i < 30; i++) {
      picks.add(selectDailyId(date, ids))
      date = shiftDate(date, 1)
    }
    // 100問から30日選んで、ほとんど重ならない（偏りがない）
    expect(picks.size).toBeGreaterThanOrEqual(20)
  })

  it('候補を足しても、足した問題が選ばれない限り結果は変わらない', () => {
    let changed = 0
    let date = '2027-01-01'
    for (let i = 0; i < 50; i++) {
      const before = selectDailyId(date, ids)
      const after = selectDailyId(date, [...ids, 'new-1', 'new-2'])
      if (after !== before) {
        changed++
        expect(['new-1', 'new-2']).toContain(after)
      }
      date = shiftDate(date, 1)
    }
    // 2問足しても、変わる日はわずか
    expect(changed).toBeLessThan(10)
  })

  it('候補を減らしても、選ばれていた問題が残っていれば結果は変わらない', () => {
    const picked = selectDailyId('2026-12-29', ids)
    const removed = ids.filter((id) => id !== picked).slice(10)
    expect(selectDailyId('2026-12-29', [...removed, picked as string])).toBe(picked)
  })

  it('近い日に出た問題は選ばない', () => {
    const picked = selectDailyId('2026-12-29', ids) as string
    const next = selectDailyId('2026-12-29', ids, [picked])
    expect(next).not.toBe(picked)
    expect(next).not.toBeNull()
  })

  it('全部が最近出ていたら、前の日の問題だけ外して選ぶ', () => {
    const small = ['a', 'b', 'c']
    const picked = selectDailyId('2026-12-29', small, ['c', 'b', 'a'])
    expect(picked).not.toBe('c')
    expect(small).toContain(picked)
  })

  it('候補が1問だけなら、最近出ていてもそれを出す', () => {
    expect(selectDailyId('2026-12-29', ['only'], ['only'])).toBe('only')
  })

  it('候補がなければ null', () => {
    expect(selectDailyId('2026-12-29', [])).toBeNull()
  })
})

describe('dailyScore', () => {
  it('同じ入力なら同じ値、日付が違えば違う値', () => {
    expect(dailyScore('2026-12-29', 'x')).toBe(dailyScore('2026-12-29', 'x'))
    expect(dailyScore('2026-12-29', 'x')).not.toBe(dailyScore('2026-12-30', 'x'))
  })
})

describe('shiftDate', () => {
  it('月・年の境目をまたげる', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDate('2027-03-01', -1)).toBe('2027-02-28')
    expect(shiftDate('2026-12-29', -60)).toBe('2026-10-30')
  })
})
