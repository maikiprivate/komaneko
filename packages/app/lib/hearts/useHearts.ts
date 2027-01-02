/**
 * ハート状態管理フック
 *
 * - 初回のみAPIからデータ取得、以降はキャッシュから再計算
 * - クライアント側で回復計算（APIコール削減）
 * - 1秒ごとに数え直し、表示が変わったとき（分が変わった・1つ回復した）だけ描き直す（満タン時は停止）
 * - サーバーの時刻（serverTime）で端末の時計のずれを直す
 * - アプリがバックグラウンドから復帰時に即座に再計算
 * - グローバルキャッシュにより画面間でデータを共有（API呼び出し削減）
 */

import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, type AppStateStatus } from 'react-native'

import { type ConsumeHeartsResponse, type HeartsResponse, getHearts } from '../api/hearts'
import {
  DEFAULT_MAX_HEARTS,
  type HeartsCalculation,
  calculateHearts,
  clockOffsetFrom,
  sameHearts,
} from './heartsUtils'

/**
 * グローバルキャッシュ（モジュールレベル）
 * 全てのuseHeartsインスタンスで共有され、画面遷移時のAPI再取得を防ぐ
 */
let globalCachedData: HeartsResponse | null = null

/** サーバーの時刻 − 端末の時刻（ミリ秒）。最後に serverTime を受け取ったときの値 */
let globalClockOffsetMs = 0

/** サーバーの答えを受け取った。serverTime があれば時計のずれを覚え直す */
function rememberClockOffset(serverTime: string | undefined): void {
  const offset = clockOffsetFrom(serverTime, Date.now())
  if (offset !== null) globalClockOffsetMs = offset
}

/** 今のハートを数える（時計のずれを直して） */
function calculateNow(data: HeartsResponse): HeartsCalculation {
  return calculateHearts(data, new Date(), globalClockOffsetMs)
}

/** 数え直した結果を入れる。画面に出すものが同じなら前のまま（描き直さない） */
function keepIfSame(next: HeartsCalculation) {
  return (prev: HeartsCalculation | null) => (sameHearts(prev, next) ? prev : next)
}

/** キャッシュの世代。ログイン・ログアウトなどで上がる（画面に残った前の人のハートを使わない） */
let cacheGeneration = 0

/**
 * ハートのキャッシュを捨てる（ログイン・新規登録・ゲストで始める・ログアウト・アカウント削除のとき）
 *
 * 捨てないと、前の人（前のトークン）のハートが残って出る。次に画面が開いたとき API から読み直す
 */
export function clearHeartsCache(): void {
  globalCachedData = null
  globalClockOffsetMs = 0
  cacheGeneration++
}

/** フックの戻り値 */
export interface UseHeartsResult {
  hearts: HeartsCalculation | null
  isLoading: boolean
  error: string | null
  /** 手動でデータを再取得する */
  refetch: () => Promise<void>
  /** 消費APIレスポンスからキャッシュを更新する（refetchより効率的） */
  updateFromConsumeResponse: (response: ConsumeHeartsResponse) => void
}

/**
 * ハート状態を管理するカスタムフック
 *
 * @returns ハート状態と操作関数
 */
