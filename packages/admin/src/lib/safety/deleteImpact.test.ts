import { describe, expect, it } from 'vitest'

import type { DeleteImpact } from '../../api/lesson'
import { deleteRecommendation, describeDeleteImpact } from './deleteImpact'

const base: DeleteImpact = {
  target: 'course',
  id: 'c1',
  title: '駒の動き',
  sectionCount: 2,
  lessonCount: 5,
  problemCount: 20,
  lessonRecordCount: 0,
  learnersStarted: 0,
  learnersCompleted: 0,
  skipTest: { problemCount: 36, attemptCount: 0, unlockCount: 0 },
  feedbackCount: 0,
  hasUserImpact: false,
}

describe('describeDeleteImpact', () => {
  it('コース: セクション・レッスン・人数・飛び級・ご意見を出す', () => {
    const lines = describeDeleteImpact({
      ...base,
      learnersStarted: 3,
      learnersCompleted: 1,
      lessonRecordCount: 9,
      skipTest: { problemCount: 36, attemptCount: 2, unlockCount: 1 },
      feedbackCount: 4,
      hasUserImpact: true,
    })
    const byLabel = Object.fromEntries(lines.map((l) => [l.label, l]))
    expect(byLabel['一緒に消えるレッスン']?.value).toBe('5件')
    expect(byLabel['このコースを進めている人（1つ以上終えた）']).toMatchObject({
      value: '3人',
      warn: true,
    })
    expect(byLabel['一緒に消える飛び級の受験記録（戻らない）']?.value).toBe('2件')
    expect(byLabel['残る学習記録（同じ内容を取り込めば戻る）']).toMatchObject({
      value: '9件',
      warn: true,
    })
    expect(byLabel['関わるご意見（残る。取り込めばレッスンに戻る）']?.value).toBe('4件')
  })

  it('レッスン: 終えた人だけ。セクション・飛び級は出さない', () => {
    const labels = describeDeleteImpact({ ...base, target: 'lesson', lessonCount: 1 }).map(
      (l) => l.label,
    )
    expect(labels).toContain('このレッスンを終えた人')
    expect(labels.some((l) => l.includes('飛び級'))).toBe(false)
    expect(labels.some((l) => l.includes('セクション'))).toBe(false)
  })
})

describe('deleteRecommendation', () => {
  it('影響がなければ勧めない', () => {
    expect(deleteRecommendation(base)).toBeNull()
  })

  it('影響があれば、下書き・アーカイブを勧める', () => {
    expect(deleteRecommendation({ ...base, hasUserImpact: true })).toContain('アーカイブ')
    expect(deleteRecommendation({ ...base, target: 'lesson', hasUserImpact: true })).toContain(
      'コースを「下書き」か「アーカイブ」',
    )
  })

  it('記録は残り、同じ内容を取り込めば戻ると伝える（飛び級は戻らない）', () => {
    const lesson = deleteRecommendation({ ...base, target: 'lesson', hasUserImpact: true })
    expect(lesson).toContain('同じ内容を取り込めば戻ります')
    const course = deleteRecommendation({ ...base, hasUserImpact: true })
    expect(course).toContain('飛び級の受験記録・開いた状態は戻りません')
  })
})
