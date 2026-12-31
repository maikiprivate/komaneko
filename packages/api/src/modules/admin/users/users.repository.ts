/**
 * ユーザー 管理リポジトリ（DB操作。読むだけ）
 */

import type { Prisma, PrismaClient } from '@prisma/client'

import type { ListUsersQuery } from './users.schema.js'

/** ハートの行（まだ作られていない人は null） */
export interface HeartsRow {
  count: number
  maxCount: number
  recoveryStartedAt: Date
}

/** 一覧・中身で使うユーザーの行 */
export interface UserRow {
  id: string
  username: string | null
  email: string | null
  role: string
  isAnonymous: boolean
  createdAt: Date
  lastActiveAt: Date | null
  hearts: HeartsRow | null
}

/** レッスンを終えた記録（新しい順） */
export interface LessonCompletionRow {
  lessonId: string
  correctCount: number
  completionSeconds: number | null
  createdAt: Date
}

/** コースの形（コース → セクション → レッスン） */
export interface CourseShape {
  id: string
  title: string
  order: number
  status: string
  sections: { lessons: { id: string; title: string }[] }[]
}

export interface SkipAttemptRow {
  id: string
  courseId: string
  courseTitle: string
  date: string
  status: string
  answeredCount: number
  correctCount: number
  problemCount: number
  heartsConsumed: number
  startedAt: Date
  finishedAt: Date | null
}

export interface SkipUnlockRow {
  courseId: string
  courseTitle: string
  createdAt: Date
}

export interface TsumeshogiRecordRow {
  tsumeshogiId: string
  moveCount: number | null
  problemNumber: number | null
  isCorrect: boolean
  createdAt: Date
}

export interface DailyRecordRow {
  date: string
  isCorrect: boolean
  moveCount: number | null
  problemNumber: number | null
  createdAt: Date
}

export interface UserFeedbackRow {
  id: string
  kind: string
  rating: string | null
  lessonId: string | null
  lessonTitle: string | null
  message: string
  createdAt: Date
}

export interface CountSummary {
  total: number
  correct: number
}

export interface AdminUsersRepository {
  /** 一覧（検索・並べ替え・ページ） */
  findUsers(query: ListUsersQuery): Promise<{ items: UserRow[]; total: number }>
  findUserById(userId: string): Promise<UserRow | null>
  /** 何人かのユーザーの、終えたレッスンの ID（今あるレッスンだけ。重なりなし） */
  findCompletedLessonIds(userIds: string[]): Promise<{ userId: string; lessonId: string }[]>
  /** 何人かのユーザーの、学習した日（JST の YYYY-MM-DD。重なりなし） */
  findCompletedDates(userIds: string[]): Promise<{ userId: string; date: string }[]>
  /** 1人の、レッスンを終えた記録（新しい順） */
  findLessonCompletions(userId: string): Promise<LessonCompletionRow[]>
  /** すべてのコースの形 */
  findCourseShapes(): Promise<CourseShape[]>
  findSkipAttempts(userId: string, limit: number): Promise<SkipAttemptRow[]>
  findSkipUnlocks(userId: string): Promise<SkipUnlockRow[]>
  /** 詰将棋の記録（新しい順）と、数・正解の数・解いた問題の数 */
  findTsumeshogiRecords(
    userId: string,
    limit: number,
  ): Promise<{ items: TsumeshogiRecordRow[]; summary: CountSummary & { solvedProblems: number } }>
  /** 毎日の1問の記録（新しい順）と、数・正解の数 */
  findDailyRecords(
    userId: string,
    limit: number,
  ): Promise<{ items: DailyRecordRow[]; summary: CountSummary }>
  findFeedbacks(userId: string, limit: number): Promise<{ items: UserFeedbackRow[]; total: number }>
}

const userSelect = {
  id: true,
  username: true,
  email: true,
  role: true,
  isAnonymous: true,
  createdAt: true,
  lastActiveAt: true,
  hearts: { select: { count: true, maxCount: true, recoveryStartedAt: true } },
} satisfies Prisma.UserSelect

