/**
 * ゲストに登録を勧める（しつこくしない）
 *
 * ゲストでレッスンを REGISTER_PROMPT_AFTER_LESSONS 回終えたら、レッスン結果の画面で1回だけ勧める。
 * 「あとで」を押しても、二度と出さない（設定の「アカウントを登録」はいつでも使える）。
 * 数と印は端末に残す（'@komaneko/' で始まるので、退会・切りかえで消える）。
 */

import AsyncStorage from '@react-native-async-storage/async-storage'

/** 何回レッスンを終えたら勧めるか（オーナーの決定 2027-01-01: 1回目のあと） */
export const REGISTER_PROMPT_AFTER_LESSONS = 1

const COMPLETED_KEY = '@komaneko/guest.lessonsCompleted'
const SHOWN_KEY = '@komaneko/guest.registerPromptShown'

/** 勧めるか（終えた回数と、もう出したか） */
export function shouldShowRegisterPrompt(completedLessons: number, alreadyShown: boolean): boolean {
  return !alreadyShown && completedLessons >= REGISTER_PROMPT_AFTER_LESSONS
}

/**
 * ゲストがレッスンを終えたことを数え、いま勧めるかを返す
 */
export async function countGuestLessonAndCheckPrompt(): Promise<boolean> {
  try {
    const [[, completedRaw], [, shownRaw]] = await AsyncStorage.multiGet([COMPLETED_KEY, SHOWN_KEY])
    const completed = (Number.parseInt(completedRaw ?? '0', 10) || 0) + 1
    await AsyncStorage.setItem(COMPLETED_KEY, String(completed))
    return shouldShowRegisterPrompt(completed, shownRaw === '1')
  } catch {
    // 読めなければ勧めないだけ
    return false
  }
}

/** 勧めた印（二度と出さない） */
export async function markRegisterPromptShown(): Promise<void> {
  try {
    await AsyncStorage.setItem(SHOWN_KEY, '1')
  } catch {
    // 次にまた出るだけ
  }
}
