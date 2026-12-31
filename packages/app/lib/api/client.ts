/**
 * APIクライアント
 *
 * fetch wrapperとして機能し、Authorizationヘッダーの自動付与、
 * エラーハンドリング、レスポンスのJSON解析を行う。
 */

import { getToken } from '../auth/tokenStorage'
import { checkMinVersionFromHeaders } from '../version/updateStore'
import { API_BASE_URL } from './config'

/** APIエラーコード（バックエンドのerrorCodes.tsと対応） */
export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'SESSION_EXPIRED'
  | 'INVALID_TOKEN'
  | 'TOKEN_EXPIRED'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_ALREADY_EXISTS'
  | 'USERNAME_ALREADY_EXISTS'
  | 'INVALID_INPUT'
  | 'MISSING_REQUIRED_FIELD'
  | 'USER_NOT_FOUND'
  | 'NO_HEARTS_LEFT'
  | 'DAILY_PROBLEM_NOT_FOUND'
  | 'DAILY_PROBLEM_UNAVAILABLE'
  | 'DAILY_PROBLEM_EXPIRED'
  | 'LESSON_NOT_FOUND'
  | 'FEEDBACK_NOT_FOUND'
  | 'FEEDBACK_RATE_LIMITED'
  | 'FEEDBACK_EDIT_EXPIRED'
  | 'SKIP_TEST_NOT_AVAILABLE'
  | 'SKIP_TEST_ALREADY_TAKEN'
  | 'SKIP_TEST_ALREADY_UNLOCKED'
  | 'SKIP_TEST_ATTEMPT_NOT_FOUND'
  | 'SKIP_TEST_ATTEMPT_FINISHED'
  | 'SKIP_TEST_ATTEMPT_EXPIRED'
  | 'SKIP_TEST_ANSWER_OUT_OF_ORDER'
  | 'CPU_ILLEGAL_POSITION'
  | 'CPU_GAME_OVER'
  | 'CPU_BUSY'
  | 'CPU_ENGINE_UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'ROUTE_NOT_FOUND'
  | 'INTERNAL_ERROR'
  | 'DATABASE_ERROR'
  | 'NETWORK_ERROR'
  | 'UNKNOWN_ERROR'

/** APIエラーレスポンスの形式 */
interface ApiErrorResponse {
  error: {
    code: ApiErrorCode
    message: string
    details?: Record<string, unknown>
  }
}

/** APIエラークラス */
export class ApiError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** APIレスポンスの形式 */
interface ApiResponse<T> {
  data: T
  meta?: { timestamp: string }
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'

interface RequestOptions {
  method?: HttpMethod
  body?: unknown
  headers?: Record<string, string>
  skipAuth?: boolean
}

/**
 * リクエストヘッダーを構築する（内部用）
 */
async function buildRequestHeaders(
  body: unknown,
  headers: Record<string, string>,
  skipAuth: boolean
): Promise<Record<string, string>> {
  const requestHeaders: Record<string, string> = { ...headers }

  if (body) {
    requestHeaders['Content-Type'] = 'application/json'
  }

  if (!skipAuth) {
    const token = await getToken()
    if (token) {
      requestHeaders['Authorization'] = `Bearer ${token}`
    }
  }

  return requestHeaders
}

/**
 * fetchレスポンスのエラーをハンドリングする（内部用）
 */
function handleFetchError(error: unknown): never {
  if (error instanceof ApiError) {
    throw error
  }

  // ネットワークエラー（React Native環境対応）
  if (
    error instanceof TypeError &&
    (error.message.includes('fetch') || error.message.includes('Network request failed'))
  ) {
    throw new ApiError('NETWORK_ERROR', 'ネットワークに接続できません')
  }

  throw new ApiError(
    'UNKNOWN_ERROR',
    error instanceof Error ? error.message : 'エラーが発生しました'
  )
}

/**
 * APIリクエストを実行する（データを返すエンドポイント用）
 */
export async function apiRequest<T>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const { method = 'GET', body, headers = {}, skipAuth = false } = options
  const requestHeaders = await buildRequestHeaders(body, headers, skipAuth)
  const url = `${API_BASE_URL}${endpoint}`

  try {
    const response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: body ? JSON.stringify(body) : undefined,
    })

    // 最小バージョンチェック
    checkMinVersionFromHeaders(response.headers)

    const json = await response.json()

    if (!response.ok) {
      const errorResponse = json as ApiErrorResponse
      throw new ApiError(
        errorResponse.error?.code || 'UNKNOWN_ERROR',
        errorResponse.error?.message || 'エラーが発生しました',
        errorResponse.error?.details
      )
    }

    const successResponse = json as ApiResponse<T>
    return successResponse.data
  } catch (error) {
    handleFetchError(error)
  }
}

