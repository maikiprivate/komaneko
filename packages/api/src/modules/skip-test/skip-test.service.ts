/**
 * 飛び級テスト サービス（ビジネスロジック）
 *
 * 決まり（docs/designs/lesson-skip.md）:
 * - 章（Course）ごと。対象は 公開中で skipTestEnabled の章
 * - 始めるときにハートを SKIP_TEST_HEART_COST 使う（足りなければ NO_HEARTS_LEFT）。受かっても落ちても戻らない
 * - 同じ章は日本時間の1日1回（受験の一意制約 userId・courseId・date）
 * - 問題は始めるたびにサーバーが蓄えから選ぶ（型をまんべんなく。やさしい順）。正解の手順はアプリに渡さない
 * - 答えはサーバーで判定する（@komaneko/shared の judgeSkipTestMoves）。1問につき1回だけ（間違えたらその問題は不正解）
 * - 10問答えたら合否を決める（9問以上で合格）。途中でやめた・時間が過ぎたら不合格
 * - 合格: 公開中で order がその章以下の章を「飛び級」で開く（完了の扱いにはしない）。その日を連続記録に数える
 */

import {
  isCourseVisibleToUsers,
  SKIP_TEST_HEART_COST,
  SKIP_TEST_PASS_COUNT,
  SKIP_TEST_QUESTION_COUNT,
  SKIP_TEST_TIME_LIMIT_MINUTES,
  type SkipTestJudgement,
  type SkipTestStatus,
  isSkipTestPassed,
  judgeSkipTestMoves,
  pickSkipTestProblems,
} from '@komaneko/shared'
import { JST_OFFSET_HOURS, getDateString } from '@komaneko/shared/utils/date'
import { Prisma, type SkipTestAttempt } from '@prisma/client'

import type { PrismaClientOrTx, PrismaTransactionClient } from '../../db/client.js'
import { AppError } from '../../shared/errors/AppError.js'
import type { HeartsService } from '../hearts/hearts.service.js'
import type { LearningService, StreakResult } from '../learning/learning.service.js'
import type {
  SkipTestAnswer,
  SkipTestAttemptWithRefs,
  SkipTestCourse,
  SkipTestRepository,
} from './skip-test.repository.js'
import type {
  AnswerSkipTestInput,
  ListSkipTestAttemptsQuery,
  SkipTestExport,
} from './skip-test.schema.js'

type HeartsServiceLike = {
  consumeHearts(
    userId: string,
    amount: number,
    tx?: PrismaClientOrTx,
  ): ReturnType<HeartsService['consumeHearts']>
}
type LearningServiceLike = {
  recordCompletion(
    userId: string,
    options: Parameters<LearningService['recordCompletion']>[1],
    tx?: PrismaTransactionClient,
  ): ReturnType<LearningService['recordCompletion']>
}

/** テストの決まり（アプリに返す） */
export const SKIP_TEST_RULES = {
  questionCount: SKIP_TEST_QUESTION_COUNT,
  passCount: SKIP_TEST_PASS_COUNT,
  heartCost: SKIP_TEST_HEART_COST,
  timeLimitMinutes: SKIP_TEST_TIME_LIMIT_MINUTES,
} as const

/** 今日の受験（章ごと） */
export interface TodaySkipTest {
  attemptId: string
  /** 受験中・合格・不合格。始めてから時間が過ぎた受験中のものは failed */
  status: SkipTestStatus
  answeredCount: number
  correctCount: number
}

/** 章ごとの飛び級テストの状態 */
export interface SkipTestCourseStatus {
  courseId: string
  title: string
  order: number
  /** 問題が足りていて受けられる */
  available: boolean
  /** 飛び級で開いている（この章か、後ろの章のテストに合格した） */
  unlocked: boolean
  /** 今日の受験（なければ null） */
  today: SkipTestTodayOrNull
}
type SkipTestTodayOrNull = TodaySkipTest | null

