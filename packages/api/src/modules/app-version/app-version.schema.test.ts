/**
 * 強制アップデート（アプリの版）スキーマのテスト
 */

import { describe, expect, it } from 'vitest'

import { appVersionQuerySchema, updateAppVersionSettingSchema } from './app-version.schema.js'

const valid = {
  minVersion: '1.0.0',
  recommendedVersion: '1.2.0',
  storeUrl: 'https://apps.apple.com/jp/app/id1234567890',
  message: '新しい詰将棋がふえたにゃ',
}

describe('appVersionQuerySchema', () => {
  it('ios と android だけ', () => {
    expect(appVersionQuerySchema.safeParse({ platform: 'ios' }).success).toBe(true)
    expect(appVersionQuerySchema.safeParse({ platform: 'android' }).success).toBe(true)
    expect(appVersionQuerySchema.safeParse({ platform: 'web' }).success).toBe(false)
    expect(appVersionQuerySchema.safeParse({}).success).toBe(false)
  })
})

describe('updateAppVersionSettingSchema', () => {
  it('正しい値はそのまま', () => {
    expect(updateAppVersionSettingSchema.parse(valid)).toEqual(valid)
  })

  it('空の文字・空白だけは null、前後の空白は落とす', () => {
    expect(
      updateAppVersionSettingSchema.parse({
        minVersion: ' ',
        recommendedVersion: '',
        storeUrl: '  https://play.google.com/store/apps/details?id=com.komaneko.app ',
        message: '   ',
      }),
    ).toEqual({
      minVersion: null,
      recommendedVersion: null,
      storeUrl: 'https://play.google.com/store/apps/details?id=com.komaneko.app',
      message: null,
    })
  })

  it('全部 null でよい（何も求めない）', () => {
    const none = { minVersion: null, recommendedVersion: null, storeUrl: null, message: null }
    expect(updateAppVersionSettingSchema.parse(none)).toEqual(none)
  })

  it('4つとも要る（書き忘れで消さないように）', () => {
    expect(updateAppVersionSettingSchema.safeParse({ minVersion: '1.0.0' }).success).toBe(false)
  })

  it('版の形がちがうとだめ', () => {
    for (const bad of ['1.0.0-beta', 'v1.0.0', '1..0', '1.2.3.4.5', '01.0']) {
      expect(updateAppVersionSettingSchema.safeParse({ ...valid, minVersion: bad }).success).toBe(
        false,
      )
    }
  })

  it('推奨が最低より低いとだめ（数字の大きさで比べる）', () => {
    const result = updateAppVersionSettingSchema.safeParse({
      ...valid,
      minVersion: '1.10.0',
      recommendedVersion: '1.9.0',
    })
    expect(result.success).toBe(false)
    expect(
      updateAppVersionSettingSchema.safeParse({
        ...valid,
        minVersion: '1.9.0',
        recommendedVersion: '1.10.0',
      }).success,
    ).toBe(true)
  })

  it('ストアの URL は https だけ', () => {
    for (const bad of [
      'http://apps.apple.com/app/id1',
      'itms-apps://x',
      'javascript:alert(1)',
      'ストア',
    ]) {
      expect(updateAppVersionSettingSchema.safeParse({ ...valid, storeUrl: bad }).success).toBe(
        false,
      )
    }
    expect(
      updateAppVersionSettingSchema.safeParse({
        ...valid,
        storeUrl: `https://example.com/${'a'.repeat(500)}`,
      }).success,
    ).toBe(false)
  })

  it('文は200文字まで（絵文字も1文字）', () => {
    expect(
      updateAppVersionSettingSchema.safeParse({ ...valid, message: '🐱'.repeat(200) }).success,
    ).toBe(true)
    expect(
      updateAppVersionSettingSchema.safeParse({ ...valid, message: 'あ'.repeat(201) }).success,
    ).toBe(false)
  })
})
