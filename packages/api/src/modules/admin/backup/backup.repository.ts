/**
 * バックアップ機能のリポジトリ
 *
 * データベースからのエクスポート用データ取得と、
 * インポート時のupsert操作を担当。
 */

import type { Prisma, PrismaClient } from '@prisma/client'

import {
  clearTombstones,
  findTombstonesByKeys,
  tombstoneLessons,
} from '../lesson/lesson.tombstone.js'
import type { CourseForDiff } from './backup.diff.js'
import type { TsumeshogiExportItem } from './backup.schema.js'

/** 詰将棋の重複チェック用キー */
export interface TsumeshogiKey {
  moveCount: number
  problemNumber: number
}

/** 取り込みで書く1問（existingId があれば上書き、null なら追加） */
export interface TsumeshogiWrite {
  item: TsumeshogiExportItem
  existingId: string | null
}

export interface BackupRepository {
  // 詰将棋
  findAllTsumeshogi(): Promise<TsumeshogiExportItem[]>
  findTsumeshogiBySfen(sfen: string): Promise<{ id: string } | null>
  findTsumeshogiBySfens(sfens: string[]): Promise<Map<string, string>>
  findTsumeshogiByKeys(keys: TsumeshogiKey[]): Promise<Map<string, string>>
  /**
   * 詰将棋の取り込みを1つのトランザクションで書く（existingId があれば上書き、なければ追加）。
   * 上書きで問題番号が入れ替わってもぶつからないよう、先に上書きする問題を仮の番号へよける。
   */
  writeTsumeshogiImport(writes: TsumeshogiWrite[]): Promise<void>
  /** 差分を出すために、いまの詰将棋の中身を ID で読む */
  findTsumeshogiByIds(ids: string[]): Promise<Map<string, TsumeshogiExportItem>>

  // レッスン
  findAllCoursesWithNested(): Promise<CourseWithNested[]>
  findCourseByOrder(order: number): Promise<{ id: string } | null>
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
  /** すべてのコースの ID・順番・key（取り込むコースを key か順番で照らし合わせる） */
  findCourseIndex(): Promise<CourseIndexEntry[]>
  /** この key を持つレッスン・セクションが、いまどのコースにあるか */
  findLessonKeyOwners(keys: string[]): Promise<Map<string, KeyOwner>>
  findSectionKeyOwners(keys: string[]): Promise<Map<string, KeyOwner>>
  /** 消したレッスンの控え（key → もとの ID） */
  findLessonTombstones(keys: string[]): Promise<Map<string, string>>

  // トランザクション
  runInTransaction<T>(fn: (repo: BackupRepository) => Promise<T>): Promise<T>
}

export interface CourseIndexEntry {
  id: string
  order: number
  key: string
}

export interface KeyOwner {
  id: string
  courseId: string
}