/** 始めたテスト */
export interface StartedSkipTest {
  attemptId: string
  courseId: string
  courseTitle: string
  date: string
  startedAt: Date
  /** 問題（正解の手順は含めない） */
  problems: { index: number; sfen: string; playerTurn: string; instruction: string }[]
  hearts: { consumed: number; remaining: number; recoveryStartedAt: Date }
}

/** テストの結果 */
export interface SkipTestOutcome {
  status: 'passed' | 'failed'
  correctCount: number
  answeredCount: number
  /** 開いた章（合格のとき。もう開いていた章も含む） */
  unlockedCourseIds: string[]
  /** 連続記録（合格のとき） */
  streak: StreakResult | null
}

/** 答えの判定 */
export type SkipTestAnswerResult =
  | {
      result: 'continue'
      reply: string
      instruction?: string
      answeredCount: number
      correctCount: number
    }
  | {
      result: 'correct' | 'wrong'
      /** 手順が相手の手で終わるとき、その手 */
      reply?: string
      answeredCount: number
      correctCount: number
      /** 最後の問題に答えたとき */
      outcome: SkipTestOutcome | null
    }

/** 取り込みの結果（章ごと） */
export interface SkipTestImportResult {
  courseTitle: string
  courseId: string | null
  /** 入れた問題の数（dry run のときは、入る数） */
  imported: number
  error: string | null
  /** いまの問題とのちがい（章が見つからないときは null） */
  diff: SkipTestImportDiff | null
}

/** 飛び級の問題の取り込みの差分（章ごとに全部入れ替える。局面 sfen でくらべる） */
export interface SkipTestImportDiff {
  /** いまの問題の数 */
  before: number
  /** 取り込んだあとの問題の数 */
  after: number
  /** 新しく足される問題の数 */
  added: number
  /** 消える問題の数 */
  removed: number
  /** 同じ局面で残る問題の数（中身は入れ替わる） */
  kept: number
  /** 受験中の数（出題が変わる） */
  inProgressAttempts: number
}

/** いまの局面と取り込む局面から差分を出す */
export function diffSkipTestProblems(
  currentSfens: string[],
  incomingSfens: string[],
  inProgressAttempts: number,
): SkipTestImportDiff {
  const current = new Set(currentSfens)
  const incoming = new Set(incomingSfens)
  const kept = [...incoming].filter((s) => current.has(s)).length
  return {
    before: current.size,
    after: incoming.size,
    added: incoming.size - kept,
    removed: current.size - kept,
    kept,
    inProgressAttempts,
  }
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
}

function toAnswers(value: unknown): SkipTestAnswer[] {
  return Array.isArray(value) ? (value as SkipTestAnswer[]) : []
}

function toIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

export class SkipTestService {
  constructor(
    private repository: SkipTestRepository,
    private heartsService: HeartsServiceLike,
    private learningService: LearningServiceLike,
    private now: () => Date = () => new Date(),
    private random: () => number = Math.random,
  ) {}

  private today(): string {
    return getDateString(this.now(), JST_OFFSET_HOURS)
  }

  private isExpired(attempt: Pick<SkipTestAttempt, 'startedAt'>): boolean {
    return (
      this.now().getTime() - attempt.startedAt.getTime() > SKIP_TEST_TIME_LIMIT_MINUTES * 60_000
    )
  }

  private effectiveStatus(attempt: SkipTestAttempt): SkipTestStatus {
    if (attempt.status === 'in_progress' && this.isExpired(attempt)) return 'failed'
    return attempt.status as SkipTestStatus
  }

  /**
   * 飛び級テストの対象の章と、その人の状態
   */
  async getCourses(userId: string): Promise<SkipTestCourseStatus[]> {
    const courses = await this.repository.findEnabledCourses()
    const [counts, unlocked, todays] = await Promise.all([
      this.repository.countProblems(courses.map((c) => c.id)),
      this.repository.findUnlockedCourseIds(userId),
      this.repository.findAttemptsOnDate(userId, this.today()),
    ])
    const unlockedSet = new Set(unlocked)
    return courses.map((course) => {
      const attempt = todays.find((a) => a.courseId === course.id)
      return {
        courseId: course.id,
        title: course.title,
        order: course.order,
        available: (counts.get(course.id) ?? 0) >= SKIP_TEST_QUESTION_COUNT,
        unlocked: unlockedSet.has(course.id),
        today: attempt
          ? {
              attemptId: attempt.id,
              status: this.effectiveStatus(attempt),
              answeredCount: attempt.answeredCount,
              correctCount: attempt.correctCount,
            }
          : null,
      }
    })
  }

