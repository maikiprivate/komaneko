import { describe, expect, it } from 'vitest'

import type { CourseData } from '@/lib/api/lesson'

import { chapterDoneState, chapterProgressText, nextChapter } from './chapterDone'

const course = (
  id: string,
  completed: number,
  total: number,
  skipUnlocked?: boolean,
): CourseData => ({
  id,
  title: id,
  description: '',
  progress: {
    completedLessons: completed,
    totalLessons: total,
    progressPercent: total ? Math.round((completed / total) * 100) : 0,
  },
  skipUnlocked,
  sections: [],
})

describe('章が終わったか', () => {
  it('飛び級で合格した章は skipped、ぜんぶクリアした章は cleared、途中は null', () => {
    expect(chapterDoneState(course('a', 0, 41, true))).toBe('skipped')
    expect(chapterDoneState(course('a', 41, 41))).toBe('cleared')
    expect(chapterDoneState(course('a', 41, 41, true))).toBe('cleared')
    expect(chapterDoneState(course('a', 3, 41))).toBeNull()
    expect(chapterDoneState(course('a', 0, 0))).toBeNull()
  })

  it('次の章は一覧の並びで次。最後の章なら null', () => {
    const list = [course('a', 0, 1), course('b', 0, 1), course('c', 0, 1)]
    expect(nextChapter(list, 'a')?.id).toBe('b')
    expect(nextChapter(list, 'c')).toBeNull()
    expect(nextChapter(list, 'x')).toBeNull()
  })

  it('進み具合の文: 飛び級で合格した章は「クリア」で数える', () => {
    expect(chapterProgressText(course('a', 0, 48, true))).toBe('0 / 48 クリア')
    expect(chapterProgressText(course('a', 3, 48))).toBe('3 / 48 レッスン')
  })
})
