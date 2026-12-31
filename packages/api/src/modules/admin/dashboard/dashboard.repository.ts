/**
 * ダッシュボード 管理リポジトリ（数を数えるだけ）
 *
 * count と groupBy（索引のある項目での絞り込み）で数え、行はほとんど読み出さない。
 * 読み出すのは、期間内に登録した人の登録時刻（日ごとに分けるため）だけ。
 */

import type { PrismaClient } from '@prisma/client'

/** 日付（JST の YYYY-MM-DD）ごとの数 */
export type CountByDate = Map<string, number>

export interface DashboardRepository {
  /**
   * 管理者を除いたユーザーの数（since があれば、その時刻より後に登録した人。
   * guest が true ならゲストだけ、false なら登録した人だけ）
   */
  countUsers(since?: Date, guest?: boolean): Promise<number>
  /** since より後に作られたユーザー（管理者を除く）の作られた時刻と、いまゲストか */
  findSignupTimes(since: Date): Promise<{ createdAt: Date; isGuest: boolean }[]>
  /** from〜to（JST の日付、両端を含む）に使った人の数（重なりなし。管理者を除く） */
  countActiveUsers(from: string, to: string): Promise<number>
  /** from 以降の、日ごとの使った人の数（管理者を除く） */
  countActiveUsersByDate(from: string): Promise<CountByDate>
  /** from 以降の、日ごとのレッスンを終えた回数（やり直しも数える） */
  countLessonCompletionsByDate(from: string): Promise<CountByDate>
  /** その日（JST）にレッスンを終えた人の数 */
  countLessonUsers(date: string): Promise<number>
  /** from 以降の、日ごとの今日の1問の挑戦数と正解の数 */
  countDailyRecordsByDate(from: string): Promise<Map<string, { total: number; correct: number }>>
  /** since より後に届いたご意見の数 */
  countFeedbacks(since: Date): Promise<number>
  /** 詰将棋の数（全部と公開中） */
  countTsumeshogi(): Promise<{ total: number; published: number }>
  /** コース・レッスンの数 */
  countLessonContent(): Promise<{ courses: number; publishedCourses: number; lessons: number }>
}

const NOT_ADMIN = { role: { not: 'admin' } }

export function createDashboardRepository(prisma: PrismaClient): DashboardRepository {
  return {
    async countUsers(since, guest) {
      return prisma.user.count({
        where: {
          ...NOT_ADMIN,
          ...(since && { createdAt: { gte: since } }),
          ...(guest !== undefined && { isAnonymous: guest }),
        },
      })
    },

    async findSignupTimes(since) {
      const rows = await prisma.user.findMany({
        where: { ...NOT_ADMIN, createdAt: { gte: since } },
        select: { createdAt: true, isAnonymous: true },
      })
      return rows.map((r) => ({ createdAt: r.createdAt, isGuest: r.isAnonymous }))
    },

    async countActiveUsers(from, to) {
      const rows = await prisma.userActiveDay.groupBy({
        by: ['userId'],
        where: { date: { gte: from, lte: to }, user: NOT_ADMIN },
      })
      return rows.length
    },

    async countActiveUsersByDate(from) {
      const rows = await prisma.userActiveDay.groupBy({
        by: ['date'],
        where: { date: { gte: from }, user: NOT_ADMIN },
        _count: { _all: true },
      })
      return new Map(rows.map((r) => [r.date, r._count._all]))
    },

    async countLessonCompletionsByDate(from) {
      const rows = await prisma.learningRecord.groupBy({
        by: ['completedDate'],
        where: { contentType: 'lesson', isCompleted: true, completedDate: { gte: from } },
        _count: { _all: true },
      })
      return new Map(
        rows
          .filter((r): r is typeof r & { completedDate: string } => r.completedDate !== null)
          .map((r) => [r.completedDate, r._count._all]),
      )
    },

    async countLessonUsers(date) {
      const rows = await prisma.learningRecord.groupBy({
        by: ['userId'],
        where: { contentType: 'lesson', isCompleted: true, completedDate: date },
      })
      return rows.length
    },

    async countDailyRecordsByDate(from) {
      const problems = await prisma.dailyProblem.findMany({
        where: { date: { gte: from } },
        select: { id: true, date: true },
      })
      const dateById = new Map(problems.map((p) => [p.id, p.date]))
      const rows = await prisma.dailyProblemRecord.groupBy({
        by: ['dailyProblemId', 'isCorrect'],
        where: { dailyProblemId: { in: problems.map((p) => p.id) } },
        _count: { _all: true },
      })
      const result = new Map<string, { total: number; correct: number }>()
      for (const row of rows) {
        const date = dateById.get(row.dailyProblemId)
        if (!date) continue
        const entry = result.get(date) ?? { total: 0, correct: 0 }
        entry.total += row._count._all
        if (row.isCorrect) entry.correct += row._count._all
        result.set(date, entry)
      }
      return result
    },

    async countFeedbacks(since) {
      return prisma.feedback.count({ where: { createdAt: { gte: since } } })
    },

    async countTsumeshogi() {
      const [total, published] = await Promise.all([
        prisma.tsumeshogi.count(),
        prisma.tsumeshogi.count({ where: { status: 'published' } }),
      ])
      return { total, published }
    },

    async countLessonContent() {
      const [courses, publishedCourses, lessons] = await Promise.all([
        prisma.course.count(),
        prisma.course.count({ where: { status: 'published' } }),
        prisma.lesson.count(),
      ])
      return { courses, publishedCourses, lessons }
    },
  }
}
