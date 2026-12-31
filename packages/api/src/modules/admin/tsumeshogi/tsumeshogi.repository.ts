/**
 * 詰将棋 管理用リポジトリ（DB操作）
 */

import type { PrismaClient, Tsumeshogi } from '@prisma/client'

import type { TsumeshogiStatus } from './tsumeshogi.schema.js'

/** 問題ごとの、遊んだ人・解いた人の数 */
export interface TsumeshogiPlayStats {
  /** 1回でも記録がある人の数 */
  playedUsers: number
  /** 正解したことがある人の数 */
  solvedUsers: number
}

export interface CreateTsumeshogiData {
  sfen: string
  moveCount: number
  problemNumber: number
  status: TsumeshogiStatus
  solution: string[]
  explanation: string
}

export type UpdateTsumeshogiData = Partial<CreateTsumeshogiData>

export interface AdminTsumeshogiRepository {
  findAll(filter: { moveCount?: number; status?: string }): Promise<Tsumeshogi[]>
  findById(id: string): Promise<Tsumeshogi | null>
  findBySfen(sfen: string): Promise<Tsumeshogi | null>
  /** 手数ごとの問題の ID（問題番号の順） */
  findIdsByMoveCount(moveCount: number): Promise<string[]>
  getMaxProblemNumber(moveCount: number): Promise<number>
  /** 問題ごとの遊んだ人・解いた人の数（記録のない問題は入らない） */
  getPlayStats(ids?: string[]): Promise<Map<string, TsumeshogiPlayStats>>
  /** 遊んだ記録・今日の1問で使ったか（削除してよいかの判定） */
  isInUse(id: string): Promise<boolean>
  create(data: CreateTsumeshogiData): Promise<Tsumeshogi>
  /** 更新。problemNumber を変えるときは renumber でそろえる */
  update(id: string, data: UpdateTsumeshogiData): Promise<Tsumeshogi>
  delete(id: string): Promise<void>
  /** orderedIds の順に、その手数の問題番号を 1 から振り直す */
  renumber(moveCount: number, orderedIds: string[]): Promise<void>
  /** 手数を変える（新しい手数の最後に入れ、もとの手数は詰め直す）。ほかの項目も一緒に変える */
  moveToMoveCount(
    id: string,
    data: UpdateTsumeshogiData & { moveCount: number },
    oldMoveCount: number,
  ): Promise<Tsumeshogi>
}

export function createAdminTsumeshogiRepository(prisma: PrismaClient): AdminTsumeshogiRepository {
  /** 問題番号のユニーク制約を避けて振り直す（一度負の値にしてから） */
  async function renumberIn(
    tx: Pick<PrismaClient, 'tsumeshogi'>,
    orderedIds: string[],
  ): Promise<void> {
    for (let i = 0; i < orderedIds.length; i++) {
      await tx.tsumeshogi.update({
        where: { id: orderedIds[i] },
        data: { problemNumber: -(i + 1) },
      })
    }
    for (let i = 0; i < orderedIds.length; i++) {
      await tx.tsumeshogi.update({
        where: { id: orderedIds[i] },
        data: { problemNumber: i + 1 },
      })
    }
  }

  return {
    async findAll(filter) {
      return prisma.tsumeshogi.findMany({
        where: {
          ...(filter.moveCount !== undefined && { moveCount: filter.moveCount }),
          ...(filter.status !== undefined && { status: filter.status }),
        },
        orderBy: [{ moveCount: 'asc' }, { problemNumber: 'asc' }],
      })
    },

    async findById(id) {
      return prisma.tsumeshogi.findUnique({ where: { id } })
    },

    async findBySfen(sfen) {
      return prisma.tsumeshogi.findUnique({ where: { sfen } })
    },

    async findIdsByMoveCount(moveCount) {
      const rows = await prisma.tsumeshogi.findMany({
        where: { moveCount },
        orderBy: { problemNumber: 'asc' },
        select: { id: true },
      })
      return rows.map((r) => r.id)
    },

    async getMaxProblemNumber(moveCount) {
      const result = await prisma.tsumeshogi.aggregate({
        where: { moveCount },
        _max: { problemNumber: true },
      })
      return result._max.problemNumber ?? 0
    },

    async getPlayStats(ids) {
      // 人数を数えるため、問題 × 人 で重ならないように集める（記録は多くないので JS で数える）
      const records = await prisma.tsumeshogiRecord.findMany({
        where: ids ? { tsumeshogiId: { in: ids } } : undefined,
        select: {
          tsumeshogiId: true,
          isCorrect: true,
          learningRecord: { select: { userId: true } },
        },
      })
      const played = new Map<string, Set<string>>()
      const solved = new Map<string, Set<string>>()
      for (const r of records) {
        const userId = r.learningRecord.userId
        if (!played.has(r.tsumeshogiId)) played.set(r.tsumeshogiId, new Set())
        played.get(r.tsumeshogiId)!.add(userId)
        if (r.isCorrect) {
          if (!solved.has(r.tsumeshogiId)) solved.set(r.tsumeshogiId, new Set())
          solved.get(r.tsumeshogiId)!.add(userId)
        }
      }
      const stats = new Map<string, TsumeshogiPlayStats>()
      for (const [id, users] of played) {
        stats.set(id, { playedUsers: users.size, solvedUsers: solved.get(id)?.size ?? 0 })
      }
      return stats
    },

    async isInUse(id) {
      const [records, daily] = await Promise.all([
        prisma.tsumeshogiRecord.count({ where: { tsumeshogiId: id } }),
        prisma.dailyProblem.count({ where: { tsumeshogiId: id } }),
      ])
      return records > 0 || daily > 0
    },

    async create(data) {
      return prisma.tsumeshogi.create({ data })
    },

    async update(id, data) {
      return prisma.tsumeshogi.update({ where: { id }, data })
    },

    async delete(id) {
      await prisma.tsumeshogi.delete({ where: { id } })
    },

    async renumber(_moveCount, orderedIds) {
      // 注意: ID がすべてその手数の問題であることは Service 層で確かめる
      await prisma.$transaction(async (tx) => renumberIn(tx, orderedIds))
    },

    async moveToMoveCount(id, data, oldMoveCount) {
      return prisma.$transaction(async (tx) => {
        const max = await tx.tsumeshogi.aggregate({
          where: { moveCount: data.moveCount },
          _max: { problemNumber: true },
        })
        const updated = await tx.tsumeshogi.update({
          where: { id },
          data: { ...data, problemNumber: (max._max.problemNumber ?? 0) + 1 },
        })
        const rest = await tx.tsumeshogi.findMany({
          where: { moveCount: oldMoveCount },
          orderBy: { problemNumber: 'asc' },
          select: { id: true },
        })
        await renumberIn(
          tx,
          rest.map((r) => r.id),
        )
        return updated
      })
    },
  }
}
