/**
 * 将棋の経験（はじめてアプリを使う人に聞く）
 *
 * 新規登録のあとに「将棋はどのくらい知ってる？」を1回だけ聞く。
 * ルールを知っている人・対局したことがある人には、駒塾の最初で飛び級テストを案内する。
 * 答えは端末に残す（サーバーには送らない。合否や開くことには関わらない）。
 */

import { type ShogiExperience, isShogiExperience } from '@komaneko/shared'
import AsyncStorage from '@react-native-async-storage/async-storage'

const EXPERIENCE_KEY = '@komaneko/onboarding.experience'
const PENDING_KEY = '@komaneko/onboarding.experiencePending'
const SKIP_GUIDE_DISMISSED_KEY = '@komaneko/juku.skipGuideDismissed'

/** 選べる答え（画面の並び） */
export const EXPERIENCE_OPTIONS: { value: ShogiExperience; label: string; note: string }[] = [
  { value: 'beginner', label: 'はじめて', note: '駒の動かし方から教えるにゃ' },
  { value: 'knows_rules', label: 'ルールは知っている', note: '駒の動きと反則はわかる' },
  { value: 'has_played', label: '対局したことがある', note: '詰みや駒得もわかる' },
]

export async function readExperience(): Promise<ShogiExperience | null> {
  try {
    const value = await AsyncStorage.getItem(EXPERIENCE_KEY)
    return isShogiExperience(value) ? value : null
  } catch {
    return null
  }
}

export async function saveExperience(value: ShogiExperience): Promise<void> {
  try {
    await AsyncStorage.multiSet([
      [EXPERIENCE_KEY, value],
      [PENDING_KEY, '0'],
    ])
  } catch {
    // 保存できなくても、案内が出ないだけ
  }
}

/** 新規登録したときに、経験を聞く印を付ける（前の人の答えと案内を閉じた印は消す） */
export async function markExperienceQuestionPending(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([EXPERIENCE_KEY, SKIP_GUIDE_DISMISSED_KEY])
    await AsyncStorage.setItem(PENDING_KEY, '1')
  } catch {
    // 聞けないだけ
  }
}

/** 経験を聞くか（新規登録のあと、まだ答えていない） */
export async function isExperienceQuestionPending(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(PENDING_KEY)) === '1'
  } catch {
    return false
  }
}

/** 駒塾の飛び級の案内を閉じたか */
export async function readSkipGuideDismissed(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SKIP_GUIDE_DISMISSED_KEY)) === '1'
  } catch {
    return false
  }
}

export function dismissSkipGuide(): void {
  AsyncStorage.setItem(SKIP_GUIDE_DISMISSED_KEY, '1').catch(() => {})
}
