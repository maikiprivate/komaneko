import { describe, expect, it } from 'vitest'

import {
  FEEDBACK_MESSAGE_MAX_LENGTH,
  canSubmitMessage,
  feedbackErrorMessage,
  formatCharCount,
  isOverLimit,
  ratingThanks,
} from './feedback'

describe('feedback（アプリ）', () => {
  it('文字数を「いま / 上限」で出す', () => {
    expect(formatCharCount('にゃ😺')).toBe(`3 / ${FEEDBACK_MESSAGE_MAX_LENGTH}`)
  })

  it('上限をこえたら知らせる（前後の空白は数えない）', () => {
    const max = 'あ'.repeat(FEEDBACK_MESSAGE_MAX_LENGTH)
    expect(isOverLimit(`${max}  `)).toBe(false)
    expect(isOverLimit(`${max}あ`)).toBe(true)
  })

  it('設定画面のフォームは空では送れない。ひとことは空でもよい', () => {
    expect(canSubmitMessage('  ', true)).toBe(false)
    expect(canSubmitMessage('ほしい機能', true)).toBe(true)
    expect(canSubmitMessage('', false)).toBe(true)
    expect(canSubmitMessage('あ'.repeat(FEEDBACK_MESSAGE_MAX_LENGTH + 1), false)).toBe(false)
  })

  it('評価に合わせてお礼の言葉を変える', () => {
    expect(ratingThanks('good', false)).toContain('うれしい')
    expect(ratingThanks('confusing', false)).toContain('わかりやすく')
    expect(ratingThanks('confusing', true)).toContain('ひとこと')
  })

  it('送りすぎ・ネットなしは、それぞれの言葉を出す', () => {
    expect(feedbackErrorMessage('FEEDBACK_RATE_LIMITED')).toContain('時間をおいて')
    expect(feedbackErrorMessage('NETWORK_ERROR')).toContain('ネット')
    expect(feedbackErrorMessage('FEEDBACK_EDIT_EXPIRED')).toContain('ご意見・ご要望を送る')
    expect(feedbackErrorMessage(undefined)).toContain('送れなかった')
  })
})
