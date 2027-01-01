/**
 * エラー収集（Sentry）の設定
 *
 * Sentry の SDK を読み込まない純粋な関数だけを置く（テストしやすくするため）。
 * 初期化は errorReporting.ts。
 *
 * - DSN（EXPO_PUBLIC_SENTRY_DSN）がないときは何もしない（null を返す）
 * - 個人情報は送らない（sendDefaultPii: false。メール・ユーザー名・IP を付けない）
 * - 性能の計測（トレース）はしない（無料の枠を使い切らないように）
 */

/** Sentry.init に渡す設定のうち、駒猫で決めるもの */
export interface SentryOptions {
  dsn: string
  environment: string
  release: string | undefined
  sendDefaultPii: false
  tracesSampleRate: 0
  beforeSend: <T extends SentryEventLike>(event: T) => T
}

/** beforeSend で触る部分だけの型（SDK の型に依存しない） */
export interface SentryEventLike {
  user?: { id?: string | number; [key: string]: unknown }
  request?: { headers?: Record<string, string>; cookies?: unknown; data?: unknown }
}

/**
 * 送る前に、利用者を特定できる情報を消す
 * （SDK が付けることのある user・リクエストのヘッダー（Authorization）・本文）
 */
export function scrubEvent<T extends SentryEventLike>(event: T): T {
  if (event.user) {
    event.user = undefined
  }
  if (event.request) {
    event.request.headers = undefined
    event.request.cookies = undefined
    event.request.data = undefined
  }
  return event
}

export function buildSentryOptions(params: {
  dsn: string | undefined
  isDev: boolean
  appVersion: string | undefined
  /** ビルドの種類（eas.json の EXPO_PUBLIC_SENTRY_ENVIRONMENT）。なければ開発中かどうかで決める */
  environment?: string | undefined
}): SentryOptions | null {
  const dsn = params.dsn?.trim()
  if (!dsn) return null
  return {
    dsn,
    environment: params.isDev ? 'development' : params.environment?.trim() || 'production',
    release: params.appVersion ? `komaneko-app@${params.appVersion}` : undefined,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
  }
}
