/**
 * エラー収集（Sentry）
 *
 * EXPO_PUBLIC_SENTRY_DSN がビルドのときに入っていれば、落ちたときのエラーを Sentry に送る。
 * 入っていなければ何もしない（Expo Go での開発・確認用のビルドなど）。
 */

import * as Sentry from '@sentry/react-native'
import Constants from 'expo-constants'

import { buildSentryOptions } from './sentryOptions'

let enabled = false

/** アプリの起動時に1回だけ呼ぶ */
export function initErrorReporting(): boolean {
  if (enabled) return true
  const options = buildSentryOptions({
    dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
    isDev: __DEV__,
    appVersion: Constants.expoConfig?.version,
    environment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT,
  })
  if (!options) return false
  Sentry.init(options)
  enabled = true
  return true
}

/** 画面の ErrorBoundary などで捕まえたエラーを送る（無効なら何もしない） */
export function reportError(error: unknown): void {
  if (!enabled) return
  Sentry.captureException(error)
}
