/**
 * 飛び級テスト リポジトリ（DB操作）
 */

import type { Prisma, PrismaClient, SkipTestAttempt, SkipTestProblem } from '@prisma/client'

import type { PrismaClientOrTx, PrismaTransactionClient } from '../../db/client.js'

/** 章（コース）の飛び級に関わる項目 */
export interface SkipTestCourse {
  id: string
  title: string
  order: number
  status: string
  skipTestEnabled: boolean
}

/** 出題に使う問題の要約（正解の手順は持たない） */
export interface SkipTestProblemSummary {
  id: string
  patternId: string
  difficulty: number
}

/** 1問の答え（attempt.answers の要素） */
export interface SkipTestAnswer {
  problemId: string
  isCorrect: boolean
}

/** 管理画面の一覧の1件 */
export type SkipTestAttemptWithRefs = SkipTestAttempt & {
  user: { id: string; username: string | null; email: string | null }
  course: { id: string; title: string; order: number }
}

export interface SkipTestRepository {
  /** トランザクションの中で fn を実行する */
  runInTransaction<T>(fn: (tx: PrismaTransactionClient) => Promise<T>): Promise<T>

  /** 公開中で飛び級テストの対象の章（order の順） */
  findEnabledCourses(): Promise<SkipTestCourse[]>
  findCourse(id: string): Promise<SkipTestCourse | null>
  /** 公開中で、order が指定以下の章の ID（その章までの章） */
  findPublishedCourseIdsUpTo(order: number, tx?: PrismaClientOrTx): Promise<string[]>
  /** 章ごとの問題の数 */
  countProblems(courseIds: string[]): Promise<Map<string, number>>
  findProblemSummaries(courseId: string): Promise<SkipTestProblemSummary[]>
  findProblemsByIds(ids: string[]): Promise<SkipTestProblem[]>
  findProblemById(id: string): Promise<SkipTestProblem | null>

  /** その人の、その日（JST）の受験 */
  findAttemptsOnDate(userId: string, date: string): Promise<SkipTestAttempt[]>
  findAttemptById(id: string): Promise<SkipTestAttempt | null>
  /** 受験を作る。同じ人・章・日がすでにあれば P2002 で失敗する */
  createAttempt(
    data: {
      userId: string
      courseId: string
      date: string
      problemIds: string[]
      heartsConsumed: number
    },
    tx?: PrismaClientOrTx,
  ): Promise<SkipTestAttempt>
  /**
   * 答えを1つ足す。受験中で、答えた数が expectedAnsweredCount のときだけ書く
   * @returns 書いたか（ほかのリクエストが先に書いたら false）
   */
  appendAnswer(
    id: string,
    expectedAnsweredCount: number,
    data: { answers: SkipTestAnswer[]; correctCount: number },
    tx?: PrismaClientOrTx,
  ): Promise<boolean>
  /**
   * 受験を終える（受験中のときだけ）
   * @returns 終えたか（もう終わっていたら false）
   */
  finishAttempt(
    id: string,
    data: { status: 'passed' | 'failed'; finishedAt: Date },
    tx?: PrismaClientOrTx,
  ): Promise<boolean>

  /** その人が飛び級で開いた章の ID */
  findUnlockedCourseIds(userId: string): Promise<string[]>
  /** 章を開く（もう開いている章はそのまま） */
  createUnlocks(
    userId: string,
    courseIds: string[],
    attemptId: string,
    tx?: PrismaClientOrTx,
  ): Promise<void>

  // ---------- 管理者用 ----------
  /** すべての章（order の順） */
  findAllCourses(): Promise<SkipTestCourse[]>
  setEnabled(courseId: string, enabled: boolean): Promise<SkipTestCourse>
  findCoursesByTitle(title: string): Promise<SkipTestCourse[]>
  /** 章の問題を入れ替える */
  replaceProblems(
    courseId: string,
    problems: {
      order: number
      sfen: string
      playerTurn: string
      moveTree: Prisma.InputJsonValue
      instruction: string
      patternId: string
      difficulty: number
    }[],
  ): Promise<number>
  /** 取り込みの差分を出すために、いまの問題の局面（sfen）を読む */
  findProblemSfens(courseId: string): Promise<string[]>
  /** 受験中の数（問題を入れ替えると、受験中の人の出題が変わる） */
  countInProgressAttempts(courseId: string): Promise<number>
  listAttempts(
    filter: { courseId?: string; status?: string },
    page: { limit: number; offset: number },
  ): Promise<{ items: SkipTestAttemptWithRefs[]; total: number }>
}

const courseSelect = {
  id: true,
  title: true,
  order: true,
  status: true,
  skipTestEnabled: true,
} as const

