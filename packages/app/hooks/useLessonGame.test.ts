/**
 * useLessonGame の手順（自分→相手→自分）の通し確認
 *
 * レッスン画面と同じ順でフックを操作し、2手目以降の盤面・やり直しを確かめる。
 */
import { createElement } from 'react'
import { act, create } from 'react-test-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// react-test-renderer の act を使う環境であることを React に伝える
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('expo-router', () => ({ router: { replace: vi.fn(), push: vi.fn() } }))

import { convertApiProblemToSequenceProblem, parseSfenMove } from '@/lib/lesson/convertProblem'
import type { BoardState } from '@/lib/shogi/types'
import type { SequenceLesson, SequenceProblem } from '@/mocks/lessonData'
import { useLessonGame } from './useLessonGame'

type Game = ReturnType<typeof useLessonGame>

function problem(sfen: string, moveTree: unknown): SequenceProblem {
  const p = convertApiProblemToSequenceProblem({
    id: 'p1',
    sfen,
    playerTurn: 'black',
    moveTree,
    instruction: '最初の指示',
    explanation: '',
  })
  if (!p) throw new Error('bad problem')
  return p
}

function mount(problems: SequenceProblem[]) {
  const lesson: SequenceLesson = { id: 'l1', title: 't', status: 'available' as never, problems }
  const ref: { current: Game | null } = { current: null }
  function Probe() {
    ref.current = useLessonGame({ courseId: 'c1', lessonId: 'l1', lesson })
    return null
  }
  act(() => {
    create(createElement(Probe))
  })
  const game = () => {
    if (!ref.current) throw new Error('not mounted')
    return ref.current
  }
  /** 盤上の手を画面と同じくタップ2回で指す */
  const play = (usi: string) => {
    const m = parseSfenMove(usi)
    if (!m || m.type !== 'move' || !m.from) throw new Error(`bad move ${usi}`)
    const { from, to } = m
    act(() => game().board.onCellPress(from.row, from.col))
    act(() => game().board.onCellPress(to.row, to.col))
    if (game().promotion.pending) {
      act(() => game().promotion.onSelect(m.promote ?? false))
    }
  }
  /** ○×の表示が終わった（FeedbackOverlay の onComplete） */
  const dismissFeedback = async () => {
    await act(async () => {
      await game().feedback.onComplete()
    })
  }
  return { game, play, dismissFeedback }
}

function pieceCount(state: BoardState): number {
  return state.board.flat().filter(Boolean).length
}

function at(state: BoardState, sq: string) {
  const col = 9 - Number(sq[0])
  const row = sq.charCodeAt(1) - 'a'.charCodeAt(0)
  return state.board[row][col]
}

// 9筋の歩で 9五の香を取り、続けて 9四の飛を取る（相手はパス）
const PASS_SFEN = '9/9/9/r8/l4s3/P4P3/9/9/9 b - 1'
const PASS_TREE = [['9f9e', 'pass', { move: '9e9d', instruction: 'もう1回指すにゃ！' }]]

const FAKE_TIMERS = {
  beforeEach: () => vi.useFakeTimers(),
  afterEach: () => vi.useRealTimers(),
}

