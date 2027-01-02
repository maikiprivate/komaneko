/**
 * レッスンAPIルーター
 */

import {
  countLessonSteps,
  lessonHeartCost,
  normalizeLessonKind,
  normalizeLessonStepType,
} from '@komaneko/shared'
import type { FastifyInstance } from 'fastify'

import { prisma } from '../../db/client.js'
import { AppError } from '../../shared/errors/AppError.js'
import { createAuthMiddleware } from '../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../shared/utils/getAuthenticatedUserId.js'
import { createAuthRepository } from '../auth/auth.repository.js'
import { createHeartsRepository } from '../hearts/hearts.repository.js'
import { HeartsService } from '../hearts/hearts.service.js'
import { createLearningRecordRepository } from '../learning/learning-record.repository.js'
import { LearningService } from '../learning/learning.service.js'
import { type LessonWithSteps, createLessonReadRepository } from './lesson.repository.js'
import { recordLessonSchema } from './lesson.schema.js'
import { LessonService } from './lesson.service.js'

/**
 * 一覧用のレッスン
 *
 * - problemCount: ステップ（指す問題・説明・クイズ）の数。今までのアプリ向けにそのまま残す
 * - stepCounts: 種類ごとの数
 * - kind: レッスンの種類（normal / review = おさらい）。古いアプリは読まない（知らなければふつうのレッスン）
 * - heartCost: 完了で使うハートの数（管理画面で決めた数。決めていなければ座学・おさらいは0、ほかは1）
 * - usesHearts: ハートを使うか（heartCost が1以上か）。heartCost を読まない古いアプリ向けに残す
 */
function toLessonSummary(lesson: LessonWithSteps) {
  return {
    id: lesson.id,
    title: lesson.title,
    kind: normalizeLessonKind(lesson.kind),
    problemCount: lesson.problems.length,
    stepCounts: countLessonSteps(lesson.problems),
    ...heartFields(lesson),
  }
}

/** ハートの数と、使うか（古いアプリは usesHearts だけ読む。数は1として扱う） */
function heartFields(lesson: Pick<LessonWithSteps, 'problems' | 'kind' | 'heartCost'>) {
  const heartCost = lessonHeartCost(lesson.problems, lesson.kind, lesson.heartCost)
  return { heartCost, usesHearts: heartCost > 0 }
}

