import { describe, expect, it } from 'vitest'

import {
  INITIAL_APP_UPDATE_STATE,
  localDateKey,
  nextAppUpdateState,
  resolveStoreUrl,
  shouldCheckNow,
  shouldShowRecommendToday,
} from './appUpdateState'

const policy = {
  platform: 'android' as const,
  minVersion: '1.1.0',
  recommendedVersion: '1.3.0',
  storeUrl: null,
  message: null,
}

describe('nextAppUpdateState', () => {
  it('読めたら今の版で決める', () => {
    expect(nextAppUpdateState(INITIAL_APP_UPDATE_STATE, '1.0.0', policy).status).toBe('required')
    expect(nextAppUpdateState(INITIAL_APP_UPDATE_STATE, '1.2.0', policy).status).toBe('recommended')
    expect(nextAppUpdateState(INITIAL_APP_UPDATE_STATE, '1.3.0', policy).status).toBe('none')
  })

  it('読めなければ今のまま（止めないし、出ているものも消さない）', () => {
    expect(nextAppUpdateState(INITIAL_APP_UPDATE_STATE, '1.0.0', null)).toBe(
      INITIAL_APP_UPDATE_STATE,
    )
    const required = { status: 'required' as const, policy }
    expect(nextAppUpdateState(required, '1.0.0', null)).toBe(required)
  })

  it('管理画面で戻したら、次に読んだとき消える', () => {
    const required = { status: 'required' as const, policy }
    const cleared = { ...policy, minVersion: null, recommendedVersion: null }
    expect(nextAppUpdateState(required, '1.0.0', cleared).status).toBe('none')
  })

  it('今の版が読めなければ止めない', () => {
    expect(nextAppUpdateState(INITIAL_APP_UPDATE_STATE, null, policy).status).toBe('none')
  })
})

describe('shouldCheckNow', () => {
  it('はじめてか、30秒たったら読む', () => {
    expect(shouldCheckNow(null, 0)).toBe(true)
    expect(shouldCheckNow(1000, 1000 + 29_999)).toBe(false)
    expect(shouldCheckNow(1000, 1000 + 30_000)).toBe(true)
  })
})

describe('shouldShowRecommendToday', () => {
  it('端末の日付で1日1回', () => {
    const now = new Date(2027, 0, 1, 23, 59)
    expect(localDateKey(now)).toBe('2027-01-01')
    expect(shouldShowRecommendToday(null, now)).toBe(true)
    expect(shouldShowRecommendToday('2027-01-01', now)).toBe(false)
    expect(shouldShowRecommendToday('2026-12-31', now)).toBe(true)
    expect(shouldShowRecommendToday('2027-01-01', new Date(2027, 0, 2, 0, 0))).toBe(true)
  })
})

describe('resolveStoreUrl', () => {
  it('入れた URL を使う', () => {
    expect(resolveStoreUrl('ios', 'https://apps.apple.com/app/id1')).toBe(
      'https://apps.apple.com/app/id1',
    )
  })

  it('なければ Android は Play、iPhone は null', () => {
    expect(resolveStoreUrl('android', null)).toBe(
      'https://play.google.com/store/apps/details?id=com.komaneko.app',
    )
    expect(resolveStoreUrl('ios', null)).toBeNull()
  })
})
