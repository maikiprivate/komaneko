/**
 * レッスンの結果画面で飛び級テストを勧めるか（連続で正解した人に）
 *
 * - 同じ章で、問題（盤の問題・クイズ）のあるレッスンを2つ続けて1問もまちがえずに終えた（「連続正解」）
 *   - 盤の問題は初回で正解、クイズは最初の答えが正解なら「まちがえず」
 *   - スライドだけのレッスンは数えない（続きを切らない）。まちがえたら0に戻る。章が変わったら数え直す
 *   - 復習モード（間違えた問題の解き直し）は数えない
 * - その章が飛び級テストの対象で、まだ開いておらず、問題がそろっていて、今日まだ受けていない
 * - 残りのレッスンが少なすぎない（章の終わりが近いなら、ふつうに進めたほうが早い）
 * - 同じ章で「あとで」を押した日は出さない
 *
 * 続きの記録と「あとで」は端末に残す（サーバーには送らない。合否・ハート・1日1回はサーバーが決める）。
 * 詳細: docs/designs/lesson-skip.md（結果画面で勧める）
 */

import AsyncStorage from '@react-native-async-storage/async-storage'

import type { CourseDetailData } from '../api/lesson'
import type { SkipTestCourse, SkipTestRules } from '../api/skipTest'

const RUN_KEY = '@komaneko/lesson.perfectRun'
const DISMISSED_KEY = '@komaneko/lesson.skipSuggestDismissed'

/** 何レッスン続けて全問正解なら勧めるか */
export const SUGGEST_RUN_LENGTH = 2
/** 残りのレッスン（終えていないもの。いま終えたものは除く）がこれより少なければ勧めない */
export const SUGGEST_MIN_REMAINING = 3

/** 同じ章で続けて全問正解したレッスン（古い順） */
export interface PerfectRun {
  courseId: string
  lessonIds: string[]
}

/** 終えたレッスン1つ */
export interface LessonOutcome {
  courseId: string
  lessonId: string
  /** 盤の問題で初回に正解した数 */
  correctCount: number
  /** 盤の問題の数 */
  totalCount: number
  /** クイズで正解した数（古い記録・わからないときは 0） */
  quizCorrectCount?: number
  /** クイズの数 */
  quizTotalCount?: number
}

/** 終えたレッスンで、続きの記録を進める（純粋関数） */
export function nextPerfectRun(run: PerfectRun | null, outcome: LessonOutcome): PerfectRun | null {
  const quizTotal = outcome.quizTotalCount ?? 0
  const quizCorrect = outcome.quizCorrectCount ?? 0
  // スライドだけのレッスン（盤の問題もクイズもない）は数えない（続きはそのまま）
  if (outcome.totalCount <= 0 && quizTotal <= 0) return run
  const perfect = outcome.correctCount >= outcome.totalCount && quizCorrect >= quizTotal
  if (!perfect) return null
  if (!run || run.courseId !== outcome.courseId) {
    return { courseId: outcome.courseId, lessonIds: [outcome.lessonId] }
  }
  // 同じレッスンをもう一度全問正解しても、続きは増やさない
  if (run.lessonIds[run.lessonIds.length - 1] === outcome.lessonId) return run
  return { courseId: run.courseId, lessonIds: [...run.lessonIds, outcome.lessonId].slice(-10) }
}

/** 残りのレッスン（終えていない・いま終えたもの以外）の数 */
export function remainingLessonCount(
  course: Pick<CourseDetailData, 'sections' | 'completedLessonIds'>,
  lessonId: string,
): number {
  const done = new Set(course.completedLessonIds)
  return course.sections
    .flatMap((s) => s.lessons)
    .filter((l) => l.id !== lessonId && !done.has(l.id)).length
}

/** 勧め方（null: 勧めない） */
export type SkipSuggestion = 'ready' | 'no_hearts' | null

export interface SuggestInput {
  courseId: string
  lessonId: string
  run: PerfectRun | null
  /** 飛び級テストの対象の章の、自分の状態（対象でない章・読めなかったときは null） */
  skipCourse: SkipTestCourse | null
  rules: Pick<SkipTestRules, 'heartCost'> | null
  /** 章の中身（読めなかったときは null） */
  course: Pick<CourseDetailData, 'sections' | 'completedLessonIds' | 'skipUnlocked'> | null
  /** いまのハート（読み込み中は null） */
  hearts: number | null
  /** この章で「あとで」を押した日（なければ null） */
  dismissedDate: string | null
  /** 今日（日本時間の YYYY-MM-DD） */
  today: string
}

/** 結果画面で飛び級テストを勧めるか（純粋関数） */
export function skipSuggestion(input: SuggestInput): SkipSuggestion {
  const { courseId, lessonId, run, skipCourse, rules, course, hearts } = input
  if (!skipCourse || !rules || !course) return null
  if (skipCourse.courseId !== courseId) return null
  if (skipCourse.unlocked || course.skipUnlocked || !skipCourse.available) return null
  if (skipCourse.today) return null
  if (input.dismissedDate === input.today) return null
  if (!run || run.courseId !== courseId) return null
  const ids = run.lessonIds
  if (ids.length < SUGGEST_RUN_LENGTH || ids[ids.length - 1] !== lessonId) return null
  if (remainingLessonCount(course, lessonId) < SUGGEST_MIN_REMAINING) return null
  // ハートがわからないときは勧めない（足りないのに「受ける」を見せない）
  if (hearts === null) return null
  return hearts < rules.heartCost ? 'no_hearts' : 'ready'
}

// =============================================================================
// 端末に残す
// =============================================================================

function isPerfectRun(value: unknown): value is PerfectRun {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    typeof v.courseId === 'string' &&
    Array.isArray(v.lessonIds) &&
    v.lessonIds.every((id) => typeof id === 'string')
  )
}

export async function readPerfectRun(): Promise<PerfectRun | null> {
  try {
    const raw = await AsyncStorage.getItem(RUN_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isPerfectRun(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** 終えたレッスンを記録する（復習モードでは呼ばない） */
export async function recordLessonOutcome(outcome: LessonOutcome): Promise<void> {
  try {
    const next = nextPerfectRun(await readPerfectRun(), outcome)
    if (next) await AsyncStorage.setItem(RUN_KEY, JSON.stringify(next))
    else await AsyncStorage.removeItem(RUN_KEY)
  } catch {
    // 残せなくても、勧めが出ないだけ
  }
}

async function readDismissedMap(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(DISMISSED_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

/** この章で「あとで」を押した日 */
export async function readSkipSuggestDismissed(courseId: string): Promise<string | null> {
  const value = (await readDismissedMap())[courseId]
  return typeof value === 'string' ? value : null
}

/** 「あとで」を押した（その日はこの章で出さない） */
export async function dismissSkipSuggest(courseId: string, today: string): Promise<void> {
  try {
    const map = await readDismissedMap()
    map[courseId] = today
    await AsyncStorage.setItem(DISMISSED_KEY, JSON.stringify(map))
  } catch {
    // 残せなくても、次にまた出るだけ
  }
}

/** 別の人がログインしたとき・新規登録のときに消す */
export async function clearSkipSuggest(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([RUN_KEY, DISMISSED_KEY])
  } catch {
    // 消せなくても、サーバーの状態（合格・今日受けた）で出しすぎは防げる
  }
}
