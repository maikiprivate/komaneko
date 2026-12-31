/**
 * 設定画面に出すアプリのバージョン（app.json の version とビルド番号）
 *
 * ビルド番号は、ビルドに入った本当の番号（expo-application の nativeBuildVersion。EAS が数える）を使う。
 * 取れないとき（Expo Go では Expo Go 自身の番号になるので使わない）は、app.json の
 * ios.buildNumber / android.versionCode に戻す。
 * 純粋な関数だけにして、expo-constants・expo-application から読むのは getAppVersionLabel（versionUtils）で行う。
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
  /** ビルドに入った本当のビルド番号（取れなければ null・省略） */
  nativeBuildVersion?: string | null,
): string {
  const version = config?.version || '0.0.0'
  const build = nativeBuildVersion
    ? nativeBuildVersion
    : platform === 'ios'
      ? config?.ios?.buildNumber
      : platform === 'android'
        ? config?.android?.versionCode
        : undefined
  return build !== undefined && build !== null && String(build) !== ''
    ? `${version}（ビルド ${build}）`
    : version
}
