import { describe, expect, it } from 'vitest'

import type { LessonSummary, SectionData } from '../api/lesson'
import { findNextLesson } from './nextLesson'

const lesson = (id: string): LessonSummary => ({ id, title: id, problemCount: 1 })
const section = (id: string, ids: string[]): SectionData => ({
  id,
  title: id,
  lessons: ids.map(lesson),
})

const course = {
  sections: [
    section('s1', ['a', 'b']),
    section('s2', []),
    section('s3', ['c']),
    section('s4', ['d']),
  ],
}

describe('findNextLesson', () => {
  it('同じユニットの次のレッスン', () => {
    expect(findNextLesson(course, 'a')?.id).toBe('b')
  })

  it('ユニットの最後なら次のユニットの最初（空のユニットは飛ばす）', () => {
    expect(findNextLesson(course, 'b')?.id).toBe('c')
    expect(findNextLesson(course, 'c')?.id).toBe('d')
  })

  it('コースの最後のレッスンなら null', () => {
    expect(findNextLesson(course, 'd')).toBeNull()
  })

  it('コースにないレッスンなら null', () => {
    expect(findNextLesson(course, 'x')).toBeNull()
  })
})