  private async findTestCourse(courseId: string): Promise<SkipTestCourse> {
    const course = await this.repository.findCourse(courseId)
    // 下書き・アーカイブの章は、対象にしていても受けられない
    if (!course || !isCourseVisibleToUsers(course.status) || !course.skipTestEnabled) {
      throw new AppError('SKIP_TEST_NOT_AVAILABLE')
    }
    return course
  }

  /**
   * テストを始める（ハートを使い、問題を選ぶ）
   */
  async start(userId: string, courseId: string): Promise<StartedSkipTest> {
    const course = await this.findTestCourse(courseId)
    const date = this.today()

    const [unlocked, todays, pool] = await Promise.all([
      this.repository.findUnlockedCourseIds(userId),
      this.repository.findAttemptsOnDate(userId, date),
      this.repository.findProblemSummaries(courseId),
    ])
    if (unlocked.includes(courseId)) throw new AppError('SKIP_TEST_ALREADY_UNLOCKED')
    if (todays.some((a) => a.courseId === courseId)) throw new AppError('SKIP_TEST_ALREADY_TAKEN')
    if (pool.length < SKIP_TEST_QUESTION_COUNT) throw new AppError('SKIP_TEST_NOT_AVAILABLE')

    const picked = pickSkipTestProblems(pool, SKIP_TEST_QUESTION_COUNT, this.random)
    const problemIds = picked.map((p) => p.id)

    let created: { attempt: SkipTestAttempt; hearts: StartedSkipTest['hearts'] }
    try {
      created = await this.repository.runInTransaction(async (tx) => {
        const hearts = await this.heartsService.consumeHearts(userId, SKIP_TEST_HEART_COST, tx)
        const attempt = await this.repository.createAttempt(
          { userId, courseId, date, problemIds, heartsConsumed: SKIP_TEST_HEART_COST },
          tx,
        )
        return { attempt, hearts }
      })
    } catch (error) {
      // 同時に2回始めた: あとのほうはハートを使わずに断る（トランザクションごと戻る）
      if (isUniqueViolation(error)) throw new AppError('SKIP_TEST_ALREADY_TAKEN')
      throw error
    }

    const problems = await this.repository.findProblemsByIds(problemIds)
    const byId = new Map(problems.map((p) => [p.id, p]))
    return {
      attemptId: created.attempt.id,
      courseId,
      courseTitle: course.title,
      date,
      startedAt: created.attempt.startedAt,
      problems: problemIds.map((id, index) => {
        const p = byId.get(id)
        return {
          index,
          sfen: p?.sfen ?? '',
          playerTurn: p?.playerTurn ?? 'black',
          instruction: p?.instruction ?? '',
        }
      }),
      hearts: {
        consumed: created.hearts.consumed,
        remaining: created.hearts.remaining,
        recoveryStartedAt: created.hearts.recoveryStartedAt,
      },
    }
  }

  /** その人の受験中のテスト（なければ・終わっていればエラー。時間が過ぎていたら不合格にしてエラー） */
  private async findOpenAttempt(userId: string, attemptId: string): Promise<SkipTestAttempt> {
    const attempt = await this.repository.findAttemptById(attemptId)
    if (!attempt || attempt.userId !== userId) throw new AppError('SKIP_TEST_ATTEMPT_NOT_FOUND')
    if (attempt.status !== 'in_progress') throw new AppError('SKIP_TEST_ATTEMPT_FINISHED')
    if (this.isExpired(attempt)) {
      await this.repository.finishAttempt(attempt.id, {
        status: 'failed',
        finishedAt: this.now(),
      })
      throw new AppError('SKIP_TEST_ATTEMPT_EXPIRED')
    }
    return attempt
  }

