/**
 * レッスン管理リポジトリ（DB操作）
 */

import {
  type Course,
  type Lesson,
  type LessonProblem,
  Prisma,
  type PrismaClient,
  type Section,
} from '@prisma/client'
import type {
  CreateCourseInput,
  CreateLessonInput,
  CreateProblemInput,
  CreateSectionInput,
  UpdateCourseInput,
  UpdateLessonInput,
  UpdateProblemInput,
  UpdateSectionInput,
} from './lesson.schema.js'
import { tombstoneLessons } from './lesson.tombstone.js'

// =============================================================================
// 型定義
// =============================================================================

/** ステップの中身を Prisma の Json に（null は DB の NULL） */
function toJsonContent(content: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return content === null || content === undefined
    ? Prisma.DbNull
    : (content as Prisma.InputJsonValue)
}

/** Course with nested sections, lessons, problems */
export type CourseWithNested = Course & {
  sections: (Section & {
    lessons: (Lesson & {
      problems: LessonProblem[]
    })[]
  })[]
}

/** Section with nested lessons and problems */
export type SectionWithNested = Section & {
  lessons: (Lesson & {
    problems: LessonProblem[]
  })[]
}

/** Lesson with nested problems */
export type LessonWithNested = Lesson & {
  problems: LessonProblem[]
}

// =============================================================================
// リポジトリインターフェース
// =============================================================================

export interface LessonRepository {
  // Course
  findAllCourses(): Promise<CourseWithNested[]>
  findCourseById(id: string): Promise<CourseWithNested | null>
  createCourse(data: CreateCourseInput & { order: number }): Promise<Course>
  updateCourse(id: string, data: UpdateCourseInput): Promise<Course>
  deleteCourse(id: string): Promise<void>
  getMaxCourseOrder(): Promise<number>
  reorderCourses(orderedIds: string[]): Promise<void>

  // Section
  findSectionById(id: string): Promise<SectionWithNested | null>
  createSection(data: CreateSectionInput & { order: number }): Promise<Section>
  updateSection(id: string, data: UpdateSectionInput): Promise<Section>
  deleteSection(id: string): Promise<void>
  getMaxSectionOrder(courseId: string): Promise<number>
  reorderSections(courseId: string, orderedIds: string[]): Promise<void>

  // Lesson
  findLessonById(id: string): Promise<LessonWithNested | null>
  createLesson(data: CreateLessonInput & { order: number }): Promise<Lesson>
  updateLesson(id: string, data: UpdateLessonInput): Promise<Lesson>
  deleteLesson(id: string): Promise<void>
  getMaxLessonOrder(sectionId: string): Promise<number>
  reorderLessons(sectionId: string, orderedIds: string[]): Promise<void>

  // Problem
  findProblemById(id: string): Promise<LessonProblem | null>
  createProblem(data: CreateProblemInput & { order: number }): Promise<LessonProblem>
  updateProblem(id: string, data: UpdateProblemInput): Promise<LessonProblem>
  deleteProblem(id: string): Promise<void>
  getMaxProblemOrder(lessonId: string): Promise<number>
  reorderProblems(lessonId: string, orderedIds: string[]): Promise<void>

  // 削除の影響（読み取りだけ）
  /** レッスンの学習記録（だれがどのレッスンを終えたか）。同じ人・同じレッスンが何度も出ることがある */
  findLessonRecordUsers(lessonIds: string[]): Promise<LessonRecordUser[]>
  /** そのレッスンについてのご意見の数（Feedback.lessonId は外部キーでないので、消しても残る） */
  countFeedbackForLessons(lessonIds: string[]): Promise<number>
  /** コースと一緒に消える飛び級の問題・受けた記録・飛び級で開いた章の数 */
  countSkipTestForCourse(courseId: string): Promise<SkipTestCounts>
}

/** 学習記録の1件（レッスンと、終えた人） */
export interface LessonRecordUser {
  lessonId: string
  userId: string
}

/** コースに付いている飛び級のデータの数 */
export interface SkipTestCounts {
  problemCount: number
  attemptCount: number
  unlockCount: number
}

// =============================================================================
// リポジトリ実装
// =============================================================================

