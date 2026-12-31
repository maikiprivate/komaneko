/**
 * 飛び級テスト 管理APIクライアント
 */

import type { SkipTestStatus } from '@komaneko/shared'

import { apiRequest, apiRequestJson } from './client'

/** 章（コース）と、飛び級テストの対象か・問題の数 */
export interface SkipTestCourseItem {
  id: string
  title: string
  order: number
  status: string
  skipTestEnabled: boolean
  problemCount: number
}

/** 結果の1件 */
export interface SkipTestAttemptItem {
  id: string
  user: { id: string; username: string | null; email: string | null }
  course: { id: string; title: string; order: number }
  date: string
  status: SkipTestStatus
  answeredCount: number
  correctCount: number
  questionCount: number
  heartsConsumed: number
  startedAt: string
  finishedAt: string | null
}

export interface SkipTestPagination {
  total: number
  limit: number
  offset: number
  hasMore: boolean
}

export interface SkipTestAttemptFilter {
  courseId?: string
  status?: SkipTestStatus
}

/** 取り込みの結果（章ごと） */
export interface SkipTestImportResult {
  courseTitle: string
  courseId: string | null
  imported: number
  error: string | null
}

export async function getSkipTestCourses(): Promise<SkipTestCourseItem[]> {
  return apiRequest<SkipTestCourseItem[]>('/api/admin/skip-test/courses')
}

export async function setSkipTestEnabled(courseId: string, enabled: boolean) {
  return apiRequest<SkipTestCourseItem>(`/api/admin/skip-test/courses/${courseId}`, {
    method: 'PUT',
    body: JSON.stringify({ enabled }),
  })
}

/** 問題を取り込む（skipTestExport の JSON をそのまま送る） */
export async function importSkipTestProblems(data: unknown): Promise<SkipTestImportResult[]> {
  const result = await apiRequest<{ results: SkipTestImportResult[] }>(
    '/api/admin/skip-test/import',
    { method: 'POST', body: JSON.stringify(data) },
  )
  return result.results
}

/** 一覧のクエリ文字列（空の絞り込みは付けない） */
export function buildSkipTestAttemptQuery(
  filter: SkipTestAttemptFilter,
  page: { limit: number; offset: number },
): string {
  const params = new URLSearchParams()
  if (filter.courseId) params.set('courseId', filter.courseId)
  if (filter.status) params.set('status', filter.status)
  params.set('limit', String(page.limit))
  params.set('offset', String(page.offset))
  return params.toString()
}

export async function getSkipTestAttempts(
  filter: SkipTestAttemptFilter,
  page: { limit: number; offset: number },
): Promise<{ data: SkipTestAttemptItem[]; pagination: SkipTestPagination }> {
  return apiRequestJson(`/api/admin/skip-test/attempts?${buildSkipTestAttemptQuery(filter, page)}`)
}
