/**
 * ユーザー 管理サービス（見るだけ）
 *
 * - 一覧: 検索・並べ替え・ページ分け。1ページ分のユーザーにだけ、ハート・連続記録・レッスンの完了数を足す
 * - 1人の中身: アカウント・ハート・連続記録・駒塾の進み具合・飛び級・詰将棋・毎日の1問・ご意見
 * - 認可（管理者だけ）はルーターで確かめる
 */

import { JST_OFFSET_HOURS, getDateString } from '@komaneko/shared/utils/date'

import { AppError } from '../../../shared/errors/AppError.js'
import {
  DEFAULT_HEARTS,
  DEFAULT_MAX_HEARTS,
  RECOVERY_INTERVAL_MS,
} from '../../hearts/hearts.service.js'
import { calculateCurrentStreak, calculateLongestStreak } from '../../learning/learning.service.js'
import type {
  AdminUsersRepository,
  CourseShape,
  DailyRecordRow,
  HeartsRow,
  LessonCompletionRow,
  SkipAttemptRow,
  SkipUnlockRow,
  TsumeshogiRecordRow,
  UserFeedbackRow,
  UserRow,
} from './users.repository.js'
import type { ListUsersQuery } from './users.schema.js'

/** 1人の中身で出す件数 */
export const DETAIL_LIMITS = {
  skipAttempts: 30,
  tsumeshogi: 30,
  daily: 30,
  feedbacks: 50,
} as const

export interface HeartsView {
  /** 今の数（回復を足したもの） */
  current: number
  max: number
  /** 次に1つ回復する時刻（満タンなら null） */
  nextRecoveryAt: Date | null
  /** ハートの行がまだない（アプリでハートを一度も読んでいない）。数は既定の値 */
  isDefault: boolean
}

export interface StreakView {
  current: number
  longest: number
  /** 最後に学習した日（JST の YYYY-MM-DD） */
  lastCompletedDate: string | null
}

export interface UserListItem {
  id: string
  username: string | null
  email: string | null
  role: string
  /** ゲスト（ログインせずに始めた人） */
  isAnonymous: boolean
  createdAt: Date
  lastActiveAt: Date | null
  hearts: HeartsView
  streak: StreakView
  completedLessons: number
}

export interface UserListResult {
  items: UserListItem[]
  page: number
  perPage: number
  total: number
  totalPages: number
}

export interface CourseProgress {
  courseId: string
  title: string
  status: string
  totalLessons: number
  completedLessons: number
  /** 飛び級で開いた章か */
  skipUnlocked: boolean
  /** この章で最後に終えたレッスン */
  lastLesson: { lessonId: string; title: string; completedAt: Date } | null
}

export interface UserDetail {
  account: {
    id: string
    username: string | null
    email: string | null
    role: string
    isAnonymous: boolean
    createdAt: Date
    lastActiveAt: Date | null
  }
  hearts: HeartsView
  streak: StreakView
  lessons: {
    /** 終えたレッスンの数（今あるレッスン。重なりなし） */
    completedLessons: number
    /** レッスンを終えた回数（やり直しも数える） */
    completionCount: number
    /** 最後に終えたレッスン（全体） */
    lastLesson: { lessonId: string; title: string; courseTitle: string; completedAt: Date } | null
    /** 記録はあるが、今はないレッスンの数 */
    missingLessons: number
    courses: CourseProgress[]
  }
  skipTest: {
    unlocks: SkipUnlockRow[]
    attempts: SkipAttemptRow[]
  }
  tsumeshogi: {
    summary: { total: number; correct: number; solvedProblems: number }
    recent: TsumeshogiRecordRow[]
  }
  daily: {
    summary: { total: number; correct: number }
    recent: DailyRecordRow[]
  }
  feedbacks: {
    total: number
    items: UserFeedbackRow[]
  }
}

/**
 * ハートの今の数と、次に回復する時刻（アプリ・サーバーと同じ計算）
 */
export function computeHearts(hearts: HeartsRow | null, now: Date): HeartsView {
  if (!hearts) {
    return {
      current: DEFAULT_HEARTS,
      max: DEFAULT_MAX_HEARTS,
      nextRecoveryAt: null,
      isDefault: true,
    }
  }
  const elapsed = Math.max(0, now.getTime() - hearts.recoveryStartedAt.getTime())
  const recovered = Math.floor(elapsed / RECOVERY_INTERVAL_MS)
  const current = Math.min(hearts.count + recovered, hearts.maxCount)
  const nextRecoveryAt =
    current >= hearts.maxCount
      ? null
      : new Date(hearts.recoveryStartedAt.getTime() + (recovered + 1) * RECOVERY_INTERVAL_MS)
  return { current, max: hearts.maxCount, nextRecoveryAt, isDefault: false }
}

/**
 * 学習した日から、今の連続日数・最長・最後の日を出す
 */
export function computeStreak(dates: string[], now: Date): StreakView {
  const today = getDateString(now, JST_OFFSET_HOURS)
  const sorted = [...new Set(dates)].sort()
  return {
    current: calculateCurrentStreak(sorted, today),
    longest: calculateLongestStreak(sorted),
    lastCompletedDate: sorted.at(-1) ?? null,
  }
}

