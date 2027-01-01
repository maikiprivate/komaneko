// Metro の設定。Expo の既定に、Sentry の Debug ID（バンドルとソースマップを結びつける印）を足す。
// ストア版のビルド（EAS の production・preview）では、@sentry/react-native のプラグインが
// SENTRY_AUTH_TOKEN でソースマップを Sentry に上げる（eas.json・app.json を参照）
const { getSentryExpoConfig } = require('@sentry/react-native/metro')

module.exports = getSentryExpoConfig(__dirname)
