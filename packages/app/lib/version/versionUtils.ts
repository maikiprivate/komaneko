/**
 * アプリの版（設定画面の表示・強制アップデートで比べる版）
 */

import * as Application from 'expo-application'
import Constants, { ExecutionEnvironment } from 'expo-constants'
import { Platform } from 'react-native'

import { formatAppVersionLabel } from './appVersionLabel'

/** Expo Go のアプリの ID（Android・iOS） */
const EXPO_GO_APPLICATION_IDS = ['host.exp.exponent', 'host.exp.Exponent']

/**
 * Expo Go で動いているか
 *
 * SDK 58 の Expo Go（Android）は executionEnvironment が 'bare' になることがあるので、
 * アプリの ID でも確かめる（2027-01-01 にエミュレーターで確認）。
 */
export function isExpoGo(): boolean {
  return (
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    EXPO_GO_APPLICATION_IDS.includes(Application.applicationId ?? '')
  )
}

/**
 * アプリの現在のバージョンを取得
 */
export function getAppVersion(): string {
  return Constants.expoConfig?.version || '0.0.0'
}

/**
 * 強制アップデートで比べる版（ストアで入れたビルドの版）
 *
 * ビルドに入った版（nativeApplicationVersion）を使う。EAS Update（OTA）を当てると
 * expoConfig.version は OTA の app.json の値になり、ビルドの版とずれることがあるため。
 * Expo Go では nativeApplicationVersion が Expo Go 自身の版になるので app.json の版を使う。
 */
export function getInstalledAppVersion(): string | null {
  if (isExpoGo()) {
    return Constants.expoConfig?.version ?? null
  }
  return Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? null
}

/**
 * 設定画面に出すバージョン（「1.0.0（ビルド 1）」）
 */
export function getAppVersionLabel(): string {
  // Expo Go（storeClient）では nativeBuildVersion が Expo Go 自身の番号になるので使わない
  const nativeBuild = isExpoGo() ? null : Application.nativeBuildVersion
  return formatAppVersionLabel(Constants.expoConfig, Platform.OS, nativeBuild)
}
