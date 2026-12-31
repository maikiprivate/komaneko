/**
 * SkipTestService テスト
 */

import type { SkipTestAttempt, SkipTestProblem } from '@prisma/client'
import { Prisma } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AppError } from '../../shared/errors/AppError.js'
import type { SkipTestCourse, SkipTestRepository } from './skip-test.repository.js'
import { SkipTestService } from './skip-test.service.js'

const NOW = '2026-12-30T03:00:00Z' // JST 2026-12-30 12:00
const TODAY = '2026-12-30'

const course = (over: Partial<SkipTestCourse> = {}): SkipTestCourse => ({
  id: 'c2',
  title: '王手と詰み',
  order: 2,
  status: 'published',
  skipTestEnabled: true,
  ...over,
})

/** 蓄え: 型 a・b・c を 4 問ずつ */
const pool = ['a', 'b', 'c'].flatMap((patternId) =>
  Array.from({ length: 4 }, (_, i) => ({ id: `${patternId}${i}`, patternId, difficulty: 2 })),
)

const problem = (id: string, moveTree: unknown = [['5c5b']]): SkipTestProblem => ({
  id,
  courseId: 'c2',
  order: 1,
  sfen: '4k4/9/4G4/9/9/9/9/9/9 b G 1',
  playerTurn: 'black',
  moveTree: moveTree as Prisma.JsonValue,
  instruction: '詰ますにゃ',
  patternId: 'a',
  difficulty: 2,
  createdAt: new Date(),
})

const attempt = (over: Partial<SkipTestAttempt> = {}): SkipTestAttempt => ({
  id: 'att-1',
  userId: 'user-1',
  courseId: 'c2',
  date: TODAY,
  status: 'in_progress',
  problemIds: pool.slice(0, 10).map((p) => p.id),
  answers: [],
  answeredCount: 0,
  correctCount: 0,
  heartsConsumed: 5,
  startedAt: new Date('2026-12-30T02:50:00Z'),
  finishedAt: null,
  learningRecordId: null,
  ...over,
})

const TX = { tx: true } as never

const repo = {
  runInTransaction: vi.fn(),
  findEnabledCourses: vi.fn(),
  findCourse: vi.fn(),
  findPublishedCourseIdsUpTo: vi.fn(),
  countProblems: vi.fn(),
  findProblemSummaries: vi.fn(),
  findProblemsByIds: vi.fn(),
  findProblemById: vi.fn(),
  findAttemptsOnDate: vi.fn(),
  findAttemptById: vi.fn(),
  createAttempt: vi.fn(),
  appendAnswer: vi.fn(),
  finishAttempt: vi.fn(),
  findUnlockedCourseIds: vi.fn(),
  createUnlocks: vi.fn(),
  findAllCourses: vi.fn(),
  setEnabled: vi.fn(),
  findCoursesByTitle: vi.fn(),
  replaceProblems: vi.fn(),
  findProblemSfens: vi.fn(),
  countInProgressAttempts: vi.fn(),
  listAttempts: vi.fn(),
} satisfies Record<keyof SkipTestRepository, unknown>

const hearts = { consumeHearts: vi.fn() }
const learning = { recordCompletion: vi.fn() }

function serviceAt(iso = NOW, random = () => 0.42) {
  return new SkipTestService(
    repo as unknown as SkipTestRepository,
    hearts,
    learning as never,
    () => new Date(iso),
    random,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  repo.runInTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(TX))
  repo.findCourse.mockResolvedValue(course())
  repo.findUnlockedCourseIds.mockResolvedValue([])
  repo.findAttemptsOnDate.mockResolvedValue([])
  repo.findProblemSummaries.mockResolvedValue(pool)
  repo.findProblemsByIds.mockImplementation(async (ids: string[]) => ids.map((id) => problem(id)))
  repo.createAttempt.mockImplementation(async (data: Partial<SkipTestAttempt>) =>
    attempt({ ...data, startedAt: new Date(NOW) }),
  )
  hearts.consumeHearts.mockResolvedValue({
    consumed: 5,
    remaining: 5,
    recoveryStartedAt: new Date(NOW),
  })
  repo.appendAnswer.mockResolvedValue(true)
  repo.finishAttempt.mockResolvedValue(true)
  repo.findPublishedCourseIdsUpTo.mockResolvedValue(['c1', 'c2'])
  learning.recordCompletion.mockResolvedValue({
    streak: { currentCount: 3, longestCount: 3, updated: true, isNewRecord: true },
    hearts: null,
    completedDates: [TODAY],
  })
})

