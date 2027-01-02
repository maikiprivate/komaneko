/**
 * 認証状態のContext
 * - アプリ全体で認証状態を共有
 * - ログイン/ログアウト時に状態を更新
 */

import { type ReactNode, createContext, useContext, useEffect, useState } from 'react'

import {
  createGuestApi,
  deleteAccountApi,
  deleteAccountWithTokenApi,
  getMeApi,
  loginApi,
  logoutApi,
  registerApi,
  upgradeGuestApi,
} from '../api/auth'
import { ApiError } from '../api/client'
import { clearDailyCache } from '../daily/dailyCache'
import { clearHeartsCache } from '../hearts/useHearts'
import { markExperienceQuestionPending } from '../skipTest/experience'
import { clearSkipSuggest } from '../skipTest/suggest'
import { clearLocalData } from '../storage/localData'
import { resetStreakData } from '../streak/streakStorage'
import {
  type AuthState,
  type SignupParams,
  clearAuthState,
  getAuthState,
  setAuthState,
} from './authStorage'
import { isInvalidSessionError, toAuthState } from './session'
import { clearToken, getToken, saveToken } from './tokenStorage'

export interface AuthContextType {
  /** 認証済みかどうか（ゲストも true） */
  isAuthenticated: boolean
  /** ゲスト（ログインせずに始めた人）かどうか */
  isGuest: boolean
  /** 認証状態の読み込み中かどうか */
  isLoading: boolean
  /** ユーザー情報 */
  user: {
    userId?: string
    username?: string
    email?: string
  } | null
  /**
   * ログイン（エラー時はApiErrorをthrow）。
   * ゲストのときは、ログインできたら前のゲストの記録を消して切りかえる
   */
  login: (email: string, password: string) => Promise<void>
  /**
   * 新規登録（エラー時はApiErrorをthrow）。
   * ゲストのときは、同じアカウントのまま登録する（進み具合は残る）
   */
  signup: (params: SignupParams) => Promise<void>
  /** ログインせずに始める（ゲストを作る。エラー時はApiErrorをthrow） */
  startAsGuest: () => Promise<void>
  /** ログアウト */
  logout: () => Promise<void>
  /** 退会（アカウント削除） */
  deleteAccount: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | null>(null)

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [isLoading, setIsLoading] = useState(true)
  const [authState, setAuthStateLocal] = useState<AuthState>({
    isAuthenticated: false,
  })

  // 初回マウント時に認証状態を読み込み
  useEffect(() => {
    const loadAuthState = async () => {
      try {
        // まずトークンの存在確認
        const token = await getToken()
        if (!token) {
          // トークンがなければ未認証
          setAuthStateLocal({ isAuthenticated: false })
          return
        }

        // トークンがあればAPIでユーザー情報を取得
        const me = await getMeApi()
        // ゲストのセッションを延ばしたときは、新しいトークンにする
        if (me.renewedAccessToken) {
          await saveToken(me.renewedAccessToken)
        }
        const newState = toAuthState(me.user)
        setAuthStateLocal(newState)
        await setAuthState(newState)
      } catch (error) {
        console.error('[AuthContext] Failed to load auth state:', error)
        if (isInvalidSessionError(error)) {
          // トークンが無効な場合はクリアして未認証状態に
          await clearToken()
          await clearAuthState()
          setAuthStateLocal({ isAuthenticated: false })
        } else {
          // ネットにつながらないなどのときは、トークンを消さず、端末に残した状態で開く
          // （ゲストはトークンを消すと記録がたどれなくなる）
          const cached = await getAuthState()
          setAuthStateLocal(cached.isAuthenticated ? cached : { isAuthenticated: false })
        }
      } finally {
        setIsLoading(false)
      }
    }
    loadAuthState()
  }, [])

