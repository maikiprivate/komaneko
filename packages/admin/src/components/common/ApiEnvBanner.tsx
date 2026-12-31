/**
 * 接続先の帯（画面の上にいつも出す）
 *
 * - 本番: 赤い帯「本番につないでいます」
 * - 手元: 細い灰色の帯で接続先の URL
 * - ほか: 黄色の帯
 * 決め方は lib/safety/apiEnv.ts
 */

import { API_ENV, type ApiEnv } from '../../lib/safety/apiEnv'

export function ApiEnvBanner({ env = API_ENV }: { env?: ApiEnv }) {
  const note = env.overridden ? '（VITE_API_ENV で指定）' : ''
  if (env.kind === 'production') {
    return (
      <div
        role="alert"
        data-testid="api-env-banner"
        className="sticky top-0 z-40 flex items-center justify-center gap-3 bg-red-600 px-4 py-2 text-sm font-bold text-white shadow print:hidden"
      >
        <span aria-hidden>⚠</span>
        <span>本番につないでいます</span>
        <span className="font-mono font-normal text-red-100">
          {env.url}
          {note}
        </span>
        <span className="font-normal text-red-100">消す・上書きはやり直せません</span>
      </div>
    )
  }
  if (env.kind === 'other') {
    return (
      <div
        data-testid="api-env-banner"
        className="sticky top-0 z-40 flex items-center justify-center gap-3 bg-amber-400 px-4 py-1.5 text-xs font-semibold text-amber-950 print:hidden"
      >
        <span>手元でも本番でもない API につないでいます</span>
        <span className="font-mono font-normal">
          {env.url}
          {note}
        </span>
      </div>
    )
  }
  return (
    <div
      data-testid="api-env-banner"
      className="sticky top-0 z-40 flex items-center justify-center gap-2 bg-slate-200 px-4 py-1 text-xs text-slate-600 print:hidden"
    >
      <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
      <span>手元の API</span>
      <span className="font-mono">
        {env.url}
        {note}
      </span>
    </div>
  )
}