  /**
   * 1問に答える
   *
   * 正解か不正解が決まったら記録する（その問題はもう答えられない）。
   * 2手以上の問題で、ここまで正しければ相手の応手を返す（記録はしない）
   */
  async answer(
    userId: string,
    attemptId: string,
    input: AnswerSkipTestInput,
  ): Promise<SkipTestAnswerResult> {
    const attempt = await this.findOpenAttempt(userId, attemptId)
    const problemIds = toIds(attempt.problemIds)
    if (input.problemIndex !== attempt.answeredCount || input.problemIndex >= problemIds.length) {
      throw new AppError('SKIP_TEST_ANSWER_OUT_OF_ORDER')
    }
    const problemId = problemIds[input.problemIndex] as string
    const problem = await this.repository.findProblemById(problemId)
    // 問題が取り込み直しで消えていたら、その問題は正解の扱いにする（受けた人のせいではないので）
    const judgement: SkipTestJudgement = problem
      ? judgeSkipTestMoves(problem.moveTree, input.moves)
      : { result: 'correct' }

    if (judgement.result === 'continue') {
      return {
        result: 'continue',
        reply: judgement.reply,
        ...(judgement.instruction && { instruction: judgement.instruction }),
        answeredCount: attempt.answeredCount,
        correctCount: attempt.correctCount,
      }
    }

    const isCorrect = judgement.result === 'correct'
    const answers = [...toAnswers(attempt.answers), { problemId, isCorrect }]
    const correctCount = attempt.correctCount + (isCorrect ? 1 : 0)
    const answeredCount = attempt.answeredCount + 1
    const isLast = answeredCount >= problemIds.length

    const outcome = await this.repository.runInTransaction(async (tx) => {
      const written = await this.repository.appendAnswer(
        attempt.id,
        attempt.answeredCount,
        { answers, correctCount },
        tx,
      )
      if (!written) throw new AppError('SKIP_TEST_ANSWER_OUT_OF_ORDER')
      if (!isLast) return null
      return this.finish(tx, userId, attempt, correctCount, answeredCount)
    })

    return {
      result: judgement.result,
      ...(judgement.result === 'correct' && judgement.reply && { reply: judgement.reply }),
      answeredCount,
      correctCount,
      outcome,
    }
  }

  /**
   * 途中でやめる（不合格になる。ハートは戻らない）
   */
  async abandon(userId: string, attemptId: string): Promise<SkipTestOutcome> {
    const attempt = await this.repository.findAttemptById(attemptId)
    if (!attempt || attempt.userId !== userId) throw new AppError('SKIP_TEST_ATTEMPT_NOT_FOUND')
    if (attempt.status !== 'in_progress') throw new AppError('SKIP_TEST_ATTEMPT_FINISHED')
    await this.repository.finishAttempt(attempt.id, { status: 'failed', finishedAt: this.now() })
    return {
      status: 'failed',
      correctCount: attempt.correctCount,
      answeredCount: attempt.answeredCount,
      unlockedCourseIds: [],
      streak: null,
    }
  }

  /** 合否を決めて記録する（トランザクションの中で） */
  private async finish(
    tx: PrismaTransactionClient,
    userId: string,
    attempt: SkipTestAttempt,
    correctCount: number,
    answeredCount: number,
  ): Promise<SkipTestOutcome> {
    const passed =
      answeredCount >= SKIP_TEST_QUESTION_COUNT && isSkipTestPassed(correctCount)
    const status = passed ? 'passed' : 'failed'
    const finished = await this.repository.finishAttempt(
      attempt.id,
      { status, finishedAt: this.now() },
      tx,
    )
    if (!finished) throw new AppError('SKIP_TEST_ATTEMPT_FINISHED')
    if (!passed) {
      return { status, correctCount, answeredCount, unlockedCourseIds: [], streak: null }
    }

    const course = await this.repository.findCourse(attempt.courseId)
    const courseIds = course
      ? await this.repository.findPublishedCourseIdsUpTo(course.order, tx)
      : [attempt.courseId]
    const unlockedCourseIds = courseIds.includes(attempt.courseId)
      ? courseIds
      : [...courseIds, attempt.courseId]
    await this.repository.createUnlocks(userId, unlockedCourseIds, attempt.id, tx)
    const completion = await this.learningService.recordCompletion(
      userId,
      { consumeHeart: false, contentType: 'skip_test', contentId: attempt.id, isCorrect: true },
      tx,
    )
    return { status, correctCount, answeredCount, unlockedCourseIds, streak: completion.streak }
  }