  const login = async (email: string, password: string): Promise<void> => {
    const wasGuest = authState.isAuthenticated && authState.isGuest === true
    const guestToken = wasGuest ? await getToken() : null

    const result = await loginApi(email, password)

    if (wasGuest) {
      // ゲストの記録は捨てる（確かめはログインの画面で済ませている）。
      // 端末に残るゲストのデータ（選んだコース・送信待ちの記録など）を消す。
      // Expo Go ではトークンも AsyncStorage にあるので、新しいトークンを保存する前に消す
      await clearLocalData()
      // サーバーのゲストも消す。消せなくても進める（残ったゲストは、使われないまま180日で掃除される）
      if (guestToken) {
        deleteAccountWithTokenApi(guestToken).catch((error) => {
          console.error('[AuthContext] Failed to delete guest:', error)
        })
      }
    }

    // トークンを保存（前の人の今日の1問の結果と連続記録を出さないよう、キャッシュも消す）
    await saveToken(result.accessToken)
    clearDailyCache()
    clearHeartsCache()
    await resetStreakData()

    // 認証状態を更新
    const newState = toAuthState(result.user)
    await setAuthState(newState)
    setAuthStateLocal(newState)
  }

  const signup = async (params: SignupParams): Promise<void> => {
    if (authState.isAuthenticated && authState.isGuest) {
      // ゲストは同じアカウントのまま登録する（進み具合・連続記録・端末のデータはそのまま）
      const result = await upgradeGuestApi(params.email, params.password, params.username)
      await saveToken(result.accessToken)
      const newState = toAuthState(result.user)
      await setAuthState(newState)
      setAuthStateLocal(newState)
      return
    }

    const result = await registerApi(params.email, params.password, params.username)

    // トークンを保存（前の人の今日の1問の結果と連続記録を出さないよう、キャッシュも消す）
    await saveToken(result.accessToken)
    clearDailyCache()
    clearHeartsCache()
    await resetStreakData()
    await clearSkipSuggest()
    // 最初に「将棋はどのくらい知ってる？」を聞く（(tabs)/_layout が開く）
    await markExperienceQuestionPending()

    // 認証状態を更新
    const newState = toAuthState(result.user)
    await setAuthState(newState)
    setAuthStateLocal(newState)
  }

  const startAsGuest = async (): Promise<void> => {
    const result = await createGuestApi()

    // 前の人のデータが端末に残っていれば消してから始める
    // （Expo Go ではトークンも AsyncStorage にあるので、保存する前に消す）
    await clearLocalData()
    await saveToken(result.accessToken)
    clearDailyCache()
    clearHeartsCache()
    await resetStreakData()
    // 最初に「将棋はどのくらい知ってる？」を聞く（(tabs)/_layout が開く）
    await markExperienceQuestionPending()

    const newState = toAuthState(result.user)
    await setAuthState(newState)
    setAuthStateLocal(newState)
  }

  const logout = async (): Promise<void> => {
    try {
      await logoutApi()
    } catch (error) {
      // ログアウトAPIが失敗してもローカル状態はクリアする
      console.error('[AuthContext] Logout API failed:', error)
    }

    // トークンと認証状態をクリア（今日の1問と連続記録のキャッシュも消す）
    clearDailyCache()
    clearHeartsCache()
    await resetStreakData()
    await clearSkipSuggest()
    await clearToken()
    await clearAuthState()
    setAuthStateLocal({ isAuthenticated: false })
  }

  const deleteAccount = async (): Promise<void> => {
    await deleteAccountApi()

    // トークンと、端末に残る駒猫のデータ（認証状態・連続記録・送信待ちの記録・選んだコースなど）を消す
    await clearToken()
    await clearAuthState()
    await clearLocalData()
    clearDailyCache()
    clearHeartsCache()
    setAuthStateLocal({ isAuthenticated: false })
  }

  const value: AuthContextType = {
    isAuthenticated: authState.isAuthenticated,
    isGuest: authState.isAuthenticated && authState.isGuest === true,
    isLoading,
    user: authState.isAuthenticated
      ? {
          userId: authState.userId,
          username: authState.username,
          email: authState.email,
        }
      : null,
    login,
    signup,
    startAsGuest,
    logout,
    deleteAccount,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

// エラーハンドリング用にApiErrorを再エクスポート
export { ApiError }
