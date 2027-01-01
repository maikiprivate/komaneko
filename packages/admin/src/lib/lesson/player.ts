/**
 * 「駒塾を解いて確かめる」（管理画面でアプリと同じように解く）のデータの組み立て
 *
 * 問題の読み込み（API の問題 → 解く画面の形）は、アプリの convertApiProblemToSequenceProblem を
 * そのまま使う。アプリは中身の正しくないステップ（手順の読めない指す問題・中身の足りない説明やクイズ）を
 * 黙って飛ばすので、ここでは飛ばしたステップも数えて、管理画面に「アプリでは出ない」と出す。
 *
 * ステップの番号は2つある:
 * - ステップ番号（1 始まり）: 管理画面の問題の並び（駒塾の中身・問題編集の ?step= と同じ）
 * - 解く順（0 始まり）: アプリに出るステップだけを並べたときの位置（useLessonGame の index）
 */

import { normalizeLessonKind, normalizeLessonStepType } from '@komaneko/shared'
import type { LessonStepType } from '@komaneko/shared'

import { convertApiProblemToSequenceProblem } from '../../../../app/lib/lesson/convertProblem'
import { lessonDataHeartCost } from '../../../../app/lib/lesson/heartCost'
import type { SequenceLesson, SequenceProblem } from '../../../../app/mocks/lessonData'
import type { ApiCourse, ApiLesson, ApiProblem, ApiSection } from '../../api/lesson'

/** アプリに出ないステップ */
export interface SkippedStep {
  /** ステップ番号（1 始まり） */
  stepNumber: number
  type: LessonStepType
}

export interface PlayerLesson {
  /** 解く画面に渡すレッスン。出るステップが1つもなければ null */
  lesson: SequenceLesson | null
  /** 解く順 → ステップ番号（1 始まり） */
  stepNumbers: number[]
  /** アプリに出ないステップ */
  skipped: SkippedStep[]
  /** 完了で使うハートの数（アプリと同じ決め方。確かめるときは減らさない） */
  heartCost: number
  /** おさらいのレッスンか */
  isReview: boolean
  /** 指す問題があるか（ハートを使わないときの印を「座学」と「ハートなし」で分ける） */
  hasMoveSteps: boolean
}

/** API のレッスンを、解く画面の形にする */
export function buildPlayerLesson(lesson: ApiLesson): PlayerLesson {
  const problems: SequenceProblem[] = []
  const stepNumbers: number[] = []
  const skipped: SkippedStep[] = []

  lesson.problems.forEach((problem, i) => {
    const converted = convertApiProblemToSequenceProblem(problem)
    if (converted) {
      problems.push(converted)
      stepNumbers.push(i + 1)
    } else {
      skipped.push({ stepNumber: i + 1, type: normalizeLessonStepType(problem.type) })
    }
  })

  return {
    lesson:
      problems.length > 0
        ? { id: lesson.id, title: lesson.title, status: 'available', problems }
        : null,
    stepNumbers,
    skipped,
    heartCost: lessonDataHeartCost({
      kind: lesson.kind,
      heartCost: lesson.heartCost ?? undefined,
      problems: lesson.problems,
    }),
    isReview: normalizeLessonKind(lesson.kind) === 'review',
    hasMoveSteps: lesson.problems.some((p) => normalizeLessonStepType(p.type) === 'move'),
  }
}

/**
 * ステップ番号（1 始まり）から、解く順（0 始まり）を決める
 *
 * そのステップがアプリに出ないときは、そのあとの出るステップ（なければ最後）。
 * 番号がない・読めないときは最初から。
 */
export function playIndexForStep(stepNumbers: number[], stepNumber: number | null): number {
  if (stepNumbers.length === 0 || stepNumber === null || !Number.isFinite(stepNumber)) return 0
  const index = stepNumbers.findIndex((n) => n >= stepNumber)
  return index === -1 ? stepNumbers.length - 1 : index
}

/** URL の ?step= を読む（1 以上の整数でなければ null） */
export function parseStepParam(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null
  const n = Number(value)
  return n >= 1 ? n : null
}

/** コースの中の1レッスンの位置 */
export interface LessonPlace {
  course: ApiCourse
  section: ApiSection
  lesson: ApiLesson
  /** セクションの番号（1 始まり） */
  sectionNumber: number
  /** セクションの中のレッスンの番号（1 始まり） */
  lessonNumber: number
  /** 「1-3」 */
  label: string
}

/** コースのレッスンを、セクションをまたいで順に並べる（アプリの「次のレッスンへ」と同じ順） */
export function listCourseLessons(course: ApiCourse): LessonPlace[] {
  return course.sections.flatMap((section, si) =>
    section.lessons.map((lesson, li) => ({
      course,
      section,
      lesson,
      sectionNumber: si + 1,
      lessonNumber: li + 1,
      label: `${si + 1}-${li + 1}`,
    })),
  )
}

/** レッスンの位置と、同じコースの前・次のレッスン */
export interface LessonNeighbors {
  place: LessonPlace
  prev: LessonPlace | null
  next: LessonPlace | null
  /** コースの中のすべてのレッスン */
  all: LessonPlace[]
}

export function findLesson(courses: ApiCourse[], lessonId: string): LessonNeighbors | null {
  for (const course of courses) {
    const all = listCourseLessons(course)
    const i = all.findIndex((p) => p.lesson.id === lessonId)
    if (i !== -1) {
      return { place: all[i], prev: all[i - 1] ?? null, next: all[i + 1] ?? null, all }
    }
  }
  return null
}

/** 解く画面の URL */
export function lessonPlayPath(lessonId: string, stepNumber?: number): string {
  return `/lessons/play/${lessonId}${stepNumber ? `?step=${stepNumber}` : ''}`
}

/**
 * 問題編集で選んでいるステップを、解く画面の ?step= の番号にする（1 始まり）。
 * 解く画面は保存した中身を読むので、まだ保存していない新しいステップは数えない。
 * 選んでいるのが新しいステップなら、そのあとの保存したステップ（なければ最後のもの）から解く。
 * 保存したステップが1つもなければ null。
 */
export function previewStepNumber(
  problems: readonly { isNew?: boolean }[],
  selectedIndex: number,
): number | null {
  const savedCount = problems.filter((p) => !p.isNew).length
  if (savedCount === 0) return null
  const before = problems.slice(0, Math.max(0, selectedIndex)).filter((p) => !p.isNew).length
  return Math.min(before + 1, savedCount)
}

/** 問題の並びの中の、ステップの種類 */
export function stepTypeOf(problem: ApiProblem): LessonStepType {
  return normalizeLessonStepType(problem.type)
}
