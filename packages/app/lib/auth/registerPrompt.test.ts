import { describe, expect, it, vi } from 'vitest'

vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }))

import { REGISTER_PROMPT_AFTER_LESSONS, shouldShowRegisterPrompt } from './registerPrompt'

describe('shouldShowRegisterPrompt', () => {
  it('決めた回数レッスンを終えたら勧める', () => {
    expect(shouldShowRegisterPrompt(REGISTER_PROMPT_AFTER_LESSONS - 1, false)).toBe(false)
    expect(shouldShowRegisterPrompt(REGISTER_PROMPT_AFTER_LESSONS, false)).toBe(true)
    expect(shouldShowRegisterPrompt(REGISTER_PROMPT_AFTER_LESSONS + 5, false)).toBe(true)
  })

  it('はじめてレッスンを終えたあとに勧める', () => {
    expect(REGISTER_PROMPT_AFTER_LESSONS).toBe(1)
    expect(shouldShowRegisterPrompt(0, false)).toBe(false)
    expect(shouldShowRegisterPrompt(1, false)).toBe(true)
  })

  it('一度出したら、もう出さない', () => {
    expect(shouldShowRegisterPrompt(REGISTER_PROMPT_AFTER_LESSONS, true)).toBe(false)
    expect(shouldShowRegisterPrompt(100, true)).toBe(false)
  })
})
