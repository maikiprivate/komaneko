// 駒猫 共有パッケージ
// API型定義、定数などを追加予定

export const APP_NAME = '駒猫'
export const APP_NAME_EN = 'Komaneko'
export const APP_VERSION = '0.1.0'

// バリデーションルール
export * from './validation/index.js'

// バージョンユーティリティ
export * from './utils/version.js'

// レッスンの手順（moveTree）
export * from './lesson/moveTree.js'

// レッスンのステップ（指す問題・説明・クイズ）
export * from './lesson/lessonStep.js'

// レッスンの対局のステップ（駒猫とのミニ対局）
export * from './lesson/matchStep.js'

// ご意見（フィードバック）
export * from './feedback/feedback.js'

// 駒塾の飛び級テスト
export * from './lesson/skipTest.js'

// コース（章）の公開状態
export * from './lesson/course.js'

// 強制アップデート（アプリの版）
export * from './appVersion/appVersion.js'