describe('getCourses', () => {
  it('対象の章ごとに、受けられるか・開いているか・今日の受験を返す', async () => {
    repo.findEnabledCourses.mockResolvedValue([course({ id: 'c1', order: 1 }), course()])
    repo.countProblems.mockResolvedValue(new Map([['c1', 36]]))
    repo.findUnlockedCourseIds.mockResolvedValue(['c1'])
    repo.findAttemptsOnDate.mockResolvedValue([attempt({ status: 'failed', correctCount: 7 })])

    const courses = await serviceAt().getCourses('user-1')

    expect(repo.findAttemptsOnDate).toHaveBeenCalledWith('user-1', TODAY)
    expect(courses).toEqual([
      expect.objectContaining({ courseId: 'c1', available: true, unlocked: true, today: null }),
      expect.objectContaining({
        courseId: 'c2',
        available: false,
        unlocked: false,
        today: { attemptId: 'att-1', status: 'failed', answeredCount: 0, correctCount: 7 },
      }),
    ])
  })

  it('始めてから時間が過ぎた受験中のテストは不合格として返す', async () => {
    repo.findEnabledCourses.mockResolvedValue([course()])
    repo.countProblems.mockResolvedValue(new Map([['c2', 36]]))
    repo.findAttemptsOnDate.mockResolvedValue([
      attempt({ startedAt: new Date('2026-12-30T01:00:00Z') }),
    ])
    const [c] = await serviceAt().getCourses('user-1')
    expect(c?.today?.status).toBe('failed')
  })

  it('日付は日本時間の0時で切り替わる', async () => {
    repo.findEnabledCourses.mockResolvedValue([])
    repo.countProblems.mockResolvedValue(new Map())
    await serviceAt('2026-12-30T14:59:59Z').getCourses('u')
    await serviceAt('2026-12-30T15:00:00Z').getCourses('u')
    expect(repo.findAttemptsOnDate).toHaveBeenNthCalledWith(1, 'u', '2026-12-30')
    expect(repo.findAttemptsOnDate).toHaveBeenNthCalledWith(2, 'u', '2026-12-31')
  })
})

