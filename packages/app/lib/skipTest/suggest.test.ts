import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value)
    }),
    removeItem: vi.fn(async (key: string) => {
      store.delete(key)
    }),
    multiRemove: vi.fn(async (keys: string[]) => {
      for (const k of keys) store.delete(k)
    }),
  },
}))

import type { CourseDetailData } from '@/lib/api/lesson'
import type { SkipTestCourse } from '@/lib/api/skipTest'

import { isKomanekoKey } from '../storage/localData'
import {
  type PerfectRun,
  type SuggestInput,
  clearSkipSuggest,
  dismissSkipSuggest,
  nextPerfectRun,
  readPerfectRun,
  readSkipSuggestDismissed,
  recordLessonOutcome,
  remainingLessonCount,
  skipSuggestion,
} from './suggest'

const outcome = (lessonId: string, correctCount: number, totalCount = 3, courseId = 'c1') => ({
  courseId,
  lessonId,
  correctCount,
  totalCount,
})

describe('nextPerfectRun', () => {
  it('全問正解が同じ章で続くと伸びる', () => {
    let run: PerfectRun | null = null
    run = nextPerfectRun(run, outcome('l1', 3))
    run = nextPerfectRun(run, outcome('l2', 3))
    expect(run).toEqual({ courseId: 'c1', lessonIds: ['l1', 'l2'] })
  })

  it('1問でもまちがえたら消える', () => {
    const run = nextPerfectRun({ courseId: 'c1', lessonIds: ['l1'] }, outcome('l2', 2))
    expect(run).toBeNull()
  })

  it('スライドだけのレッスンは続きを切らず、数えもしない', () => {
    const before = { courseId: 'c1', lessonIds: ['l1'] }
    expect(nextPerfectRun(before, outcome('l2', 0, 0))).toBe(before)
    expect(
      nextPerfectRun(before, { ...outcome('l2', 0, 0), quizCorrectCount: 0, quizTotalCount: 0 }),
    ).toBe(before)
  })

  it('クイズだけのレッスンも、全問正解なら数える', () => {
    const run = nextPerfectRun(
      { courseId: 'c1', lessonIds: ['l1'] },
      { ...outcome('l2', 0, 0), quizCorrectCount: 6, quizTotalCount: 6 },
    )
    expect(run).toEqual({ courseId: 'c1', lessonIds: ['l1', 'l2'] })
  })

  it('クイズを1問でもまちがえたら消える（盤の問題が全問正解でも）', () => {
    const before = { courseId: 'c1', lessonIds: ['l1'] }
    expect(
      nextPerfectRun(before, { ...outcome('l2', 0, 0), quizCorrectCount: 5, quizTotalCount: 6 }),
    ).toBeNull()
    expect(
      nextPerfectRun(before, { ...outcome('l2', 3, 3), quizCorrectCount: 1, quizTotalCount: 2 }),
    ).toBeNull()
  })

  it('盤の問題とクイズがどちらも全問正解なら伸びる', () => {
    const run = nextPerfectRun(
      { courseId: 'c1', lessonIds: ['l1'] },
      { ...outcome('l2', 3, 3), quizCorrectCount: 2, quizTotalCount: 2 },
    )
    expect(run?.lessonIds).toEqual(['l1', 'l2'])
  })

  it('章が変わったら数え直す', () => {
    const run = nextPerfectRun(
      { courseId: 'c1', lessonIds: ['l1', 'l2'] },
      outcome('m1', 3, 3, 'c2'),
    )
    expect(run).toEqual({ courseId: 'c2', lessonIds: ['m1'] })
  })

  it('同じレッスンをやり直しても増やさない', () => {
    const before = { courseId: 'c1', lessonIds: ['l1'] }
    expect(nextPerfectRun(before, outcome('l1', 3))).toBe(before)
  })
})

const course = (ids: string[], completed: string[]): SuggestInput['course'] => ({
  sections: [
    {
      lessons: ids.map((id) => ({ id })),
    },
  ] as unknown as CourseDetailData['sections'],
  completedLessonIds: completed,
})

describe('remainingLessonCount', () => {
  it('終えていないレッスンを数える（いま終えたものは除く）', () => {
    expect(remainingLessonCount(course(['l1', 'l2', 'l3', 'l4'], ['l1']) as never, 'l2')).toBe(2)
  })
})

const skipCourse = (over: Partial<SkipTestCourse> = {}): SkipTestCourse => ({
  courseId: 'c1',
  title: '駒とルール',
  order: 1,
  available: true,
  unlocked: false,
  today: null,
  ...over,
})

