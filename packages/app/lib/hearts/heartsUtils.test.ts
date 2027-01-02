import { describe, expect, it } from 'vitest'

import {
  calculateHearts,
  clockOffsetFrom,
  formatCountdown,
  formatDurationSeconds,
  formatRecoveryTime,
  heartsAvailableAt,
  remainingSeconds,
  sameHearts,
} from './heartsUtils'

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

describe('calculateHearts の時刻', () => {
  it('次の回復と満タンの時刻を返す', () => {
    const h = calculateHearts({ count: 7, maxCount: 10, recoveryStartedAt: at(-2.5 * HOUR) }, now)
    // 9 つ。次の1つは 30 分後、満タン（10）も 30 分後
    expect(h.nextRecoveryAt).toBe(now.getTime() + 0.5 * HOUR)
    expect(h.fullAt).toBe(now.getTime() + 0.5 * HOUR)

    const low = calculateHearts(
      { count: 0, maxCount: 10, recoveryStartedAt: at(-20 * 60 * 1000) },
      now,
    )
    expect(low.current).toBe(0)
    expect(low.nextRecoveryAt).toBe(now.getTime() + 40 * 60 * 1000)
    expect(low.fullAt).toBe(now.getTime() + 10 * HOUR - 20 * 60 * 1000)
  })

  it('満タンなら時刻は null', () => {
    const h = calculateHearts({ count: 10, maxCount: 10, recoveryStartedAt: at(-HOUR) }, now)
    expect(h).toMatchObject({ isFull: true, nextRecoveryAt: null, fullAt: null })
  })

  it('端末の時計が進んでいても、サーバーの時刻で数える（時刻は端末の時計で返す）', () => {
    // サーバーの今 = now。端末は 2 時間進んでいる
    const deviceNow = new Date(now.getTime() + 2 * HOUR)
    const offset = clockOffsetFrom(now.toISOString(), deviceNow.getTime())
    expect(offset).toBe(-2 * HOUR)

    const data = { count: 5, maxCount: 10, recoveryStartedAt: at(-10 * 60 * 1000) }
    const h = calculateHearts(data, deviceNow, offset ?? 0)
    // ずれを直さないと 7 つ・次まで 10 分に見える
    expect(h).toMatchObject({ current: 5, nextRecoveryMinutes: 50 })
    expect(h.nextRecoveryAt).toBe(deviceNow.getTime() + 50 * 60 * 1000)

    // 50 分たつと端末の時計のまま 1 つ増える
    const later = calculateHearts(data, new Date(deviceNow.getTime() + 50 * 60 * 1000), offset ?? 0)
    expect(later.current).toBe(6)
  })

  it('serverTime がない・読めないときはずれを直さない', () => {
    expect(clockOffsetFrom(undefined, now.getTime())).toBeNull()
    expect(clockOffsetFrom('abc', now.getTime())).toBeNull()
  })

  it('同じ表示なら sameHearts は true', () => {
    const data = { count: 5, maxCount: 10, recoveryStartedAt: at(-10 * 60 * 1000) }
    const a = calculateHearts(data, now)
    const b = calculateHearts(data, new Date(now.getTime() + 1000))
    expect(sameHearts(a, b)).toBe(true)
    const c = calculateHearts(data, new Date(now.getTime() + 60 * 1000))
    expect(sameHearts(a, c)).toBe(false)
  })
})

describe('heartsAvailableAt', () => {
  const data = { count: 1, maxCount: 10, recoveryStartedAt: at(-15 * 60 * 1000) }

  it('いる数になる時刻', () => {
    const h = calculateHearts(data, now)
    expect(heartsAvailableAt(h, 1)).toBeNull()
    expect(heartsAvailableAt(h, 2)).toBe(now.getTime() + 45 * 60 * 1000)
    expect(heartsAvailableAt(h, 5)).toBe(now.getTime() + 45 * 60 * 1000 + 3 * HOUR)
  })

  it('最大より多くはなれない', () => {
    expect(heartsAvailableAt(calculateHearts(data, now), 11)).toBeNull()
  })
})

describe('数え下げの文字', () => {
  it('formatCountdown', () => {
    expect(formatCountdown(0)).toBe('00:00')
    expect(formatCountdown(754)).toBe('12:34')
    expect(formatCountdown(3600)).toBe('1:00:00')
    expect(formatCountdown(3723)).toBe('1:02:03')
  })

  it('remainingSeconds は切り上げ・0 より小さくしない', () => {
    expect(remainingSeconds(1500, 0)).toBe(2)
    expect(remainingSeconds(0, 1000)).toBe(0)
  })

  it('formatDurationSeconds は分を切り上げ', () => {
    expect(formatDurationSeconds(6000)).toBe('1時間40分')
    expect(formatDurationSeconds(61)).toBe('2分')
    expect(formatDurationSeconds(1)).toBe('1分')
  })
})

describe('formatRecoveryTime', () => {
  it('分と時間', () => {
    expect(formatRecoveryTime(5)).toBe('5分')
    expect(formatRecoveryTime(60)).toBe('1時間')
    expect(formatRecoveryTime(61)).toBe('1時間1分')
  })
})
