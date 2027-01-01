/**
 * 強制アップデートの確かめ（起動したとき・前面に戻ったとき）
 *
 * - ログインの前・ゲストでも読む（認証を付けない API）
 * - 画面は止めない。読めなければ何もしない
 * - Expo Go・開発中（__DEV__）は飛ばす。EXPO_PUBLIC_FORCE_UPDATE_CHECK=1 で確かめる
 * 詳細 docs/designs/force-update.md
 */

import { type AppPlatform, isAppPlatform } from '@komaneko/shared'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { AppState, Platform } from 'react-native'

import { fetchAppVersionPolicy } from '../api/appVersion'
import {
  type AppUpdateState,
  INITIAL_APP_UPDATE_STATE,
  localDateKey,
  nextAppUpdateState,
  shouldCheckNow,
  shouldShowRecommendToday,
} from './appUpdateState'
import { getInstalledAppVersion, isExpoGo } from './versionUtils'

/** 推奨のお知らせを最後に出した日（'@komaneko/' で始まるので、退会・切りかえで消える） */
const RECOMMEND_SHOWN_KEY = '@komaneko/appUpdate.recommendShownDate'

export interface AppUpdateView extends AppUpdateState {
  platform: AppPlatform | null
  /** 推奨のお知らせを出しているか */
  recommendVisible: boolean
}

let view: AppUpdateView = {
  ...INITIAL_APP_UPDATE_STATE,
  platform: isAppPlatform(Platform.OS) ? Platform.OS : null,
  recommendVisible: false,
}
const listeners = new Set<() => void>()

function setView(next: AppUpdateView): void {
  view = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 確かめるか（Expo Go・開発中は、はっきり頼んだときだけ） */
export function isAppUpdateCheckEnabled(): boolean {
  if (process.env.EXPO_PUBLIC_FORCE_UPDATE_CHECK === '1') return true
  if (isExpoGo()) return false
  return !__DEV__
}

async function recommendShownToday(now: Date): Promise<boolean> {
  try {
    return !shouldShowRecommendToday(await AsyncStorage.getItem(RECOMMEND_SHOWN_KEY), now)
  } catch {
    // 読めなければ出さない（しつこくしない）
    return true
  }
}

async function markRecommendShown(now: Date): Promise<void> {
  try {
    await AsyncStorage.setItem(RECOMMEND_SHOWN_KEY, localDateKey(now))
  } catch {
    // 次にまた出るだけ
  }
}

let checking = false

/** 1回読んで、状態を変える */
async function checkOnce(platform: AppPlatform): Promise<void> {
  if (checking) return
  checking = true
  try {
    const policy = await fetchAppVersionPolicy(platform)
    const next = nextAppUpdateState(view, getInstalledAppVersion(), policy)
    let recommendVisible = view.recommendVisible && next.status === 'recommended'
    if (next.status === 'recommended' && !view.recommendVisible) {
      const now = new Date()
      if (!(await recommendShownToday(now))) {
        recommendVisible = true
        await markRecommendShown(now)
      }
    }
    setView({ ...view, ...next, recommendVisible })
  } finally {
    checking = false
  }
}

/** 推奨のお知らせを閉じる */
export function dismissRecommendUpdate(): void {
  setView({ ...view, recommendVisible: false })
}

/** 今の状態（画面で読む） */
export function useAppUpdateView(): AppUpdateView {
  return useSyncExternalStore(subscribe, () => view)
}

/**
 * ルートのレイアウトで1回だけ使う。起動したときと前面に戻ったときに読む
 */
export function useAppUpdateCheck(): void {
  const lastCheckedAt = useRef<number | null>(null)

  const check = useCallback(() => {
    const platform = view.platform
    if (!platform || !isAppUpdateCheckEnabled()) return
    const now = Date.now()
    if (!shouldCheckNow(lastCheckedAt.current, now)) return
    lastCheckedAt.current = now
    checkOnce(platform).catch(() => {
      // 止めない
    })
  }, [])

  useEffect(() => {
    check()
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check()
    })
    return () => subscription.remove()
  }, [check])
}