describe('start', () => {
  it('ハートを5つ使い、10問を選んで受験を作る。正解の手順は返さない', async () => {
    const started = await serviceAt().start('user-1', 'c2')

    expect(hearts.consumeHearts).toHaveBeenCalledWith('user-1', 5, TX)
    const created = repo.createAttempt.mock.calls[0]?.[0]
    expect(created).toMatchObject({ userId: 'user-1', courseId: 'c2', date: TODAY, heartsConsumed: 5 })
    expect(created.problemIds).toHaveLength(10)
    expect(new Set(created.problemIds).size).toBe(10)
    expect(repo.createAttempt.mock.calls[0]?.[1]).toBe(TX)

    expect(started.problems).toHaveLength(10)
    expect(started.problems[0]).toEqual({
      index: 0,
      sfen: problem('x').sfen,
      playerTurn: 'black',
      instruction: '詰ますにゃ',
    })
    expect(JSON.stringify(started)).not.toContain('moveTree')
    expect(JSON.stringify(started)).not.toContain('5c5b')
    expect(started.hearts.remaining).toBe(5)
  })

  it('乱数がちがえば、ちがう10問になる', async () => {
    const ids = async (r: number) => {
      repo.createAttempt.mockClear()
      let x = r
      await serviceAt(NOW, () => {
        x = (x * 9301 + 49297) % 233280
        return x / 233280
      }).start('user-1', 'c2')
      return (repo.createAttempt.mock.calls[0]?.[0].problemIds as string[]).slice().sort().join()
    }
    const all = new Set([await ids(1), await ids(2), await ids(3), await ids(4)])
    expect(all.size).toBeGreaterThan(1)
  })

  it('対象でない・公開していない・ない章は SKIP_TEST_NOT_AVAILABLE（ハートは使わない）', async () => {
    for (const c of [course({ skipTestEnabled: false }), course({ status: 'draft' }), null]) {
      repo.findCourse.mockResolvedValueOnce(c)
      await expect(serviceAt().start('user-1', 'c2')).rejects.toMatchObject({
        code: 'SKIP_TEST_NOT_AVAILABLE',
      })
    }
    expect(hearts.consumeHearts).not.toHaveBeenCalled()
  })

  it('問題が10問に足りなければ SKIP_TEST_NOT_AVAILABLE', async () => {
    repo.findProblemSummaries.mockResolvedValue(pool.slice(0, 9))
    await expect(serviceAt().start('user-1', 'c2')).rejects.toMatchObject({
      code: 'SKIP_TEST_NOT_AVAILABLE',
    })
    expect(hearts.consumeHearts).not.toHaveBeenCalled()
  })

  it('今日もう受けた章は SKIP_TEST_ALREADY_TAKEN（途中でやめたものも）', async () => {
    repo.findAttemptsOnDate.mockResolvedValue([attempt()])
    await expect(serviceAt().start('user-1', 'c2')).rejects.toMatchObject({
      code: 'SKIP_TEST_ALREADY_TAKEN',
    })
    expect(hearts.consumeHearts).not.toHaveBeenCalled()
  })

  it('ほかの章を今日受けていても受けられる', async () => {
    repo.findAttemptsOnDate.mockResolvedValue([attempt({ courseId: 'c1' })])
    await expect(serviceAt().start('user-1', 'c2')).resolves.toBeDefined()
  })

  it('もう開いている章は SKIP_TEST_ALREADY_UNLOCKED', async () => {
    repo.findUnlockedCourseIds.mockResolvedValue(['c2'])
    await expect(serviceAt().start('user-1', 'c2')).rejects.toMatchObject({
      code: 'SKIP_TEST_ALREADY_UNLOCKED',
    })
  })

  it('ハートが足りなければ NO_HEARTS_LEFT（受験は作らない）', async () => {
    hearts.consumeHearts.mockRejectedValue(new AppError('NO_HEARTS_LEFT'))
    await expect(serviceAt().start('user-1', 'c2')).rejects.toMatchObject({
      code: 'NO_HEARTS_LEFT',
    })
    expect(repo.createAttempt).not.toHaveBeenCalled()
  })

  it('同時に2回始めたら（P2002）SKIP_TEST_ALREADY_TAKEN', async () => {
    repo.createAttempt.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique', { code: 'P2002', clientVersion: 't' }),
    )
    await expect(serviceAt().start('user-1', 'c2')).rejects.toMatchObject({
      code: 'SKIP_TEST_ALREADY_TAKEN',
    })
  })
})

