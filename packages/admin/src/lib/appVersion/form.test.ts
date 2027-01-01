import { describe, expect, it } from 'vitest'

import {
  changeLines,
  changeWarnings,
  formError,
  raisesMinVersion,
  toFormValues,
  toInput,
} from './form'

const empty = { minVersion: null, recommendedVersion: null, storeUrl: null, message: null }

describe('toInput / toFormValues', () => {
  it('空と空白は null、前後の空白は落とす', () => {
    expect(
      toInput({
        minVersion: ' 1.2.0 ',
        recommendedVersion: '',
        storeUrl: '  ',
        message: 'こんにちは',
      }),
    ).toEqual({
      minVersion: '1.2.0',
      recommendedVersion: null,
      storeUrl: null,
      message: 'こんにちは',
    })
  })

  it('null は空の欄に', () => {
    expect(toFormValues(empty)).toEqual({
      minVersion: '',
      recommendedVersion: '',
      storeUrl: '',
      message: '',
    })
  })
})

describe('formError', () => {
  it('正しければ null', () => {
    expect(formError(empty)).toBeNull()
    expect(
      formError({
        ...empty,
        minVersion: '1.0.0',
        recommendedVersion: '1.1.0',
        storeUrl: 'https://apps.apple.com/app/id1',
      }),
    ).toBeNull()
  })

  it('版の形・推奨が低い・URL・文の長さ', () => {
    expect(formError({ ...empty, minVersion: '1.0.0-beta' })).toMatch('最低バージョン')
    expect(formError({ ...empty, minVersion: '1.10.0', recommendedVersion: '1.9.0' })).toMatch(
      '推奨バージョンは最低バージョン以上',
    )
    expect(formError({ ...empty, storeUrl: 'http://example.com' })).toMatch('https://')
    expect(formError({ ...empty, message: 'あ'.repeat(201) })).toMatch('200文字')
  })
})

describe('changeLines', () => {
  it('変わる項目だけ、前と後', () => {
    expect(changeLines(empty, { ...empty, minVersion: '1.1.0' })).toEqual([
      { label: '最低バージョン', before: '（なし）', after: '1.1.0' },
    ])
    expect(changeLines(empty, empty)).toEqual([])
  })
})

describe('raisesMinVersion', () => {
  it('新しく決める・上げるとき true、下げる・消すとき false', () => {
    expect(raisesMinVersion(empty, { ...empty, minVersion: '1.0.0' })).toBe(true)
    expect(
      raisesMinVersion({ ...empty, minVersion: '1.9.0' }, { ...empty, minVersion: '1.10.0' }),
    ).toBe(true)
    expect(
      raisesMinVersion({ ...empty, minVersion: '1.10.0' }, { ...empty, minVersion: '1.9.0' }),
    ).toBe(false)
    expect(raisesMinVersion({ ...empty, minVersion: '1.0.0' }, empty)).toBe(false)
  })
})

describe('changeWarnings', () => {
  it('最低を上げると、使えなくなる注意', () => {
    const warnings = changeWarnings('ios', empty, {
      ...empty,
      minVersion: '1.2.0',
      storeUrl: 'https://apps.apple.com/app/id1',
    })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch('iPhoneで 1.2.0 より古いアプリは、閉じられない画面')
  })

  it('ストアの URL がないとき（Android は Play、iPhone はボタンなし）', () => {
    expect(
      changeWarnings('android', empty, { ...empty, recommendedVersion: '1.1.0' }).join(),
    ).toMatch('play.google.com')
    expect(changeWarnings('ios', empty, { ...empty, recommendedVersion: '1.1.0' }).join()).toMatch(
      'ボタンなし',
    )
  })

  it('消すだけなら注意なし', () => {
    expect(changeWarnings('ios', { ...empty, minVersion: '1.0.0' }, empty)).toEqual([])
  })
})
