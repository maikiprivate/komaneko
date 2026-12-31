/**
 * ダッシュボード 管理サービスのテスト
 */

import { describe, expect, it, vi } from 'vitest'

import type { DashboardRepository } from './dashboard.repository.js'
import { DashboardService, jstDayStart } from './dashboard.service.js'

function makeRepository(overrides: Partial<DashboardRepository> = {}): DashboardRepository {
  return {
    countUsers: vi.fn().mockResolvedValue(0),
    countActiveUsers: vi.fn().mockResolvedValue(0),
    countDailyRecords: vi.fn().mockResolvedValue({ total: 0, correct: 0 }),
    countLessonCompletions: vi.fn().mockResolvedValue({ completions: 0, users: 0 }),
    countFeedbacks: vi.fn().mockResolvedValue(0),
    countTsumeshogi: vi.fn().mockResolvedValue({ total: 0, published: 0 }),
    countLessonContent: vi.fn().mockResolvedValue({ courses: 0, publishedCourses: 0, lessons: 0 }),
    ...overrides,
  }
}

describe('jstDayStart', () => {
  it('日本時間の0時（UTC では前の日の15時）', () => {
    // 2026-12-31 08:00 JST
    const now = new Date('2026-12-30T23:00:00Z')
    expect(jstDayStart(now).toISOString()).toBe('2026-12-30T15:00:00.000Z')
    expect(jstDayStart(now, 6).toISOString()).toBe('2026-12-24T15:00:00.000Z')
  })

  it('UTC ではまだ前の日でも、日本時間で日付が変わっていれば今日', () => {
    // 2027-01-01 00:30 JST = 2026-12-31 15:30 UTC
    const now = new Date('2026-12-31T15:30:00Z')
    expect(jstDayStart(now).toISOString()).toBe('2026-12-31T15:00:00.000Z')
  })
})

describe('DashboardService.getStats', () => {
  it('今日・この7日を日本時間で区切って数える', async () => {
    // 2026-12-31 12:00 JST
    const now = new Date('2026-12-31T03:00:00Z')
    const todayStart = new Date('2026-12-30T15:00:00Z')
    const weekStart = new Date('2026-12-24T15:00:00Z')
    const countUsers = vi.fn(async (since?: Date) => {
      if (!since) return 120
      return since.getTime() === todayStart.getTime() ? 3 : 15
    })
    const countActiveUsers = vi.fn(async (since: Date) =>
      since.getTime() === todayStart.getTime() ? 40 : 80,
    )
    const countFeedbacks = vi.fn(async (since: Date) =>
      since.getTime() === todayStart.getTime() ? 1 : 6,
    )
    const repo = makeRepository({
      countUsers,
      countActiveUsers,
      countFeedbacks,
      countDailyRecords: vi.fn().mockResolvedValue({ total: 20, correct: 15 }),
      countLessonCompletions: vi.fn().mockResolvedValue({ completions: 33, users: 12 }),
      countTsumeshogi: vi.fn().mockResolvedValue({ total: 313, published: 300 }),
      countLessonContent: vi
        .fn()
        .mockResolvedValue({ courses: 4, publishedCourses: 3, lessons: 40 }),
    })

    const stats = await new DashboardService(repo, () => now).getStats()

    expect(countUsers).toHaveBeenCalledWith(todayStart)
    expect(countUsers).toHaveBeenCalledWith(weekStart)
    expect(repo.countDailyRecords).toHaveBeenCalledWith('2026-12-31')
    expect(repo.countLessonCompletions).toHaveBeenCalledWith('2026-12-31')
    expect(stats).toEqual({
      today: '2026-12-31',
      users: { total: 120, today: 3, last7Days: 15 },
      activeUsers: { today: 40, last7Days: 80 },
      daily: { attempts: 20, correct: 15, correctRate: 0.75 },
      lessons: { completionsToday: 33, usersToday: 12 },
      feedback: { today: 1, last7Days: 6 },
      content: {
        tsumeshogi: { total: 313, published: 300 },
        courses: 4,
        publishedCourses: 3,
        lessons: 40,
      },
    })
  })

  it('今日の1問にまだだれも挑戦していなければ正解率は null', async () => {
    const stats = await new DashboardService(makeRepository()).getStats()
    expect(stats.daily).toEqual({ attempts: 0, correct: 0, correctRate: null })
  })
})
