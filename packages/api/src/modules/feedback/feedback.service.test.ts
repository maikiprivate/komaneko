/**
 * FeedbackService テスト
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { FeedbackRepository } from './feedback.repository.js'
import { FEEDBACK_HOURLY_LIMIT } from './feedback.schema.js'
import { FeedbackService } from './feedback.service.js'

const NOW = new Date('2026-12-29T12:00:00Z')

const repo = {
  create: vi.fn(),
  findById: vi.fn(),
  update: vi.fn(),
  countByUserSince: vi.fn(),
  findLessonTitle: vi.fn(),
  findMany: vi.fn(),
  findLessons: vi.fn(),
} satisfies Record<keyof FeedbackRepository, unknown>

function createService() {
  return new FeedbackService(repo as unknown as FeedbackRepository, () => NOW)
}

beforeEach(() => {
  vi.resetAllMocks()
  repo.countByUserSince.mockResolvedValue(0)
  repo.create.mockImplementation(async (data) => ({ id: 'fb-1', createdAt: NOW, ...data }))
})

describe('FeedbackService.submit', () => {
  it('設定画面からのご意見を保存する（レッスンと評価は空）', async () => {
    const result = await createService().submit('user-1', {
      kind: 'general',
      message: 'たのしいです',
      appVersion: '1.0.0',
      platform: 'ios',
    })

    expect(result).toEqual({ id: 'fb-1', createdAt: NOW })
    expect(repo.findLessonTitle).not.toHaveBeenCalled()
    expect(repo.create).toHaveBeenCalledWith({
      userId: 'user-1',
      kind: 'general',
      rating: null,
      lessonId: null,
      lessonTitle: null,
      message: 'たのしいです',
      appVersion: '1.0.0',
      platform: 'ios',
    })
  })

  it('レッスンのあとのご意見は、送られたときのレッスン名を一緒に保存する', async () => {
    repo.findLessonTitle.mockResolvedValue('歩の動き')

    await createService().submit('user-1', {
      kind: 'lesson',
      lessonId: 'lesson-1',
      rating: 'confusing',
      message: '',
    })

    expect(repo.findLessonTitle).toHaveBeenCalledWith('lesson-1')
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'lesson',
        rating: 'confusing',
        lessonId: 'lesson-1',
        lessonTitle: '歩の動き',
        message: '',
        appVersion: null,
        platform: null,
      }),
    )
  })

  it('ないレッスンへのご意見は LESSON_NOT_FOUND', async () => {
    repo.findLessonTitle.mockResolvedValue(null)

    await expect(
      createService().submit('user-1', {
        kind: 'lesson',
        lessonId: 'missing',
        rating: 'good',
        message: '',
      }),
    ).rejects.toMatchObject({ code: 'LESSON_NOT_FOUND' })
    expect(repo.create).not.toHaveBeenCalled()
  })

  it('1時間に送れる数をこえると FEEDBACK_RATE_LIMITED（保存しない）', async () => {
    repo.countByUserSince.mockResolvedValue(FEEDBACK_HOURLY_LIMIT)

    await expect(
      createService().submit('user-1', { kind: 'general', message: 'a' }),
    ).rejects.toMatchObject({ code: 'FEEDBACK_RATE_LIMITED', statusCode: 429 })
    expect(repo.create).not.toHaveBeenCalled()
  })

  it('上限の1つ手前までは送れる。数えるのは直近1時間', async () => {
    repo.countByUserSince.mockResolvedValue(FEEDBACK_HOURLY_LIMIT - 1)

    await createService().submit('user-1', { kind: 'general', message: 'a' })

    expect(repo.countByUserSince).toHaveBeenCalledWith('user-1', new Date('2026-12-29T11:00:00Z'))
    expect(repo.create).toHaveBeenCalled()
  })
})

describe('FeedbackService.update', () => {
  function stored(overrides: Record<string, unknown> = {}) {
    return {
      id: 'fb-1',
      userId: 'user-1',
      kind: 'lesson',
      rating: 'good',
      lessonId: 'lesson-1',
      lessonTitle: '歩の動き',
      message: '',
      appVersion: null,
      platform: null,
      createdAt: new Date('2026-12-29T11:30:00Z'),
      ...overrides,
    }
  }

  beforeEach(() => {
    repo.update.mockImplementation(async (id, data) => ({ ...stored(), id, ...data }))
  })

  it('レッスンのあとのご意見に、ひとことを書き足す', async () => {
    repo.findById.mockResolvedValue(stored())

    await createService().update('user-1', 'fb-1', { message: '飛車の説明が早かった' })

    expect(repo.update).toHaveBeenCalledWith('fb-1', { message: '飛車の説明が早かった' })
  })

  it('評価を付け直せる', async () => {
    repo.findById.mockResolvedValue(stored())

    await createService().update('user-1', 'fb-1', { rating: 'confusing' })

    expect(repo.update).toHaveBeenCalledWith('fb-1', { rating: 'confusing' })
  })

  it('ほかの人のご意見は FEEDBACK_NOT_FOUND', async () => {
    repo.findById.mockResolvedValue(stored({ userId: 'user-2' }))

    await expect(createService().update('user-1', 'fb-1', { message: 'a' })).rejects.toMatchObject({
      code: 'FEEDBACK_NOT_FOUND',
    })
    expect(repo.update).not.toHaveBeenCalled()
  })

  it('ないご意見は FEEDBACK_NOT_FOUND', async () => {
    repo.findById.mockResolvedValue(null)

    await expect(
      createService().update('user-1', 'missing', { message: 'a' }),
    ).rejects.toMatchObject({ code: 'FEEDBACK_NOT_FOUND' })
  })

  it('送ってから1時間をすぎると書き直せない', async () => {
    repo.findById.mockResolvedValue(stored({ createdAt: new Date('2026-12-29T10:59:59Z') }))

    await expect(createService().update('user-1', 'fb-1', { message: 'a' })).rejects.toMatchObject({
      code: 'FEEDBACK_EDIT_EXPIRED',
    })
    expect(repo.update).not.toHaveBeenCalled()
  })

  it('設定画面からのご意見には評価を付けられず、本文を空にできない', async () => {
    repo.findById.mockResolvedValue(stored({ kind: 'general', rating: null, message: 'よい' }))

    await expect(
      createService().update('user-1', 'fb-1', { rating: 'good' }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    await expect(createService().update('user-1', 'fb-1', { message: '' })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    })
    expect(repo.update).not.toHaveBeenCalled()
  })
})

describe('FeedbackService.list', () => {
  it('絞り込みとページをリポジトリに渡し、続きがあるかを返す', async () => {
    repo.findMany.mockResolvedValue({ items: [{ id: 'a' }, { id: 'b' }], total: 5 })

    const result = await createService().list({
      kind: 'lesson',
      lessonId: 'lesson-1',
      limit: 2,
      offset: 2,
    })

    expect(repo.findMany).toHaveBeenCalledWith(
      { kind: 'lesson', lessonId: 'lesson-1' },
      { limit: 2, offset: 2 },
    )
    expect(result).toMatchObject({ total: 5, limit: 2, offset: 2, hasMore: true })
  })

  it('最後のページでは hasMore が false', async () => {
    repo.findMany.mockResolvedValue({ items: [{ id: 'e' }], total: 5 })

    const result = await createService().list({ limit: 2, offset: 4 })

    expect(result.hasMore).toBe(false)
  })
})
