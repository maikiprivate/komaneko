import { describe, expect, it } from 'vitest'

import type { LessonImportDiff } from '../../api/backup'
import { hasDeletions, isEmptyDiff, lessonDiffGroups, tsumeshogiDiffGroups } from './importDiff'

const diff: LessonImportDiff = {
  courses: {
    added: [{ course: '基本のルール', title: '基本のルール' }],
    updated: [{ course: '駒の動き', title: '駒の動き' }],
    unchanged: [],
    skipped: [],
  },
  sections: {
    added: [],
    updated: [],
    deleted: [{ course: '駒の動き', title: '香' }],
    unchangedCount: 1,
  },
  lessons: {
    added: [],
    updated: [{ course: '駒の動き', section: '歩', title: '歩で取る' }],
    deleted: [{ course: '駒の動き', section: '香', title: '香の動き', learnerCount: 2 }],
    unchangedCount: 3,
  },
  deletedLessonLearnerCount: 2,
}

describe('lessonDiffGroups', () => {
  it('コース・セクション・レッスンに分け、消えるレッスンに人数を付ける', () => {
    const [courses, sections, lessons] = lessonDiffGroups(diff)
    expect(courses?.added).toEqual([{ name: '基本のルール' }])
    expect(sections?.deleted).toEqual([{ name: '香', where: '駒の動き' }])
    expect(lessons?.updated).toEqual([{ name: '歩で取る', where: '駒の動き › 歩' }])
    expect(lessons?.deleted).toEqual([
      {
        name: '香の動き',
        where: '駒の動き › 香',
        note: '学習記録を持つ人 2人（記録は残り、同じ内容を取り込めば戻る）',
        warn: true,
      },
    ])
    expect(lessons?.unchangedCount).toBe(3)
  })

  it('前に消したレッスンを作り直すときは、記録が戻る人数を添える', () => {
    const [, , lessons] = lessonDiffGroups({
      ...diff,
      lessons: {
        ...diff.lessons,
        added: [
          {
            course: '駒の動き',
            section: '歩',
            title: '歩の成り',
            restored: true,
            restoredLearnerCount: 3,
          },
          { course: '駒の動き', section: '歩', title: '新しい' },
        ],
      },
    })
    expect(lessons?.added).toEqual([
      { name: '歩の成り', where: '駒の動き › 歩', note: '前に消したレッスン。記録が戻る（3人）' },
      { name: '新しい', where: '駒の動き › 歩' },
    ])
  })

  it('消えるものがあるか・何も変わらないか', () => {
    const groups = lessonDiffGroups(diff)
    expect(hasDeletions(groups)).toBe(true)
    expect(isEmptyDiff(groups)).toBe(false)
  })
})

describe('tsumeshogiDiffGroups', () => {
  it('変わる項目を添え書きにする', () => {
    const [group] = tsumeshogiDiffGroups({
      added: [],
      updated: [
        { label: '3手詰 第2問', moveCount: 3, problemNumber: 2, changes: ['局面', '公開状態'] },
      ],
      deleted: [],
      unchangedCount: 5,
      skipped: [],
    })
    expect(group?.updated).toEqual([{ name: '3手詰 第2問', note: '局面・公開状態が変わる' }])
    expect(isEmptyDiff([group!])).toBe(false)
  })
})
