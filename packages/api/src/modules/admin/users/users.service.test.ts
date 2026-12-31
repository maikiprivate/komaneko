/**
 * ユーザー 管理サービスのテスト
 */

import { describe, expect, it, vi } from 'vitest'

import type { AdminUsersRepository, CourseShape, UserRow } from './users.repository.js'
import { listUsersQuerySchema } from './users.schema.js'
import {
  AdminUsersService,
  computeHearts,
  computeLessonProgress,
  computeStreak,
} from './users.service.js'

const HOUR = 60 * 60 * 1000
// 2026-12-31 12:00 JST
const NOW = new Date('2026-12-31T03:00:00Z')

function makeRepository(overrides: Partial<AdminUsersRepository> = {}): AdminUsersRepository {
  return {
    findUsers: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    findUserById: vi.fn().mockResolvedValue(null),
    findCompletedLessonIds: vi.fn().mockResolvedValue([]),
    findCompletedDates: vi.fn().mockResolvedValue([]),
    findLessonCompletions: vi.fn().mockResolvedValue([]),
    findCourseShapes: vi.fn().mockResolvedValue([]),
    findSkipAttempts: vi.fn().mockResolvedValue([]),
    findSkipUnlocks: vi.fn().mockResolvedValue([]),
    findTsumeshogiRecords: vi
      .fn()
      .mockResolvedValue({ items: [], summary: { total: 0, correct: 0, solvedProblems: 0 } }),
    findDailyRecords: vi.fn().mockResolvedValue({ items: [], summary: { total: 0, correct: 0 } }),
    findFeedbacks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    ...overrides,
  }
}

function user(id: string, extra: Partial<UserRow> = {}): UserRow {
  return {
    id,
    username: `user-${id}`,
    email: `${id}@example.com`,
    role: 'user',
    isAnonymous: false,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    lastActiveAt: null,
    hearts: null,
    ...extra,
  }
}

const COURSES: CourseShape[] = [
  {
    id: 'c1',
    title: '駒の動き',
    order: 1,
    status: 'published',
    sections: [
      {
        lessons: [
          { id: 'l1', title: '歩' },
          { id: 'l2', title: '香' },
        ],
      },
      { lessons: [{ id: 'l3', title: '桂' }] },
    ],
  },
  {
    id: 'c2',
    title: 'ルール',
    order: 2,
    status: 'draft',
    sections: [{ lessons: [{ id: 'l4', title: '王手' }] }],
  },
]

describe('computeHearts', () => {
  it('ハートの行がなければ既定の10個（満タン）', () => {
    expect(computeHearts(null, NOW)).toEqual({
      current: 10,
      max: 10,
      nextRecoveryAt: null,
      isDefault: true,
    })
  })

  it('回復を足し、次に回復する時刻を出す', () => {
    const start = new Date(NOW.getTime() - 2.5 * HOUR)
    const view = computeHearts({ count: 3, maxCount: 10, recoveryStartedAt: start }, NOW)
    expect(view.current).toBe(5)
    expect(view.nextRecoveryAt).toEqual(new Date(start.getTime() + 3 * HOUR))
    expect(view.isDefault).toBe(false)
  })

  it('満タンまで回復していたら次の時刻はない', () => {
    const start = new Date(NOW.getTime() - 20 * HOUR)
    const view = computeHearts({ count: 2, maxCount: 10, recoveryStartedAt: start }, NOW)
    expect(view).toMatchObject({ current: 10, nextRecoveryAt: null })
  })
})

describe('computeStreak', () => {
  it('今日まで続いている日数と最長、最後の日', () => {
    const dates = [
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-30',
      '2026-12-31',
    ]
    expect(computeStreak(dates, NOW)).toEqual({
      current: 2,
      longest: 4,
      lastCompletedDate: '2026-12-31',
    })
  })

  it('昨日までなら続いている。おとといまでなら0', () => {
    expect(computeStreak(['2026-12-29', '2026-12-30'], NOW).current).toBe(2)
    expect(computeStreak(['2026-12-28', '2026-12-29'], NOW).current).toBe(0)
  })

  it('記録がなければ0', () => {
    expect(computeStreak([], NOW)).toEqual({ current: 0, longest: 0, lastCompletedDate: null })
  })
})

