/**
 * 今日の1問リポジトリ（DB操作）
 */

import type { DailyProblem, PrismaClient, Tsumeshogi } from '@prisma/client'

import type { DailyContentType } from './daily.schema.js'

export type DailyProblemWithContent = DailyProblem & { tsumeshogi: Tsumeshogi | null }

export interface DailyRepository {
  /** 日付の問題（中身つき） */
  findByDate(date: string): Promise<DailyProblemWithContent | null>
  findById(id: string): Promise<DailyProblem | null>
  /** 日付の問題を保存する。同じ日付がすでにあれば P2002 で失敗する */
  create(data: {
    date: string
    contentType: DailyContentType
    tsumeshogiId: string | null
  }): Promise<DailyProblemWithContent>
  /** 蓄えにする詰将棋のID（公開済み・指定の手数） */
  findTsumeshogiCandidateIds(moveCounts: readonly number[]): Promise<string[]>
  /** fromDate 以上 beforeDate 未満の日に出た詰将棋のID（新しい日付順） */
  findRecentTsumeshogiIds(fromDate: string, beforeDate: string): Promise<string[]>
  /** その人の、その問題への解答（なければ null） */
  findRecord(userId: string, dailyProblemId: string): Promise<{ isCorrect: boolean } | null>
}

export function createDailyRepository(prisma: PrismaClient): DailyRepository {
  return {
    async findByDate(date) {
      return prisma.dailyProblem.findUnique({ where: { date }, include: { tsumeshogi: true } })
    },

    async findById(id) {
      return prisma.dailyProblem.findUnique({ where: { id } })
    },

    async create(data) {
      return prisma.dailyProblem.create({ data, include: { tsumeshogi: true } })
    },

    async findTsumeshogiCandidateIds(moveCounts) {
      const rows = await prisma.tsumeshogi.findMany({
        where: { status: 'published', moveCount: { in: [...moveCounts] } },
        select: { id: true },
        orderBy: { id: 'asc' },
      })
      return rows.map((r) => r.id)
    },

    async findRecentTsumeshogiIds(fromDate, beforeDate) {
      const rows = await prisma.dailyProblem.findMany({
        where: { date: { gte: fromDate, lt: beforeDate }, tsumeshogiId: { not: null } },
        select: { tsumeshogiId: true },
        orderBy: { date: 'desc' },
      })
      return rows.map((r) => r.tsumeshogiId).filter((id): id is string => id !== null)
    },

    async findRecord(userId, dailyProblemId) {
      return prisma.dailyProblemRecord.findUnique({
        where: { userId_dailyProblemId: { userId, dailyProblemId } },
        select: { isCorrect: true },
      })
    },
  }
}