  // ===========================================================================
  // 管理者用
  // ===========================================================================

  /** すべての章と、飛び級テストの対象か・問題の数 */
  async listCoursesForAdmin(): Promise<(SkipTestCourse & { problemCount: number })[]> {
    const courses = await this.repository.findAllCourses()
    const counts = await this.repository.countProblems(courses.map((c) => c.id))
    return courses.map((c) => ({ ...c, problemCount: counts.get(c.id) ?? 0 }))
  }

  /** 章を飛び級テストの対象にする・外す */
  async setEnabled(courseId: string, enabled: boolean): Promise<SkipTestCourse> {
    const course = await this.repository.findCourse(courseId)
    if (!course) throw new AppError('COURSE_NOT_FOUND')
    return this.repository.setEnabled(courseId, enabled)
  }

  /**
   * 問題を取り込む（章ごとに入れ替える）。章はコースの名前で探す（同じ名前が2つ以上あれば取り込まない）
   */
  /**
   * 問題を取り込む（章を名前で探し、章ごとに全部入れ替える）
   * dryRun のときは書き込まず、入る数と差分だけを返す
   */
  async importProblems(
    data: SkipTestExport,
    { dryRun = false }: { dryRun?: boolean } = {},
  ): Promise<SkipTestImportResult[]> {
    const results: SkipTestImportResult[] = []
    for (const item of data.items) {
      const courses = await this.repository.findCoursesByTitle(item.courseTitle)
      if (courses.length !== 1) {
        results.push({
          courseTitle: item.courseTitle,
          courseId: null,
          imported: 0,
          error:
            courses.length === 0
              ? 'この名前の章（コース）がありません'
              : 'この名前の章（コース）が2つ以上あります',
          diff: null,
        })
        continue
      }
      const course = courses[0] as SkipTestCourse
      const [currentSfens, inProgressAttempts] = await Promise.all([
        this.repository.findProblemSfens(course.id),
        this.repository.countInProgressAttempts(course.id),
      ])
      const diff = diffSkipTestProblems(
        currentSfens,
        item.problems.map((p) => p.sfen),
        inProgressAttempts,
      )
      const imported = dryRun
        ? diff.after
        : await this.repository.replaceProblems(
            course.id,
            item.problems.map((p) => ({
              order: p.order,
              sfen: p.sfen,
              playerTurn: p.playerTurn,
              moveTree: p.moveTree as unknown as Prisma.InputJsonValue,
              instruction: p.instruction,
              patternId: p.patternId,
              difficulty: p.difficulty,
            })),
          )
      results.push({ courseTitle: item.courseTitle, courseId: course.id, imported, error: null, diff })
    }
    return results
  }

  /** 結果の一覧（新しい順）。受験中で時間が過ぎたものは failed として返す */
  async listAttempts(query: ListSkipTestAttemptsQuery): Promise<{
    items: (SkipTestAttemptWithRefs & { effectiveStatus: SkipTestStatus })[]
    total: number
    limit: number
    offset: number
    hasMore: boolean
  }> {
    const { items, total } = await this.repository.listAttempts(
      { courseId: query.courseId, status: query.status },
      { limit: query.limit, offset: query.offset },
    )
    return {
      items: items.map((a) => ({ ...a, effectiveStatus: this.effectiveStatus(a) })),
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + items.length < total,
    }
  }
}