export function createLessonRepository(prisma: PrismaClient): LessonRepository {
  /** ネスト構造を含むinclude設定（sections.lessons.problems） */
  const nestedInclude = {
    sections: {
      orderBy: { order: 'asc' as const },
      include: {
        lessons: {
          orderBy: { order: 'asc' as const },
          include: {
            problems: {
              orderBy: { order: 'asc' as const },
            },
          },
        },
      },
    },
  } as const

  return {
    // =========================================================================
    // Course
    // =========================================================================

    async findAllCourses(): Promise<CourseWithNested[]> {
      return prisma.course.findMany({
        orderBy: { order: 'asc' },
        include: nestedInclude,
      })
    },

    async findCourseById(id: string): Promise<CourseWithNested | null> {
      return prisma.course.findUnique({
        where: { id },
        include: nestedInclude,
      })
    },

    async createCourse(data: CreateCourseInput & { order: number }): Promise<Course> {
      return prisma.course.create({
        data: {
          order: data.order,
          title: data.title,
          description: data.description ?? '',
          status: data.status ?? 'draft',
        },
      })
    },

    async updateCourse(id: string, data: UpdateCourseInput): Promise<Course> {
      return prisma.course.update({
        where: { id },
        data: {
          ...(data.title !== undefined && { title: data.title }),
          ...(data.description !== undefined && { description: data.description }),
          ...(data.status !== undefined && { status: data.status }),
        },
      })
    },

    async deleteCourse(id: string): Promise<void> {
      // 中のレッスンの ID と key を控えてから消す（同じ key で取り込むと記録が戻る）
      await prisma.$transaction(async (tx) => {
        await tombstoneLessons(tx, { section: { courseId: id } })
        await tx.course.delete({ where: { id } })
      })
    },

    async getMaxCourseOrder(): Promise<number> {
      const result = await prisma.course.aggregate({
        _max: { order: true },
      })
      return result._max.order ?? 0
    },

    async reorderCourses(orderedIds: string[]): Promise<void> {
      // 注意: IDの存在確認はService層で事前に行うこと
      // ユニーク制約回避: 一旦負の値に設定してから正の値に更新
      await prisma.$transaction(async (tx) => {
        // Step 1: 全て負の値に
        for (let i = 0; i < orderedIds.length; i++) {
          await tx.course.update({
            where: { id: orderedIds[i] },
            data: { order: -(i + 1) },
          })
        }
        // Step 2: 正の値に戻す
        for (let i = 0; i < orderedIds.length; i++) {
          await tx.course.update({
            where: { id: orderedIds[i] },
            data: { order: i + 1 },
          })
        }
      })
    },

    // =========================================================================
    // Section
    // =========================================================================

    async findSectionById(id: string): Promise<SectionWithNested | null> {
      return prisma.section.findUnique({
        where: { id },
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
      })
    },

    async createSection(data: CreateSectionInput & { order: number }): Promise<Section> {
      return prisma.section.create({
        data: {
          order: data.order,
          title: data.title,
          courseId: data.courseId,
        },
      })
    },

    async updateSection(id: string, data: UpdateSectionInput): Promise<Section> {
      return prisma.section.update({
        where: { id },
        data: {
          ...(data.title !== undefined && { title: data.title }),
        },
      })
    },

    async deleteSection(id: string): Promise<void> {
      await prisma.$transaction(async (tx) => {
        await tombstoneLessons(tx, { sectionId: id })
        await tx.section.delete({ where: { id } })
      })
    },

    async getMaxSectionOrder(courseId: string): Promise<number> {
      const result = await prisma.section.aggregate({
        where: { courseId },
        _max: { order: true },
      })
      return result._max.order ?? 0
    },

    async reorderSections(_courseId: string, orderedIds: string[]): Promise<void> {
      // 注意: IDの存在確認と親ID整合性チェックはService層で事前に行うこと
      // ユニーク制約回避: 一旦負の値に設定してから正の値に更新
      await prisma.$transaction(async (tx) => {
        // Step 1: 全て負の値に
        for (let i = 0; i < orderedIds.length; i++) {
          await tx.section.update({
            where: { id: orderedIds[i] },
            data: { order: -(i + 1) },
          })
        }
        // Step 2: 正の値に戻す
        for (let i = 0; i < orderedIds.length; i++) {
          await tx.section.update({
            where: { id: orderedIds[i] },
            data: { order: i + 1 },
          })
        }
      })
    },

    // =========================================================================
    // Lesson
    // =========================================================================

    async findLessonById(id: string): Promise<LessonWithNested | null> {
      return prisma.lesson.findUnique({
        where: { id },
        include: {
          problems: {
            orderBy: { order: 'asc' },
          },
        },
      })
    },

    async createLesson(data: CreateLessonInput & { order: number }): Promise<Lesson> {
      return prisma.lesson.create({
        data: {
          order: data.order,
          title: data.title,
          ...(data.kind !== undefined && { kind: data.kind }),
          ...(data.heartCost !== undefined && { heartCost: data.heartCost }),
          sectionId: data.sectionId,
        },
      })
    },

    async updateLesson(id: string, data: UpdateLessonInput): Promise<Lesson> {
      return prisma.lesson.update({
        where: { id },
        data: {
          ...(data.title !== undefined && { title: data.title }),
          ...(data.kind !== undefined && { kind: data.kind }),
          ...(data.heartCost !== undefined && { heartCost: data.heartCost }),
        },
      })
    },

    async deleteLesson(id: string): Promise<void> {
      await prisma.$transaction(async (tx) => {
        await tombstoneLessons(tx, { id })
        await tx.lesson.delete({ where: { id } })
      })
    },

    async getMaxLessonOrder(sectionId: string): Promise<number> {
      const result = await prisma.lesson.aggregate({
        where: { sectionId },
        _max: { order: true },
      })
      return result._max.order ?? 0
    },

    async reorderLessons(_sectionId: string, orderedIds: string[]): Promise<void> {
      // 注意: IDの存在確認と親ID整合性チェックはService層で事前に行うこと
      // ユニーク制約回避: 一旦負の値に設定してから正の値に更新
      await prisma.$transaction(async (tx) => {
        for (let i = 0; i < orderedIds.length; i++) {
          await tx.lesson.update({
            where: { id: orderedIds[i] },
            data: { order: -(i + 1) },
          })
        }
        for (let i = 0; i < orderedIds.length; i++) {
          await tx.lesson.update({
            where: { id: orderedIds[i] },
            data: { order: i + 1 },
          })
        }
      })
    },

    // =========================================================================
    // Problem
    // =========================================================================

    async findProblemById(id: string): Promise<LessonProblem | null> {
      return prisma.lessonProblem.findUnique({
        where: { id },
      })
    },

    async createProblem(data: CreateProblemInput & { order: number }): Promise<LessonProblem> {
      return prisma.lessonProblem.create({
        data: {
          order: data.order,
          sfen: data.sfen,
          playerTurn: data.playerTurn ?? 'black',
          moveTree: data.moveTree ?? [],
          instruction: data.instruction ?? '',
          explanation: data.explanation ?? '',
          type: data.type ?? 'move',
          content: toJsonContent(data.content ?? null),
          lessonId: data.lessonId,
        },
      })
    },

    async updateProblem(id: string, data: UpdateProblemInput): Promise<LessonProblem> {
      return prisma.lessonProblem.update({
        where: { id },
        data: {
          ...(data.sfen !== undefined && { sfen: data.sfen }),
          ...(data.playerTurn !== undefined && { playerTurn: data.playerTurn }),
          ...(data.moveTree !== undefined && { moveTree: data.moveTree }),
          ...(data.instruction !== undefined && { instruction: data.instruction }),
          ...(data.explanation !== undefined && { explanation: data.explanation }),
          ...(data.type !== undefined && { type: data.type }),
          ...(data.content !== undefined && { content: toJsonContent(data.content) }),
        },
      })
    },

    async deleteProblem(id: string): Promise<void> {
      await prisma.lessonProblem.delete({ where: { id } })
    },

    async getMaxProblemOrder(lessonId: string): Promise<number> {
      const result = await prisma.lessonProblem.aggregate({
        where: { lessonId },
        _max: { order: true },
      })
      return result._max.order ?? 0
    },

    async reorderProblems(_lessonId: string, orderedIds: string[]): Promise<void> {
      // 注意: IDの存在確認と親ID整合性チェックはService層で事前に行うこと
      // ユニーク制約回避: 一旦負の値に設定してから正の値に更新
      await prisma.$transaction(async (tx) => {
        for (let i = 0; i < orderedIds.length; i++) {
          await tx.lessonProblem.update({
            where: { id: orderedIds[i] },
            data: { order: -(i + 1) },
          })
        }
        for (let i = 0; i < orderedIds.length; i++) {
          await tx.lessonProblem.update({
            where: { id: orderedIds[i] },
            data: { order: i + 1 },
          })
        }
      })
    },

    // =========================================================================
    // 削除の影響
    // =========================================================================

    async findLessonRecordUsers(lessonIds: string[]): Promise<LessonRecordUser[]> {
      if (lessonIds.length === 0) return []
      const rows = await prisma.lessonRecord.findMany({
        where: { lessonId: { in: lessonIds } },
        select: { lessonId: true, learningRecord: { select: { userId: true } } },
      })
      return rows.map((r) => ({ lessonId: r.lessonId, userId: r.learningRecord.userId }))
    },

    async countFeedbackForLessons(lessonIds: string[]): Promise<number> {
      if (lessonIds.length === 0) return 0
      return prisma.feedback.count({ where: { lessonId: { in: lessonIds } } })
    },

    async countSkipTestForCourse(courseId: string): Promise<SkipTestCounts> {
      const [problemCount, attemptCount, unlockCount] = await Promise.all([
        prisma.skipTestProblem.count({ where: { courseId } }),
        prisma.skipTestAttempt.count({ where: { courseId } }),
        prisma.lessonSkipUnlock.count({ where: { courseId } }),
      ])
      return { problemCount, attemptCount, unlockCount }
    },
  }
}
