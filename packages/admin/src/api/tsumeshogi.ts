/**
 * 詰将棋管理API（/api/admin/tsumeshogi）
 */

import { apiRequest } from './client'

export type TsumeshogiStatus = 'draft' | 'published' | 'archived'

export interface ApiTsumeshogi {
  id: string
  sfen: string
  moveCount: number
  /** 手数ごとの問題番号（アプリの一覧の並び順） */
  problemNumber: number
  status: TsumeshogiStatus
  /** 正解手順（USI）。空なら未入力 */
  solution: string[]
  explanation: string
  /** 1回でも遊んだ人の数 */
  playedUsers: number
  /** 正解したことがある人の数 */
  solvedUsers: number
  createdAt: string
  updatedAt: string
}

export interface TsumeshogiInput {
  sfen: string
  moveCount: number
  status: TsumeshogiStatus
  solution: string[]
  explanation: string
}

export async function getTsumeshogiList(
  filter: { moveCount?: number; status?: TsumeshogiStatus } = {},
): Promise<ApiTsumeshogi[]> {
  const params = new URLSearchParams()
  if (filter.moveCount !== undefined) params.set('moveCount', String(filter.moveCount))
  if (filter.status) params.set('status', filter.status)
  const query = params.toString()
  return apiRequest<ApiTsumeshogi[]>(`/api/admin/tsumeshogi${query ? `?${query}` : ''}`)
}

export async function getTsumeshogi(id: string): Promise<ApiTsumeshogi> {
  return apiRequest<ApiTsumeshogi>(`/api/admin/tsumeshogi/${id}`)
}

export async function createTsumeshogi(input: TsumeshogiInput): Promise<ApiTsumeshogi> {
  return apiRequest<ApiTsumeshogi>('/api/admin/tsumeshogi', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function updateTsumeshogi(
  id: string,
  input: Partial<TsumeshogiInput>,
): Promise<ApiTsumeshogi> {
  return apiRequest<ApiTsumeshogi>(`/api/admin/tsumeshogi/${id}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export async function deleteTsumeshogi(id: string): Promise<void> {
  await apiRequest<void>(`/api/admin/tsumeshogi/${id}`, { method: 'DELETE' })
}

export async function reorderTsumeshogi(moveCount: number, orderedIds: string[]): Promise<void> {
  await apiRequest<void>('/api/admin/tsumeshogi/reorder', {
    method: 'PUT',
    body: JSON.stringify({ moveCount, orderedIds }),
  })
}
