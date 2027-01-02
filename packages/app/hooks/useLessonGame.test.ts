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

import { convertApiProblemToSequenceProblem, parseSfenMove } from '@/lib/lesson/convertProblem'
import type { BoardState } from '@/lib/shogi/types'
import type { SequenceLesson, SequenceProblem } from '@/mocks/lessonData'
import { REFUTATION_SHOW_MS, useLessonGame } from './useLessonGame'

type Game = ReturnType<typeof useLessonGame>

function problem(sfen: string, moveTree: unknown, content?: unknown): SequenceProblem {
  const p = convertApiProblemToSequenceProblem({
    id: 'p1',
    sfen,
    playerTurn: 'black',
    moveTree,
    instruction: '最初の指示',
    explanation: '',
    ...(content !== undefined && { content }),
  })
  if (!p) throw new Error('bad problem')
  return p
}

type GameOptions = Parameters<typeof useLessonGame>[0]

function mount(
  problems: SequenceProblem[],
  onComplete?: GameOptions['onComplete'],
  options: Pick<GameOptions, 'startIndex' | 'onShowResult'> = {},
) {
  const lesson: SequenceLesson = { id: 'l1', title: 't', status: 'available' as never, problems }
  const ref: { current: Game | null } = { current: null }
  function Probe() {
    ref.current = useLessonGame({ courseId: 'c1', lessonId: 'l1', lesson, onComplete, ...options })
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
  /** 間違えた手のあと、相手のとがめる手を見せ終えて×が出るまで待つ */
  const waitIncorrect = () => {
    act(() => {
      vi.runAllTimers()
    })
  }
  return { game, play, dismissFeedback, waitIncorrect }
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
    const { game, play, dismissFeedback, waitIncorrect } = mount([problem(PASS_SFEN, PASS_TREE)])
    play('9f9e')
    const before = game().board.state
    play('4f4e')
    waitIncorrect()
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
    const { game, play, dismissFeedback, waitIncorrect } = mount([problem(PASS_SFEN, PASS_TREE)])
    const start = game().board.state
    play('4f4e')
    waitIncorrect()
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
    const { game, play, dismissFeedback, waitIncorrect } = mount([problem(PASS_SFEN, PASS_TREE)])
    const start = game().board.state
    play('9f9e')
    play('4f4e')
    waitIncorrect()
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
    const { game, play, dismissFeedback, waitIncorrect } = mount([problem(REPLY_SFEN, REPLY_TREE)])
    play('5i5d')
    waitOpponent()
    const afterReply = game().board.state
    play('5d6d')
    waitIncorrect()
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

const HINT_TEXT = '銀の逃げ道を先に考えるにゃ。'

describe('useLessonGame ヒント', () => {
  beforeEach(FAKE_TIMERS.beforeEach)
  afterEach(FAKE_TIMERS.afterEach)

  const waitOpponent = () => act(() => vi.runAllTimers())

  it('ヒントの文がない問題は、答えの駒を光らせるだけ（文は出さない）', () => {
    const { game } = mount([problem(REPLY_SFEN, REPLY_TREE)])
    act(() => game().footer.onHint())
    expect(game().hint.message).toBeNull()
    expect(game().hint.highlight).toEqual({ from: { row: 8, col: 4 }, to: { row: 3, col: 4 } })
  })

  it('ヒントの文がある問題は、文を出して見る場所を光らせる（答えの駒は光らせない）', () => {
    const { game } = mount([
      problem(REPLY_SFEN, REPLY_TREE, { hint: { text: HINT_TEXT, squares: ['5c'] } }),
    ])
    expect(game().hint.message).toBeNull()
    act(() => game().footer.onHint())
    expect(game().hint.message).toBe(HINT_TEXT)
    expect(game().hint.highlight).toEqual({
      to: { row: 2, col: 4 },
      area: [{ row: 2, col: 4 }],
    })
  })

  it('見る場所のないヒントは、文だけ出す', () => {
    const { game } = mount([problem(REPLY_SFEN, REPLY_TREE, { hint: { text: HINT_TEXT } })])
    act(() => game().footer.onHint())
    expect(game().hint.message).toBe(HINT_TEXT)
    expect(game().hint.highlight).toBeNull()
  })

  it('指すと文は消え、応手のあとのヒントは今までどおり答えの駒を光らせる（1手目の文は出さない）', () => {
    const { game, play } = mount([
      problem(REPLY_SFEN, REPLY_TREE, { hint: { text: HINT_TEXT, squares: ['5c'] } }),
    ])
    act(() => game().footer.onHint())
    play('5i5d')
    expect(game().hint.message).toBeNull()
    waitOpponent()
    act(() => game().footer.onHint())
    expect(game().hint.message).toBeNull()
    expect(game().hint.highlight).toEqual({ from: { row: 3, col: 4 }, to: { row: 2, col: 4 } })
  })

  it('形のくずれたヒント（文がない）は、ないものとして答えの駒を光らせる', () => {
    const { game } = mount([problem(REPLY_SFEN, REPLY_TREE, { hint: { squares: ['5c'] } })])
    act(() => game().footer.onHint())
    expect(game().hint.message).toBeNull()
    expect(game().hint.highlight).toEqual({ from: { row: 8, col: 4 }, to: { row: 3, col: 4 } })
  })

  it('ヒントを使うと、正解しても「ヒントを使った」と記録する（今までどおり）', async () => {
    const onComplete = vi.fn(async () => true)
    const { game, play, dismissFeedback } = mount(
      [problem(REPLY_SFEN, REPLY_TREE, { hint: { text: HINT_TEXT } })],
      onComplete,
    )
    act(() => game().footer.onHint())
    play('5i5d')
    waitOpponent()
    play('5d5c')
    expect(game().feedback.type).toBe('correct')
    await dismissFeedback()
    await act(async () => {
      await game().explanation.onDismiss()
    })
    expect(onComplete).toHaveBeenCalled()
    const arg = JSON.stringify(onComplete.mock.calls[0])
    expect(arg).toContain('"usedHint":true')
  })
})

// 飛車で守られた金を取ると、銀に取り返される。正解は守られていない 1三の歩を取る手
const REFUTE_SFEN = '9/5s3/4g3p/9/9/9/9/9/4R3R b - 1'
const REFUTE_TREE = [['1i1c+']]

describe('useLessonGame 間違えた手をとがめる相手の手', () => {
  beforeEach(FAKE_TIMERS.beforeEach)
  afterEach(FAKE_TIMERS.afterEach)

  it('間違えた手 → 相手の手（最終手の強調・一言） → × → 間違えた手の直前に戻る', async () => {
    const { game, play, dismissFeedback } = mount([problem(REFUTE_SFEN, REFUTE_TREE)])
    const start = game().board.state
    play('5i5c+')
    // まだ×は出さない。相手が考えている間は操作できない
    expect(game().feedback.type).toBe('none')
    expect(game().isOpponentThinking).toBe(true)
    expect(game().footer.disabled).toBe(true)
    expect(at(game().board.state, '5c')).toEqual({ type: 'ryu', owner: 'sente' })
    // 演出中のタップは無視する
    play('1i1c+')
    expect(at(game().board.state, '1c')).toEqual({ type: 'fu', owner: 'gote' })

    // 相手の手を指して見せる（銀で取り返す）
    act(() => {
      vi.advanceTimersByTime(800)
    })
    expect(at(game().board.state, '5c')).toEqual({ type: 'gin', owner: 'gote' })
    expect(game().board.lastMove).toEqual({ from: { row: 1, col: 5 }, to: { row: 2, col: 4 } })
    expect(game().refutationMessage).toBe('龍を銀で取り返されちゃったにゃ。')
    expect(game().isOpponentThinking).toBe(false)
    expect(game().feedback.type).toBe('none')
    expect(game().footer.disabled).toBe(true)
    play('1i1c+')
    expect(at(game().board.state, '1c')).toEqual({ type: 'fu', owner: 'gote' })

    // 少しおいて×
    act(() => {
      vi.advanceTimersByTime(REFUTATION_SHOW_MS)
    })
    expect(game().feedback.type).toBe('incorrect')
    expect(game().refutationMessage).toBe('龍を銀で取り返されちゃったにゃ。')

    // ×が消えたら、間違えた手の直前に戻る
    await dismissFeedback()
    expect(game().feedback.type).toBe('none')
    expect(game().board.state).toEqual(start)
    expect(game().board.lastMove).toBeNull()
    expect(game().refutationMessage).toBeNull()
    expect(game().instruction).toBe('最初の指示')
    play('1i1c+')
    expect(game().feedback.type).toBe('correct')
  })

  it('とがめる手がなければ、すぐ×', async () => {
    const { game, play, dismissFeedback } = mount([
      problem('8p/9/9/9/9/9/4P4/9/8L b - 1', [['1i1a+']]),
    ])
    play('5g5f')
    expect(game().feedback.type).toBe('incorrect')
    expect(game().refutationMessage).toBeNull()
    await dismissFeedback()
    expect(at(game().board.state, '5g')).toEqual({ type: 'fu', owner: 'sente' })
  })
})

describe('useLessonGame 説明・クイズのステップ', () => {
  const slide = (id: string): SequenceProblem => {
    const p = convertApiProblemToSequenceProblem({
      id,
      sfen: '9/9/9/9/9/9/9/9/9 b - 1',
      playerTurn: 'black',
      moveTree: [],
      instruction: '',
      explanation: '',
      type: 'slide',
      content: { title: '囲いとは', body: '王を守る形にゃ' },
    })
    if (!p) throw new Error('bad slide')
    return p
  }
  const quiz = (id: string): SequenceProblem => {
    const p = convertApiProblemToSequenceProblem({
      id,
      sfen: '9/9/9/9/9/9/9/9/9 b - 1',
      playerTurn: 'black',
      moveTree: [],
      instruction: '',
      explanation: '',
      type: 'quiz',
      content: { question: '名前は？', choices: ['美濃', '舟'], answerIndex: 0, explanation: '' },
    })
    if (!p) throw new Error('bad quiz')
    return p
  }

  it('説明 → クイズ → 指す問題の順に進み、記録は指す問題だけ', async () => {
    const onComplete = vi.fn().mockResolvedValue('streak' as const)
    const { game, play, dismissFeedback } = mount(
      [slide('s1'), quiz('q1'), { ...problem('9/9/9/9/9/9/4P4/9/9 b - 1', [['5g5f']]), id: 'm1' }],
      onComplete,
    )
    expect(game().step.kind).toBe('slide')
    expect(game().step.slide?.title).toBe('囲いとは')
    expect(game().problem.total).toBe(3)

    await act(async () => {
      await game().step.onNext()
    })
    expect(game().step.kind).toBe('quiz')
    expect(game().step.quiz?.choices).toEqual(['美濃', '舟'])
    expect(game().problem.index).toBe(1)

    await act(async () => {
      await game().step.onNext()
    })
    expect(game().step.kind).toBe('move')
    expect(game().step.isLast).toBe(true)
    play('5g5f')
    expect(game().feedback.type).toBe('correct')
    await dismissFeedback()

    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(onComplete.mock.calls[0]?.[0]).toMatchObject({
      correctCount: 1,
      totalCount: 1,
      problems: [{ problemId: 'm1', problemIndex: 2, isCorrect: true }],
    })
  })

  it('説明とクイズだけのレッスンは、最後の「次へ」で完了する（記録する問題はなし）', async () => {
    const onComplete = vi.fn().mockResolvedValue('streak' as const)
    const { game } = mount([slide('s1'), quiz('q1')], onComplete)
    await act(async () => {
      await game().step.onNext()
    })
    expect(game().step.isLast).toBe(true)
    await act(async () => {
      await game().step.onNext()
    })
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(onComplete.mock.calls[0]?.[0]).toMatchObject({
      correctCount: 0,
      totalCount: 0,
      problems: [],
    })
  })

  it('指す問題では「次へ」は何もしない', async () => {
    const onComplete = vi.fn()
    const { game } = mount([problem('9/9/9/9/9/9/4P4/9/9 b - 1', [['5g5f']])], onComplete)
    await act(async () => {
      await game().step.onNext()
    })
    expect(game().problem.index).toBe(0)
    expect(onComplete).not.toHaveBeenCalled()
  })

  it('startIndex のステップから始まり、番号・「最後か」はレッスン全体で数える', async () => {
    const onComplete = vi.fn().mockResolvedValue(true)
    const { game } = mount([slide('s1'), quiz('q1'), slide('s2')], onComplete, { startIndex: 1 })
    expect(game().problem.index).toBe(1)
    expect(game().problem.total).toBe(3)
    expect(game().step.kind).toBe('quiz')
    expect(game().step.isLast).toBe(false)
    await act(async () => {
      await game().step.onNext()
    })
    expect(game().problem.index).toBe(2)
    expect(game().step.isLast).toBe(true)
  })

  it('startIndex が範囲の外なら端に寄せる', () => {
    expect(
      mount([slide('s1'), slide('s2')], undefined, { startIndex: 9 }).game().problem.index,
    ).toBe(1)
    expect(
      mount([slide('s1'), slide('s2')], undefined, { startIndex: -3 }).game().problem.index,
    ).toBe(0)
  })

  it('startIndex の指す問題は、その問題の局面から始まる', () => {
    const { game } = mount(
      [slide('s1'), problem('9/9/9/9/9/9/4P4/9/9 b - 1', [['5g5f']])],
      undefined,
      { startIndex: 1 },
    )
    expect(game().step.kind).toBe('move')
    expect(at(game().board.state, '5g')).toEqual({ type: 'fu', owner: 'sente' })
  })

  it('完了すると onShowResult に結果画面の値を渡す。onComplete が false なら渡さない', async () => {
    const onShowResult = vi.fn()
    const ok = mount([slide('s1')], vi.fn().mockResolvedValue(true), { onShowResult })
    await act(async () => {
      await ok.game().step.onNext()
    })
    expect(onShowResult).toHaveBeenCalledTimes(1)
    expect(onShowResult.mock.calls[0]?.[0]).toMatchObject({
      correct: '0',
      total: '0',
      courseId: 'c1',
      lessonId: 'l1',
      incorrectIds: '',
    })

    const failed = vi.fn()
    const ng = mount([slide('s1')], vi.fn().mockResolvedValue(false), { onShowResult: failed })
    await act(async () => {
      await ng.game().step.onNext()
    })
    expect(failed).not.toHaveBeenCalled()
  })
})