/** コースとネスト構造の型 */
export interface CourseWithNested {
  key: string
  order: number
  title: string
  description: string
  status: string
  sections: {
    key: string
    order: number
    title: string
    lessons: {
      key: string
      order: number
      title: string
      kind: string
      /** 完了で使うハートの数。null は自動 */
      heartCost: number | null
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
  /** 省略したら DB が新しく作る */
  key?: string
  order: number
  title: string
  description: string
  status: string
  sections: {
    key?: string
    order: number
    title: string
    lessons: {
      key?: string
      /** 消したレッスンを同じ key で取り込むとき、もとの ID で作り直す（学習記録が戻る） */
      restoreId?: string
      order: number
      title: string
      kind: string
      /** 完了で使うハートの数。null は自動 */
      heartCost: number | null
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
    key: string
    lessons: { id: string; order: number; title: string; key: string }[]
  }[]
}

type ProblemCreateInput =
  CourseCreateInput['sections'][number]['lessons'][number]['problems'][number]

/** 上書きの入力。existingId があるセクション・レッスンは、その ID のまま更新する */
export interface CourseOverwriteInput {
  /** 変えるときだけ（名前・順番で照らし合わせたコースに、ファイルの key を付ける） */
  key?: string
  /** 変えるときだけ（key で照らし合わせ、順番が変わったコース） */
  order?: number
  title: string
  description: string
  status: string
  sections: {
    existingId: string | null
    key?: string
    order: number
    title: string
    lessons: {
      existingId: string | null
      key?: string
      /** existingId がないとき、この ID で作り直す（消したレッスン・同じコースの別のセクションから動かすレッスン） */
      restoreId?: string
      order: number
      title: string
      kind: string
      /** 完了で使うハートの数。null は自動 */
      heartCost: number | null
      problems: ProblemCreateInput[]
    }[]
  }[]
  /** 取り込むファイルにないので消すセクション（中のレッスンも消える） */
  deleteSectionIds: string[]
  /** 取り込むファイルにないので消すレッスン */
  deleteLessonIds: string[]
  /** 作り直すレッスンの ID（restoreId。差分で「消える」に数えない） */
  restoreIds: string[]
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
          solution: true,
          explanation: true,
        },
      })
      return items.map((item) => ({
        sfen: item.sfen,
        moveCount: item.moveCount,
        problemNumber: item.problemNumber,
        status: item.status as 'draft' | 'published' | 'archived',
        solution: item.solution,
        explanation: item.explanation,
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

    async writeTsumeshogiImport(writes: TsumeshogiWrite[]): Promise<void> {
      await prisma.$transaction(
        async (tx) => {
          // 1. 上書きする問題を仮の番号（負の数。ほかの問題とは重ならない）へよける
          const updates = writes.filter((w) => w.existingId !== null)
          for (const [index, { existingId }] of updates.entries()) {
            await tx.tsumeshogi.update({
              where: { id: existingId as string },
              data: { problemNumber: -(index + 1) },
              select: { id: true },
            })
          }
          // 2. ファイルどおりに上書き・追加する
          for (const { item, existingId } of writes) {
            if (existingId) {
              // 既存レコードを更新（sfenも含めて全フィールド更新）
              await tx.tsumeshogi.update({
                where: { id: existingId },
                data: {
                  sfen: item.sfen,
                  moveCount: item.moveCount,
                  problemNumber: item.problemNumber,
                  status: item.status,
                  ...(item.solution !== undefined && { solution: item.solution }),
                  ...(item.explanation !== undefined && { explanation: item.explanation }),
                },
                select: { id: true },
              })
            } else {
              await tx.tsumeshogi.create({
                data: {
                  sfen: item.sfen,
                  moveCount: item.moveCount,
                  problemNumber: item.problemNumber,
                  status: item.status,
                  solution: item.solution ?? [],
                  explanation: item.explanation ?? '',
                },
                select: { id: true },
              })
            }
          }
        },
        { timeout: IMPORT_TRANSACTION_TIMEOUT_MS },
      )
    },

    async findTsumeshogiByIds(ids: string[]): Promise<Map<string, TsumeshogiExportItem>> {
      if (ids.length === 0) return new Map()
      const items = await prisma.tsumeshogi.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          sfen: true,
          moveCount: true,
          problemNumber: true,
          status: true,
          solution: true,
          explanation: true,
        },
      })
      return new Map(
        items.map((item) => [
          item.id,
          {
            sfen: item.sfen,
            moveCount: item.moveCount,
            problemNumber: item.problemNumber,
            status: item.status as TsumeshogiExportItem['status'],
            solution: item.solution,
            explanation: item.explanation,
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
                  heartCost: true,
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

    async findCourseIndex(): Promise<CourseIndexEntry[]> {
      return prisma.course.findMany({
        orderBy: { order: 'asc' },
        select: { id: true, order: true, key: true },
      })
    },

    async findLessonKeyOwners(keys: string[]): Promise<Map<string, KeyOwner>> {
      if (keys.length === 0) return new Map()
      const rows = await prisma.lesson.findMany({
        where: { key: { in: keys } },
        select: { id: true, key: true, section: { select: { courseId: true } } },
      })
      return new Map(rows.map((r) => [r.key, { id: r.id, courseId: r.section.courseId }]))
    },

    async findSectionKeyOwners(keys: string[]): Promise<Map<string, KeyOwner>> {
      if (keys.length === 0) return new Map()
      const rows = await prisma.section.findMany({
        where: { key: { in: keys } },
        select: { id: true, key: true, courseId: true },
      })
      return new Map(rows.map((r) => [r.key, { id: r.id, courseId: r.courseId }]))
    },

    async findLessonTombstones(keys: string[]): Promise<Map<string, string>> {
      return findTombstonesByKeys(prisma, keys)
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
        key: course.key,
        order: course.order,
        title: course.title,
        description: course.description,
        status: course.status,
        sections: course.sections.map((section) => ({
          key: section.key,
          order: section.order,
          title: section.title,
          lessons: section.lessons.map((lesson) => ({
            key: lesson.key,
            order: lesson.order,
            title: lesson.title,
            kind: lesson.kind,
            heartCost: lesson.heartCost,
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

    async deleteCourseById(id: string): Promise<void> {
      await prisma.course.delete({
        where: { id },
      })
    },

    async createCourseWithNested(data: CourseCreateInput): Promise<{ id: string }> {
      const created = await prisma.course.create({
        data: {
          ...(data.key && { key: data.key }),
          order: data.order,
          title: data.title,
          description: data.description,
          status: data.status,
          sections: {
            create: data.sections.map((section) => ({
              ...(section.key && { key: section.key }),
              order: section.order,
              title: section.title,
              lessons: {
                create: section.lessons.map((lesson) => ({
                  ...(lesson.restoreId && { id: lesson.restoreId }),
                  ...(lesson.key && { key: lesson.key }),
                  order: lesson.order,
                  title: lesson.title,
                  kind: lesson.kind,
                  heartCost: lesson.heartCost,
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
      const restored = data.sections.flatMap((s) => s.lessons.flatMap((l) => l.restoreId ?? []))
      await clearTombstones(prisma, restored)
      return created
    },

    async findCourseStructure(courseId: string): Promise<CourseStructure> {
      const sections = await prisma.section.findMany({
        where: { courseId },
        orderBy: { order: 'asc' },
        select: {
          id: true,
          order: true,
          title: true,
          key: true,
          lessons: {
            orderBy: { order: 'asc' },
            select: { id: true, order: true, title: true, key: true },
          },
        },
      })
      return { sections }
    },

    async overwriteCourseInPlace(courseId: string, data: CourseOverwriteInput): Promise<void> {
      await prisma.course.update({
        where: { id: courseId },
        data: {
          title: data.title,
          description: data.description,
          status: data.status,
          ...(data.key && { key: data.key }),
          ...(data.order !== undefined && { order: data.order }),
        },
      })

      // 消すレッスンは控えを残す（同じ key で取り込めば、もとの ID で作り直して記録が戻る）
      if (data.deleteLessonIds.length > 0 || data.deleteSectionIds.length > 0) {
        await tombstoneLessons(prisma, {
          OR: [{ id: { in: data.deleteLessonIds } }, { sectionId: { in: data.deleteSectionIds } }],
        })
      }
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
                data: {
                  order: section.order,
                  title: section.title,
                  ...(section.key && { key: section.key }),
                },
                select: { id: true },
              })
            ).id
          : (
              await prisma.section.create({
                data: {
                  courseId,
                  order: section.order,
                  title: section.title,
                  ...(section.key && { key: section.key }),
                },
                select: { id: true },
              })
            ).id

        for (const lesson of section.lessons) {
          if (lesson.existingId) {
            await prisma.lesson.update({
              where: { id: lesson.existingId },
              data: {
                order: lesson.order,
                title: lesson.title,
                kind: lesson.kind,
                heartCost: lesson.heartCost,
                ...(lesson.key && { key: lesson.key }),
              },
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
                ...(lesson.restoreId && { id: lesson.restoreId }),
                ...(lesson.key && { key: lesson.key }),
                sectionId,
                order: lesson.order,
                title: lesson.title,
                kind: lesson.kind,
                heartCost: lesson.heartCost,
                problems: { create: lesson.problems },
              },
            })
          }
        }
      }
      await clearTombstones(prisma, data.restoreIds)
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
