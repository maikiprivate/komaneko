/**
 * ダッシュボード 管理リポジトリ（数を数えるだけ）
 *
 * どれも count（索引のある項目での絞り込み）で、行を読み出さない。
 */

import type { PrismaClient } from '@prisma/client'

export interface DashboardRepository {
  /** 管理者を除いたユーザーの数（since があれば、その時刻より後に登録した人） */
  countUsers(since?: Date): Promise<number>
  /** since より後に使った人（管理者を除く） */
  countActiveUsers(since: Date): Promise<number>
  /** その日（JST）の毎日の1問の挑戦数と正解の数 */
  countDailyRecords(date: string): Promise<{ total: number; correct: number }>
  /** その日（JST）に終えたレッスンの数（やり直しも数える）と、終えた人の数 */
  countLessonCompletions(date: string): Promise<{ completions: number; users: number }>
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
    async countUsers(since) {
      return prisma.user.count({
        where: { ...NOT_ADMIN, ...(since && { createdAt: { gte: since } }) },
      })
    },

    async countActiveUsers(since) {
      return prisma.user.count({ where: { ...NOT_ADMIN, lastActiveAt: { gte: since } } })
    },

    async countDailyRecords(date) {
      const where = { dailyProblem: { date } }
      const [total, correct] = await Promise.all([
        prisma.dailyProblemRecord.count({ where }),
        prisma.dailyProblemRecord.count({ where: { ...where, isCorrect: true } }),
      ])
      return { total, correct }
    },

    async countLessonCompletions(date) {
      const where = { contentType: 'lesson', completedDate: date, isCompleted: true }
      const [completions, users] = await Promise.all([
        prisma.learningRecord.count({ where }),
        prisma.learningRecord.groupBy({ by: ['userId'], where }).then((rows) => rows.length),
      ])
      return { completions, users }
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
