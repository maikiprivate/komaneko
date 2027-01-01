/**
 * ダッシュボード 管理サービス（ホームの数字）
 *
 * 「今日」「この7日」は日本時間の日付で区切る（この7日 = 今日と、その前の6日）。
 * 増減を出すため、きのう・その前の7日の数と、日ごとの推移（30日）も返す。
 */

import { JST_OFFSET_HOURS, getDateString } from '@komaneko/shared/utils/date'

import type { DashboardRepository } from './dashboard.repository.js'

const DAY_MS = 24 * 60 * 60 * 1000

/** 推移を返す日数（今日を含む） */
export const TREND_DAYS = 30

/** 1日分の推移 */
export interface TrendDay {
  /** JST の YYYY-MM-DD */
  date: string
  activeUsers: number
  signups: number
  lessonCompletions: number
  dailyAttempts: number
  dailyCorrect: number
}

export interface DashboardStats {
  /** 今日（JST の YYYY-MM-DD） */
  today: string
  /**
   * ユーザー（管理者を除く）。total・today などはゲストも含めた数。
   * registered・guests は今の内訳（ゲストがあとで登録すると registered に移る）
   */
  users: {
    total: number
    today: number
    yesterday: number
    last7Days: number
    prev7Days: number
    registered: number
    guests: number
    /** 今日始めた人のうち、いまゲストの人 */
    guestsToday: number
  }
  activeUsers: { today: number; yesterday: number; last7Days: number; prev7Days: number }
  daily: {
    attempts: number
    correct: number
    correctRate: number | null
    yesterdayAttempts: number
    yesterdayCorrectRate: number | null
  }
  lessons: { completionsToday: number; completionsYesterday: number; usersToday: number }
  feedback: { today: number; last7Days: number }
  content: {
    tsumeshogi: { total: number; published: number }
    courses: number
    publishedCourses: number
    lessons: number
  }
  /** 日ごとの推移（古い順、TREND_DAYS 日。最後が今日） */
  trend: TrendDay[]
}

/** JST の日付文字列を daysAgo 日前にずらす */
export function jstDate(now: Date, daysAgo = 0): string {
  return getDateString(new Date(now.getTime() - daysAgo * DAY_MS), JST_OFFSET_HOURS)
}

/**
 * JST の日付の0時（の UTC の時刻）
 * @param daysAgo 何日前か（0 = 今日）
 */
export function jstDayStart(now: Date, daysAgo = 0): Date {
  return new Date(`${jstDate(now, daysAgo)}T00:00:00+09:00`)
}

function rate(correct: number, total: number): number | null {
  return total === 0 ? null : correct / total
}

export class DashboardService {
  constructor(
    private repository: DashboardRepository,
    private now: () => Date = () => new Date(),
  ) {}

  async getStats(): Promise<DashboardStats> {
    const now = this.now()
    const today = jstDate(now)
    const trendFrom = jstDate(now, TREND_DAYS - 1)

    const [
      usersTotal,
      guestsTotal,
      signupTimes,
      activeWeek,
      activePrevWeek,
      activeByDate,
      lessonsByDate,
      lessonUsersToday,
      dailyByDate,
      feedbackToday,
      feedbackWeek,
      tsumeshogi,
      lessonContent,
    ] = await Promise.all([
      this.repository.countUsers(),
      this.repository.countUsers(undefined, true),
      this.repository.findSignupTimes(jstDayStart(now, TREND_DAYS - 1)),
      this.repository.countActiveUsers(jstDate(now, 6), today),
      this.repository.countActiveUsers(jstDate(now, 13), jstDate(now, 7)),
      this.repository.countActiveUsersByDate(trendFrom),
      this.repository.countLessonCompletionsByDate(trendFrom),
      this.repository.countLessonUsers(today),
      this.repository.countDailyRecordsByDate(trendFrom),
      this.repository.countFeedbacks(jstDayStart(now)),
      this.repository.countFeedbacks(jstDayStart(now, 6)),
      this.repository.countTsumeshogi(),
      this.repository.countLessonContent(),
    ])

    const signupsByDate = new Map<string, number>()
    let guestsToday = 0
    for (const t of signupTimes) {
      const d = getDateString(t.createdAt, JST_OFFSET_HOURS)
      signupsByDate.set(d, (signupsByDate.get(d) ?? 0) + 1)
      if (d === today && t.isGuest) guestsToday++
    }

    const trend: TrendDay[] = []
    for (let i = TREND_DAYS - 1; i >= 0; i--) {
      const date = jstDate(now, i)
      const daily = dailyByDate.get(date)
      trend.push({
        date,
        activeUsers: activeByDate.get(date) ?? 0,
        signups: signupsByDate.get(date) ?? 0,
        lessonCompletions: lessonsByDate.get(date) ?? 0,
        dailyAttempts: daily?.total ?? 0,
        dailyCorrect: daily?.correct ?? 0,
      })
    }
    const day = (daysAgo: number) => trend[trend.length - 1 - daysAgo] as TrendDay
    const sumSignups = (fromAgo: number, toAgo: number) => {
      let total = 0
      for (let i = fromAgo; i <= toAgo; i++) total += day(i).signups
      return total
    }

    return {
      today,
      users: {
        total: usersTotal,
        today: day(0).signups,
        yesterday: day(1).signups,
        last7Days: sumSignups(0, 6),
        prev7Days: sumSignups(7, 13),
        registered: usersTotal - guestsTotal,
        guests: guestsTotal,
        guestsToday,
      },
      activeUsers: {
        today: day(0).activeUsers,
        yesterday: day(1).activeUsers,
        last7Days: activeWeek,
        prev7Days: activePrevWeek,
      },
      daily: {
        attempts: day(0).dailyAttempts,
        correct: day(0).dailyCorrect,
        correctRate: rate(day(0).dailyCorrect, day(0).dailyAttempts),
        yesterdayAttempts: day(1).dailyAttempts,
        yesterdayCorrectRate: rate(day(1).dailyCorrect, day(1).dailyAttempts),
      },
      lessons: {
        completionsToday: day(0).lessonCompletions,
        completionsYesterday: day(1).lessonCompletions,
        usersToday: lessonUsersToday,
      },
      feedback: { today: feedbackToday, last7Days: feedbackWeek },
      content: {
        tsumeshogi,
        courses: lessonContent.courses,
        publishedCourses: lessonContent.publishedCourses,
        lessons: lessonContent.lessons,
      },
      trend,
    }
  }
}
