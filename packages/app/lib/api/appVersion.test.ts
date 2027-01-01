import { describe, expect, it, vi } from 'vitest'

import { fetchAppVersionPolicy, parseAppVersionPolicy } from './appVersion'

function response(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

describe('fetchAppVersionPolicy', () => {
  it('ログインなしで読み、決まりを返す', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      response(200, {
        data: {
          platform: 'ios',
          minVersion: '1.1.0',
          recommendedVersion: null,
          storeUrl: 'https://apps.apple.com/app/id1',
          message: 'こんにちは',
        },
      }),
    )
    const policy = await fetchAppVersionPolicy('ios', fetchImpl)
    expect(policy).toEqual({
      platform: 'ios',
      minVersion: '1.1.0',
      recommendedVersion: null,
      storeUrl: 'https://apps.apple.com/app/id1',
      message: 'こんにちは',
    })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toMatch(/\/api\/app-version\?platform=ios$/)
    expect(init.headers).toBeUndefined()
  })

  it('エラー・通信できない・時間切れは null', async () => {
    expect(
      await fetchAppVersionPolicy('ios', vi.fn().mockResolvedValue(response(500, {}))),
    ).toBeNull()
    expect(
      await fetchAppVersionPolicy(
        'ios',
        vi.fn().mockRejectedValue(new TypeError('Network request failed')),
      ),
    ).toBeNull()
    const hanging = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    ) as unknown as typeof fetch
    expect(await fetchAppVersionPolicy('android', hanging, 10)).toBeNull()
  })
})

describe('parseAppVersionPolicy', () => {
  it('形がおかしければ null、文字でない値は null にする', () => {
    expect(parseAppVersionPolicy(null, 'ios')).toBeNull()
    expect(parseAppVersionPolicy({}, 'ios')).toBeNull()
    expect(parseAppVersionPolicy({ data: { minVersion: 1, message: '' } }, 'android')).toEqual({
      platform: 'android',
      minVersion: null,
      recommendedVersion: null,
      storeUrl: null,
      message: null,
    })
  })
})