export function createSkipTestRepository(prisma: PrismaClient): SkipTestRepository {
  return {
    async runInTransaction(fn) {
      return prisma.$transaction(fn)
    },

    async findEnabledCourses() {
      return prisma.course.findMany({
        where: { status: 'published', skipTestEnabled: true },
        orderBy: { order: 'asc' },
        select: courseSelect,
      })
    },

    async findCourse(id) {
      return prisma.course.findUnique({ where: { id }, select: courseSelect })
    },

    async findPublishedCourseIdsUpTo(order, tx) {
      const client = tx ?? prisma
      const rows = await client.course.findMany({
        where: { status: 'published', order: { lte: order } },
        orderBy: { order: 'asc' },
        select: { id: true },
      })
      return rows.map((r) => r.id)
    },

    async countProblems(courseIds) {
      if (courseIds.length === 0) return new Map()
      const rows = await prisma.skipTestProblem.groupBy({
        by: ['courseId'],
        where: { courseId: { in: courseIds } },
        _count: { _all: true },
      })
      return new Map(rows.map((r) => [r.courseId, r._count._all]))
    },

    async findProblemSummaries(courseId) {
      return prisma.skipTestProblem.findMany({
        where: { courseId },
        select: { id: true, patternId: true, difficulty: true },
        orderBy: { order: 'asc' },
      })
    },

    async findProblemsByIds(ids) {
      return prisma.skipTestProblem.findMany({ where: { id: { in: ids } } })
    },

    async findProblemById(id) {
      return prisma.skipTestProblem.findUnique({ where: { id } })
    },

    async findAttemptsOnDate(userId, date) {
      return prisma.skipTestAttempt.findMany({ where: { userId, date } })
    },

    async findAttemptById(id) {
      return prisma.skipTestAttempt.findUnique({ where: { id } })
    },

    async createAttempt(data, tx) {
      const client = tx ?? prisma
      return client.skipTestAttempt.create({ data })
    },

    async appendAnswer(id, expectedAnsweredCount, data, tx) {
      const client = tx ?? prisma
      const result = await client.skipTestAttempt.updateMany({
        where: { id, status: 'in_progress', answeredCount: expectedAnsweredCount },
        data: {
          answers: data.answers as unknown as Prisma.InputJsonValue,
          answeredCount: expectedAnsweredCount + 1,
          correctCount: data.correctCount,
        },
      })
      return result.count === 1
    },

    async finishAttempt(id, data, tx) {
      const client = tx ?? prisma
      const result = await client.skipTestAttempt.updateMany({
        where: { id, status: 'in_progress' },
        data,
      })
      return result.count === 1
    },

    async findUnlockedCourseIds(userId) {
      const rows = await prisma.lessonSkipUnlock.findMany({
        where: { userId },
        select: { courseId: true },
      })
      return rows.map((r) => r.courseId)
    },

    async createUnlocks(userId, courseIds, attemptId, tx) {
      const client = tx ?? prisma
      if (courseIds.length === 0) return
      await client.lessonSkipUnlock.createMany({
        data: courseIds.map((courseId) => ({ userId, courseId, attemptId })),
        skipDuplicates: true,
      })
    },

    async findAllCourses() {
      return prisma.course.findMany({ orderBy: { order: 'asc' }, select: courseSelect })
    },

    async setEnabled(courseId, enabled) {
      return prisma.course.update({
        where: { id: courseId },
        data: { skipTestEnabled: enabled },
        select: courseSelect,
      })
    },

    async findCoursesByTitle(title) {
      return prisma.course.findMany({ where: { title }, select: courseSelect })
    },

    async replaceProblems(courseId, problems) {
      return prisma.$transaction(async (tx) => {
        await tx.skipTestProblem.deleteMany({ where: { courseId } })
        const result = await tx.skipTestProblem.createMany({
          data: problems.map((p) => ({ ...p, courseId })),
          skipDuplicates: true,
        })
        return result.count
      })
    },

    async findProblemSfens(courseId) {
      const rows = await prisma.skipTestProblem.findMany({
        where: { courseId },
        select: { sfen: true },
      })
      return rows.map((r) => r.sfen)
    },

    async countInProgressAttempts(courseId) {
      return prisma.skipTestAttempt.count({ where: { courseId, status: 'in_progress' } })
    },

    async listAttempts(filter, page) {
      const where: Prisma.SkipTestAttemptWhereInput = {
        ...(filter.courseId && { courseId: filter.courseId }),
        ...(filter.status && { status: filter.status }),
      }
      const [items, total] = await Promise.all([
        prisma.skipTestAttempt.findMany({
          where,
          orderBy: { startedAt: 'desc' },
          skip: page.offset,
          take: page.limit,
          include: {
            user: { select: { id: true, username: true, email: true } },
            course: { select: { id: true, title: true, order: true } },
          },
        }),
        prisma.skipTestAttempt.count({ where }),
      ])
      return { items, total }
    },
  }
}
