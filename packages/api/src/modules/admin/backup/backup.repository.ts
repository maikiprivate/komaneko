/**
 * バックアップ機能のリポジトリ
 *
 * データベースからのエクスポート用データ取得と、
 * インポート時のupsert操作を担当。
 */

import type { Prisma, PrismaClient } from '@prisma/client'

import type { CourseForDiff } from './backup.diff.js'
import type { TsumeshogiExportItem } from './backup.schema.js'

/** 詰将棋の重複チェック用キー */
export interface TsumeshogiKey {
  moveCount: number
  problemNumber: number
}

export interface BackupRepository {
  // 詰将棋
  findAllTsumeshogi(): Promise<TsumeshogiExportItem[]>
  findTsumeshogiBySfen(sfen: string): Promise<{ id: string } | null>
  findTsumeshogiBySfens(sfens: string[]): Promise<Map<string, string>>
  findTsumeshogiByKeys(keys: TsumeshogiKey[]): Promise<Map<string, string>>
  upsertTsumeshogi(data: TsumeshogiExportItem, existingId: string | null): Promise<{ id: string }>
  /** 差分を出すために、いまの詰将棋の中身を ID で読む */
  findTsumeshogiByIds(ids: string[]): Promise<Map<string, TsumeshogiExportItem>>

  // レッスン
  findAllCoursesWithNested(): Promise<CourseWithNested[]>
  findCourseByOrder(order: number): Promise<{ id: string } | null>
  findCoursesByOrders(orders: number[]): Promise<Map<number, string>>
  deleteCourseById(id: string): Promise<void>
  createCourseWithNested(data: CourseCreateInput): Promise<{ id: string }>
  /** 上書きの前に、いまのセクション・レッスンの ID・順番・タイトルを読む */
  findCourseStructure(courseId: string): Promise<CourseStructure>
  /** セクション・レッスンの ID を変えずに、コースの中身を入れ替える */
  overwriteCourseInPlace(courseId: string, data: CourseOverwriteInput): Promise<void>
  /** 差分を出すために、いまのコースの中身（ID つき）を読む */
  findCourseForDiff(courseId: string): Promise<CourseForDiff | null>
  /** レッスンごとの、学習記録を持つ人（userId の集合） */
  findLessonLearners(lessonIds: string[]): Promise<Map<string, Set<string>>>

  // トランザクション
  runInTransaction<T>(fn: (repo: BackupRepository) => Promise<T>): Promise<T>
}

/** コースとネスト構造の型 */
export interface CourseWithNested {
  order: number
  title: string
  description: string
  status: string
  sections: {
    order: number
    title: string
    lessons: {
      order: number
      title: string
      kind: string
      problems: {
        order: number
        sfen: string
        playerTurn: string
        moveTree: unknown
        instruction: string
        explanation: string
        type: string
        content: unknown
      }[]
    }[]
  }[]
}

/** コース作成入力 */
export interface CourseCreateInput {
  order: number
  title: string
  description: string
  status: string
  sections: {
    order: number
    title: string
    lessons: {
      order: number
      title: string
      kind: string
      problems: {
        order: number
        sfen: string
        playerTurn: string
        moveTree: Prisma.InputJsonValue
        instruction: string
        explanation: string
        type: string
        /** slide・quiz の中身。move は DbNull */
        content: Prisma.InputJsonValue | typeof Prisma.DbNull
      }[]
    }[]
  }[]
}

/** いまのコースの形（上書きの対応づけに使う） */
export interface CourseStructure {
  sections: {
    id: string
    order: number
    title: string
    lessons: { id: string; order: number; title: string }[]
  }[]
}

type ProblemCreateInput =
  CourseCreateInput['sections'][number]['lessons'][number]['problems'][number]

/** 上書きの入力。existingId があるセクション・レッスンは、その ID のまま更新する */
export interface CourseOverwriteInput {
  title: string
  description: string
  status: string
  sections: {
    existingId: string | null
    order: number
    title: string
    lessons: {
      existingId: string | null
      order: number
      title: string
      kind: string
      problems: ProblemCreateInput[]
    }[]
  }[]
  /** 取り込むファイルにないので消すセクション（中のレッスンも消える） */
  deleteSectionIds: string[]
  /** 取り込むファイルにないので消すレッスン */
  deleteLessonIds: string[]
}

/** 上書き取り込みのトランザクションの上限（既定の5秒では大きなコースで足りない） */
const IMPORT_TRANSACTION_TIMEOUT_MS = 60_000

