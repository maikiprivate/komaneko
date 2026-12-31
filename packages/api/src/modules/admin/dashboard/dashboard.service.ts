/**
 * ダッシュボード 管理サービス（ホームの数字）
 *
 * 「今日」「この7日」は日本時間の日付で区切る（この7日 = 今日と、その前の6日）。
 */

import { JST_OFFSET_HOURS, getDateString } from '@komaneko/shared/utils/date'

import type { DashboardRepository } from './dashboard.repository.js'

const DAY_MS = 24 * 60 * 60 * 1000

export interface DashboardStats {
  /** 今日（JST の YYYY-MM-DD） */
  today: string
  users: { total: number; today: number; last7Days: number }
  activeUsers: { today: number; last7Days: number }
  daily: { attempts: number; correct: number; correctRate: number | null }
  lessons: { completionsToday: number; usersToday: number }
  feedback: { today: number; last7Days: number }
  content: {
    tsumeshogi: { total: number; published: number }
    courses: number
    publishedCourses: number
    lessons: number
  }
}

/**
 * JST の日付の0時（の UTC の時刻）
 * @param daysAgo 何日前か（0 = 今日）
 */
export function jstDayStart(now: Date, daysAgo = 0): Date {
  const date = getDateString(new Date(now.getTime() - daysAgo * DAY_MS), JST_OFFSET_HOURS)
  return new Date(`${date}T00:00:00+09:00`)
}

export class DashboardService {
  constructor(
    private repository: DashboardRepository,
    private now: () => Date = () => new Date(),
  ) {}

  async getStats(): Promise<DashboardStats> {
    const now = this.now()
    const today = getDateString(now, JST_OFFSET_HOURS)
    const todayStart = jstDayStart(now)
    const weekStart = jstDayStart(now, 6)

    const [
      usersTotal,
      usersToday,
      usersWeek,
      activeToday,
      activeWeek,
      daily,
      lessons,
      feedbackToday,
      feedbackWeek,
      tsumeshogi,
      lessonContent,
    ] = await Promise.all([
      this.repository.countUsers(),
      this.repository.countUsers(todayStart),
      this.repository.countUsers(weekStart),
      this.repository.countActiveUsers(todayStart),
      this.repository.countActiveUsers(weekStart),
      this.repository.countDailyRecords(today),
      this.repository.countLessonCompletions(today),
      this.repository.countFeedbacks(todayStart),
      this.repository.countFeedbacks(weekStart),
      this.repository.countTsumeshogi(),
      this.repository.countLessonContent(),
    ])

    return {
      today,
      users: { total: usersTotal, today: usersToday, last7Days: usersWeek },
      activeUsers: { today: activeToday, last7Days: activeWeek },
      daily: {
        attempts: daily.total,
        correct: daily.correct,
        correctRate: daily.total === 0 ? null : daily.correct / daily.total,
      },
      lessons: { completionsToday: lessons.completions, usersToday: lessons.users },
      feedback: { today: feedbackToday, last7Days: feedbackWeek },
      content: {
        tsumeshogi,
        courses: lessonContent.courses,
        publishedCourses: lessonContent.publishedCourses,
        lessons: lessonContent.lessons,
      },
    }
  }
}