export async function lessonRouter(app: FastifyInstance) {
  // 依存関係の初期化
  const authRepository = createAuthRepository(prisma)
  const authMiddleware = createAuthMiddleware(authRepository)
  const lessonReadRepository = createLessonReadRepository(prisma)
  const lessonService = new LessonService(lessonReadRepository)

  // LearningService
  const learningRecordRepository = createLearningRecordRepository(prisma)
  const heartsRepository = createHeartsRepository(prisma)
  const heartsService = new HeartsService(heartsRepository)
  const learningService = new LearningService(learningRecordRepository, heartsService)

  // 認証フック: 全エンドポイントで認証必須
  app.addHook('preHandler', async (request) => {
    request.user = await authMiddleware.authenticate(request.headers.authorization)
  })

  /**
   * GET /api/lesson/courses - コース一覧取得
   */
  app.get('/courses', async (request, reply) => {
    const userId = getAuthenticatedUserId(request)

    const [courses, progress, skipUnlocked] = await Promise.all([
      lessonService.getAllCourses(),
      lessonService.getCoursesProgress(userId),
      lessonService.getSkipUnlockedCourseIds(userId),
    ])

    // 進捗をマップ化
    const progressMap = new Map(progress.map((p) => [p.courseId, p]))

    return reply.send({
      data: courses.map((course) => {
        const courseProgress = progressMap.get(course.id)
        return {
          id: course.id,
          title: course.title,
          description: course.description,
          progress: {
            completedLessons: courseProgress?.completedLessons ?? 0,
            totalLessons: courseProgress?.totalLessons ?? 0,
            progressPercent: courseProgress?.progressPercent ?? 0,
          },
          // 飛び級テストに合格して開いた章か（古いアプリは読まない）
          skipUnlocked: skipUnlocked.includes(course.id),
          sections: course.sections.map((section) => ({
            id: section.id,
            title: section.title,
            lessons: section.lessons.map(toLessonSummary),
          })),
        }
      }),
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * GET /api/lesson/courses/:courseId - コース詳細取得
   */
  app.get<{ Params: { courseId: string } }>('/courses/:courseId', async (request, reply) => {
    const userId = getAuthenticatedUserId(request)

    const [course, completedLessonIds, skipUnlocked] = await Promise.all([
      lessonService.getCourseById(request.params.courseId),
      lessonService.getCompletedLessonIds(userId),
      lessonService.getSkipUnlockedCourseIds(userId),
    ])

    return reply.send({
      data: {
        id: course.id,
        title: course.title,
        description: course.description,
        completedLessonIds,
        // 飛び級で開いているレッスン（完了の扱いにはしない。古いアプリは読まない）
        skipUnlocked: skipUnlocked.includes(course.id),
        skippedLessonIds: lessonService.getSkippedLessonIds(
          course,
          completedLessonIds,
          skipUnlocked,
        ),
        sections: course.sections.map((section) => ({
          id: section.id,
          title: section.title,
          lessons: section.lessons.map(toLessonSummary),
        })),
      },
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * GET /api/lesson/lessons/:lessonId - レッスン詳細取得
   */
  app.get<{ Params: { lessonId: string } }>('/lessons/:lessonId', async (request, reply) => {
    getAuthenticatedUserId(request) // 認証チェック

    const lesson = await lessonService.getLessonById(request.params.lessonId)

    return reply.send({
      data: {
        id: lesson.id,
        title: lesson.title,
        kind: normalizeLessonKind(lesson.kind),
        ...heartFields(lesson),
        sectionId: lesson.sectionId,
        problems: lesson.problems.map((problem) => ({
          id: problem.id,
          sfen: problem.sfen,
          playerTurn: problem.playerTurn,
          moveTree: problem.moveTree,
          instruction: problem.instruction,
          explanation: problem.explanation,
          type: normalizeLessonStepType(problem.type),
          content: problem.content ?? null,
        })),
      },
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * POST /api/lesson/record - レッスン完了記録
   *
   * レッスンの学習結果を記録し、ハート消費とストリーク更新を行う。
   * - 完了時のみ呼び出し（中断時はAPI呼び出しなし）
   * - 問題ごとの詳細（isCorrect, usedHint, usedSolution）を記録。説明・クイズは送らない
   * - レッスンに決めた数だけハートを消費（決めていなければ、指す問題を含むレッスンは1、座学・おさらいは0。サーバーで判断）
   * - 常にストリーク更新
   */
  app.post('/record', async (request, reply) => {
    const userId = getAuthenticatedUserId(request)

    // バリデーション
    const parseResult = recordLessonSchema.safeParse(request.body)
    if (!parseResult.success) {
      throw new AppError('INVALID_INPUT', {
        errors: parseResult.error.flatten().fieldErrors,
      })
    }

    const { lessonId, problems, completionSeconds } = parseResult.data

    // 初回正解数をカウント（isCorrect=trueの問題数）
    const correctCount = problems.filter((p) => p.isCorrect).length

    // 使うハートの数はレッスンの設定で決める（アプリの申告は使わない）
    const heartCost = await lessonService.lessonHeartCost(lessonId)

    const result = await learningService.recordCompletion(userId, {
      consumeHeart: heartCost > 0,
      heartAmount: heartCost,
      contentType: 'lesson',
      contentId: lessonId,
      isCorrect: true, // 完了時のみ呼ばれるため常にtrue
      lessonData: {
        correctCount,
        problems,
        completionSeconds,
      },
    })

    return reply.send({
      data: {
        hearts: result.hearts
          ? {
              consumed: result.hearts.consumed,
              remaining: result.hearts.remaining,
              recoveryStartedAt: result.hearts.recoveryStartedAt.toISOString(),
              // サーバーの今の時刻（アプリが端末の時計とのずれを直して回復までの時間を出す）
              serverTime: new Date().toISOString(),
            }
          : null,
        streak: result.streak,
        completedDates: result.completedDates,
      },
    })
  })
}