describe('useLessonGame 相手はパスの手順', () => {
  beforeEach(FAKE_TIMERS.beforeEach)
  afterEach(FAKE_TIMERS.afterEach)

  it('1手目のあと盤の駒はそのまま、手番は自分に戻る', () => {
    const { game, play } = mount([problem(PASS_SFEN, PASS_TREE)])
    play('9f9e')
    const s = game().board.state
    expect(at(s, '9e')).toEqual({ type: 'fu', owner: 'sente' })
    expect(at(s, '9d')).toEqual({ type: 'hi', owner: 'gote' })
    expect(at(s, '4e')).toEqual({ type: 'gin', owner: 'gote' })
    expect(s.turn).toBe('sente')
    expect(game().instruction).toBe('もう1回指すにゃ！')
    expect(game().isOpponentThinking).toBe(false)
  })

  it('2手目を間違えると、その手の直前の局面に戻る', async () => {
    const { game, play, dismissFeedback } = mount([problem(PASS_SFEN, PASS_TREE)])
    play('9f9e')
    const before = game().board.state
    play('4f4e')
    expect(game().feedback.type).toBe('incorrect')
    await dismissFeedback()
    expect(game().feedback.type).toBe('none')
    expect(game().board.state).toEqual(before)
    expect(pieceCount(game().board.state)).toBe(pieceCount(before))
    // 戻ったあと正解を指せば解ける
    play('9e9d')
    expect(game().feedback.type).toBe('correct')
  })

  it('×の表示中に続けて正解の手を指しても、×が消えたら最初の局面と最初の指示に戻る', async () => {
    const { game, play, dismissFeedback } = mount([problem(PASS_SFEN, PASS_TREE)])
    const start = game().board.state
    play('4f4e')
    expect(game().feedback.type).toBe('incorrect')
    // 「2回続けて指す」問題なので、×が出ているあいだにもう1手指してしまう
    play('9f9e')
    await dismissFeedback()
    expect(game().board.state).toEqual(start)
    expect(game().instruction).toBe('最初の指示')
    play('9f9e')
    expect(game().feedback.type).toBe('none')
    play('9e9d')
    expect(game().feedback.type).toBe('correct')
  })

  it('×の表示中に続けて間違えても、駒は消えずに2手目の直前の局面に戻る', async () => {
    const { game, play, dismissFeedback } = mount([problem(PASS_SFEN, PASS_TREE)])
    const start = game().board.state
    play('9f9e')
    play('4f4e')
    expect(game().feedback.type).toBe('incorrect')
    play('4e4d')
    await dismissFeedback()
    // 2手目の直前（香を取ったあと）に戻る。銀は盤に残っている
    expect(at(game().board.state, '4e')).toEqual({ type: 'gin', owner: 'gote' })
    expect(at(game().board.state, '4f')).toEqual({ type: 'fu', owner: 'sente' })
    expect(game().instruction).toBe('もう1回指すにゃ！')
    play('9e9d')
    expect(game().feedback.type).toBe('correct')
  })

  it('やり直しボタンで問題の最初に戻り、もう一度解ける', () => {
    const { game, play } = mount([problem(PASS_SFEN, PASS_TREE)])
    play('9f9e')
    act(() => game().footer.onReset())
    const s = game().board.state
    expect(at(s, '9f')).toEqual({ type: 'fu', owner: 'sente' })
    expect(at(s, '9e')).toEqual({ type: 'kyo', owner: 'gote' })
    expect(game().instruction).toBe('最初の指示')
    play('9f9e')
    play('9e9d')
    expect(game().feedback.type).toBe('correct')
  })
})

// 飛車で銀を狙い、相手の銀が逃げたら（アプリが自動で指す）、飛車を5三へ
const REPLY_SFEN = '8g/9/4s4/9/9/9/9/9/4R4 b - 1'
const REPLY_TREE = [
  ['5i5d', '5c6b', { move: '5d5c', instruction: '銀が逃げたにゃ。5三へ進むにゃ！' }],
]

describe('useLessonGame 相手が自動で指す手順', () => {
  beforeEach(FAKE_TIMERS.beforeEach)
  afterEach(FAKE_TIMERS.afterEach)

  const waitOpponent = () => act(() => vi.runAllTimers())

  it('相手の応手のあと、盤・指示・手順の位置がそろう', () => {
    const { game, play } = mount([problem(REPLY_SFEN, REPLY_TREE)])
    play('5i5d')
    expect(game().isOpponentThinking).toBe(true)
    expect(game().footer.disabled).toBe(true)
    // 相手の手番のあいだのタップは無視する
    play('5d6d')
    expect(at(game().board.state, '5d')).toEqual({ type: 'hi', owner: 'sente' })
    waitOpponent()
    const s = game().board.state
    expect(at(s, '6b')).toEqual({ type: 'gin', owner: 'gote' })
    expect(at(s, '5c')).toBeNull()
    expect(game().board.lastMove).toEqual({ from: { row: 2, col: 4 }, to: { row: 1, col: 3 } })
    expect(game().instruction).toBe('銀が逃げたにゃ。5三へ進むにゃ！')
    play('5d5c')
    expect(game().feedback.type).toBe('correct')
  })

  it('応手のあとの手を間違えると、応手のあとの局面に戻る（×の表示中のタップは無視）', async () => {
    const { game, play, dismissFeedback } = mount([problem(REPLY_SFEN, REPLY_TREE)])
    play('5i5d')
    waitOpponent()
    const afterReply = game().board.state
    play('5d6d')
    expect(game().feedback.type).toBe('incorrect')
    play('6d6b')
    await dismissFeedback()
    expect(game().board.state).toEqual(afterReply)
    expect(game().instruction).toBe('銀が逃げたにゃ。5三へ進むにゃ！')
    play('5d5c')
    expect(game().feedback.type).toBe('correct')
  })

  it('やり直しボタンで最初に戻り、応手も含めてもう一度解ける', () => {
    const { game, play } = mount([problem(REPLY_SFEN, REPLY_TREE)])
    play('5i5d')
    waitOpponent()
    act(() => game().footer.onReset())
    expect(game().board.state.board).toEqual(
      mount([problem(REPLY_SFEN, REPLY_TREE)]).game().board.state.board,
    )
    expect(game().instruction).toBe('最初の指示')
    play('5i5d')
    waitOpponent()
    play('5d5c')
    expect(game().feedback.type).toBe('correct')
  })
})