describe('computeLessonProgress', () => {
  it('コースごとの完了数と最後に終えたレッスン。やり直しは1つに数える', () => {
    const result = computeLessonProgress(
      COURSES,
      [
        {
          lessonId: 'l2',
          correctCount: 3,
          completionSeconds: 60,
          createdAt: new Date('2026-12-30T00:00:00Z'),
        },
        {
          lessonId: 'l1',
          correctCount: 3,
          completionSeconds: 60,
          createdAt: new Date('2026-12-29T00:00:00Z'),
        },
        {
          lessonId: 'l1',
          correctCount: 2,
          completionSeconds: 90,
          createdAt: new Date('2026-12-28T00:00:00Z'),
        },
        {
          lessonId: 'gone',
          correctCount: 1,
          completionSeconds: null,
          createdAt: new Date('2026-12-31T00:00:00Z'),
        },
      ],
      new Set(['c2']),
    )
    expect(result.completedLessons).toBe(2)
    expect(result.completionCount).toBe(3)
    expect(result.missingLessons).toBe(1)
    expect(result.lastLesson).toMatchObject({
      lessonId: 'l2',
      title: '香',
      courseTitle: '駒の動き',
    })
    expect(result.courses).toEqual([
      {
        courseId: 'c1',
        title: '駒の動き',
        status: 'published',
        totalLessons: 3,
        completedLessons: 2,
        skipUnlocked: false,
        lastLesson: { lessonId: 'l2', title: '香', completedAt: new Date('2026-12-30T00:00:00Z') },
      },
      {
        courseId: 'c2',
        title: 'ルール',
        status: 'draft',
        totalLessons: 1,
        completedLessons: 0,
        skipUnlocked: true,
        lastLesson: null,
      },
    ])
  })
})

describe('AdminUsersService.list', () => {
  it('1ページ分のユーザーに、ハート・連続記録・レッスンの完了数を足す', async () => {
    const repo = makeRepository({
      findUsers: vi.fn().mockResolvedValue({
        items: [
          user('a', {
            hearts: { count: 4, maxCount: 10, recoveryStartedAt: new Date(NOW.getTime() - HOUR) },
          }),
          user('b'),
        ],
        total: 41,
      }),
      findCompletedLessonIds: vi.fn().mockResolvedValue([
        { userId: 'a', lessonId: 'l1' },
        { userId: 'a', lessonId: 'l2' },
        { userId: 'b', lessonId: 'l1' },
      ]),
      findCompletedDates: vi.fn().mockResolvedValue([
        { userId: 'a', date: '2026-12-30' },
        { userId: 'a', date: '2026-12-31' },
      ]),
    })
    const service = new AdminUsersService(repo, () => NOW)
    const query = listUsersQuerySchema.parse({ q: ' taro ', page: '2', perPage: '20' })

    const result = await service.list(query)

    expect(repo.findUsers).toHaveBeenCalledWith({
      q: 'taro',
      kind: 'all',
      sort: 'createdAt',
      order: 'desc',
      page: 2,
      perPage: 20,
    })
    expect(repo.findCompletedLessonIds).toHaveBeenCalledWith(['a', 'b'])
    expect(result).toMatchObject({ page: 2, perPage: 20, total: 41, totalPages: 3 })
    expect(result.items[0]).toMatchObject({
      id: 'a',
      email: 'a@example.com',
      isAnonymous: false,
      hearts: { current: 5, max: 10 },
      streak: { current: 2, longest: 2 },
      completedLessons: 2,
    })
    expect(result.items[1]).toMatchObject({
      id: 'b',
      hearts: { current: 10, isDefault: true },
      streak: { current: 0 },
      completedLessons: 1,
    })
  })

  it('ゲストだけ・登録した人だけに絞れる', async () => {
    expect(listUsersQuerySchema.parse({ kind: 'guest' }).kind).toBe('guest')
    expect(listUsersQuerySchema.parse({ kind: 'registered' }).kind).toBe('registered')
    expect(listUsersQuerySchema.safeParse({ kind: 'nobody' }).success).toBe(false)
  })

  it('だれもいなければ1ページ（0件）', async () => {
    const service = new AdminUsersService(makeRepository(), () => NOW)
    const result = await service.list(listUsersQuerySchema.parse({}))
    expect(result).toMatchObject({ items: [], total: 0, totalPages: 1, page: 1, perPage: 20 })
  })
})

