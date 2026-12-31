import { describe, expect, it } from 'vitest'

import { formatAppVersionLabel } from './appVersionLabel'

const config = { version: '1.0.0', ios: { buildNumber: '3' }, android: { versionCode: 5 } }

describe('formatAppVersionLabel', () => {
  it('iOS は buildNumber、Android は versionCode を出す', () => {
    expect(formatAppVersionLabel(config, 'ios')).toBe('1.0.0（ビルド 3）')
    expect(formatAppVersionLabel(config, 'android')).toBe('1.0.0（ビルド 5）')
  })

  it('ビルドに入った本当の番号があれば、それを使う', () => {
    expect(formatAppVersionLabel(config, 'ios', '12')).toBe('1.0.0（ビルド 12）')
    expect(formatAppVersionLabel(config, 'android', '34')).toBe('1.0.0（ビルド 34）')
  })

  it('本当の番号が取れなければ app.json の番号', () => {
    expect(formatAppVersionLabel(config, 'ios', null)).toBe('1.0.0（ビルド 3）')
    expect(formatAppVersionLabel(config, 'android', '')).toBe('1.0.0（ビルド 5）')
  })

  it('ビルド番号がなければバージョンだけ', () => {
    expect(formatAppVersionLabel({ version: '1.0.0' }, 'ios')).toBe('1.0.0')
    expect(formatAppVersionLabel(config, 'web')).toBe('1.0.0')
  })

  it('設定が読めなければ 0.0.0', () => {
    expect(formatAppVersionLabel(null, 'ios')).toBe('0.0.0')
  })
})
