/**
 * DailyService テスト
 */

import { Prisma } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { DailyProblemWithContent, DailyRepository } from './daily.repository.js'
import { selectDailyId } from './daily.selector.js'
import { DailyService, getJstDateString } from './daily.service.js'

const candidateIds = ['t-1', 't-2', 't-3', 't-4', 't-5']

function makeProblem(date: string, tsumeshogiId: string): DailyProblemWithContent {
  return {
    id: `daily-${date}`,
    date,
    contentType: 'tsumeshogi',
    tsumeshogiId,
    createdAt: new Date(),
    tsumeshogi: {
      id: tsumeshogiId,
      sfen: '4k4/9/4G4/9/9/9/9/9/9 b G2r2b2g4s4n4l18p 1',
      moveCount: 3,
      problemNumber: 1,
      status: 'published',
      solution: [],
      explanation: '',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  }
}

function uniqueError() {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  })
}

const repo = {
  findByDate: vi.fn(),
  findById: vi.fn(),
  create: vi.fn(),
  findTsumeshogiCandidateIds: vi.fn(),
  findRecentTsumeshogiIds: vi.fn(),
  findRecord: vi.fn(),
} satisfies Record<keyof DailyRepository, unknown>

const learningService = {
  recordCompletion: vi.fn(),
  getStreak: vi.fn(),
}

function serviceAt(iso: string) {
  return new DailyService(
    repo as unknown as DailyRepository,
    learningService as never,
    () => new Date(iso),
  )
}

describe('getJstDateString', () => {
  it('日本時間の0時で日付が変わる', () => {
    // 2026-12-29 23:59:59 JST
    expect(getJstDateString(new Date('2026-12-29T14:59:59Z'))).toBe('2026-12-29')
    // 2026-12-30 00:00:00 JST
    expect(getJstDateString(new Date('2026-12-29T15:00:00Z'))).toBe('2026-12-30')
  })
})