/**
 * 駒塾の進み具合（コースごと）
 * @param completions 終えた記録（新しい順）
 */
export function computeLessonProgress(
  courses: CourseShape[],
  completions: LessonCompletionRow[],
  unlockedCourseIds: Set<string>,
): UserDetail['lessons'] {
  const lessonInfo = new Map<string, { title: string; courseId: string; courseTitle: string }>()
  for (const course of courses) {
    for (const section of course.sections) {
      for (const lesson of section.lessons) {
        lessonInfo.set(lesson.id, {
          title: lesson.title,
          courseId: course.id,
          courseTitle: course.title,
        })
      }
    }
  }

  // レッスンごとの、いちばん新しく終えた時刻
  const latestByLesson = new Map<string, Date>()
  const missing = new Set<string>()
  for (const c of completions) {
    if (!lessonInfo.has(c.lessonId)) {
      missing.add(c.lessonId)
      continue
    }
    const prev = latestByLesson.get(c.lessonId)
    if (!prev || c.createdAt > prev) latestByLesson.set(c.lessonId, c.createdAt)
  }

  let lastLesson: UserDetail['lessons']['lastLesson'] = null
  const courseProgress: CourseProgress[] = courses.map((course) => {
    let completed = 0
    let last: CourseProgress['lastLesson'] = null
    let total = 0
    for (const section of course.sections) {
      for (const lesson of section.lessons) {
        total++
        const at = latestByLesson.get(lesson.id)
        if (!at) continue
        completed++
        if (!last || at > last.completedAt) {
          last = { lessonId: lesson.id, title: lesson.title, completedAt: at }
        }
      }
    }
    if (last && (!lastLesson || last.completedAt > lastLesson.completedAt)) {
      lastLesson = { ...last, courseTitle: course.title }
    }
    return {
      courseId: course.id,
      title: course.title,
      status: course.status,
      totalLessons: total,
      completedLessons: completed,
      skipUnlocked: unlockedCourseIds.has(course.id),
      lastLesson: last,
    }
  })

  return {
    completedLessons: latestByLesson.size,
    completionCount: completions.filter((c) => lessonInfo.has(c.lessonId)).length,
    lastLesson,
    missingLessons: missing.size,
    courses: courseProgress,
  }
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const row of rows) {
    const k = key(row)
    const list = map.get(k)
    if (list) list.push(row)
    else map.set(k, [row])
  }
  return map
}

function toAccount(user: UserRow): UserDetail['account'] {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    isAnonymous: user.isAnonymous,
    createdAt: user.createdAt,
    lastActiveAt: user.lastActiveAt,
  }
}

export class AdminUsersService {
  constructor(
    private repository: AdminUsersRepository,
    private now: () => Date = () => new Date(),
  ) {}

  async list(query: ListUsersQuery): Promise<UserListResult> {
    const { items, total } = await this.repository.findUsers(query)
    const ids = items.map((u) => u.id)
    const [lessonRows, dateRows] = await Promise.all([
      this.repository.findCompletedLessonIds(ids),
      this.repository.findCompletedDates(ids),
    ])
    const lessonsByUser = groupBy(lessonRows, (r) => r.userId)
    const datesByUser = groupBy(dateRows, (r) => r.userId)
    const now = this.now()

    return {
      items: items.map((user) => ({
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        isAnonymous: user.isAnonymous,
        createdAt: user.createdAt,
        lastActiveAt: user.lastActiveAt,
        hearts: computeHearts(user.hearts, now),
        streak: computeStreak(
          (datesByUser.get(user.id) ?? []).map((r) => r.date),
          now,
        ),
        completedLessons: lessonsByUser.get(user.id)?.length ?? 0,
      })),
      page: query.page,
      perPage: query.perPage,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.perPage)),
    }
  }

  /**
   * @throws AppError USER_NOT_FOUND
   */
  async getDetail(userId: string): Promise<UserDetail> {
    const user = await this.repository.findUserById(userId)
    if (!user) throw new AppError('USER_NOT_FOUND')

    const [dates, completions, courses, attempts, unlocks, tsumeshogi, daily, feedbacks] =
      await Promise.all([
        this.repository.findCompletedDates([userId]),
        this.repository.findLessonCompletions(userId),
        this.repository.findCourseShapes(),
        this.repository.findSkipAttempts(userId, DETAIL_LIMITS.skipAttempts),
        this.repository.findSkipUnlocks(userId),
        this.repository.findTsumeshogiRecords(userId, DETAIL_LIMITS.tsumeshogi),
        this.repository.findDailyRecords(userId, DETAIL_LIMITS.daily),
        this.repository.findFeedbacks(userId, DETAIL_LIMITS.feedbacks),
      ])
    const now = this.now()

    return {
      account: toAccount(user),
      hearts: computeHearts(user.hearts, now),
      streak: computeStreak(
        dates.map((d) => d.date),
        now,
      ),
      lessons: computeLessonProgress(courses, completions, new Set(unlocks.map((u) => u.courseId))),
      skipTest: { unlocks, attempts },
      tsumeshogi: { summary: tsumeshogi.summary, recent: tsumeshogi.items },
      daily: { summary: daily.summary, recent: daily.items },
      feedbacks: { total: feedbacks.total, items: feedbacks.items },
    }
  }
}
