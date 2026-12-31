/**
 * コース・セクション・レッスンを消すときの影響（読み取りだけ）
 *
 * 消すと、DB の onDelete: Cascade で一緒に消えるもの（セクション・レッスン・問題、
 * コースなら飛び級の問題・受けた記録・飛び級で開いた章）と、
 * 行き先がなくなるもの（学習記録 lesson_records・ご意見 feedbacks。lessonId は外部キーでない）を数える。
 * 管理画面は、影響があれば「下書きやアーカイブにする」を勧める。
 */

import type { LessonRecordUser, SkipTestCounts } from './lesson.repository.js'

export type DeleteTarget = 'course' | 'section' | 'lesson'

export interface DeleteImpact {
  target: DeleteTarget
  id: string
  title: string
  /** 一緒に消えるセクションの数（セクションを消すときは 1、レッスンなら 0） */
  sectionCount: number
  /** 一緒に消えるレッスンの数 */
  lessonCount: number
  /** 一緒に消える問題（ステップ）の数 */
  problemCount: number
  /** 学習記録の数（行き先がなくなる） */
  lessonRecordCount: number
  /** 消えるレッスンを1つ以上終えた人（進めている人・終えた人） */
  learnersStarted: number
  /** 消えるレッスンをすべて終えた人 */
  learnersCompleted: number
  /** 一緒に消える飛び級のデータ（コースのときだけ。ほかは 0） */
  skipTest: SkipTestCounts
  /** 消えるレッスンについてのご意見の数（ご意見は残るが「消えたレッスン」になる） */
  feedbackCount: number
  /** 利用者に関わる影響があるか（あれば下書き・アーカイブを勧める） */
  hasUserImpact: boolean
}

/** 学習記録から、何人が進めているか・すべて終えたかを数える */
export function summarizeLearners(
  lessonIds: string[],
  records: LessonRecordUser[],
): { lessonRecordCount: number; learnersStarted: number; learnersCompleted: number } {
  const targetIds = new Set(lessonIds)
  const lessonsByUser = new Map<string, Set<string>>()
  let lessonRecordCount = 0
  for (const record of records) {
    if (!targetIds.has(record.lessonId)) continue
    lessonRecordCount++
    const lessons = lessonsByUser.get(record.userId) ?? new Set<string>()
    lessons.add(record.lessonId)
    lessonsByUser.set(record.userId, lessons)
  }
  let learnersCompleted = 0
  if (targetIds.size > 0) {
    for (const lessons of lessonsByUser.values()) {
      if (lessons.size === targetIds.size) learnersCompleted++
    }
  }
  return { lessonRecordCount, learnersStarted: lessonsByUser.size, learnersCompleted }
}

/** 数えた値から影響をまとめる */
export function buildDeleteImpact(input: {
  target: DeleteTarget
  id: string
  title: string
  sectionCount: number
  lessonIds: string[]
  problemCount: number
  records: LessonRecordUser[]
  skipTest: SkipTestCounts
  feedbackCount: number
}): DeleteImpact {
  const learners = summarizeLearners(input.lessonIds, input.records)
  const hasUserImpact =
    learners.lessonRecordCount > 0 ||
    input.skipTest.attemptCount > 0 ||
    input.skipTest.unlockCount > 0 ||
    input.feedbackCount > 0
  return {
    target: input.target,
    id: input.id,
    title: input.title,
    sectionCount: input.sectionCount,
    lessonCount: input.lessonIds.length,
    problemCount: input.problemCount,
    ...learners,
    skipTest: input.skipTest,
    feedbackCount: input.feedbackCount,
    hasUserImpact,
  }
}

export const NO_SKIP_TEST: SkipTestCounts = { problemCount: 0, attemptCount: 0, unlockCount: 0 }
