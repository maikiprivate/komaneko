import { describe, expect, it } from 'vitest'

import type { CourseData, CourseDetailData } from '../api/lesson'
import { findContinueLesson, pickCourseToContinue, pieceTypeForLessonTitle } from './continueLesson'

type CourseFixture = CourseData & CourseDetailData

function course(overrides: Partial<CourseFixture> = {}): CourseFixture {
  return {
    id: 'c1',
    completedLessonIds: [],
    title: '駒の動かし方',
    description: '',
    progress: { completedLessons: 0, totalLessons: 3, progressPercent: 0 },
    sections: [
      {
        id: 's1',
        title: '前に進む駒',
        lessons: [
          { id: 'l1', title: '歩の動き', problemCount: 3 },
          { id: 'l2', title: '香の動き', problemCount: 3 },
        ],
      },
      { id: 's2', title: '金と銀', lessons: [{ id: 'l3', title: '金の動き', problemCount: 4 }] },
    ],
    ...overrides,
  }
}

describe('findContinueLesson', () => {
  it('何も終えていなければ最初のレッスンを返す', () => {
    const result = findContinueLesson(course({ completedLessonIds: [] }))
    expect(result).toEqual({
      courseId: 'c1',
      courseTitle: '駒の動かし方',
      sectionNumber: 1,
      sectionTitle: '前に進む駒',
      lessonId: 'l1',
      lessonTitle: '歩の動き',
      sectionCompletedLessons: 0,
      sectionTotalLessons: 2,
    })
  })

  it('終えたレッスンの次（順番で最初の未完了）を返す', () => {
    const result = findContinueLesson(course({ completedLessonIds: ['l1', 'l2'] }))
    expect(result?.lessonId).toBe('l3')
    expect(result?.sectionNumber).toBe(2)
    expect(result?.sectionCompletedLessons).toBe(0)
    expect(result?.sectionTotalLessons).toBe(1)
  })

  it('セクションの途中なら、そのセクションの完了数を数える', () => {
    const result = findContinueLesson(course({ completedLessonIds: ['l1'] }))
    expect(result?.lessonId).toBe('l2')
    expect(result?.sectionCompletedLessons).toBe(1)
  })

  it('すべて終えていれば null', () => {
    expect(findContinueLesson(course({ completedLessonIds: ['l1', 'l2', 'l3'] }))).toBeNull()
  })

  it('completedLessonIds がなければ未完了として扱う', () => {
    expect(findContinueLesson(course())?.lessonId).toBe('l1')
  })

  it('レッスンのないコースは null', () => {
    expect(findContinueLesson(course({ sections: [] }))).toBeNull()
  })
})

describe('pickCourseToContinue', () => {
  it('終わっていない最初のコースを選ぶ', () => {
    const done = course({
      id: 'done',
      progress: { completedLessons: 3, totalLessons: 3, progressPercent: 100 },
    })
    const next = course({ id: 'next' })
    expect(pickCourseToContinue([done, next])?.id).toBe('next')
  })

  it('セクションのない（準備中の）コースは飛ばす', () => {
    const empty = course({ id: 'empty', sections: [] })
    const next = course({ id: 'next' })
    expect(pickCourseToContinue([empty, next])?.id).toBe('next')
  })

  it('すべて終わっていれば null', () => {
    const done = course({
      progress: { completedLessons: 3, totalLessons: 3, progressPercent: 100 },
    })
    expect(pickCourseToContinue([done])).toBeNull()
    expect(pickCourseToContinue([])).toBeNull()
  })

  it('飛び級で開いたコースは後回し（ほかに終わっていないコースがあれば）', () => {
    const skipped = course({ id: 'skipped', skipUnlocked: true })
    const next = course({ id: 'next' })
    expect(pickCourseToContinue([skipped, next])?.id).toBe('next')
    expect(pickCourseToContinue([skipped])?.id).toBe('skipped')
    // 駒塾で選んだなら、飛び級で開いたコースでもそれ
    expect(pickCourseToContinue([skipped, next], 'skipped')?.id).toBe('skipped')
  })

  it('駒塾で選んだコースが終わっていなければ、そのコースを選ぶ', () => {
    const first = course({ id: 'first' })
    const chosen = course({ id: 'chosen' })
    expect(pickCourseToContinue([first, chosen], 'chosen')?.id).toBe('chosen')
  })

  it('選んだコースが終わっている・見つからないときは、終わっていない最初のコース', () => {
    const first = course({ id: 'first' })
    const finished = course({
      id: 'finished',
      progress: { completedLessons: 3, totalLessons: 3, progressPercent: 100 },
    })
    expect(pickCourseToContinue([first, finished], 'finished')?.id).toBe('first')
    expect(pickCourseToContinue([first, finished], 'missing')?.id).toBe('first')
    expect(pickCourseToContinue([first, finished], null)?.id).toBe('first')
  })
})

describe('pieceTypeForLessonTitle', () => {
  it('題に含まれる駒の名前から駒の種類を返す', () => {
    expect(pieceTypeForLessonTitle('金の動き')).toBe('kin')
    expect(pieceTypeForLessonTitle('歩の動き')).toBe('fu')
    expect(pieceTypeForLessonTitle('香車の動き')).toBe('kyo')
    expect(pieceTypeForLessonTitle('桂馬')).toBe('kei')
    expect(pieceTypeForLessonTitle('銀')).toBe('gin')
    expect(pieceTypeForLessonTitle('角の動き')).toBe('kaku')
    expect(pieceTypeForLessonTitle('飛車の動き')).toBe('hi')
    expect(pieceTypeForLessonTitle('玉の動き')).toBe('ou')
    expect(pieceTypeForLessonTitle('王様')).toBe('ou')
  })

  it('成り駒の名前を先に見る', () => {
    expect(pieceTypeForLessonTitle('と金の動き')).toBe('to')
    expect(pieceTypeForLessonTitle('龍の動き')).toBe('ryu')
    expect(pieceTypeForLessonTitle('竜王')).toBe('ryu')
    expect(pieceTypeForLessonTitle('馬の動き')).toBe('uma')
  })

  it('駒の名前がなければ null', () => {
    expect(pieceTypeForLessonTitle('基本のルール')).toBeNull()
  })
})
