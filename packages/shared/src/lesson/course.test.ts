import { describe, expect, it } from 'vitest'

import { COURSE_STATUSES, isCourseStatus, isCourseVisibleToUsers } from './course.js'

describe('コースの公開状態', () => {
  it('draft・published・archived の3つ', () => {
    expect(COURSE_STATUSES).toEqual(['draft', 'published', 'archived'])
    expect(isCourseStatus('archived')).toBe(true)
    expect(isCourseStatus('deleted')).toBe(false)
    expect(isCourseStatus(undefined)).toBe(false)
  })

  it('アプリに出すのは published だけ（アーカイブは下書きと同じく出さない）', () => {
    expect(isCourseVisibleToUsers('published')).toBe(true)
    expect(isCourseVisibleToUsers('draft')).toBe(false)
    expect(isCourseVisibleToUsers('archived')).toBe(false)
    expect(isCourseVisibleToUsers('')).toBe(false)
  })
})
