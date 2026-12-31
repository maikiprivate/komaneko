import { describe, expect, it } from 'vitest'

import { isLessonGoneError, lessonListPath } from './lessonGone'

/** lib/api/client.ts の ApiError と同じ形 */
class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

describe('isLessonGoneError', () => {
  it('LESSON_NOT_FOUND・COURSE_NOT_FOUND はなくなった扱い', () => {
    expect(isLessonGoneError(new ApiError('LESSON_NOT_FOUND', 'x'))).toBe(true)
    expect(isLessonGoneError(new ApiError('COURSE_NOT_FOUND', 'x'))).toBe(true)
  })

  it('ハート不足・通信エラー・ふつうの Error はちがう', () => {
    expect(isLessonGoneError(new ApiError('NO_HEARTS_LEFT', 'x'))).toBe(false)
    expect(isLessonGoneError(new ApiError('NETWORK_ERROR', 'x'))).toBe(false)
    expect(isLessonGoneError(new Error('LESSON_NOT_FOUND'))).toBe(false)
  })
})

describe('lessonListPath', () => {
  it('コースがわかればそのコースの一覧へ', () => {
    expect(lessonListPath('c1')).toBe('/(tabs)/lesson?courseId=c1')
    expect(lessonListPath(undefined)).toBe('/(tabs)/lesson')
  })
})
