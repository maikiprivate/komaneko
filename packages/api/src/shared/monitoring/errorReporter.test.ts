import { beforeEach, describe, expect, it, vi } from 'vitest'

const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  captureException: vi.fn(),
  withScope: vi.fn((fn: (scope: { setTag: () => void }) => void) => fn({ setTag: vi.fn() })),
}))
vi.mock('@sentry/node', () => sentry)

describe('errorReporter', () => {
  beforeEach(() => {
    vi.resetModules()
    sentry.init.mockClear()
    sentry.captureException.mockClear()
  })

  it('SENTRY_DSN がなければ初期化せず、送りもしない', async () => {
    const { initErrorReporting, reportError } = await import('./errorReporter.js')
    expect(initErrorReporting({})).toBe(false)
    reportError(new Error('x'))
    expect(sentry.init).not.toHaveBeenCalled()
    expect(sentry.captureException).not.toHaveBeenCalled()
  })

  it('SENTRY_DSN があれば、個人情報なし・トレースなしで初期化して送る', async () => {
    const { initErrorReporting, reportError } = await import('./errorReporter.js')
    expect(
      initErrorReporting({ SENTRY_DSN: 'https://k@o1.ingest.sentry.io/1', NODE_ENV: 'production' }),
    ).toBe(true)
    expect(sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: 'https://k@o1.ingest.sentry.io/1',
        environment: 'production',
        sendDefaultPii: false,
        tracesSampleRate: 0,
      }),
    )
    const error = new Error('boom')
    reportError(error, { method: 'GET', route: '/api/hearts' })
    expect(sentry.captureException).toHaveBeenCalledWith(error)
  })

  it('release は SENTRY_RELEASE、なければ FLY_IMAGE_REF', async () => {
    const { buildSentryOptions } = await import('./errorReporter.js')
    const dsn = 'https://k@o1.ingest.sentry.io/1'
    expect(
      buildSentryOptions({
        SENTRY_DSN: dsn,
        SENTRY_RELEASE: 'komaneko-api@abc',
        FLY_IMAGE_REF: 'img',
      })?.release,
    ).toBe('komaneko-api@abc')
    expect(buildSentryOptions({ SENTRY_DSN: dsn, FLY_IMAGE_REF: 'img' })?.release).toBe('img')
    expect(buildSentryOptions({ SENTRY_DSN: dsn })?.release).toBeUndefined()
  })

  it('scrubEvent は user・ヘッダー・本文・クエリを消す', async () => {
    const { scrubEvent } = await import('./errorReporter.js')
    const event = scrubEvent({
      user: { id: 'u1' },
      request: {
        headers: { authorization: 'Bearer x' },
        data: '{"password":"p"}',
        query_string: 'a=1',
      },
    })
    expect(event.user).toBeUndefined()
    expect(event.request).toEqual({
      headers: undefined,
      cookies: undefined,
      data: undefined,
      query_string: undefined,
    })
  })
})
