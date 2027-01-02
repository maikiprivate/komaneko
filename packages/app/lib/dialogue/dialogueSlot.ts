/**
 * 駒猫セリフシステム - 選び直す区切り
 *
 * ホームの挨拶は時間帯で変わる。画面は裏に回っても消えないので、
 * 前に出たとき・戻ってきたときに「区切り」が変わったかを見て選び直す。
 * 同じ区切りの中では選び直さない（開くたびにセリフが変わりすぎないように）。
 */

import { getTimeOfDay } from './dialogueContext'

/**
 * 端末の時刻での区切り（日付＋時間帯）
 *
 * 例: 2027-01-02 の 7時 → "2027-1-2:morning"
 */
export function getDialogueSlotKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}:${getTimeOfDay(date)}`
}

/**
 * 前に選んだときの区切りから、選び直すべきか
 */
export function shouldReselectDialogue(
  prevSlotKey: string | null,
  now: Date = new Date(),
): boolean {
  return prevSlotKey !== getDialogueSlotKey(now)
}