const base = (over: Partial<SuggestInput> = {}): SuggestInput => ({
  courseId: 'c1',
  lessonId: 'l2',
  run: { courseId: 'c1', lessonIds: ['l1', 'l2'] },
  skipCourse: skipCourse(),
  rules: { heartCost: 5 },
  course: course(['l1', 'l2', 'l3', 'l4', 'l5', 'l6'], ['l1', 'l2']),
  hearts: 8,
  dismissedDate: null,
  today: '2027-01-02',
  ...over,
})

describe('skipSuggestion', () => {
  it('2つ続けて全問正解で、残りがあり、ハートが足りれば勧める', () => {
    expect(skipSuggestion(base())).toBe('ready')
  })

  it('ハートが足りなければ no_hearts', () => {
    expect(skipSuggestion(base({ hearts: 4 }))).toBe('no_hearts')
  })

  it('ハートがわからないときは勧めない', () => {
    expect(skipSuggestion(base({ hearts: null }))).toBeNull()
  })

  it('1つだけの全問正解では勧めない', () => {
    expect(skipSuggestion(base({ run: { courseId: 'c1', lessonIds: ['l2'] } }))).toBeNull()
  })

  it('いま終えたレッスンで続きが切れていたら勧めない', () => {
    expect(skipSuggestion(base({ run: null }))).toBeNull()
    expect(skipSuggestion(base({ run: { courseId: 'c1', lessonIds: ['l0', 'l1'] } }))).toBeNull()
  })

  it('対象でない章・ほかの章の続きでは勧めない', () => {
    expect(skipSuggestion(base({ skipCourse: null }))).toBeNull()
    expect(skipSuggestion(base({ run: { courseId: 'c2', lessonIds: ['l1', 'l2'] } }))).toBeNull()
  })

  it('合格済み・問題がそろっていない・今日受けた章では勧めない', () => {
    expect(skipSuggestion(base({ skipCourse: skipCourse({ unlocked: true }) }))).toBeNull()
    expect(skipSuggestion(base({ skipCourse: skipCourse({ available: false }) }))).toBeNull()
    expect(
      skipSuggestion(
        base({
          skipCourse: skipCourse({
            today: { attemptId: 'a', status: 'failed', answeredCount: 10, correctCount: 5 },
          }),
        }),
      ),
    ).toBeNull()
  })

  it('残りのレッスンが少なければ勧めない（3つ未満）', () => {
    const c = course(['l1', 'l2', 'l3', 'l4'], ['l1', 'l2'])
    expect(skipSuggestion(base({ course: c }))).toBeNull()
    const c3 = course(['l1', 'l2', 'l3', 'l4', 'l5'], ['l1', 'l2'])
    expect(skipSuggestion(base({ course: c3 }))).toBe('ready')
  })

  it('今日「あとで」を押した章では勧めない（次の日はまた出す）', () => {
    expect(skipSuggestion(base({ dismissedDate: '2027-01-02' }))).toBeNull()
    expect(skipSuggestion(base({ dismissedDate: '2027-01-01' }))).toBe('ready')
  })
})

describe('端末に残す', () => {
  beforeEach(() => store.clear())

  it('終えたレッスンを記録して読み直せる', async () => {
    await recordLessonOutcome(outcome('l1', 3))
    await recordLessonOutcome(outcome('l2', 3))
    expect(await readPerfectRun()).toEqual({ courseId: 'c1', lessonIds: ['l1', 'l2'] })
    await recordLessonOutcome(outcome('l3', 1))
    expect(await readPerfectRun()).toBeNull()
  })

  it('「あとで」は章ごとに日付を残す', async () => {
    await dismissSkipSuggest('c1', '2027-01-02')
    expect(await readSkipSuggestDismissed('c1')).toBe('2027-01-02')
    expect(await readSkipSuggestDismissed('c2')).toBeNull()
  })

  it('消せる。キーは駒猫のもの（アカウント削除で消える）', async () => {
    await recordLessonOutcome(outcome('l1', 3))
    await dismissSkipSuggest('c1', '2027-01-02')
    for (const key of store.keys()) expect(isKomanekoKey(key)).toBe(true)
    await clearSkipSuggest()
    expect(store.size).toBe(0)
  })

  it('壊れた値は読まない', async () => {
    store.set('@komaneko/lesson.perfectRun', '{bad')
    expect(await readPerfectRun()).toBeNull()
  })
})
