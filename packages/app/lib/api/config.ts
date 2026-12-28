/**
 * API設定
 *
 * APIベースURLの設定。
 *
 * 環境の切り替え方法:
 * - 本番: デフォルト（何も設定しない）
 * - 開発: .env.local に EXPO_PUBLIC_API_URL=http://192.168.x.x:3000 を設定
 *
 * 開発時の起動例:
 *   EXPO_PUBLIC_API_URL=http://192.168.1.7:3000 pnpm start
 */

// 本番 API（Fly.io、東京）。Fly のアプリ名が komaneko-api 以外になったら、ここも合わせる
// 手順: docs/designs/deployment-fly.md
const PRODUCTION_API_URL = 'https://komaneko-api.fly.dev'

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || PRODUCTION_API_URL

export const isDevelopment = API_BASE_URL !== PRODUCTION_API_URL
