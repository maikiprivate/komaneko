import { describe, expect, it } from 'vitest'

import {
  FEEDBACK_MESSAGE_MAX_LENGTH,
  checkFeedbackMessage,
  countFeedbackChars,
  isFeedbackKind,
  isFeedbackRating,
} from './feedback.js'

describe('feedback', () => {
  it('種類と評価を見分ける', () => {
    expect(isFeedbackKind('general')).toBe(true)
    expect(isFeedbackKind('lesson')).toBe(true)
    expect(isFeedbackKind('other')).toBe(false)
    expect(isFeedbackKind(undefined)).toBe(false)
    expect(isFeedbackRating('good')).toBe(true)
    expect(isFeedbackRating('confusing')).toBe(true)
    expect(isFeedbackRating('bad')).toBe(false)
  })

  it('絵文字も1文字と数える', () => {
    expect(countFeedbackChars('にゃ😺')).toBe(3)
  })

  describe('checkFeedbackMessage', () => {
    it('前後の空白を落とす', () => {
      expect(checkFeedbackMessage('  たのしい \n', true)).toEqual({ ok: true, message: 'たのしい' })
    })

    it('必須のときは空白だけを受け付けない', () => {
      expect(checkFeedbackMessage('   ', true)).toEqual({ ok: false, reason: 'empty' })
    })

    it('任意のときは空でもよい', () => {
      expect(checkFeedbackMessage('', false)).toEqual({ ok: true, message: '' })
    })

    it('上限ちょうどは通り、1文字こえると通らない', () => {
      const max = 'あ'.repeat(FEEDBACK_MESSAGE_MAX_LENGTH)
      expect(checkFeedbackMessage(max, true).ok).toBe(true)
      expect(checkFeedbackMessage(`${max}あ`, true)).toEqual({ ok: false, reason: 'too_long' })
    })
  })
})