describe('AdminUsersService.getDetail', () => {
  it('いない人は USER_NOT_FOUND', async () => {
    const service = new AdminUsersService(makeRepository(), () => NOW)
    await expect(service.getDetail('nobody')).rejects.toMatchObject({ code: 'USER_NOT_FOUND' })
  })

  it('1人の中身をまとめる', async () => {
    const repo = makeRepository({
      findUserById: vi.fn().mockResolvedValue(user('a', { lastActiveAt: NOW })),
      findCompletedDates: vi.fn().mockResolvedValue([{ userId: 'a', date: '2026-12-31' }]),
      findCourseShapes: vi.fn().mockResolvedValue(COURSES),
      findLessonCompletions: vi
        .fn()
        .mockResolvedValue([
          { lessonId: 'l3', correctCount: 1, completionSeconds: 30, createdAt: NOW },
        ]),
      findSkipUnlocks: vi
        .fn()
        .mockResolvedValue([{ courseId: 'c1', courseTitle: '駒の動き', createdAt: NOW }]),
      findTsumeshogiRecords: vi.fn().mockResolvedValue({
        items: [
          { tsumeshogiId: 't1', moveCount: 3, problemNumber: 5, isCorrect: true, createdAt: NOW },
        ],
        summary: { total: 4, correct: 3, solvedProblems: 2 },
      }),
      findDailyRecords: vi.fn().mockResolvedValue({
        items: [
          { date: '2026-12-31', isCorrect: false, moveCount: 1, problemNumber: 2, createdAt: NOW },
        ],
        summary: { total: 1, correct: 0 },
      }),
      findFeedbacks: vi.fn().mockResolvedValue({
        items: [
          {
            id: 'f1',
            kind: 'general',
            rating: null,
            lessonId: null,
            lessonTitle: null,
            message: 'たのしい',
            createdAt: NOW,
          },
        ],
        total: 1,
      }),
    })
    const service = new AdminUsersService(repo, () => NOW)

    const detail = await service.getDetail('a')

    expect(repo.findCompletedDates).toHaveBeenCalledWith(['a'])
    expect(detail.account).toMatchObject({ id: 'a', email: 'a@example.com', lastActiveAt: NOW })
    expect(detail.streak).toEqual({ current: 1, longest: 1, lastCompletedDate: '2026-12-31' })
    expect(detail.lessons.courses[0]).toMatchObject({
      completedLessons: 1,
      skipUnlocked: true,
      lastLesson: { lessonId: 'l3' },
    })
    expect(detail.skipTest.unlocks).toHaveLength(1)
    expect(detail.tsumeshogi.summary).toEqual({ total: 4, correct: 3, solvedProblems: 2 })
    expect(detail.daily.recent[0]).toMatchObject({ date: '2026-12-31', isCorrect: false })
    expect(detail.feedbacks).toMatchObject({ total: 1, items: [{ id: 'f1' }] })
  })
})

describe('listUsersQuerySchema', () => {
  it('知らない並べ替えや大きすぎるページは通さない', () => {
    expect(listUsersQuerySchema.safeParse({ sort: 'hearts' }).success).toBe(false)
    expect(listUsersQuerySchema.safeParse({ perPage: '500' }).success).toBe(false)
    expect(listUsersQuerySchema.safeParse({ page: '0' }).success).toBe(false)
  })

  it('空の検索語は付けない', () => {
    expect(listUsersQuerySchema.parse({ q: '   ' }).q).toBeUndefined()
  })
})