/**
 * APIリクエストを実行する（レスポンスボディを返さないエンドポイント用）
 *
 * logout, deleteAccountなど、成功時にデータを返さないAPIに使用。
 * 204 No Contentや空のレスポンスボディを正しくハンドリングする。
 */
export async function apiRequestVoid(
  endpoint: string,
  options: RequestOptions = {}
): Promise<void> {
  const { method = 'GET', body, headers = {}, skipAuth = false } = options
  const requestHeaders = await buildRequestHeaders(body, headers, skipAuth)
  const url = `${API_BASE_URL}${endpoint}`

  try {
    const response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: body ? JSON.stringify(body) : undefined,
    })

    // 最小バージョンチェック
    checkMinVersionFromHeaders(response.headers)

    // 204 No Content または成功ステータスで空ボディの場合
    if (response.status === 204 || response.ok) {
      // レスポンスボディがあればエラーチェックのみ行う
      const text = await response.text()
      if (text && !response.ok) {
        const json = JSON.parse(text) as ApiErrorResponse
        throw new ApiError(
          json.error?.code || 'UNKNOWN_ERROR',
          json.error?.message || 'エラーが発生しました',
          json.error?.details
        )
      }
      return
    }

    // エラーレスポンス
    const json = await response.json()
    const errorResponse = json as ApiErrorResponse
    throw new ApiError(
      errorResponse.error?.code || 'UNKNOWN_ERROR',
      errorResponse.error?.message || 'エラーが発生しました',
      errorResponse.error?.details
    )
  } catch (error) {
    handleFetchError(error)
  }
}

/** APIエラーコードから日本語メッセージを取得 */
export function getErrorMessage(code: ApiErrorCode): string {
  const messages: Record<ApiErrorCode, string> = {
    UNAUTHORIZED: '認証が必要です',
    FORBIDDEN: 'アクセス権限がありません',
    SESSION_EXPIRED: 'セッションが期限切れです',
    INVALID_TOKEN: 'トークンが無効です',
    TOKEN_EXPIRED: 'トークンが期限切れです',
    INVALID_CREDENTIALS: 'メールアドレスまたはパスワードが正しくありません',
    EMAIL_ALREADY_EXISTS: 'このメールアドレスは既に使用されています',
    USERNAME_ALREADY_EXISTS: 'このユーザー名は既に使用されています',
    INVALID_INPUT: '入力内容を確認してください',
    MISSING_REQUIRED_FIELD: '必須項目が入力されていません',
    USER_NOT_FOUND: 'ユーザーが見つかりません',
    NO_HEARTS_LEFT: 'ハートが足りません',
    DAILY_PROBLEM_NOT_FOUND: '今日の1問が見つかりません',
    DAILY_PROBLEM_UNAVAILABLE: '今日の1問を用意できませんでした',
    DAILY_PROBLEM_EXPIRED: 'この問題の受付は終わりました',
    LESSON_NOT_FOUND: 'レッスンが見つかりません',
    FEEDBACK_NOT_FOUND: 'ご意見が見つかりません',
    FEEDBACK_RATE_LIMITED: 'しばらくしてからもう一度送ってください',
    FEEDBACK_EDIT_EXPIRED: 'このご意見はもう書き直せません',
    SKIP_TEST_NOT_AVAILABLE: 'この章の飛び級テストはありません',
    SKIP_TEST_ALREADY_TAKEN: '今日はもうこの章の飛び級テストを受けました',
    SKIP_TEST_ALREADY_UNLOCKED: 'この章のレッスンはもう開いています',
    SKIP_TEST_ATTEMPT_NOT_FOUND: '飛び級テストが見つかりません',
    SKIP_TEST_ATTEMPT_FINISHED: 'この飛び級テストはもう終わっています',
    SKIP_TEST_ATTEMPT_EXPIRED: '時間が過ぎたので、この飛び級テストは終わりました',
    SKIP_TEST_ANSWER_OUT_OF_ORDER: '答える問題の順番がちがいます',
    CPU_ILLEGAL_POSITION: '局面か指し手が正しくありません',
    CPU_GAME_OVER: 'この局面ではもう指せる手がありません',
    CPU_BUSY: 'サーバーが混みあっています。少し待ってからもう一度お試しください',
    CPU_ENGINE_UNAVAILABLE: 'サーバーの CPU がいまお休み中です',
    RATE_LIMITED: 'リクエストが多すぎます。しばらくしてからもう一度お試しください',
    ROUTE_NOT_FOUND: '指定された URL が見つかりません',
    INTERNAL_ERROR: 'サーバーエラーが発生しました',
    DATABASE_ERROR: 'サーバーエラーが発生しました',
    NETWORK_ERROR: 'ネットワークに接続できません',
    UNKNOWN_ERROR: 'エラーが発生しました',
  }
  return messages[code] || 'エラーが発生しました'
}
