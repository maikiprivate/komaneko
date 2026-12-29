/**
 * 今日の1問サービス（ビジネスロジック）
 *
 * - 日本時間（Asia/Tokyo）の0時に入れ替わる。その日は全員が同じ問題を解く
 * - その日はじめて聞かれたときに問題を選び、daily_problems に保存する（以後はそれを返す）
 * - ハートは使わない
 * - 解答は1人1日1回だけ記録する（2回目以降は記録せず、最初の結果を返す）。
 *   ストリークは学習記録の決まりに合わせ、正解のときだけ数える
 */

import { JST_OFFSET_HOURS, getDateString } from '@komaneko/shared/utils/date'
import { Prisma } from '@prisma/client'

import { AppError } from '../../shared/errors/AppError.js'
import type { LearningService } from '../learning/learning.service.js'
import type { DailyProblemWithContent, DailyRepository } from './daily.repository.js'
import { DAILY_TSUMESHOGI_MOVE_COUNTS, type RecordDailyInput } from './daily.schema.js'
import { RECENT_EXCLUSION_DAYS, selectDailyId, shiftDate } from './daily.selector.js'

/** 今日の1問（取得結果） */
export interface TodayDailyProblem {
  problem: DailyProblemWithContent
  /** その人の解答（まだなら null） */
  result: { isCorrect: boolean } | null
}

/** 解答の記録結果 */
export interface RecordDailyResult {
  /** すでに記録があって、今回は記録しなかった */
  alreadyRecorded: boolean
  result: { isCorrect: boolean }
  streak: {
    currentCount: number
    longestCount: number
    updated: boolean
    isNewRecord: boolean
  }
  completedDates: string[]
}

type LearningServiceLike = Pick<LearningService, 'recordCompletion' | 'getStreak'>

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
}

/** 日本時間の日付（"YYYY-MM-DD"） */
export function getJstDateString(now: Date): string {
  return getDateString(now, JST_OFFSET_HOURS)
}

export class DailyService {
  constructor(
    private repository: DailyRepository,
    private learningService: LearningServiceLike,
    private now: () => Date = () => new Date(),
  ) {}

  /**
   * 今日の1問を返す（その人の解答の有無つき）
   */
  async getToday(userId: string): Promise<TodayDailyProblem> {
    const date = getJstDateString(this.now())
    const problem = await this.getOrAssign(date)
    const result = await this.repository.findRecord(userId, problem.id)
    return { problem, result }
  }

  /**
   * 日付の問題を返す。まだ決まっていなければ選んで保存する
   */
  async getOrAssign(date: string): Promise<DailyProblemWithContent> {
    const existing = await this.repository.findByDate(date)
    if (existing) return existing

    const [candidateIds, recentIds] = await Promise.all([
      this.repository.findTsumeshogiCandidateIds(DAILY_TSUMESHOGI_MOVE_COUNTS),
      this.repository.findRecentTsumeshogiIds(shiftDate(date, -RECENT_EXCLUSION_DAYS), date),
    ])
    const tsumeshogiId = selectDailyId(date, candidateIds, recentIds)
    if (!tsumeshogiId) {
      throw new AppError('DAILY_PROBLEM_UNAVAILABLE')
    }

    try {
      return await this.repository.create({ date, contentType: 'tsumeshogi', tsumeshogiId })
    } catch (error) {
      // 同時に聞かれて、ほかのリクエストが先に保存した: そちらを返す
      if (isUniqueViolation(error)) {
        const saved = await this.repository.findByDate(date)
        if (saved) return saved
      }
      throw error
    }
  }

  /**
   * 解答を記録する（ハートは使わない。1日1回だけ）
   *
   * 日付の境目をまたいで解いた人のため、前の日の問題も受け付ける（ストリークは送った日に数える）
   */
  async record(userId: string, input: RecordDailyInput): Promise<RecordDailyResult> {
    const problem = await this.repository.findById(input.dailyProblemId)
    if (!problem) {
      throw new AppError('DAILY_PROBLEM_NOT_FOUND')
    }

    const today = getJstDateString(this.now())
    if (problem.date !== today && problem.date !== shiftDate(today, -1)) {
      throw new AppError('DAILY_PROBLEM_EXPIRED')
    }

    const existing = await this.repository.findRecord(userId, problem.id)
    if (existing) {
      return this.alreadyRecorded(userId, existing)
    }

    try {
      const completion = await this.learningService.recordCompletion(userId, {
        consumeHeart: false,
        contentType: 'daily',
        contentId: problem.id,
        isCorrect: input.isCorrect,
      })
      return {
        alreadyRecorded: false,
        result: { isCorrect: input.isCorrect },
        streak: completion.streak,
        completedDates: completion.completedDates,
      }
    } catch (error) {
      // 同時に2回送られた: 先に入ったほうの結果を返す
      if (isUniqueViolation(error)) {
        const saved = await this.repository.findRecord(userId, problem.id)
        if (saved) return this.alreadyRecorded(userId, saved)
      }
      throw error
    }
  }

  private async alreadyRecorded(
    userId: string,
    result: { isCorrect: boolean },
  ): Promise<RecordDailyResult> {
    const streak = await this.learningService.getStreak(userId)
    return {
      alreadyRecorded: true,
      result: { isCorrect: result.isCorrect },
      streak: {
        currentCount: streak.currentCount,
        longestCount: streak.longestCount,
        updated: false,
        isNewRecord: false,
      },
      completedDates: streak.completedDates,
    }
  }
}
