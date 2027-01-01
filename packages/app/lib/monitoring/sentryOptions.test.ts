import { describe, expect, it } from 'vitest'

import { buildSentryOptions, scrubEvent } from './sentryOptions'

describe('buildSentryOptions', () => {
  it('DSN がなければ null（エラー収集をしない）', () => {
    expect(buildSentryOptions({ dsn: undefined, isDev: false, appVersion: '1.0.0' })).toBeNull()
    expect(buildSentryOptions({ dsn: '', isDev: false, appVersion: '1.0.0' })).toBeNull()
    expect(buildSentryOptions({ dsn: '   ', isDev: false, appVersion: '1.0.0' })).toBeNull()
  })

  it('DSN があれば、個人情報なし・トレースなしの設定を返す', () => {
    const options = buildSentryOptions({
      dsn: 'https://key@o1.ingest.sentry.io/1',
      isDev: false,
      appVersion: '1.0.0',
    })
    expect(options).toMatchObject({
      dsn: 'https://key@o1.ingest.sentry.io/1',
      environment: 'production',
      release: 'komaneko-app@1.0.0',
      sendDefaultPii: false,
      tracesSampleRate: 0,
    })
  })

  it('開発中は environment を development にする', () => {
    const options = buildSentryOptions({ dsn: 'https://k@x/1', isDev: true, appVersion: undefined })
    expect(options?.environment).toBe('development')
    expect(options?.release).toBeUndefined()
  })
})

describe('buildSentryOptions の environment', () => {
  const dsn = 'https://k@x/1'
  it('ビルドの種類が渡されればそれを使う（preview・local など）', () => {
    expect(
      buildSentryOptions({ dsn, isDev: false, appVersion: '1.0.0', environment: 'preview' })
        ?.environment,
    ).toBe('preview')
  })
  it('開発中は、渡されても development', () => {
    expect(
      buildSentryOptions({ dsn, isDev: true, appVersion: '1.0.0', environment: 'preview' })
        ?.environment,
    ).toBe('development')
  })
  it('空なら production', () => {
    expect(
      buildSentryOptions({ dsn, isDev: false, appVersion: '1.0.0', environment: ' ' })?.environment,
    ).toBe('production')
  })
})

describe('scrubEvent', () => {
  it('user・リクエストのヘッダー・本文を消す', () => {
    const event = scrubEvent({
      user: { id: 'u1', email: 'a@example.com' },
      request: { headers: { Authorization: 'Bearer x' }, cookies: 'c', data: { password: 'p' } },
    })
    expect(event.user).toBeUndefined()
    expect(event.request).toEqual({ headers: undefined, cookies: undefined, data: undefined })
  })

  it('消すものがなければそのまま', () => {
    expect(scrubEvent({})).toEqual({})
  })
})
