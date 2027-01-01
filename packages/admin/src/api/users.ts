/**
 * ユーザー 管理APIクライアント（見るだけ）
 */

import { apiRequest, apiRequestJson } from './client'

export type UserSortKey = 'createdAt' | 'lastActiveAt' | 'username'
export type SortOrder = 'asc' | 'desc'
/** 一覧の絞り込み（登録した人だけ・ゲストだけ。省略はすべて） */
export type UserKindFilter = 'registered' | 'guest'

export interface HeartsView {
  current: number
  max: number
  /** 次に1つ回復する時刻（満タンなら null） */
  nextRecoveryAt: string | null
  /** アプリでまだハートを読んでいない（既定の数） */
  isDefault: boolean
}

export interface StreakView {
  current: number
  longest: number
  lastCompletedDate: string | null
}

export interface UserListItem {
  id: string
  username: string | null
  email: string | null
  role: string
  /** ゲスト（ログインせずに始めた人） */
  isAnonymous: boolean
  createdAt: string
  lastActiveAt: string | null
  hearts: HeartsView
  streak: StreakView
  completedLessons: number
}

/** ページ指定方式のページ情報 */
export interface PagePagination {
  page: number
  perPage: number
  total: number
  totalPages: number
}

export interface UserListQuery {
  q?: string
  kind?: UserKindFilter
  sort: UserSortKey
  order: SortOrder
  page: number
  perPage: number
}

export interface CourseProgress {
  courseId: string
  title: string
  status: string
  totalLessons: number
  completedLessons: number
  skipUnlocked: boolean
  lastLesson: { lessonId: string; title: string; completedAt: string } | null
}

export interface UserDetail {
  account: {
    id: string
    username: string | null
    email: string | null
    role: string
    isAnonymous: boolean
    createdAt: string
    lastActiveAt: string | null
  }
  hearts: HeartsView
  streak: StreakView
  lessons: {
    completedLessons: number
    completionCount: number
    lastLesson: { lessonId: string; title: string; courseTitle: string; completedAt: string } | null
    missingLessons: number
    courses: CourseProgress[]
  }
  skipTest: {
    unlocks: { courseId: string; courseTitle: string; createdAt: string }[]
    attempts: {
      id: string
      courseId: string
      courseTitle: string
      date: string
      status: string
      answeredCount: number
      correctCount: number
      problemCount: number
      heartsConsumed: number
      startedAt: string
      finishedAt: string | null
    }[]
  }
  tsumeshogi: {
    summary: { total: number; correct: number; solvedProblems: number }
    recent: {
      tsumeshogiId: string
      moveCount: number | null
      problemNumber: number | null
      isCorrect: boolean
      createdAt: string
    }[]
  }
  daily: {
    summary: { total: number; correct: number }
    recent: {
      date: string
      isCorrect: boolean
      moveCount: number | null
      problemNumber: number | null
      createdAt: string
    }[]
  }
  feedbacks: {
    total: number
    items: {
      id: string
      kind: string
      rating: string | null
      lessonId: string | null
      lessonTitle: string | null
      message: string
      createdAt: string
    }[]
  }
}

/** 一覧のクエリ文字列（空の検索語は付けない） */
export function buildUsersQuery(query: UserListQuery): string {
  const params = new URLSearchParams()
  if (query.q) params.set('q', query.q)
  if (query.kind) params.set('kind', query.kind)
  params.set('sort', query.sort)
  params.set('order', query.order)
  params.set('page', String(query.page))
  params.set('perPage', String(query.perPage))
  return params.toString()
}

export async function getUsers(
  query: UserListQuery,
): Promise<{ data: UserListItem[]; pagination: PagePagination }> {
  return apiRequestJson(`/api/admin/users?${buildUsersQuery(query)}`)
}

export async function getUserDetail(userId: string): Promise<UserDetail> {
  return apiRequest<UserDetail>(`/api/admin/users/${encodeURIComponent(userId)}`)
}
