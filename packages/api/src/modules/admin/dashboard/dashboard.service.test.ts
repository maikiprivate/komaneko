/**
 * ダッシュボード 管理サービスのテスト
 */

import { describe, expect, it, vi } from 'vitest'

import type { DashboardRepository } from './dashboard.repository.js'
import { DashboardService, TREND_DAYS, jstDate, jstDayStart } from './dashboard.service.js'

function makeRepository(overrides: Partial<DashboardRepository> = {}): DashboardRepository {
  return {
    countUsers: vi.fn().mockResolvedValue(0),
    findSignupTimes: vi.fn().mockResolvedValue([]),
    countActiveUsers: vi.fn().mockResolvedValue(0),
    countActiveUsersByDate: vi.fn().mockResolvedValue(new Map()),
    countLessonCompletionsByDate: vi.fn().mockResolvedValue(new Map()),
    countLessonUsers: vi.fn().mockResolvedValue(0),
    countDailyRecordsByDate: vi.fn().mockResolvedValue(new Map()),
    countFeedbacks: vi.fn().mockResolvedValue(0),
    countTsumeshogi: vi.fn().mockResolvedValue({ total: 0, published: 0 }),
    countLessonContent: vi.fn().mockResolvedValue({ courses: 0, publishedCourses: 0, lessons: 0 }),
    ...overrides,
  }
}

describe('jstDayStart / jstDate', () => {
  it('日本時間の0時（UTC では前の日の15時）', () => {
    // 2026-12-31 08:00 JST
    const now = new Date('2026-12-30T23:00:00Z')
    expect(jstDayStart(now).toISOString()).toBe('2026-12-30T15:00:00.000Z')
    expect(jstDayStart(now, 6).toISOString()).toBe('2026-12-24T15:00:00.000Z')
    expect(jstDate(now)).toBe('2026-12-31')
    expect(jstDate(now, 1)).toBe('2026-12-30')
  })

  it('UTC ではまだ前の日でも、日本時間で日付が変わっていれば今日', () => {
    // 2027-01-01 00:30 JST = 2026-12-31 15:30 UTC
    const now = new Date('2026-12-31T15:30:00Z')
    expect(jstDayStart(now).toISOString()).toBe('2026-12-31T15:00:00.000Z')
    expect(jstDate(now)).toBe('2027-01-01')
  })
})

describe('DashboardService.getStats', () => {
  // 2026-12-31 12:00 JST
  const now = new Date('2026-12-31T03:00:00Z')

  it('今日・きのう・この7日・その前の7日を日本時間で区切って数える', async () => {
    const countActiveUsers = vi.fn(async (from: string) => (from === '2026-12-25' ? 80 : 60))
    const countFeedbacks = vi.fn(async (since: Date) =>
      since.getTime() === new Date('2026-12-30T15:00:00Z').getTime() ? 1 : 6,
    )
    const repo = makeRepository({
      // 全部で120人、そのうちゲストが45人
      countUsers: vi.fn(async (_since?: Date, guest?: boolean) => (guest ? 45 : 120)),
      findSignupTimes: vi.fn().mockResolvedValue([
        { createdAt: new Date('2026-12-31T01:00:00Z'), isGuest: true }, // 12/31 JST
        { createdAt: new Date('2026-12-30T16:00:00Z'), isGuest: false }, // 12/31 01:00 JST
        { createdAt: new Date('2026-12-30T14:00:00Z'), isGuest: true }, // 12/30 23:00 JST
        { createdAt: new Date('2026-12-20T03:00:00Z'), isGuest: false }, // 12/20 JST（その前の7日）
      ]),
      countActiveUsers,
      countActiveUsersByDate: vi.fn().mockResolvedValue(
        new Map([
          ['2026-12-31', 40],
          ['2026-12-30', 35],
          ['2026-12-02', 3],
        ]),
      ),
      countLessonCompletionsByDate: vi.fn().mockResolvedValue(
        new Map([
          ['2026-12-31', 33],
          ['2026-12-30', 20],
        ]),
      ),
      countLessonUsers: vi.fn().mockResolvedValue(12),
      countDailyRecordsByDate: vi.fn().mockResolvedValue(
        new Map([
          ['2026-12-31', { total: 20, correct: 15 }],
          ['2026-12-30', { total: 10, correct: 4 }],
        ]),
      ),
      countFeedbacks,
      countTsumeshogi: vi.fn().mockResolvedValue({ total: 313, published: 300 }),
      countLessonContent: vi
        .fn()
        .mockResolvedValue({ courses: 4, publishedCourses: 3, lessons: 40 }),
    })

    const stats = await new DashboardService(repo, () => now).getStats()

    expect(countActiveUsers).toHaveBeenCalledWith('2026-12-25', '2026-12-31')
    expect(countActiveUsers).toHaveBeenCalledWith('2026-12-18', '2026-12-24')
    expect(repo.countActiveUsersByDate).toHaveBeenCalledWith('2026-12-02')
    expect(repo.findSignupTimes).toHaveBeenCalledWith(new Date('2026-12-01T15:00:00Z'))
    expect(repo.countLessonUsers).toHaveBeenCalledWith('2026-12-31')

    expect(stats.today).toBe('2026-12-31')
    expect(repo.countUsers).toHaveBeenCalledWith(undefined, true)
    expect(stats.users).toEqual({
      total: 120,
      today: 2,
      yesterday: 1,
      last7Days: 3,
      prev7Days: 1,
      registered: 75,
      guests: 45,
      guestsToday: 1,
    })
    expect(stats.activeUsers).toEqual({ today: 40, yesterday: 35, last7Days: 80, prev7Days: 60 })
    expect(stats.daily).toEqual({
      attempts: 20,
      correct: 15,
      correctRate: 0.75,
      yesterdayAttempts: 10,
      yesterdayCorrectRate: 0.4,
    })
    expect(stats.lessons).toEqual({
      completionsToday: 33,
      completionsYesterday: 20,
      usersToday: 12,
    })
    expect(stats.feedback).toEqual({ today: 1, last7Days: 6 })
    expect(stats.content).toEqual({
      tsumeshogi: { total: 313, published: 300 },
      courses: 4,
      publishedCourses: 3,
      lessons: 40,
    })
  })

  it('推移は30日分、古い順で、記録のない日は0', async () => {
    const repo = makeRepository({
      countActiveUsersByDate: vi.fn().mockResolvedValue(new Map([['2026-12-02', 3]])),
    })
    const { trend } = await new DashboardService(repo, () => now).getStats()
    expect(trend).toHaveLength(TREND_DAYS)
    expect(trend[0]).toEqual({
      date: '2026-12-02',
      activeUsers: 3,
      signups: 0,
      lessonCompletions: 0,
      dailyAttempts: 0,
      dailyCorrect: 0,
    })
    expect(trend.at(-1)?.date).toBe('2026-12-31')
  })

  it('今日の1問にまだだれも挑戦していなければ正解率は null', async () => {
    const stats = await new DashboardService(makeRepository(), () => now).getStats()
    expect(stats.daily.correctRate).toBeNull()
    expect(stats.daily.yesterdayCorrectRate).toBeNull()
  })
})
