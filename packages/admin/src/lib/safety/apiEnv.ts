/**
 * どの API につないでいるか（本番と手元の取り違え防止）
 *
 * 管理画面は手元の Vite から本番の API につなぐ使い方もするので、
 * 画面の上にいつも接続先を出し、本番なら戻せない操作の前にもう一度はっきり聞く。
 *
 * - 接続先は VITE_API_URL（なければ http://localhost:3000）
 * - 本番かどうかはホスト名で決める（PRODUCTION_HOSTS）
 * - VITE_API_ENV（production / local / other）で決め打ちにもできる
 *   （本番のドメインを変えたとき、または本番につながずに本番の表示を確かめるとき）
 */

export type ApiEnvKind = 'production' | 'local' | 'other'

/** 本番の API のホスト（Fly.io。前の Railway も念のため） */
export const PRODUCTION_HOSTS = ['komaneko-api.fly.dev', 'komaneko-production.up.railway.app']

export const DEFAULT_API_URL = 'http://localhost:3000'

/** ホスト名から、本番・手元・ほかを決める */
export function classifyApiUrl(url: string): ApiEnvKind {
  let host: string
  try {
    host = new URL(url).hostname.toLowerCase()
  } catch {
    return 'other'
  }
  if (PRODUCTION_HOSTS.includes(host)) return 'production'
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '::1' ||
    host.endsWith('.local') ||
    /^192\.168\./.test(host) ||
    /^10\./.test(host)
  ) {
    return 'local'
  }
  return 'other'
}

/** VITE_API_ENV の決め打ちを読む（知らない値は無視） */
export function parseApiEnvOverride(value: unknown): ApiEnvKind | null {
  return value === 'production' || value === 'local' || value === 'other' ? value : null
}

export interface ApiEnv {
  url: string
  kind: ApiEnvKind
  /** VITE_API_ENV で決め打ちしているか */
  overridden: boolean
}

export function resolveApiEnv(url: string | undefined, override: unknown): ApiEnv {
  const resolvedUrl = url || DEFAULT_API_URL
  const forced = parseApiEnvOverride(override)
  return {
    url: resolvedUrl,
    kind: forced ?? classifyApiUrl(resolvedUrl),
    overridden: forced !== null,
  }
}

/** この管理画面の接続先（ビルドのときに決まる） */
export const API_ENV: ApiEnv = resolveApiEnv(
  import.meta.env.VITE_API_URL,
  import.meta.env.VITE_API_ENV,
)

export const API_BASE_URL = API_ENV.url

/** 本番につないでいるか */
export function isProductionApi(env: ApiEnv = API_ENV): boolean {
  return env.kind === 'production'
}
