import { describe, expect, it } from 'vitest'

import { calculateHearts, formatRecoveryTime } from './heartsUtils'

const HOUR = 60 * 60 * 1000
const now = new Date('2027-01-01T12:00:00Z')
const at = (msFromNow: number) => new Date(now.getTime() + msFromNow).toISOString()

describe('calculateHearts', () => {
  it('1時間ごとに1つ回復する', () => {
    const h = calculateHearts({ count: 7, maxCount: 10, recoveryStartedAt: at(-2.5 * HOUR) }, now)
    expect(h).toMatchObject({ current: 9, isFull: false, nextRecoveryMinutes: 30 })
  })

  it('最大より多くはならない', () => {
    const h = calculateHearts({ count: 9, maxCount: 10, recoveryStartedAt: at(-5 * HOUR) }, now)
    expect(h).toMatchObject({ current: 10, isFull: true, nextRecoveryMinutes: 0 })
  })

  it('端末の時計が遅れていて回復の始まりが未来でも、減らさない（ログイン直後に 9・1時間1分と出ていた）', () => {
    const full = calculateHearts({ count: 10, maxCount: 10, recoveryStartedAt: at(30 * 1000) }, now)
    expect(full).toMatchObject({ current: 10, isFull: true })

    const nine = calculateHearts({ count: 9, maxCount: 10, recoveryStartedAt: at(60 * 1000) }, now)
    expect(nine).toMatchObject({ current: 9, isFull: false, nextRecoveryMinutes: 60 })
  })
})

describe('formatRecoveryTime', () => {
  it('分と時間', () => {
    expect(formatRecoveryTime(5)).toBe('5分')
    expect(formatRecoveryTime(60)).toBe('1時間')
    expect(formatRecoveryTime(61)).toBe('1時間1分')
  })
})
