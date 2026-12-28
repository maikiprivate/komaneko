/**
 * 端末に残る駒猫のデータ（AsyncStorage）をまとめて消す
 *
 * 退会したときに使う。ログイン用のトークンは tokenStorage の clearToken で消す。
 * 新しく AsyncStorage のキーを足すときは '@komaneko/' で始めるか、
 * LEGACY_KEYS に足す（足し忘れると退会しても端末に残る）。
 */

import AsyncStorage from '@react-native-async-storage/async-storage'

/** 駒猫のキーの頭 */
const KOMANEKO_KEY_PREFIX = '@komaneko/'

/** '@komaneko/' で始まらない、駒猫のキー */
const LEGACY_KEYS = [
  // 駒塾で選んだコース（lib/lesson/selectedCourse.ts）
  'juku.selectedCourseId',
  // 詰将棋のステータスの送信待ち（lib/tsumeshogi/statusCache.ts）
  'tsumeshogi_status_updates',
] as const

/** 退会のときに消すキーか */
export function isKomanekoKey(key: string): boolean {
  return key.startsWith(KOMANEKO_KEY_PREFIX) || (LEGACY_KEYS as readonly string[]).includes(key)
}

/**
 * 駒猫のキーを AsyncStorage から消す
 * @returns 成功時は true、失敗時は false
 */
export async function clearLocalData(): Promise<boolean> {
  try {
    const keys = await AsyncStorage.getAllKeys()
    const targets = keys.filter(isKomanekoKey)
    if (targets.length > 0) {
      await AsyncStorage.multiRemove(targets)
    }
    return true
  } catch (error) {
    console.error('[localData] Failed to clear local data:', error)
    return false
  }
}
