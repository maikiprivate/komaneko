import { describe, expect, it } from 'vitest'

import {
  appVersionPolicyError,
  decideAppUpdate,
  isAppPlatform,
  isAppVersionString,
} from './appVersion.js'

describe('decideAppUpdate', () => {
  const policy = { minVersion: '1.2.0', recommendedVersion: '1.5.0' }

  it('最低より古ければ required', () => {
    expect(decideAppUpdate('1.1.9', policy)).toBe('required')
    expect(decideAppUpdate('0.9', policy)).toBe('required')
  })

  it('最低以上で推奨より古ければ recommended', () => {
    expect(decideAppUpdate('1.2.0', policy)).toBe('recommended')
    expect(decideAppUpdate('1.4.99', policy)).toBe('recommended')
  })

  it('推奨以上なら none', () => {
    expect(decideAppUpdate('1.5.0', policy)).toBe('none')
    expect(decideAppUpdate('1.5', policy)).toBe('none')
    expect(decideAppUpdate('2.0.0', policy)).toBe('none')
  })

  it('数字の大きさで比べる（1.10.0 は 1.9.0 より新しい）', () => {
    expect(decideAppUpdate('1.9.0', { minVersion: '1.10.0', recommendedVersion: null })).toBe(
      'required',
    )
    expect(decideAppUpdate('1.10.0', { minVersion: '1.9.0', recommendedVersion: null })).toBe(
      'none',
    )
  })

  it('決まりがない・空なら none', () => {
    expect(decideAppUpdate('1.0.0', null)).toBe('none')
    expect(decideAppUpdate('1.0.0', undefined)).toBe('none')
    expect(decideAppUpdate('1.0.0', { minVersion: null, recommendedVersion: null })).toBe('none')
    expect(decideAppUpdate('1.0.0', { minVersion: '', recommendedVersion: '' })).toBe('none')
  })

  it('推奨だけでも働く', () => {
    expect(decideAppUpdate('1.0.0', { minVersion: null, recommendedVersion: '1.1.0' })).toBe(
      'recommended',
    )
  })

  it('読めない版は止めない（none）', () => {
    expect(decideAppUpdate('abc', policy)).toBe('none')
    expect(decideAppUpdate(null, policy)).toBe('none')
    expect(decideAppUpdate('', policy)).toBe('none')
    expect(decideAppUpdate('1.0.0', { minVersion: 'x', recommendedVersion: 'y' })).toBe('none')
  })
})

describe('isAppVersionString', () => {
  it('数字と点（1〜4つ）', () => {
    expect(isAppVersionString('1')).toBe(true)
    expect(isAppVersionString('1.0')).toBe(true)
    expect(isAppVersionString('1.10.0')).toBe(true)
    expect(isAppVersionString('1.2.3.4')).toBe(true)
  })

  it('それ以外はだめ', () => {
    expect(isAppVersionString('1.2.3.4.5')).toBe(false)
    expect(isAppVersionString('01.0.0')).toBe(false)
    expect(isAppVersionString('1.0.0-beta')).toBe(false)
    expect(isAppVersionString(' 1.0.0')).toBe(false)
    expect(isAppVersionString('v1.0.0')).toBe(false)
    expect(isAppVersionString('')).toBe(false)
    expect(isAppVersionString(null)).toBe(false)
    expect(isAppVersionString(1)).toBe(false)
  })
})

describe('isAppPlatform', () => {
  it('ios と android だけ', () => {
    expect(isAppPlatform('ios')).toBe(true)
    expect(isAppPlatform('android')).toBe(true)
    expect(isAppPlatform('web')).toBe(false)
    expect(isAppPlatform(undefined)).toBe(false)
  })
})

describe('appVersionPolicyError', () => {
  it('正しい組み合わせなら null', () => {
    expect(appVersionPolicyError(null, null)).toBeNull()
    expect(appVersionPolicyError('1.0.0', null)).toBeNull()
    expect(appVersionPolicyError(null, '1.0.0')).toBeNull()
    expect(appVersionPolicyError('1.0.0', '1.0.0')).toBeNull()
    expect(appVersionPolicyError('1.9.0', '1.10.0')).toBeNull()
  })

  it('推奨が最低より低いとだめ', () => {
    expect(appVersionPolicyError('1.10.0', '1.9.0')).toMatch('推奨バージョンは最低バージョン以上')
  })

  it('読めない版はだめ', () => {
    expect(appVersionPolicyError('1.0.0-beta', null)).toMatch('最低バージョン')
    expect(appVersionPolicyError(null, 'abc')).toMatch('推奨バージョン')
  })
})
