import { validateLessonStepContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'
import {
  EMPTY_MOVE_HINT_DRAFT,
  buildMoveStepContent,
  parseHintSquares,
  toMoveHintDraft,
} from './moveHintDraft'

describe('toMoveHintDraft', () => {
  it('ヒントの文と見る場所を文字にする', () => {
    expect(
      toMoveHintDraft({ hint: { text: '玉の逃げ道を見るにゃ。', squares: ['5a', '4b'] } }),
    ).toEqual({ text: '玉の逃げ道を見るにゃ。', squares: '5a 4b' })
  })

  it('見る場所がなければ空', () => {
    expect(toMoveHintDraft({ hint: { text: 'ヒント' } })).toEqual({ text: 'ヒント', squares: '' })
  })

  it('古いデータ（content なし・ヒントなし・形がくずれている）は空', () => {
    expect(toMoveHintDraft(null)).toEqual(EMPTY_MOVE_HINT_DRAFT)
    expect(toMoveHintDraft(undefined)).toEqual(EMPTY_MOVE_HINT_DRAFT)
    expect(toMoveHintDraft({})).toEqual(EMPTY_MOVE_HINT_DRAFT)
    expect(toMoveHintDraft('hint')).toEqual(EMPTY_MOVE_HINT_DRAFT)
  })
})

describe('parseHintSquares', () => {
  it('空白・「,」「、」で区切る', () => {
    expect(parseHintSquares(' 5a,4b、 3c  2d ')).toEqual(['5a', '4b', '3c', '2d'])
    expect(parseHintSquares('')).toEqual([])
  })
})

describe('buildMoveStepContent', () => {
  it('文も見る場所も空なら null（ヒントなし）', () => {
    expect(buildMoveStepContent({ text: '  ', squares: ' ' })).toBeNull()
  })

  it('文だけなら見る場所を書かない', () => {
    expect(buildMoveStepContent({ text: ' ヒント ', squares: '' })).toEqual({
      hint: { text: 'ヒント' },
    })
  })

  it('文と見る場所。保存の検査を通る', () => {
    const content = buildMoveStepContent({ text: 'ヒント', squares: '5a 4b' })
    expect(content).toEqual({ hint: { text: 'ヒント', squares: ['5a', '4b'] } })
    expect(validateLessonStepContent('move', content)).toEqual([])
  })

  it('見る場所だけ・マスの形が違うときは、保存の検査で止まる', () => {
    expect(
      validateLessonStepContent('move', buildMoveStepContent({ text: '', squares: '5a' })),
    ).not.toEqual([])
    expect(
      validateLessonStepContent('move', buildMoveStepContent({ text: 'ヒント', squares: '5j' })),
    ).not.toEqual([])
  })
})