export function createBackupRepository(prisma: PrismaClient): BackupRepository {
  return {
    // =========================================================================
    // 詰将棋
    // =========================================================================

    async findAllTsumeshogi(): Promise<TsumeshogiExportItem[]> {
      const items = await prisma.tsumeshogi.findMany({
        orderBy: [{ moveCount: 'asc' }, { problemNumber: 'asc' }],
        select: {
          sfen: true,
          moveCount: true,
          problemNumber: true,
          status: true,
        },
      })
      return items.map((item) => ({
        sfen: item.sfen,
        moveCount: item.moveCount,
        problemNumber: item.problemNumber,
        status: item.status as 'draft' | 'published' | 'archived',
      }))
    },

    async findTsumeshogiBySfen(sfen: string): Promise<{ id: string } | null> {
      return prisma.tsumeshogi.findUnique({
        where: { sfen },
        select: { id: true },
      })
    },

    async findTsumeshogiBySfens(sfens: string[]): Promise<Map<string, string>> {
      const items = await prisma.tsumeshogi.findMany({
        where: { sfen: { in: sfens } },
        select: { id: true, sfen: true },
      })
      return new Map(items.map((item) => [item.sfen, item.id]))
    },

    async findTsumeshogiByKeys(keys: TsumeshogiKey[]): Promise<Map<string, string>> {
      if (keys.length === 0) return new Map()

      // OR条件で一括取得
      const items = await prisma.tsumeshogi.findMany({
        where: {
          OR: keys.map((k) => ({
            moveCount: k.moveCount,
            problemNumber: k.problemNumber,
          })),
        },
        select: { id: true, moveCount: true, problemNumber: true },
      })

      // "moveCount:problemNumber" をキーとしたMapを返す
      return new Map(items.map((item) => [`${item.moveCount}:${item.problemNumber}`, item.id]))
    },

    async upsertTsumeshogi(
      data: TsumeshogiExportItem,
      existingId: string | null,
    ): Promise<{ id: string }> {
      if (existingId) {
        // 既存レコードを更新（sfenも含めて全フィールド更新）
        return prisma.tsumeshogi.update({
          where: { id: existingId },
          data: {
            sfen: data.sfen,
            moveCount: data.moveCount,
            problemNumber: data.problemNumber,
            status: data.status,
          },
          select: { id: true },
        })
      } else {
        // 新規作成
        return prisma.tsumeshogi.create({
          data: {
            sfen: data.sfen,
            moveCount: data.moveCount,
            problemNumber: data.problemNumber,
            status: data.status,
          },
          select: { id: true },
        })
      }
    },

    async findTsumeshogiByIds(ids: string[]): Promise<Map<string, TsumeshogiExportItem>> {
      if (ids.length === 0) return new Map()
      const items = await prisma.tsumeshogi.findMany({
        where: { id: { in: ids } },
        select: { id: true, sfen: true, moveCount: true, problemNumber: true, status: true },
      })
      return new Map(
        items.map((item) => [
          item.id,
          {
            sfen: item.sfen,
            moveCount: item.moveCount,
            problemNumber: item.problemNumber,
            status: item.status as TsumeshogiExportItem['status'],
          },
        ]),
      )
    },

    // =========================================================================
    // レッスン
    // =========================================================================

    async findCourseForDiff(courseId: string): Promise<CourseForDiff | null> {
      return prisma.course.findUnique({
        where: { id: courseId },
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          sections: {
            orderBy: { order: 'asc' },
            select: {
              id: true,
              order: true,
              title: true,
              lessons: {
                orderBy: { order: 'asc' },
                select: {
                  id: true,
                  order: true,
                  title: true,
                  kind: true,
                  problems: {
                    orderBy: { order: 'asc' },
                    select: {
                      order: true,
                      sfen: true,
                      playerTurn: true,
                      moveTree: true,
                      instruction: true,
                      explanation: true,
                      type: true,
                      content: true,
                    },
                  },
                },
              },
            },
          },
        },
      })
    },

    async findLessonLearners(lessonIds: string[]): Promise<Map<string, Set<string>>> {
      const result = new Map<string, Set<string>>()
      if (lessonIds.length === 0) return result
      const rows = await prisma.lessonRecord.findMany({
        where: { lessonId: { in: lessonIds } },
        select: { lessonId: true, learningRecord: { select: { userId: true } } },
      })
      for (const row of rows) {
        const users = result.get(row.lessonId) ?? new Set<string>()
        users.add(row.learningRecord.userId)
        result.set(row.lessonId, users)
      }
      return result
    },

    async findAllCoursesWithNested(): Promise<CourseWithNested[]> {
      const courses = await prisma.course.findMany({
        orderBy: { order: 'asc' },
        include: {
          sections: {
            orderBy: { order: 'asc' },
            include: {
              lessons: {
                orderBy: { order: 'asc' },
                include: {
                  problems: {
                    orderBy: { order: 'asc' },
                  },
                },
              },
            },
          },
        },
      })

      return courses.map((course) => ({
        order: course.order,
        title: course.title,
        description: course.description,
        status: course.status,
        sections: course.sections.map((section) => ({
          order: section.order,
          title: section.title,
          lessons: section.lessons.map((lesson) => ({
            order: lesson.order,
            title: lesson.title,
            kind: lesson.kind,
            problems: lesson.problems.map((problem) => ({
              order: problem.order,
              sfen: problem.sfen,
              playerTurn: problem.playerTurn,
              moveTree: problem.moveTree,
              instruction: problem.instruction,
              explanation: problem.explanation,
              type: problem.type,
              content: problem.content,
            })),
          })),
        })),
      }))
    },

    async findCourseByOrder(order: number): Promise<{ id: string } | null> {
      return prisma.course.findUnique({
        where: { order },
        select: { id: true },
      })
    },

    async findCoursesByOrders(orders: number[]): Promise<Map<number, string>> {
      const items = await prisma.course.findMany({
        where: { order: { in: orders } },
        select: { id: true, order: true },
      })
      return new Map(items.map((item) => [item.order, item.id]))
    },

    async deleteCourseById(id: string): Promise<void> {
      await prisma.course.delete({
        where: { id },
      })
    },

    async createCourseWithNested(data: CourseCreateInput): Promise<{ id: string }> {
      return prisma.course.create({
        data: {
          order: data.order,
          title: data.title,
          description: data.description,
          status: data.status,
          sections: {
            create: data.sections.map((section) => ({
              order: section.order,
              title: section.title,
              lessons: {
                create: section.lessons.map((lesson) => ({
                  order: lesson.order,
                  title: lesson.title,
                  kind: lesson.kind,
                  problems: {
                    create: lesson.problems.map((problem) => ({
                      order: problem.order,
                      sfen: problem.sfen,
                      playerTurn: problem.playerTurn,
                      moveTree: problem.moveTree,
                      instruction: problem.instruction,
                      explanation: problem.explanation,
                      type: problem.type,
                      content: problem.content,
                    })),
                  },
                })),
              },
            })),
          },
        },
        select: { id: true },
      })
    },

    async findCourseStructure(courseId: string): Promise<CourseStructure> {
      const sections = await prisma.section.findMany({
        where: { courseId },
        orderBy: { order: 'asc' },
        select: {
          id: true,
          order: true,
          title: true,
          lessons: {
            orderBy: { order: 'asc' },
            select: { id: true, order: true, title: true },
          },
        },
      })
      return { sections }
    },

    async overwriteCourseInPlace(courseId: string, data: CourseOverwriteInput): Promise<void> {
      await prisma.course.update({
        where: { id: courseId },
        data: { title: data.title, description: data.description, status: data.status },
      })

      if (data.deleteLessonIds.length > 0) {
        await prisma.lesson.deleteMany({ where: { id: { in: data.deleteLessonIds } } })
      }
      if (data.deleteSectionIds.length > 0) {
        await prisma.section.deleteMany({ where: { id: { in: data.deleteSectionIds } } })
      }

      // 順番は (courseId, order)・(sectionId, order) で重複できないので、
      // 残すものをいったん負の順番に逃がしてから付け直す
      const keptSectionIds = data.sections.flatMap((s) => (s.existingId ? [s.existingId] : []))
      for (const [i, id] of keptSectionIds.entries()) {
        await prisma.section.update({ where: { id }, data: { order: -(i + 1) } })
      }
      const keptLessonIds = data.sections.flatMap((s) =>
        s.lessons.flatMap((l) => (l.existingId ? [l.existingId] : [])),
      )
      for (const [i, id] of keptLessonIds.entries()) {
        await prisma.lesson.update({ where: { id }, data: { order: -(i + 1) } })
      }

      for (const section of data.sections) {
        const sectionId = section.existingId
          ? (
              await prisma.section.update({
                where: { id: section.existingId },
                data: { order: section.order, title: section.title },
                select: { id: true },
              })
            ).id
          : (
              await prisma.section.create({
                data: { courseId, order: section.order, title: section.title },
                select: { id: true },
              })
            ).id

        for (const lesson of section.lessons) {
          if (lesson.existingId) {
            await prisma.lesson.update({
              where: { id: lesson.existingId },
              data: { order: lesson.order, title: lesson.title, kind: lesson.kind },
            })
            // 問題はレッスンの中身なので入れ替える（学習記録はレッスンの ID で残る）
            await prisma.lessonProblem.deleteMany({ where: { lessonId: lesson.existingId } })
            if (lesson.problems.length > 0) {
              await prisma.lessonProblem.createMany({
                data: lesson.problems.map((p) => ({ ...p, lessonId: lesson.existingId as string })),
              })
            }
          } else {
            await prisma.lesson.create({
              data: {
                sectionId,
                order: lesson.order,
                title: lesson.title,
                kind: lesson.kind,
                problems: { create: lesson.problems },
              },
            })
          }
        }
      }
    },

    async runInTransaction<T>(fn: (repo: BackupRepository) => Promise<T>): Promise<T> {
      return prisma.$transaction(
        async (tx) => {
          const txRepo = createBackupRepositoryWithClient(tx as PrismaClient)
          return fn(txRepo)
        },
        { timeout: IMPORT_TRANSACTION_TIMEOUT_MS },
      )
    },
  }
}

/**
 * 指定のPrismaクライアント（またはトランザクション）でリポジトリを作成
 * runInTransaction内部で使用
 */
function createBackupRepositoryWithClient(client: PrismaClient): BackupRepository {
  return createBackupRepository(client)
}
