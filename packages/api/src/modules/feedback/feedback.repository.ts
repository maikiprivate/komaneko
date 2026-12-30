/**
 * ご意見リポジトリ（DB操作）
 */

import type { Feedback, Prisma, PrismaClient } from '@prisma/client'

import type { FeedbackKind, FeedbackRating } from '@komaneko/shared'

/** 一覧の1件（送った人つき） */
export type FeedbackWithUser = Feedback & {
  user: { id: string; username: string | null; email: string | null }
}

export interface FeedbackFilter {
  kind?: FeedbackKind
  rating?: FeedbackRating
  lessonId?: string
}

/** ご意見のあったレッスン（絞り込みの選択肢） */
export interface FeedbackLessonSummary {
  lessonId: string
  lessonTitle: string | null
  /** 今あるレッスンなら「コース / セクション」（同じ名前のレッスンを見分ける）。消えたレッスンは null */
  location: string | null
  count: number
}

export interface FeedbackRepository {
  create(data: {
    userId: string
    kind: FeedbackKind
    rating: FeedbackRating | null
    lessonId: string | null
    lessonTitle: string | null
    message: string
    appVersion: string | null
    platform: string | null
  }): Promise<Feedback>
  findById(id: string): Promise<Feedback | null>
  update(id: string, data: { rating?: FeedbackRating; message?: string }): Promise<Feedback>
  /** その人が since 以降に送った数 */
  countByUserSince(userId: string, since: Date): Promise<number>
  /** レッスン名（なければ null） */
  findLessonTitle(lessonId: string): Promise<string | null>
  /** 一覧（新しい順） */
  findMany(
    filter: FeedbackFilter,
    page: { limit: number; offset: number },
  ): Promise<{ items: FeedbackWithUser[]; total: number }>
  /** ご意見のあったレッスン（多い順） */
  findLessons(): Promise<FeedbackLessonSummary[]>
}

function toWhere(filter: FeedbackFilter): Prisma.FeedbackWhereInput {
  return {
    ...(filter.kind && { kind: filter.kind }),
    ...(filter.rating && { rating: filter.rating }),
    ...(filter.lessonId && { lessonId: filter.lessonId }),
  }
}

export function createFeedbackRepository(prisma: PrismaClient): FeedbackRepository {
  return {
    async create(data) {
      return prisma.feedback.create({ data })
    },

    async findById(id) {
      return prisma.feedback.findUnique({ where: { id } })
    },

    async update(id, data) {
      return prisma.feedback.update({ where: { id }, data })
    },

    async countByUserSince(userId, since) {
      return prisma.feedback.count({ where: { userId, createdAt: { gte: since } } })
    },

    async findLessonTitle(lessonId) {
      const lesson = await prisma.lesson.findUnique({
        where: { id: lessonId },
        select: { title: true },
      })
      return lesson?.title ?? null
    },

    async findMany(filter, page) {
      const where = toWhere(filter)
      const [items, total] = await prisma.$transaction([
        prisma.feedback.findMany({
          where,
          include: { user: { select: { id: true, username: true, email: true } } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: page.limit,
          skip: page.offset,
        }),
        prisma.feedback.count({ where }),
      ])
      return { items, total }
    },

    async findLessons() {
      const groups = await prisma.feedback.groupBy({
        by: ['lessonId'],
        where: { lessonId: { not: null } },
        _count: { _all: true },
        _max: { createdAt: true },
      })
      const ids = groups.map((g) => g.lessonId).filter((id): id is string => id !== null)
      // レッスン名は今の名前を優先し、消えたレッスンは送られたときの名前を使う
      const [lessons, latest] = await Promise.all([
        prisma.lesson.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            title: true,
            section: { select: { title: true, course: { select: { title: true } } } },
          },
        }),
        prisma.feedback.findMany({
          where: { lessonId: { in: ids } },
          select: { lessonId: true, lessonTitle: true },
          orderBy: { createdAt: 'desc' },
          distinct: ['lessonId'],
        }),
      ])
      const currentTitle = new Map(lessons.map((l) => [l.id, l.title]))
      const location = new Map(
        lessons.map((l) => [l.id, `${l.section.course.title} / ${l.section.title}`]),
      )
      const sentTitle = new Map(latest.map((f) => [f.lessonId, f.lessonTitle]))
      return groups
        .filter((g): g is typeof g & { lessonId: string } => g.lessonId !== null)
        .map((g) => ({
          lessonId: g.lessonId,
          lessonTitle: currentTitle.get(g.lessonId) ?? sentTitle.get(g.lessonId) ?? null,
          location: location.get(g.lessonId) ?? null,
          count: g._count._all,
        }))
        .sort(
          (a, b) => b.count - a.count || (a.lessonTitle ?? '').localeCompare(b.lessonTitle ?? ''),
        )
    },
  }
}
