import { describe, expect, it } from 'vitest'

import { longestStreakText, streakTitle, streakTodayNote, streakTodayText } from './streakSheetText'

describe('連続学習のシートの文', () => {
  it('0日', () => {
    expect(streakTitle(0)).toBe('0日連続')
    expect(streakTodayText(0, false)).toBe('今日1問解くと、連続記録がはじまるにゃ')
    expect(streakTodayNote(0, false)).toBeNull()
  })

  it('数日続いていて、今日まだ', () => {
    expect(streakTodayText(3, false)).toBe('今日あと1問で連続記録がのびるにゃ')
    expect(streakTodayNote(3, false)).toContain('0日に戻って')
  })

  it('今日もう学習した', () => {
    expect(streakTodayText(3, true)).toContain('今日はもう学習したにゃ')
    expect(streakTodayNote(3, true)).toBeNull()
  })

  it('いちばん長い記録', () => {
    expect(longestStreakText(0)).toBeNull()
    expect(longestStreakText(undefined)).toBeNull()
    expect(longestStreakText(12)).toBe('いちばん長い記録 12日')
  })
})
