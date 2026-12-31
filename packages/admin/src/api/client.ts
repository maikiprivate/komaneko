/**
 * APIクライアント
 */

import { API_BASE_URL } from '../lib/safety/apiEnv'

export { API_BASE_URL }

export interface ApiError {
  code: string
  message: string
  /** どの項目が悪いかなど（{ errors: { 項目: [理由] } } など。lib/safety/apiError.ts で文にする） */
  details?: unknown
}

export interface ApiResponse<T> {
  data: T
  meta?: { timestamp: string }
}

export class ApiClientError extends Error {
  code: string
  statusCode: number
  details?: unknown

  constructor(code: string, message: string, statusCode: number, details?: unknown) {
    super(message)
    this.name = 'ApiClientError'
    this.code = code
    this.statusCode = statusCode
    this.details = details
  }
}

/**
 * 認証トークンを取得
 */
function getToken(): string | null {
  return localStorage.getItem('token')
}

/**
 * 認証トークンを保存
 */
export function setToken(token: string): void {
  localStorage.setItem('token', token)
}

/**
 * 認証トークンを削除
 */
export function clearToken(): void {
  localStorage.removeItem('token')
}

/**
 * APIリクエストを実行（data を返す）
 */
export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const json = await apiRequestJson<{ data: T }>(path, options)
  return json?.data as T
}

/**
 * APIリクエストを実行し、レスポンスの JSON 全体を返す（pagination など data 以外も使うとき）
 */
export async function apiRequestJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...options.headers,
  }

  if (token) {
    ;(headers as Record<string, string>)['Authorization'] = `Bearer ${token}`
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  })

  // 204 No Content の場合はボディがないため、そのまま返す
  if (response.status === 204) {
    return undefined as T
  }

  const json = await response.json()

  if (!response.ok) {
    const error = json.error as ApiError
    throw new ApiClientError(
      error?.code || 'UNKNOWN_ERROR',
      error?.message || 'Unknown error occurred',
      response.status,
      error?.details,
    )
  }

  return json as T
}
