/**
 * 参考棋譜 リポジトリ（参考棋譜の DB。手元だけ）
 */

import type { Kifu, KifuPrismaClient, Prisma } from './kifu.db.js'
import type { ListKifuQuery } from './kifu.schema.js'

/** 一覧に出す項目（指し手は重いので入れない） */
export type KifuSummary = Omit<Kifu, 'moves' | 'startSfen'>

export type CreateKifuData = Omit<Kifu, 'id' | 'createdAt' | 'updatedAt'>

export interface KifuCounts {
  total: number
  bySource: Record<string, number>
}

export interface KifuRepository {
  findMany(filter: ListKifuQuery): Promise<{ items: KifuSummary[]; total: number }>
  findById(id: string): Promise<Kifu | null>
  findBySourceRef(sourceRef: string): Promise<Kifu | null>
  /** その出典の sourceRef をすべて（取り込みの再開で、入れたものを飛ばすため） */
  findSourceRefs(source: string): Promise<Set<string>>
  create(data: CreateKifuData): Promise<Kifu>
  /** まとめて入れる。同じ sourceRef は飛ばす。入れた数を返す */
  createMany(data: CreateKifuData[]): Promise<number>
  delete(id: string): Promise<void>
  counts(): Promise<KifuCounts>
  /** やねうら王で作った棋譜の戦法ごとの数（一覧の絞り込みの選択肢） */
  strategies(): Promise<KifuStrategyCount[]>
}

export interface KifuStrategyCount {
  strategy: string
  strategyLabel: string
  count: number
}

/** 日本時間の日付（YYYY-MM-DD）の 0 時 */
function jstStartOf(date: string): Date {
  return new Date(`${date}T00:00:00+09:00`)
}

export function buildKifuWhere(filter: ListKifuQuery): Prisma.KifuWhereInput {
  const and: Prisma.KifuWhereInput[] = []
  if (filter.source) and.push({ source: filter.source })
  if (filter.style) {
    const s = filter.style
    if (filter.styleSide === 'sente') and.push({ senteStyle: s })
    else if (filter.styleSide === 'gote') and.push({ goteStyle: s })
    else and.push({ OR: [{ senteStyle: s }, { goteStyle: s }] })
  }
  if (filter.matchup) and.push({ matchup: filter.matchup })
  if (filter.castle) {
    const c = filter.castle
    if (filter.castleSide === 'sente') and.push({ senteCastle: c })
    else if (filter.castleSide === 'gote') and.push({ goteCastle: c })
    else and.push({ OR: [{ senteCastle: c }, { goteCastle: c }] })
  }
  if (filter.attack) {
    const a = filter.attack
    if (filter.attackSide === 'sente') and.push({ senteAttack: a })
    else if (filter.attackSide === 'gote') and.push({ goteAttack: a })
    else and.push({ OR: [{ senteAttack: a }, { goteAttack: a }] })
  }
  if (filter.strategy) and.push({ strategy: filter.strategy })
  if (filter.minMoves !== undefined) and.push({ moveCount: { gte: filter.minMoves } })
  if (filter.maxMoves !== undefined) and.push({ moveCount: { lte: filter.maxMoves } })
  // レーティングは両者とも。レーティングのない側があると当てはまらない（gte・lte は null に当てはまらない）
  if (filter.minRate !== undefined) {
    and.push({ senteRate: { gte: filter.minRate } }, { goteRate: { gte: filter.minRate } })
  }
  if (filter.maxRate !== undefined) {
    and.push({ senteRate: { lte: filter.maxRate } }, { goteRate: { lte: filter.maxRate } })
  }
  if (filter.from) and.push({ playedAt: { gte: jstStartOf(filter.from) } })
  if (filter.to) {
    const next = jstStartOf(filter.to)
    next.setUTCDate(next.getUTCDate() + 1)
    and.push({ playedAt: { lt: next } })
  }
  if (filter.result) and.push({ result: filter.result })
  if (filter.q) {
    const q = filter.q
    and.push({
      OR: [
        { senteName: { contains: q, mode: 'insensitive' } },
        { goteName: { contains: q, mode: 'insensitive' } },
      ],
    })
  }
  return and.length > 0 ? { AND: and } : {}
}

function orderOf(sort: ListKifuQuery['sort']): Prisma.KifuOrderByWithRelationInput[] {
  switch (sort) {
    case 'oldest':
      return [{ playedAt: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }]
    case 'longest':
      return [{ moveCount: 'desc' }, { id: 'asc' }]
    case 'shortest':
      return [{ moveCount: 'asc' }, { id: 'asc' }]
    default:
      return [{ playedAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }]
  }
}

const SUMMARY_SELECT = {
  id: true,
  source: true,
  sourceRef: true,
  sourceNote: true,
  moveCount: true,
  result: true,
  endReason: true,
  senteName: true,
  goteName: true,
  senteRate: true,
  goteRate: true,
  playedAt: true,
  senteStyle: true,
  goteStyle: true,
  matchup: true,
  senteCastle: true,
  goteCastle: true,
  senteCastlePly: true,
  goteCastlePly: true,
  senteAttack: true,
  goteAttack: true,
  strategy: true,
  strategyLabel: true,
  genMethod: true,
  genNodes: true,
  genEval: true,
  genSeed: true,
  tags: true,
  note: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.KifuSelect

export function createKifuRepository(prisma: KifuPrismaClient): KifuRepository {
  return {
    async findMany(filter) {
      const where = buildKifuWhere(filter)
      const [items, total] = await Promise.all([
        prisma.kifu.findMany({
          where,
          select: SUMMARY_SELECT,
          orderBy: orderOf(filter.sort),
          skip: (filter.page - 1) * filter.perPage,
          take: filter.perPage,
        }),
        prisma.kifu.count({ where }),
      ])
      return { items, total }
    },

    findById(id) {
      return prisma.kifu.findUnique({ where: { id } })
    },

    findBySourceRef(sourceRef) {
      return prisma.kifu.findUnique({ where: { sourceRef } })
    },

    async findSourceRefs(source) {
      const rows = await prisma.kifu.findMany({
        where: { source, sourceRef: { not: null } },
        select: { sourceRef: true },
      })
      return new Set(rows.map((r) => r.sourceRef).filter((r): r is string => r !== null))
    },

    create(data) {
      return prisma.kifu.create({ data })
    },

    async createMany(data) {
      if (data.length === 0) return 0
      const result = await prisma.kifu.createMany({ data, skipDuplicates: true })
      return result.count
    },

    async delete(id) {
      await prisma.kifu.delete({ where: { id } })
    },

    async counts() {
      const groups = await prisma.kifu.groupBy({ by: ['source'], _count: { _all: true } })
      const bySource: Record<string, number> = {}
      let total = 0
      for (const g of groups) {
        bySource[g.source] = g._count._all
        total += g._count._all
      }
      return { total, bySource }
    },

    async strategies() {
      const groups = await prisma.kifu.groupBy({
        by: ['strategy', 'strategyLabel'],
        where: { strategy: { not: null } },
        _count: { _all: true },
        orderBy: { strategy: 'asc' },
      })
      return groups.map((g) => ({
        strategy: g.strategy ?? '',
        strategyLabel: g.strategyLabel,
        count: g._count._all,
      }))
    },
  }
}