export function useHearts(): UseHeartsResult {
  const [hearts, setHearts] = useState<HeartsCalculation | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // APIレスポンスをキャッシュ（再計算用）
  const cachedDataRef = useRef<HeartsResponse | null>(null)

  // このフックが読んだときのキャッシュの世代
  const generationRef = useRef(cacheGeneration)

  // 画面がフォーカスされているかどうか
  const isFocusedRef = useRef(false)

  // 1秒ごとの数え直しのタイマーID
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  /** 数え直しのタイマーをクリア（依存なしで安定） */
  const clearTickTimer = useCallback(() => {
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current)
      tickTimerRef.current = null
    }
  }, [])

  /** 1秒ごとの数え直しを始める（0 になったら、開き直さなくても数が1つ増える） */
  const startTickTimer = useCallback(() => {
    // 既存タイマーをクリア
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current)
    }

    // 1秒ごとに再計算（満タンになったら自動停止）
    tickTimerRef.current = setInterval(() => {
      if (!cachedDataRef.current || !isFocusedRef.current) {
        return
      }

      const newCalculated = calculateNow(cachedDataRef.current)
      setHearts(keepIfSame(newCalculated))

      // 満タンになったらタイマー停止
      if (newCalculated.isFull && tickTimerRef.current) {
        clearInterval(tickTimerRef.current)
        tickTimerRef.current = null
      }
    }, 1000)
  }, [])

  /** APIからデータを取得し、回復計算を行う */
  const fetchHearts = useCallback(async () => {
    try {
      // グローバルキャッシュがあればAPI呼び出しをスキップ
      if (globalCachedData) {
        cachedDataRef.current = globalCachedData
        const calculated = calculateNow(globalCachedData)
        setHearts(calculated)
        setError(null)
        setIsLoading(false)

        if (!calculated.isFull && isFocusedRef.current) {
          startTickTimer()
        }
        return
      }

      // 初回のみローディング表示（キャッシュがある場合は表示しない）
      if (!cachedDataRef.current) {
        setIsLoading(true)
      }
      const generation = cacheGeneration
      const data = await getHearts()
      // 読んでいるあいだにログインし直した（前のトークンの答え）なら使わない
      if (generation !== cacheGeneration) return
      rememberClockOffset(data.serverTime)
      generationRef.current = generation
      // グローバルキャッシュとローカルキャッシュ両方に保存
      globalCachedData = data
      cachedDataRef.current = data
      const calculated = calculateNow(data)
      setHearts(calculated)
      setError(null)

      // 満タンでなければ数え直しを開始
      if (!calculated.isFull && isFocusedRef.current) {
        startTickTimer()
      }
    } catch (err) {
      console.error('[useHearts] エラー:', err)
      globalCachedData = null
      cachedDataRef.current = null
      setHearts(null)
      setError('ハート情報を取得できませんでした')
      clearTickTimer()
    } finally {
      setIsLoading(false)
    }
  }, [startTickTimer, clearTickTimer])

  /** 消費APIレスポンスからキャッシュを更新（APIコールなし） */
  const updateFromConsumeResponse = useCallback(
    (response: ConsumeHeartsResponse) => {
      const maxCount =
        globalCachedData?.maxCount ?? cachedDataRef.current?.maxCount ?? DEFAULT_MAX_HEARTS
      rememberClockOffset(response.serverTime)
      const newData: HeartsResponse = {
        count: response.remaining,
        maxCount,
        recoveryStartedAt: response.recoveryStartedAt,
      }
      // グローバルキャッシュとローカルキャッシュ両方を更新
      globalCachedData = newData
      cachedDataRef.current = newData
      const calculated = calculateNow(newData)
      setHearts(calculated)

      // 満タンでなければ数え直しを開始
      if (!calculated.isFull && isFocusedRef.current) {
        startTickTimer()
      } else if (calculated.isFull) {
        clearTickTimer()
      }
    },
    [startTickTimer, clearTickTimer],
  )

  /** キャッシュから再計算（APIコールなし） */
  const recalculateFromCache = useCallback(() => {
    if (!cachedDataRef.current) return

    const newCalculated = calculateNow(cachedDataRef.current)
    setHearts(keepIfSame(newCalculated))
    setIsLoading(false)
    setError(null)

    // 満タンでなければタイマー開始、満タンなら停止
    if (!newCalculated.isFull) {
      startTickTimer()
    } else {
      clearTickTimer()
    }
  }, [startTickTimer, clearTickTimer])

  // 画面フォーカス時の処理
  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true

      // ログインし直したあとは、この画面に残ったハートも捨てて読み直す
      if (generationRef.current !== cacheGeneration) {
        generationRef.current = cacheGeneration
        cachedDataRef.current = null
        setHearts(null)
        fetchHearts()
        return () => {
          isFocusedRef.current = false
          clearTickTimer()
        }
      }

      // グローバルキャッシュがあれば常に最新データで再計算（他画面での消費を反映）
      if (globalCachedData) {
        cachedDataRef.current = globalCachedData
        recalculateFromCache()
      } else if (cachedDataRef.current) {
        recalculateFromCache()
      } else {
        fetchHearts()
      }

      return () => {
        isFocusedRef.current = false
        clearTickTimer()
      }
    }, [fetchHearts, recalculateFromCache, clearTickTimer]),
  )

  // アプリがバックグラウンドから復帰した時に即座に再計算
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      // バックグラウンドからアクティブに復帰した時
      if (nextState === 'active' && isFocusedRef.current && cachedDataRef.current) {
        const newCalculated = calculateNow(cachedDataRef.current)
        setHearts(keepIfSame(newCalculated))

        // 満タンでなければタイマー再開、満タンなら停止
        if (!newCalculated.isFull) {
          startTickTimer()
        } else {
          clearTickTimer()
        }
      }
    }

    const subscription = AppState.addEventListener('change', handleAppStateChange)
    return () => subscription.remove()
  }, [startTickTimer, clearTickTimer])

  // コンポーネントアンマウント時のクリーンアップ
  useEffect(() => {
    return () => clearTickTimer()
  }, [clearTickTimer])

  return {
    hearts,
    isLoading,
    error,
    refetch: fetchHearts,
    updateFromConsumeResponse,
  }
}