describe('answer', () => {
  it('正解なら記録して correct（最後の問題でなければ outcome は null）', async () => {
    repo.findAttemptById.mockResolvedValue(attempt())
    repo.findProblemById.mockResolvedValue(problem('a0'))

    const result = await serviceAt().answer('user-1', 'att-1', { problemIndex: 0, moves: ['5c5b'] })

    expect(result).toEqual({ result: 'correct', answeredCount: 1, correctCount: 1, outcome: null })
    expect(repo.findProblemById).toHaveBeenCalledWith('a0')
    expect(repo.appendAnswer).toHaveBeenCalledWith(
      'att-1',
      0,
      { answers: [{ problemId: 'a0', isCorrect: true }], correctCount: 1 },
      TX,
    )
    expect(repo.finishAttempt).not.toHaveBeenCalled()
  })

  it('不正解なら記録して wrong', async () => {
    repo.findAttemptById.mockResolvedValue(attempt())
    repo.findProblemById.mockResolvedValue(problem('a0'))
    const result = await serviceAt().answer('user-1', 'att-1', { problemIndex: 0, moves: ['5c4b'] })
    expect(result).toMatchObject({ result: 'wrong', answeredCount: 1, correctCount: 0 })
  })

  it('2手以上の問題で途中まで正しければ、相手の応手を返し、記録しない', async () => {
    repo.findAttemptById.mockResolvedValue(attempt())
    repo.findProblemById.mockResolvedValue(
      problem('a0', [['2c2b', '3a2b', { move: 'G*3b', instruction: 'つぎで詰むにゃ' }]]),
    )
    const result = await serviceAt().answer('user-1', 'att-1', { problemIndex: 0, moves: ['2c2b'] })
    expect(result).toEqual({
      result: 'continue',
      reply: '3a2b',
      instruction: 'つぎで詰むにゃ',
      answeredCount: 0,
      correctCount: 0,
    })
    expect(repo.appendAnswer).not.toHaveBeenCalled()
  })

  it('10問目で9問以上正解なら合格: その章までの章を開き、連続記録に数える', async () => {
    repo.findAttemptById.mockResolvedValue(attempt({ answeredCount: 9, correctCount: 8 }))
    repo.findProblemById.mockResolvedValue(problem('c1'))

    const result = await serviceAt().answer('user-1', 'att-1', { problemIndex: 9, moves: ['5c5b'] })

    expect(repo.finishAttempt).toHaveBeenCalledWith(
      'att-1',
      { status: 'passed', finishedAt: new Date(NOW) },
      TX,
    )
    expect(repo.findPublishedCourseIdsUpTo).toHaveBeenCalledWith(2, TX)
    expect(repo.createUnlocks).toHaveBeenCalledWith('user-1', ['c1', 'c2'], 'att-1', TX)
    expect(learning.recordCompletion).toHaveBeenCalledWith(
      'user-1',
      { consumeHeart: false, contentType: 'skip_test', contentId: 'att-1', isCorrect: true },
      TX,
    )
    expect(result).toMatchObject({
      result: 'correct',
      answeredCount: 10,
      correctCount: 9,
      outcome: {
        status: 'passed',
        correctCount: 9,
        answeredCount: 10,
        unlockedCourseIds: ['c1', 'c2'],
        streak: { currentCount: 3 },
      },
    })
  })

  it('10問目で8問以下なら不合格: 章は開かず、連続記録にも数えない', async () => {
    repo.findAttemptById.mockResolvedValue(attempt({ answeredCount: 9, correctCount: 8 }))
    repo.findProblemById.mockResolvedValue(problem('c1'))

    const result = await serviceAt().answer('user-1', 'att-1', { problemIndex: 9, moves: ['1a1b'] })

    expect(repo.finishAttempt).toHaveBeenCalledWith(
      'att-1',
      { status: 'failed', finishedAt: new Date(NOW) },
      TX,
    )
    expect(repo.createUnlocks).not.toHaveBeenCalled()
    expect(learning.recordCompletion).not.toHaveBeenCalled()
    expect(result).toMatchObject({ outcome: { status: 'failed', correctCount: 8 } })
  })

  it('答える問題の順番がちがえば SKIP_TEST_ANSWER_OUT_OF_ORDER（同じ問題に2回答えられない）', async () => {
    repo.findAttemptById.mockResolvedValue(attempt({ answeredCount: 1 }))
    await expect(
      serviceAt().answer('user-1', 'att-1', { problemIndex: 0, moves: ['5c5b'] }),
    ).rejects.toMatchObject({ code: 'SKIP_TEST_ANSWER_OUT_OF_ORDER' })
    await expect(
      serviceAt().answer('user-1', 'att-1', { problemIndex: 2, moves: ['5c5b'] }),
    ).rejects.toMatchObject({ code: 'SKIP_TEST_ANSWER_OUT_OF_ORDER' })
  })

  it('同時に答えて、ほかのリクエストが先に書いたら SKIP_TEST_ANSWER_OUT_OF_ORDER', async () => {
    repo.findAttemptById.mockResolvedValue(attempt())
    repo.findProblemById.mockResolvedValue(problem('a0'))
    repo.appendAnswer.mockResolvedValue(false)
    await expect(
      serviceAt().answer('user-1', 'att-1', { problemIndex: 0, moves: ['5c5b'] }),
    ).rejects.toMatchObject({ code: 'SKIP_TEST_ANSWER_OUT_OF_ORDER' })
  })

  it('ほかの人の受験は SKIP_TEST_ATTEMPT_NOT_FOUND', async () => {
    repo.findAttemptById.mockResolvedValue(attempt({ userId: 'user-2' }))
    await expect(
      serviceAt().answer('user-1', 'att-1', { problemIndex: 0, moves: ['5c5b'] }),
    ).rejects.toMatchObject({ code: 'SKIP_TEST_ATTEMPT_NOT_FOUND' })
  })

  it('終わった受験は SKIP_TEST_ATTEMPT_FINISHED', async () => {
    repo.findAttemptById.mockResolvedValue(attempt({ status: 'failed' }))
    await expect(
      serviceAt().answer('user-1', 'att-1', { problemIndex: 0, moves: ['5c5b'] }),
    ).rejects.toMatchObject({ code: 'SKIP_TEST_ATTEMPT_FINISHED' })
  })

  it('始めてから60分を過ぎたら不合格にして SKIP_TEST_ATTEMPT_EXPIRED', async () => {
    repo.findAttemptById.mockResolvedValue(attempt({ startedAt: new Date('2026-12-30T01:59:00Z') }))
    await expect(
      serviceAt().answer('user-1', 'att-1', { problemIndex: 0, moves: ['5c5b'] }),
    ).rejects.toMatchObject({ code: 'SKIP_TEST_ATTEMPT_EXPIRED' })
    expect(repo.finishAttempt).toHaveBeenCalledWith('att-1', {
      status: 'failed',
      finishedAt: new Date(NOW),
    })
  })
})

