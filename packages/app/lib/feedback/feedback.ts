/**
 * ご意見（フィードバック）の画面の決まりごと
 *
 * 画面（設定のフォーム・レッスンの終わりのカード）から使う、React Native に依存しない部分。
 */

import {
  FEEDBACK_MESSAGE_MAX_LENGTH,
  type FeedbackRating,
  checkFeedbackMessage,
  countFeedbackChars,
} from '@komaneko/shared'

export { FEEDBACK_MESSAGE_MAX_LENGTH }

/** 入力欄の下に出す文字数（例: "12 / 1000"） */
export function formatCharCount(message: string): string {
  return `${countFeedbackChars(message)} / ${FEEDBACK_MESSAGE_MAX_LENGTH}`
}

/** 文字数が上限をこえているか */
export function isOverLimit(message: string): boolean {
  return countFeedbackChars(message.trim()) > FEEDBACK_MESSAGE_MAX_LENGTH
}

/** 送るボタンを押せるか（required: 空では送れないとき true） */
export function canSubmitMessage(message: string, required: boolean): boolean {
  return checkFeedbackMessage(message, required).ok
}

/** 設定画面のフォームの駒猫の言葉 */
export const GENERAL_FEEDBACK_TEXT = {
  title: 'ご意見・ご要望',
  lead: 'こまったこと、ほしい機能、なんでも教えてほしいにゃ。ぜんぶ読むにゃ！',
  placeholder: '例）詰将棋のヒントがほしい',
  thanksTitle: 'ありがとうにゃ！',
  thanksBody: 'ちゃんと受け取ったにゃ。\n駒猫をもっとよくするためにつかうにゃ〜',
} as const

/** レッスンの終わりの「ひとこと」フォームの駒猫の言葉 */
export const LESSON_COMMENT_TEXT = {
  title: 'ひとこと',
  lead: 'どこがよかったか、どこがむずかしかったか、教えてほしいにゃ。',
  placeholder: '例）成りの説明がむずかしかった',
  thanksTitle: 'ありがとうにゃ！',
  thanksBody: 'ひとことも受け取ったにゃ。\nつぎのレッスンづくりのヒントにするにゃ〜',
} as const

/** レッスンの終わりのカードの言葉 */
export const LESSON_RATING_TEXT = {
  question: 'このレッスン、どうだったにゃ？',
  good: 'よかった',
  confusing: 'わかりにくかった',
  addComment: 'ひとことも書く',
  editComment: 'ひとことを書き直す',
  failed: '送れなかったにゃ…もう一度押してほしいにゃ',
} as const

/** 評価を送ったあとの駒猫の言葉 */
export function ratingThanks(rating: FeedbackRating, hasComment: boolean): string {
  if (hasComment) return 'ひとことまで、ありがとうにゃ！'
  return rating === 'good'
    ? 'うれしいにゃ！ありがとうにゃ〜'
    : 'ありがとうにゃ。わかりやすくするにゃ！'
}

/** 送れなかったときの言葉（エラーコードから） */
export function feedbackErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'FEEDBACK_RATE_LIMITED':
      return 'たくさん送ってくれてありがとうにゃ。少し時間をおいてから送ってほしいにゃ'
    case 'NETWORK_ERROR':
      return 'ネットにつながらないにゃ…つながるところでもう一度送ってほしいにゃ'
    case 'INVALID_INPUT':
      return `${FEEDBACK_MESSAGE_MAX_LENGTH}文字までで書いてほしいにゃ`
    case 'FEEDBACK_EDIT_EXPIRED':
    case 'FEEDBACK_NOT_FOUND':
      return 'もう書き直せないにゃ。設定の「ご意見・ご要望を送る」から送ってほしいにゃ'
    default:
      return '送れなかったにゃ…少ししてからもう一度ためしてほしいにゃ'
  }
}
