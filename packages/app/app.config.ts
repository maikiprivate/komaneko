/**
 * app.json に、ビルドの種類（APP_VARIANT）ごとの違いを足す
 *
 * - 何もなし（Expo Go・preview・production）: app.json のまま。本番の API（HTTPS）につながる
 * - APP_VARIANT=local（eas.json の local-api）: 手元の API につなぐ確認用のビルド。端末の http://localhost:3000 を見るので、
 *   `adb reverse tcp:3000 tcp:<Mac の API のポート>` で Mac の API につなぐ（エミュレーターでも実機の USB でも同じ）。
 *   HTTP を許すのはこのビルドだけ。
 *   本物と並べて入れられるように、名前とパッケージ名を変える
 */

import type { ConfigContext, ExpoConfig } from 'expo/config'
import { type ConfigPlugin, withAndroidManifest } from 'expo/config-plugins'

const isLocalVariant = process.env.APP_VARIANT === 'local'

/** Android で HTTP（暗号化なし）の通信を許す。確認用のビルドだけで使う */
const withCleartextTraffic: ConfigPlugin = (config) =>
  withAndroidManifest(config, (c) => {
    const application = c.modResults.manifest.application?.[0]
    if (application) {
      application.$['android:usesCleartextTraffic'] = 'true'
    }
    return c
  })

export default ({ config }: ConfigContext): ExpoConfig => {
  const base = config as ExpoConfig
  if (!isLocalVariant) {
    return base
  }
  return withCleartextTraffic({
    ...base,
    name: `${base.name}（確認用）`,
    ios: { ...base.ios, bundleIdentifier: `${base.ios?.bundleIdentifier}.local` },
    android: { ...base.android, package: `${base.android?.package}.local` },
  })
}
