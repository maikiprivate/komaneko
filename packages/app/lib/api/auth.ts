/**
 * 認証API関数
 */

import { apiRequest, apiRequestVoid } from './client'

/** ユーザー情報（ゲストは email・username が null） */
export interface User {
  id: string
  email: string | null
  username: string | null
  /** ゲスト（ログインせずに始めた人） */
  isGuest: boolean
}

/** 認証成功レスポンス */
export interface AuthResult {
  user: User
  accessToken: string
}

/** /me のレスポンス（ゲストのセッションを延ばしたときは新しいトークンも） */
export interface GetMeResult {
  user: User
  renewedAccessToken?: string
}

/**
 * ゲストを作る（ログインせずに始める）
 */
export async function createGuestApi(): Promise<AuthResult> {
  return apiRequest<AuthResult>('/api/auth/guest', {
    method: 'POST',
    skipAuth: true,
  })
}

/**
 * ゲストを本物のアカウントにする（同じアカウントのまま。進み具合は残る）
 */
export async function upgradeGuestApi(
  email: string,
  password: string,
  username: string
): Promise<AuthResult> {
  return apiRequest<AuthResult>('/api/auth/upgrade', {
    method: 'POST',
    body: { email, password, username },
  })
}

/**
 * 新規登録
 */
export async function registerApi(
  email: string,
  password: string,
  username: string
): Promise<AuthResult> {
  return apiRequest<AuthResult>('/api/auth/register', {
    method: 'POST',
    body: { email, password, username },
    skipAuth: true,
  })
}

/**
 * ログイン
 */
export async function loginApi(
  email: string,
  password: string
): Promise<AuthResult> {
  return apiRequest<AuthResult>('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    skipAuth: true,
  })
}

/**
 * ログアウト
 */
export async function logoutApi(): Promise<void> {
  await apiRequestVoid('/api/auth/logout', {
    method: 'POST',
  })
}

/**
 * ユーザー情報取得
 */
export async function getMeApi(): Promise<GetMeResult> {
  return apiRequest<GetMeResult>('/api/auth/me')
}

/**
 * アカウント削除（退会）
 */
export async function deleteAccountApi(): Promise<void> {
  await apiRequestVoid('/api/auth/me', {
    method: 'DELETE',
  })
}

/**
 * 決めたトークンのアカウントを削除する（ゲストのままログインしたとき、前のゲストを消す）
 */
export async function deleteAccountWithTokenApi(token: string): Promise<void> {
  await apiRequestVoid('/api/auth/me', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
    skipAuth: true,
  })
}