describe('abandon', () => {
  it('途中でやめたら不合格（ハートは戻さない・章は開かない）', async () => {
    repo.findAttemptById.mockResolvedValue(attempt({ answeredCount: 4, correctCount: 4 }))
    const outcome = await serviceAt().abandon('user-1', 'att-1')
    expect(outcome).toEqual({
      status: 'failed',
      correctCount: 4,
      answeredCount: 4,
      unlockedCourseIds: [],
      streak: null,
    })
    expect(repo.finishAttempt).toHaveBeenCalledWith('att-1', {
      status: 'failed',
      finishedAt: new Date(NOW),
    })
    expect(repo.createUnlocks).not.toHaveBeenCalled()
  })

  it('ほかの人の受験・終わった受験はやめられない', async () => {
    repo.findAttemptById.mockResolvedValueOnce(attempt({ userId: 'x' }))
    await expect(serviceAt().abandon('user-1', 'att-1')).rejects.toMatchObject({
      code: 'SKIP_TEST_ATTEMPT_NOT_FOUND',
    })
    repo.findAttemptById.mockResolvedValueOnce(attempt({ status: 'passed' }))
    await expect(serviceAt().abandon('user-1', 'att-1')).rejects.toMatchObject({
      code: 'SKIP_TEST_ATTEMPT_FINISHED',
    })
  })
})

