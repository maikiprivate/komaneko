import { describe, expect, it } from 'vitest'

import { HEARTS_RECOVERY_RULE, heartsTimeInfo, heartsWaitText } from './heartsTimeText'
import { calculateHearts } from './heartsUtils'

const MIN = 60 * 1000
const now = new Date('2027-01-01T12:00:00Z')
const at = (msFromNow: number) => new Date(now.getTime() + msFromNow).toISOString()

describe('heartsTimeInfo', () => {
  it('途中: 次の回復まで（秒まで）と満タンまで', () => {
    const h = calculateHearts(
      { count: 8, maxCount: 10, recoveryStartedAt: at(-(47 * MIN + 26_000)) },
      now,
    )
    expect(heartsTimeInfo(h, now.getTime())).toEqual({
      nextRecovery: '12:34',
      untilFull: '1時間13分',
    })
  })

  it('満タン', () => {
    const h = calculateHearts({ count: 10, maxCount: 10, recoveryStartedAt: at(0) }, now)
    expect(heartsTimeInfo(h, now.getTime())).toEqual({ nextRecovery: null, untilFull: null })
  })
})

describe('heartsWaitText', () => {
  it('0 のとき、次の1つまで', () => {
    const h = calculateHearts({ count: 0, maxCount: 10, recoveryStartedAt: at(-30 * MIN) }, now)
    expect(heartsWaitText(h, 1, now.getTime())).toBe('あと 30:00 で1つ回復するにゃ')
  })

  it('2つ以上いるとき', () => {
    const h = calculateHearts({ count: 0, maxCount: 10, recoveryStartedAt: at(-30 * MIN) }, now)
    expect(heartsWaitText(h, 3, now.getTime())).toBe('あと 2時間30分 で3つになるにゃ')
  })

  it('足りていれば null', () => {
    const h = calculateHearts({ count: 3, maxCount: 10, recoveryStartedAt: at(0) }, now)
    expect(heartsWaitText(h, 1, now.getTime())).toBeNull()
  })

  it('回復のしくみの文', () => {
    expect(HEARTS_RECOVERY_RULE).toBe('ハートは1時間で1つ回復するにゃ')
  })
})
