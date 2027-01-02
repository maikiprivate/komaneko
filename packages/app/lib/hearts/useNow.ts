/**
 * 今の時刻（端末の時計のミリ秒）を、動いている間だけ決まった間隔で進める
 *
 * 数え下げの表示に使う。enabled が false のあいだはタイマーを止める。
 */

import { useEffect, useState } from 'react'
import { AppState } from 'react-native'

export function useNow(enabled: boolean, intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    // バックグラウンドから戻ったときもすぐ進める
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now())
    })
    return () => {
      clearInterval(id)
      sub.remove()
    }
  }, [enabled, intervalMs])

  return now
}