function toOrderBy(query: ListUsersQuery): Prisma.UserOrderByWithRelationInput[] {
  const tieBreak: Prisma.UserOrderByWithRelationInput = { id: query.order }
  switch (query.sort) {
    case 'lastActiveAt':
      return [{ lastActiveAt: { sort: query.order, nulls: 'last' } }, tieBreak]
    case 'username':
      return [{ username: { sort: query.order, nulls: 'last' } }, tieBreak]
    default:
      return [{ createdAt: query.order }, tieBreak]
  }
}

export function createAdminUsersRepository(prisma: PrismaClient): AdminUsersRepository {
  return {
    async findUsers(query) {
      const where: Prisma.UserWhereInput = {
        ...(query.q
          ? {
              OR: [
                { username: { contains: query.q, mode: 'insensitive' } },
                { email: { contains: query.q, mode: 'insensitive' } },
              ],
            }
          : {}),
        ...(query.kind === 'guest' ? { isAnonymous: true } : {}),
        ...(query.kind === 'registered' ? { isAnonymous: false } : {}),
      }
      const [items, total] = await prisma.$transaction([
        prisma.user.findMany({
          where,
          select: userSelect,
          orderBy: toOrderBy(query),
          skip: (query.page - 1) * query.perPage,
          take: query.perPage,
        }),
        prisma.user.count({ where }),
      ])
      return { items, total }
    },

    async findUserById(userId) {
      return prisma.user.findUnique({ where: { id: userId }, select: userSelect })
    },

    async findCompletedLessonIds(userIds) {
      if (userIds.length === 0) return []
      const records = await prisma.learningRecord.findMany({
        where: { userId: { in: userIds }, contentType: 'lesson', isCompleted: true },
        select: { userId: true, lessonRecord: { select: { lessonId: true } } },
      })
      const lessonIds = [
        ...new Set(records.map((r) => r.lessonRecord?.lessonId).filter((id) => id !== undefined)),
      ]
      const existing = new Set(
        (
          await prisma.lesson.findMany({ where: { id: { in: lessonIds } }, select: { id: true } })
        ).map((l) => l.id),
      )
      const seen = new Set<string>()
      const result: { userId: string; lessonId: string }[] = []
      for (const r of records) {
        const lessonId = r.lessonRecord?.lessonId
        if (!lessonId || !existing.has(lessonId)) continue
        const key = `${r.userId}:${lessonId}`
        if (seen.has(key)) continue
        seen.add(key)
        result.push({ userId: r.userId, lessonId })
      }
      return result
    },

    async findCompletedDates(userIds) {
      if (userIds.length === 0) return []
      const records = await prisma.learningRecord.findMany({
        where: { userId: { in: userIds }, isCompleted: true, completedDate: { not: null } },
        select: { userId: true, completedDate: true },
        distinct: ['userId', 'completedDate'],
      })
      return records
        .filter((r): r is { userId: string; completedDate: string } => r.completedDate !== null)
        .map((r) => ({ userId: r.userId, date: r.completedDate }))
    },

    async findLessonCompletions(userId) {
      const records = await prisma.learningRecord.findMany({
        where: { userId, contentType: 'lesson', isCompleted: true },
        select: {
          createdAt: true,
          lessonRecord: {
            select: { lessonId: true, correctCount: true, completionSeconds: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      })
      return records
        .filter((r) => r.lessonRecord !== null)
        .map((r) => ({
          lessonId: r.lessonRecord?.lessonId ?? '',
          correctCount: r.lessonRecord?.correctCount ?? 0,
          completionSeconds: r.lessonRecord?.completionSeconds ?? null,
          createdAt: r.createdAt,
        }))
    },

    async findCourseShapes() {
      return prisma.course.findMany({
        select: {
          id: true,
          title: true,
          order: true,
          status: true,
          sections: {
            orderBy: { order: 'asc' },
            select: {
              lessons: { orderBy: { order: 'asc' }, select: { id: true, title: true } },
            },
          },
        },
        orderBy: { order: 'asc' },
      })
    },

    async findSkipAttempts(userId, limit) {
      const attempts = await prisma.skipTestAttempt.findMany({
        where: { userId },
        select: {
          id: true,
          courseId: true,
          date: true,
          status: true,
          problemIds: true,
          answeredCount: true,
          correctCount: true,
          heartsConsumed: true,
          startedAt: true,
          finishedAt: true,
          course: { select: { title: true } },
        },
        orderBy: { startedAt: 'desc' },
        take: limit,
      })
      return attempts.map((a) => ({
        id: a.id,
        courseId: a.courseId,
        courseTitle: a.course.title,
        date: a.date,
        status: a.status,
        answeredCount: a.answeredCount,
        correctCount: a.correctCount,
        problemCount: Array.isArray(a.problemIds) ? a.problemIds.length : 0,
        heartsConsumed: a.heartsConsumed,
        startedAt: a.startedAt,
        finishedAt: a.finishedAt,
      }))
    },

    async findSkipUnlocks(userId) {
      const unlocks = await prisma.lessonSkipUnlock.findMany({
        where: { userId },
        select: {
          courseId: true,
          createdAt: true,
          course: { select: { title: true, order: true } },
        },
        orderBy: { course: { order: 'asc' } },
      })
      return unlocks.map((u) => ({
        courseId: u.courseId,
        courseTitle: u.course.title,
        createdAt: u.createdAt,
      }))
    },

    async findTsumeshogiRecords(userId, limit) {
      const where: Prisma.TsumeshogiRecordWhereInput = { learningRecord: { userId } }
      const [records, total, correct, solved] = await Promise.all([
        prisma.tsumeshogiRecord.findMany({
          where,
          select: {
            tsumeshogiId: true,
            isCorrect: true,
            learningRecord: { select: { createdAt: true } },
          },
          orderBy: { learningRecord: { createdAt: 'desc' } },
          take: limit,
        }),
        prisma.tsumeshogiRecord.count({ where }),
        prisma.tsumeshogiRecord.count({ where: { ...where, isCorrect: true } }),
        prisma.tsumeshogiRecord.findMany({
          where: { ...where, isCorrect: true },
          select: { tsumeshogiId: true },
          distinct: ['tsumeshogiId'],
        }),
      ])
      const problems = await prisma.tsumeshogi.findMany({
        where: { id: { in: [...new Set(records.map((r) => r.tsumeshogiId))] } },
        select: { id: true, moveCount: true, problemNumber: true },
      })
      const byId = new Map(problems.map((p) => [p.id, p]))
      return {
        items: records.map((r) => ({
          tsumeshogiId: r.tsumeshogiId,
          moveCount: byId.get(r.tsumeshogiId)?.moveCount ?? null,
          problemNumber: byId.get(r.tsumeshogiId)?.problemNumber ?? null,
          isCorrect: r.isCorrect,
          createdAt: r.learningRecord.createdAt,
        })),
        summary: { total, correct, solvedProblems: solved.length },
      }
    },

    async findDailyRecords(userId, limit) {
      const [records, total, correct] = await Promise.all([
        prisma.dailyProblemRecord.findMany({
          where: { userId },
          select: {
            isCorrect: true,
            learningRecord: { select: { createdAt: true } },
            dailyProblem: {
              select: {
                date: true,
                tsumeshogi: { select: { moveCount: true, problemNumber: true } },
              },
            },
          },
          orderBy: { dailyProblem: { date: 'desc' } },
          take: limit,
        }),
        prisma.dailyProblemRecord.count({ where: { userId } }),
        prisma.dailyProblemRecord.count({ where: { userId, isCorrect: true } }),
      ])
      return {
        items: records.map((r) => ({
          date: r.dailyProblem.date,
          isCorrect: r.isCorrect,
          moveCount: r.dailyProblem.tsumeshogi?.moveCount ?? null,
          problemNumber: r.dailyProblem.tsumeshogi?.problemNumber ?? null,
          createdAt: r.learningRecord.createdAt,
        })),
        summary: { total, correct },
      }
    },

    async findFeedbacks(userId, limit) {
      const [items, total] = await Promise.all([
        prisma.feedback.findMany({
          where: { userId },
          select: {
            id: true,
            kind: true,
            rating: true,
            lessonId: true,
            lessonTitle: true,
            message: true,
            createdAt: true,
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: limit,
        }),
        prisma.feedback.count({ where: { userId } }),
      ])
      return { items, total }
    },
  }
}