describe('DailyService', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    repo.findTsumeshogiCandidateIds.mockResolvedValue(candidateIds)
    repo.findRecentTsumeshogiIds.mockResolvedValue([])
    repo.create.mockImplementation(async (data: { date: string; tsumeshogiId: string }) =>
      makeProblem(data.date, data.tsumeshogiId),
    )
  })

  describe('getToday', () => {
    it('保存済みの問題があればそれを返し、選び直さない', async () => {
      repo.findByDate.mockResolvedValue(makeProblem('2026-12-29', 't-3'))
      repo.findRecord.mockResolvedValue(null)

      const today = await serviceAt('2026-12-29T03:00:00Z').getToday('user-1')

      expect(today.problem.tsumeshogiId).toBe('t-3')
      expect(today.result).toBeNull()
      expect(repo.create).not.toHaveBeenCalled()
    })

    it('まだなければ JST の日付で選んで保存する（日付の境目の直前と直後で別の日になる）', async () => {
      repo.findByDate.mockResolvedValue(null)
      repo.findRecord.mockResolvedValue(null)

      await serviceAt('2026-12-29T14:59:59Z').getToday('user-1')
      await serviceAt('2026-12-29T15:00:00Z').getToday('user-1')

      expect(repo.create).toHaveBeenNthCalledWith(1, {
        date: '2026-12-29',
        contentType: 'tsumeshogi',
        tsumeshogiId: selectDailyId('2026-12-29', candidateIds),
      })
      expect(repo.create).toHaveBeenNthCalledWith(2, {
        date: '2026-12-30',
        contentType: 'tsumeshogi',
        tsumeshogiId: selectDailyId('2026-12-30', candidateIds),
      })
    })

    it('1手詰め・3手詰めを蓄えにして、過去60日に出た問題を外す', async () => {
      repo.findByDate.mockResolvedValue(null)
      repo.findRecord.mockResolvedValue(null)
      const picked = selectDailyId('2026-12-29', candidateIds) as string
      repo.findRecentTsumeshogiIds.mockResolvedValue([picked])

      const today = await serviceAt('2026-12-29T03:00:00Z').getToday('user-1')

      expect(repo.findTsumeshogiCandidateIds).toHaveBeenCalledWith([1, 3])
      expect(repo.findRecentTsumeshogiIds).toHaveBeenCalledWith('2026-10-30', '2026-12-29')
      expect(today.problem.tsumeshogiId).not.toBe(picked)
    })

    it('同時に保存されたら（P2002）、先に保存されたほうを返す', async () => {
      repo.findByDate
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(makeProblem('2026-12-29', 't-5'))
      repo.create.mockRejectedValue(uniqueError())
      repo.findRecord.mockResolvedValue(null)

      const today = await serviceAt('2026-12-29T03:00:00Z').getToday('user-1')
      expect(today.problem.tsumeshogiId).toBe('t-5')
    })

    it('解答済みなら結果を返す', async () => {
      repo.findByDate.mockResolvedValue(makeProblem('2026-12-29', 't-3'))
      repo.findRecord.mockResolvedValue({ isCorrect: false })

      const today = await serviceAt('2026-12-29T03:00:00Z').getToday('user-1')
      expect(today.result).toEqual({ isCorrect: false })
    })

    it('蓄えが空なら DAILY_PROBLEM_UNAVAILABLE', async () => {
      repo.findByDate.mockResolvedValue(null)
      repo.findTsumeshogiCandidateIds.mockResolvedValue([])

      await expect(serviceAt('2026-12-29T03:00:00Z').getToday('user-1')).rejects.toMatchObject({
        code: 'DAILY_PROBLEM_UNAVAILABLE',
      })
    })
  })

  describe('record', () => {
    const streak = { currentCount: 3, longestCount: 5, updated: true, isNewRecord: false }

    beforeEach(() => {
      repo.findById.mockResolvedValue(makeProblem('2026-12-29', 't-3'))
      learningService.recordCompletion.mockResolvedValue({
        streak,
        hearts: null,
        completedDates: ['2026-12-29', '2026-12-28', '2026-12-27'],
      })
      learningService.getStreak.mockResolvedValue({
        currentCount: 3,
        longestCount: 5,
        lastActiveDate: '2026-12-29',
        updatedToday: true,
        completedDates: ['2026-12-29', '2026-12-28', '2026-12-27'],
      })
    })

    it('はじめての解答: ハートを使わずに学習記録を作る', async () => {
      repo.findRecord.mockResolvedValue(null)

      const result = await serviceAt('2026-12-29T03:00:00Z').record('user-1', {
        dailyProblemId: 'daily-2026-12-29',
        isCorrect: true,
      })

      expect(learningService.recordCompletion).toHaveBeenCalledWith('user-1', {
        consumeHeart: false,
        contentType: 'daily',
        contentId: 'daily-2026-12-29',
        isCorrect: true,
      })
      expect(result).toEqual({
        alreadyRecorded: false,
        result: { isCorrect: true },
        streak,
        completedDates: ['2026-12-29', '2026-12-28', '2026-12-27'],
      })
    })

    it('2回目の送信は記録せず、最初の結果とストリークを返す（updated は false）', async () => {
      repo.findRecord.mockResolvedValue({ isCorrect: true })

      const result = await serviceAt('2026-12-29T03:00:00Z').record('user-1', {
        dailyProblemId: 'daily-2026-12-29',
        isCorrect: false,
      })

      expect(learningService.recordCompletion).not.toHaveBeenCalled()
      expect(result.alreadyRecorded).toBe(true)
      expect(result.result).toEqual({ isCorrect: true })
      expect(result.streak).toEqual({
        currentCount: 3,
        longestCount: 5,
        updated: false,
        isNewRecord: false,
      })
    })

    it('同時に2回送られて一意制約（P2002）で失敗したら、先の結果を返す', async () => {
      repo.findRecord.mockResolvedValueOnce(null).mockResolvedValueOnce({ isCorrect: true })
      learningService.recordCompletion.mockRejectedValue(uniqueError())

      const result = await serviceAt('2026-12-29T03:00:00Z').record('user-1', {
        dailyProblemId: 'daily-2026-12-29',
        isCorrect: true,
      })

      expect(result.alreadyRecorded).toBe(true)
      expect(result.streak.updated).toBe(false)
    })

    it('日付をまたいだ直後なら、前の日の問題も受け付ける', async () => {
      repo.findRecord.mockResolvedValue(null)

      // 2026-12-30 00:01 JST
      const result = await serviceAt('2026-12-29T15:01:00Z').record('user-1', {
        dailyProblemId: 'daily-2026-12-29',
        isCorrect: true,
      })
      expect(result.alreadyRecorded).toBe(false)
    })

    it('2日以上前の問題は DAILY_PROBLEM_EXPIRED', async () => {
      await expect(
        serviceAt('2026-12-31T03:00:00Z').record('user-1', {
          dailyProblemId: 'daily-2026-12-29',
          isCorrect: true,
        }),
      ).rejects.toMatchObject({ code: 'DAILY_PROBLEM_EXPIRED' })
      expect(learningService.recordCompletion).not.toHaveBeenCalled()
    })

    it('ない問題は DAILY_PROBLEM_NOT_FOUND', async () => {
      repo.findById.mockResolvedValue(null)
      await expect(
        serviceAt('2026-12-29T03:00:00Z').record('user-1', {
          dailyProblemId: 'nope',
          isCorrect: true,
        }),
      ).rejects.toMatchObject({ code: 'DAILY_PROBLEM_NOT_FOUND' })
    })
  })
})
