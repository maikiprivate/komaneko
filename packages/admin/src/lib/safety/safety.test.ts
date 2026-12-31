import { describe, expect, it, vi } from 'vitest'

import { formatApiError, formatErrorDetails } from './apiError'
import { classifyApiUrl, resolveApiEnv } from './apiEnv'
import { PRODUCTION_CONFIRM_WORD, confirmDanger } from './confirmDanger'

describe('classifyApiUrl', () => {
  it('本番（Fly.io）', () => {
    expect(classifyApiUrl('https://komaneko-api.fly.dev')).toBe('production')
    expect(classifyApiUrl('https://KOMANEKO-API.fly.dev/')).toBe('production')
  })

  it('手元', () => {
    expect(classifyApiUrl('http://localhost:3077')).toBe('local')
    expect(classifyApiUrl('http://127.0.0.1:3000')).toBe('local')
    expect(classifyApiUrl('http://192.168.1.10:3000')).toBe('local')
  })

  it('ほか（ステージングなど）・読めない URL', () => {
    expect(classifyApiUrl('https://komaneko-api-staging.fly.dev')).toBe('other')
    expect(classifyApiUrl('not a url')).toBe('other')
  })
})

describe('resolveApiEnv', () => {
  it('URL がなければ localhost:3000', () => {
    expect(resolveApiEnv(undefined, undefined)).toEqual({
      url: 'http://localhost:3000',
      kind: 'local',
      overridden: false,
    })
  })

  it('VITE_API_ENV で決め打ちできる（知らない値は無視）', () => {
    expect(resolveApiEnv('http://localhost:3077', 'production')).toMatchObject({
      kind: 'production',
      overridden: true,
    })
    expect(resolveApiEnv('http://localhost:3077', 'prod')).toMatchObject({
      kind: 'local',
      overridden: false,
    })
  })
})

describe('confirmDanger', () => {
  const local = resolveApiEnv('http://localhost:3077', undefined)
  const production = resolveApiEnv('https://komaneko-api.fly.dev', undefined)

  it('手元: 1回の確認だけ', () => {
    const deps = { confirm: vi.fn(() => true), prompt: vi.fn(() => null) }
    expect(confirmDanger('消しますか？', '削除', local, deps)).toBe(true)
    expect(deps.prompt).not.toHaveBeenCalled()
  })

  it('本番: もう一度「本番」と打たないと進まない', () => {
    const ok = {
      confirm: vi.fn(() => true),
      prompt: vi.fn((_m: string) => ` ${PRODUCTION_CONFIRM_WORD} `),
    }
    expect(confirmDanger('消しますか？', 'コースを削除', production, ok)).toBe(true)
    expect(ok.prompt.mock.calls[0]?.[0]).toContain('https://komaneko-api.fly.dev')
    expect(ok.prompt.mock.calls[0]?.[0]).toContain('コースを削除')

    const wrong = { confirm: vi.fn(() => true), prompt: vi.fn(() => 'はい') }
    expect(confirmDanger('消しますか？', '削除', production, wrong)).toBe(false)
    const cancel = { confirm: vi.fn(() => true), prompt: vi.fn(() => null) }
    expect(confirmDanger('消しますか？', '削除', production, cancel)).toBe(false)
  })

  it('1回目で取り消したら聞かない', () => {
    const deps = { confirm: vi.fn(() => false), prompt: vi.fn(() => PRODUCTION_CONFIRM_WORD) }
    expect(confirmDanger('消しますか？', '削除', production, deps)).toBe(false)
    expect(deps.prompt).not.toHaveBeenCalled()
  })
})

describe('formatApiError', () => {
  it('details の項目と理由を並べる', () => {
    const error = Object.assign(new Error('入力が不正です'), {
      details: {
        errors: { status: ['公開状態は draft・published・archived のどれかにしてください'] },
      },
    })
    expect(formatApiError(error, '失敗しました')).toBe(
      '入力が不正です\n・公開状態: 公開状態は draft・published・archived のどれかにしてください',
    )
  })

  it('details の message と、知らない項目名もそのまま出す', () => {
    expect(
      formatErrorDetails({ message: 'filename を指定してください', errors: { foo: ['だめ'] } }),
    ).toEqual(['filename を指定してください', 'foo: だめ'])
  })

  it('details がなければ message だけ。Error でなければ fallback', () => {
    expect(formatApiError(new Error('見つかりません'), 'x')).toBe('見つかりません')
    expect(formatApiError('oops', '失敗しました')).toBe('失敗しました')
  })
})
