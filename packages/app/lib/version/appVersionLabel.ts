/**
 * 設定画面に出すアプリのバージョン（app.json の version とビルド番号）
 *
 * ビルド番号は iOS が ios.buildNumber、Android が android.versionCode。
 * 純粋な関数だけにして、expo-constants から読むのは getAppVersionLabel（versionUtils）で行う。
 */

export interface AppVersionSource {
  version?: string | null
  ios?: { buildNumber?: string | null } | null
  android?: { versionCode?: number | null } | null
}

/** 「1.0.0（ビルド 1）」。ビルド番号がなければ「1.0.0」 */
export function formatAppVersionLabel(
  config: AppVersionSource | null | undefined,
  platform: string,
): string {
  const version = config?.version || '0.0.0'
  const build =
    platform === 'ios'
      ? config?.ios?.buildNumber
      : platform === 'android'
        ? config?.android?.versionCode
        : undefined
  return build !== undefined && build !== null && String(build) !== ''
    ? `${version}（ビルド ${build}）`
    : version
}
