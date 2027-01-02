/**
 * 単純なセリフ取得（フックを使わない。React Native も読まないので、管理画面からも読める）
 */

import { buildUserContext } from './dialogueContext'
import { selectDialogue } from './selectDialogue'
import type { DialogueCategory } from './types'

/** カテゴリ別のデフォルトメッセージ */
const DEFAULT_MESSAGES: Partial<Record<DialogueCategory, string>> = {
  home_greeting: 'こんにちはにゃ！',
  tsumeshogi_start: '詰将棋に挑戦するにゃ！',
  tsumeshogi_correct: '正解にゃ！',
  tsumeshogi_wrong: 'もう一度考えてみるにゃ',
  lesson_start: 'レッスン開始にゃ！',
  lesson_correct: '正解にゃ！',
  lesson_wrong: 'もう一度やってみるにゃ',
  lesson_opponent: '相手の番にゃ...',
}

/** 汎用フォールバックメッセージ */
const FALLBACK_MESSAGE = 'にゃ〜'

/**
 * 単純なセリフ取得（フック外で使用する場合）
 *
 * @example
 * ```ts
 * const message = getDialogueMessage('tsumeshogi_correct', { streakDays: 3 })
 * ```
 */
export function getDialogueMessage(
  category: DialogueCategory,
  contextParams: {
    streakDays?: number
    lastVisitDate?: Date | null
    recentAccuracy?: number
    currentHearts?: number
    maxHearts?: number
  } = {},
): string {
  const context = buildUserContext(contextParams)
  const entry = selectDialogue(category, context)
  return entry?.message ?? DEFAULT_MESSAGES[category] ?? FALLBACK_MESSAGE
}
