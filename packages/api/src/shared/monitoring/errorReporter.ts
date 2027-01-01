/**
 * エラー収集（Sentry）
 *
 * 環境変数 SENTRY_DSN があるときだけ、予期しないエラー（500）を Sentry に送る。
 * ないとき（ローカル・テスト・DSN を入れる前の本番）は何もしない。
 *
 * - 個人情報は送らない（sendDefaultPii: false。送る前にヘッダー・本文・user も消す）
 * - 性能の計測（トレース）はしない（無料の枠を使い切らないように）
 * - 送るのは errorHandler の「予期しないエラー」だけ。AppError・入力の誤り（4xx）は送らない
 */

import * as Sentry from '@sentry/node'

/** beforeSend で触る部分だけの型 */
interface EventLike {
  user?: unknown
  request?: { headers?: unknown; cookies?: unknown; data?: unknown; query_string?: unknown }
}

/** 送る前に、利用者を特定できる情報（user・ヘッダーの Authorization・本文・クエリ）を消す */
export function scrubEvent<T extends EventLike>(event: T): T {
  if (event.user) event.user = undefined
  if (event.request) {
    event.request.headers = undefined
    event.request.cookies = undefined
    event.request.data = undefined
    event.request.query_string = undefined
  }
  return event
}

export function buildSentryOptions(env: NodeJS.ProcessEnv) {
  const dsn = env.SENTRY_DSN?.trim()
  if (!dsn) return null
  return {
    dsn,
    environment: env.NODE_ENV || 'development',
    // デプロイのコミット（GitHub Actions が SENTRY_RELEASE=komaneko-api@<sha> を入れる）。
    // なければ Fly のマシンのイメージ（デプロイごとに変わる）。どちらもなければ付けない
    release: env.SENTRY_RELEASE?.trim() || env.FLY_IMAGE_REF || undefined,
    sendDefaultPii: false as const,
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
  }
}

let enabled = false

/** サーバーの起動時に1回だけ呼ぶ。有効にしたら true */
export function initErrorReporting(env: NodeJS.ProcessEnv = process.env): boolean {
  if (enabled) return true
  const options = buildSentryOptions(env)
  if (!options) return false
  Sentry.init(options)
  enabled = true
  return true
}

/** 予期しないエラーを送る（無効なら何もしない） */
export function reportError(
  error: unknown,
  context: { method?: string; route?: string; requestId?: string } = {},
): void {
  if (!enabled) return
  Sentry.withScope((scope) => {
    if (context.method) scope.setTag('method', context.method)
    if (context.route) scope.setTag('route', context.route)
    if (context.requestId) scope.setTag('request_id', context.requestId)
    Sentry.captureException(error)
  })
}
