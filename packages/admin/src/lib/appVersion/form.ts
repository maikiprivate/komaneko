/**
 * 「アプリの版」の画面の入力（純粋な関数）
 *
 * - 入力欄の文字から API に送る値を作る（空は null）
 * - 保存の前のダイアログに出す「前 → 後」と注意
 * 詳細 docs/designs/force-update.md
 */

import {
  APP_PLATFORM_LABELS,
  APP_VERSION_MESSAGE_MAX_LENGTH,
  type AppPlatform,
  type AppVersionPolicy,
  DEFAULT_PLAY_STORE_URL,
  appVersionPolicyError,
  compareVersions,
} from '@komaneko/shared'

export type AppVersionInput = Omit<AppVersionPolicy, 'platform'>

export interface AppVersionFormValues {
  minVersion: string
  recommendedVersion: string
  storeUrl: string
  message: string
}

const FIELDS: { key: keyof AppVersionInput; label: string }[] = [
  { key: 'minVersion', label: '最低バージョン' },
  { key: 'recommendedVersion', label: '推奨バージョン' },
  { key: 'storeUrl', label: 'ストアの URL' },
  { key: 'message', label: '表示する文' },
]

export function toFormValues(value: AppVersionInput): AppVersionFormValues {
  return {
    minVersion: value.minVersion ?? '',
    recommendedVersion: value.recommendedVersion ?? '',
    storeUrl: value.storeUrl ?? '',
    message: value.message ?? '',
  }
}

export function toInput(form: AppVersionFormValues): AppVersionInput {
  const clean = (text: string) => (text.trim() === '' ? null : text.trim())
  return {
    minVersion: clean(form.minVersion),
    recommendedVersion: clean(form.recommendedVersion),
    storeUrl: clean(form.storeUrl),
    message: clean(form.message),
  }
}

/** 保存できない理由（なければ null）。サーバーでも同じことを確かめる */
export function formError(input: AppVersionInput): string | null {
  const policyError = appVersionPolicyError(input.minVersion, input.recommendedVersion)
  if (policyError) return policyError
  if (input.storeUrl !== null && !/^https:\/\/[^\s/]+/.test(input.storeUrl)) {
    return 'ストアの URL は https:// で始めてください'
  }
  if (input.message !== null && [...input.message].length > APP_VERSION_MESSAGE_MAX_LENGTH) {
    return `表示する文は${APP_VERSION_MESSAGE_MAX_LENGTH}文字までです`
  }
  return null
}

export interface ChangeLine {
  label: string
  before: string
  after: string
}

const show = (value: string | null) => value ?? '（なし）'

/** 変わる項目だけ */
export function changeLines(before: AppVersionInput, after: AppVersionInput): ChangeLine[] {
  return FIELDS.filter(({ key }) => before[key] !== after[key]).map(({ key, label }) => ({
    label,
    before: show(before[key]),
    after: show(after[key]),
  }))
}

/** 最低バージョンを上げる（新しく決める）か。上げると、それより古い人は全員使えなくなる */
export function raisesMinVersion(before: AppVersionInput, after: AppVersionInput): boolean {
  if (after.minVersion === null) return false
  if (before.minVersion === null) return true
  return compareVersions(after.minVersion, before.minVersion) > 0
}

/** ダイアログに出す注意 */
export function changeWarnings(
  platform: AppPlatform,
  before: AppVersionInput,
  after: AppVersionInput,
): string[] {
  const name = APP_PLATFORM_LABELS[platform]
  const warnings: string[] = []
  if (raisesMinVersion(before, after)) {
    warnings.push(
      `${name}で ${after.minVersion} より古いアプリは、閉じられない画面になり使えなくなります。${after.minVersion} 以上がストアで公開されているか確かめてください。`,
    )
  }
  if (after.recommendedVersion !== null && after.recommendedVersion !== before.recommendedVersion) {
    warnings.push(
      `${name}で ${after.recommendedVersion} より古いアプリに、1日1回「新しいバージョンが出たにゃ」と出ます。`,
    )
  }
  if ((after.minVersion !== null || after.recommendedVersion !== null) && after.storeUrl === null) {
    warnings.push(
      platform === 'android'
        ? `ストアの URL がないので、${DEFAULT_PLAY_STORE_URL} をひらきます。`
        : 'ストアの URL がないので、アプリには「App Store で『駒猫』をさがしてね」とだけ出ます（ボタンなし）。',
    )
  }
  return warnings
}
