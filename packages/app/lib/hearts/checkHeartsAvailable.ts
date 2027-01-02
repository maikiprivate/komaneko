/**
 * ハート残量チェック
 *
 * コンテンツ開始前に呼び出し、ハートが足りない場合はアラートを表示。
 */

import { Alert } from 'react-native'

import { heartsWaitText } from './heartsTimeText'
import type { HeartsCalculation } from './heartsUtils'

/**
 * ハートが十分にあるかを判定する（純粋関数）
 *
 * @param hearts useHeartsから取得したハート情報
 * @param requiredAmount 必要なハート数（デフォルト: 1）
 * @returns ハートが足りる場合true
 */
export function hasEnoughHearts(hearts: HeartsCalculation | null, requiredAmount = 1): boolean {
  return hearts !== null && hearts.current >= requiredAmount
}

/**
 * 足りないときの文（2つ以上いるときは、いる数も出す。ハートがわかれば、あとどれくらいかも出す）
 */
export function heartsShortageMessage(
  requiredAmount = 1,
  hearts: HeartsCalculation | null = null,
  now: number = Date.now(),
): string {
  const waitTime = hearts ? heartsWaitText(hearts, requiredAmount, now) : null
  const wait = `ハートが回復するまでお待ちください。1時間で1ハート回復します。${waitTime ? `\n${waitTime}` : ''}`
  return requiredAmount > 1 ? `このレッスンにはハートが${requiredAmount}つ必要です。${wait}` : wait
}

/**
 * ハートが利用可能かチェックし、足りない場合はアラートを表示する
 *
 * @param hearts useHeartsから取得したハート情報
 * @param requiredAmount 必要なハート数（デフォルト: 1）
 * @returns ハートが足りる場合true、足りない場合false（アラート表示）
 */
export function checkHeartsAvailable(
  hearts: HeartsCalculation | null,
  requiredAmount = 1,
): boolean {
  if (!hasEnoughHearts(hearts, requiredAmount)) {
    Alert.alert('ハートが足りません', heartsShortageMessage(requiredAmount, hearts))
    return false
  }
  return true
}