describe('管理者用', () => {
  it('listCoursesForAdmin: すべての章に問題の数を付ける', async () => {
    repo.findAllCourses.mockResolvedValue([course(), course({ id: 'c9', skipTestEnabled: false })])
    repo.countProblems.mockResolvedValue(new Map([['c2', 36]]))
    await expect(serviceAt().listCoursesForAdmin()).resolves.toEqual([
      expect.objectContaining({ id: 'c2', problemCount: 36 }),
      expect.objectContaining({ id: 'c9', problemCount: 0 }),
    ])
  })

  it('setEnabled: ない章は COURSE_NOT_FOUND', async () => {
    repo.findCourse.mockResolvedValue(null)
    await expect(serviceAt().setEnabled('x', true)).rejects.toMatchObject({
      code: 'COURSE_NOT_FOUND',
    })
    repo.findCourse.mockResolvedValue(course())
    repo.setEnabled.mockResolvedValue(course({ skipTestEnabled: false }))
    await serviceAt().setEnabled('c2', false)
    expect(repo.setEnabled).toHaveBeenCalledWith('c2', false)
  })

  it('importProblems: 章を名前で探して入れ替える。ない・2つ以上ある名前は取り込まない', async () => {
    repo.findCoursesByTitle.mockImplementation(async (title: string) =>
      title === '王手と詰み' ? [course()] : title === '重複' ? [course(), course()] : [],
    )
    repo.replaceProblems.mockResolvedValue(1)
    repo.findProblemSfens.mockResolvedValue([])
    repo.countInProgressAttempts.mockResolvedValue(0)
    const p = {
      order: 1,
      sfen: problem('x').sfen,
      playerTurn: 'black' as const,
      moveTree: [['5c5b']],
      instruction: '',
      patternId: 'a',
      difficulty: 2,
    }
    const results = await serviceAt().importProblems({
      meta: { version: '1.0', exportedAt: '', type: 'skipTest', count: 3 },
      items: [
        { courseTitle: '王手と詰み', problems: [p] },
        { courseTitle: 'ない章', problems: [p] },
        { courseTitle: '重複', problems: [p] },
      ],
    })
    expect(repo.replaceProblems).toHaveBeenCalledTimes(1)
    expect(repo.replaceProblems).toHaveBeenCalledWith('c2', [p])
    expect(results.map((r) => [r.courseTitle, r.imported, r.error !== null])).toEqual([
      ['王手と詰み', 1, false],
      ['ない章', 0, true],
      ['重複', 0, true],
    ])
  })

  it('importProblems（dry run）: 書き込まず、章ごとの差分（足す・消える・残る）を返す', async () => {
    repo.findCoursesByTitle.mockResolvedValue([course()])
    repo.findProblemSfens.mockResolvedValue(['A', 'B', 'C'])
    repo.countInProgressAttempts.mockResolvedValue(2)
    const p = (sfen: string) => ({
      order: 1,
      sfen,
      playerTurn: 'black' as const,
      moveTree: [['5c5b']],
      instruction: '',
      patternId: 'a',
      difficulty: 2,
    })
    const results = await serviceAt().importProblems(
      {
        meta: { version: '1.0', exportedAt: '', type: 'skipTest', count: 1 },
        items: [{ courseTitle: '王手と詰み', problems: [p('B'), p('C'), p('D'), p('E')] }],
      },
      { dryRun: true },
    )
    expect(repo.replaceProblems).not.toHaveBeenCalled()
    expect(results[0]).toMatchObject({
      imported: 4,
      error: null,
      diff: { before: 3, after: 4, added: 2, removed: 1, kept: 2, inProgressAttempts: 2 },
    })
  })

  it('listAttempts: 受験中で時間が過ぎたものは failed として返す', async () => {
    const a = attempt({ startedAt: new Date('2026-12-30T00:00:00Z') })
    repo.listAttempts.mockResolvedValue({ items: [a], total: 3 })
    const result = await serviceAt().listAttempts({ limit: 1, offset: 0 })
    expect(result.items[0]?.effectiveStatus).toBe('failed')
    expect(result.hasMore).toBe(true)
  })
})
