import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value)
    }),
    multiSet: vi.fn(async (pairs: [string, string][]) => {
      for (const [k, v] of pairs) store.set(k, v)
    }),
    multiRemove: vi.fn(async (keys: string[]) => {
      for (const k of keys) store.delete(k)
    }),
  },
}))

import type { SkipTestCourse, SkipTestRules } from '@/lib/api/skipTest'
import { parseSfen } from '@/lib/shogi/sfen'
import type { SequenceMove } from '@/mocks/lessonData'

import { isKomanekoKey } from '../storage/localData'
import {
  dismissSkipGuide,
  isExperienceQuestionPending,
  markExperienceQuestionPending,
  readExperience,
  readSkipGuideDismissed,
  saveExperience,
} from './experience'
import {
  applyReply,
  outcomeMessage,
  questionLabel,
  showsSkipShortcut,
  skipEntryState,
  skipEntryText,
  skipSheetLead,
  toSfenMove,
} from './skipTest'

const rules: SkipTestRules = { questionCount: 10, passCount: 9, heartCost: 5, timeLimitMinutes: 60 }

const course = (over: Partial<SkipTestCourse> = {}): SkipTestCourse => ({
  courseId: 'c1',
  title: '駒とルール',
  order: 1,
  available: true,
  unlocked: false,
  today: null,
  ...over,
})

describe('toSfenMove', () => {
  it('動かす手・成る手・打つ手を SFEN の手にする', () => {
    const move = (m: SequenceMove) => toSfenMove(m)
    // 7七 → 7六（row 6 col 2 → row 5 col 2）
    expect(move({ type: 'move', from: { row: 6, col: 2 }, to: { row: 5, col: 2 } })).toBe('7g7f')
    expect(
      move({ type: 'move', from: { row: 2, col: 7 }, to: { row: 1, col: 7 }, promote: true }),
    ).toBe('2c2b+')
    expect(move({ type: 'drop', piece: 'kin', to: { row: 1, col: 4 } })).toBe('G*5b')
    expect(move({ type: 'drop', piece: 'fu', to: { row: 4, col: 4 } })).toBe('P*5e')
  })

  it('読めない手は null', () => {
    expect(toSfenMove({ type: 'move', to: { row: 0, col: 0 } })).toBeNull()
    expect(toSfenMove({ type: 'drop', piece: 'ou', to: { row: 0, col: 0 } })).toBeNull()
  })
})

describe('applyReply', () => {
  const state = parseSfen('4k4/9/4G4/9/9/9/9/9/4K4 w - 1')

  it('相手の手を盤に指す', () => {
    const next = applyReply(state, '5a4a')
    expect(next?.board[0]?.[5]?.type).toBe('ou')
    expect(next?.board[0]?.[4]).toBeNull()
  })

  it('pass は盤をそのままにして手番だけ戻す', () => {
    const next = applyReply(state, 'pass')
    expect(next?.board).toEqual(state.board)
    expect(next?.turn).toBe('sente')
  })

  it('読めない手は null', () => {
    expect(applyReply(state, 'zz')).toBeNull()
  })
})

describe('skipEntryState', () => {
  it('開いている → 問題がない → 今日もう受けた → ハート不足 → 受けられる の順に決める', () => {
    expect(skipEntryState(course({ unlocked: true, today: null }), 0, rules)).toBe('unlocked')
    expect(skipEntryState(course({ available: false }), 10, rules)).toBe('unavailable')
    const today = { attemptId: 'a', status: 'failed' as const, answeredCount: 3, correctCount: 3 }
    expect(skipEntryState(course({ today }), 10, rules)).toBe('taken_today')
    expect(skipEntryState(course(), 4, rules)).toBe('no_hearts')
    expect(skipEntryState(course(), 5, rules)).toBe('ready')
    // ハートを読み込み中なら受けられる扱い（始めるときにサーバーが確かめる）
    expect(skipEntryState(course(), null, rules)).toBe('ready')
  })

  it('入口の文', () => {
    expect(skipEntryText('ready', rules)).toContain('10問中9問')
    expect(skipEntryText('ready', rules)).toContain('ハート5つ')
    expect(skipEntryText('no_hearts', rules)).toContain('5つ必要')
    expect(skipEntryText('taken_today', rules)).toContain('明日')
  })
})

describe('表示', () => {
  it('問題の番号', () => {
    expect(questionLabel(0, 10)).toBe('1 / 10 問目')
    expect(questionLabel(9, 10)).toBe('10 / 10 問目')
    expect(questionLabel(10, 10)).toBe('10 / 10 問目')
  })

  it('結果の文', () => {
    expect(outcomeMessage(true, 10, rules)).toContain('全問正解')
    expect(outcomeMessage(true, 9, rules)).toContain('9問正解')
    expect(outcomeMessage(false, 7, rules)).toContain('あと2問')
    expect(outcomeMessage(false, 7, rules, 10)).toContain('あと2問')
    // 途中でやめたときは「あと何問」を言わない
    expect(outcomeMessage(false, 0, rules, 1)).toContain('途中でやめた')
    expect(outcomeMessage(false, 0, rules, 1)).not.toContain('あと')
  })
})

describe('飛び級の近道', () => {
  it('まだ開いていない章だけ出す（受けられないときも理由を見せるために出す）', () => {
    expect(showsSkipShortcut('ready')).toBe(true)
    expect(showsSkipShortcut('no_hearts')).toBe(true)
    expect(showsSkipShortcut('taken_today')).toBe(true)
    expect(showsSkipShortcut('unlocked')).toBe(false)
    expect(showsSkipShortcut('unavailable')).toBe(false)
  })

  it('鍵つきのレッスンから開いたときは、レッスンの名前を見出しに入れる', () => {
    expect(skipSheetLead('駒の並べ方')).toBe('「駒の並べ方」は、飛び級テストに合格すると開くにゃ')
    expect(skipSheetLead(null)).toContain('飛び級テスト')
  })
})

describe('将棋の経験', () => {
  beforeEach(() => store.clear())

  it('新規登録で印を付け、答えたら外す', async () => {
    expect(await isExperienceQuestionPending()).toBe(false)
    await markExperienceQuestionPending()
    expect(await isExperienceQuestionPending()).toBe(true)
    await saveExperience('has_played')
    expect(await isExperienceQuestionPending()).toBe(false)
    expect(await readExperience()).toBe('has_played')
    // 次に新規登録したら、前の答えは消えて、また聞く
    await markExperienceQuestionPending()
    expect(await readExperience()).toBeNull()
    expect(await isExperienceQuestionPending()).toBe(true)
  })

  it('知らない値は読まない', async () => {
    store.set('@komaneko/onboarding.experience', 'pro')
    expect(await readExperience()).toBeNull()
  })

  it('飛び級の案内を閉じたことを覚える', async () => {
    expect(await readSkipGuideDismissed()).toBe(false)
    dismissSkipGuide()
    await Promise.resolve()
    expect(await readSkipGuideDismissed()).toBe(true)
  })

  it('キーは退会のときに消える', () => {
    for (const key of store.keys()) expect(isKomanekoKey(key)).toBe(true)
    expect(isKomanekoKey('@komaneko/onboarding.experience')).toBe(true)
    expect(isKomanekoKey('@komaneko/juku.skipGuideDismissed')).toBe(true)
  })
})
