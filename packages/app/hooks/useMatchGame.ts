/**
 * レッスンの「対局」ステップのフック（駒猫とのミニ対局）
 *
 * 流れ: intro（目的とルール）→ playing（対局）→ result（達成・失敗）
 *   失敗したら、もう一度（何回でも。ハートは減らない）。1回失敗でヒント、2回でお手本、3回でとばす。
 *   お手本は solution（盤でお手本を進めて見せる。合格にはならない）。
 *
 * 盤のタップ・駒猫の手は useCpuGame（途中の局面から始め、駒猫の手をしぼる）。
 * 目的の判定は lib/lesson/match/judge.ts。画面は持たないので、管理画面の「解いて確かめる」でも使う。
 *
 * 詳細: docs/designs/lesson-match.md
 */

import {
  MATCH_SKIP_AFTER_FAILS,
  MATCH_SOLUTION_AFTER_FAILS,
  type MatchStepContent,
} from '@komaneko/shared'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useCpuGame } from '@/hooks/useCpuGame'
import { cpuMoveFilter } from '@/lib/lesson/match/cpu'
import { type MatchStatus, judgeMatch } from '@/lib/lesson/match/judge'
import { playSolution } from '@/lib/lesson/match/solution'
import { usiToSquare } from '@/lib/lesson/match/usi'
import { type GameRecord, opponentOf } from '@/lib/shogi/game'
import { parseSfen } from '@/lib/shogi/sfen'
import type { BoardState, Position } from '@/lib/shogi/types'

/** 目的が決まってから結果を出すまで（最後の手を盤で見せる） */
const RESULT_DELAY_MS = 900
/** お手本の1手の間 */
export const SOLUTION_STEP_MS = 1100

export type MatchPhase = 'intro' | 'playing' | 'result' | 'solution'

/** 対局のステップを終えたときの結果（レッスンの記録に入れる） */
export interface MatchFinish {
  /** 目的を果たしたか（とばしたら false） */
  cleared: boolean
  /** 1回目で、ヒントもお手本も使わずに果たしたか */
  firstTry: boolean
  usedHint: boolean
  /** お手本を見た・とばした */
  usedSolution: boolean
  /** 何回目で終えたか（1 始まり） */
  attempts: number
}

interface UseMatchGameOptions {
  sfen: string
  content: MatchStepContent
  /** 「つづける」「とばす」で呼ぶ */
  onFinish?: (result: MatchFinish) => void
}

export function useMatchGame({ sfen, content, onFinish }: UseMatchGameOptions) {
  const side = content.playerSide
  const initialState = useMemo(() => parseSfen(sfen), [sfen])
  const [phase, setPhase] = useState<MatchPhase>('intro')
  const [fails, setFails] = useState(0)
  const [usedHint, setUsedHint] = useState(false)
  const [hintVisible, setHintVisible] = useState(false)
  const [watchedSolution, setWatchedSolution] = useState(false)
  // 決まった結果（playing の間は null）
  const [finalStatus, setFinalStatus] = useState<MatchStatus | null>(null)
  const finishedRef = useRef(false)
  // やり直す前の対局（やり直した直後、古い対局の結果をもう一度拾わないように）
  const staleGameRef = useRef<GameRecord | null>(null)

  const filter = useCallback(
    (game: GameRecord) => cpuMoveFilter(content, game, opponentOf(side)),
    [content, side],
  )
  const paused = phase !== 'playing' || finalStatus !== null
  const cpu = useCpuGame(content.cpuLevel, side, {
    initialState,
    cpuMoveFilter: filter,
    paused,
  })
  const status = useMemo(() => judgeMatch(cpu.game, content, side), [cpu.game, content, side])

  // 目的が決まったら止めて、少し見せてから結果へ
  useEffect(() => {
    if (phase !== 'playing' || finalStatus || status.outcome === 'playing') return
    if (cpu.game === staleGameRef.current) return
    setFinalStatus(status)
    if (status.outcome === 'failed') setFails((n) => n + 1)
  }, [phase, status, finalStatus, cpu.game])
  useEffect(() => {
    if (!finalStatus || phase !== 'playing') return
    const timer = setTimeout(() => setPhase('result'), RESULT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [finalStatus, phase])

  // お手本
  const solutionLine = useMemo(() => playSolution(sfen, content.solution), [sfen, content.solution])
  const [solutionIndex, setSolutionIndex] = useState(0)
  useEffect(() => {
    if (phase !== 'solution') return
    if (solutionIndex >= solutionLine.game.moves.length) return
    const timer = setTimeout(() => setSolutionIndex((i) => i + 1), SOLUTION_STEP_MS)
    return () => clearTimeout(timer)
  }, [phase, solutionIndex, solutionLine])
  const solutionDone = solutionIndex >= solutionLine.game.moves.length

  const start = useCallback(() => {
    staleGameRef.current = cpu.game
    cpu.restart()
    setFinalStatus(null)
    setHintVisible(false)
    setPhase('playing')
  }, [cpu])

  const showHint = useCallback(() => {
    if (fails < 1) return
    setUsedHint(true)
    setHintVisible(true)
  }, [fails])

  const watchSolution = useCallback(() => {
    if (fails < MATCH_SOLUTION_AFTER_FAILS) return
    setWatchedSolution(true)
    setSolutionIndex(0)
    setPhase('solution')
  }, [fails])

  const finish = useCallback(
    (cleared: boolean) => {
      if (finishedRef.current) return
      finishedRef.current = true
      onFinish?.({
        cleared,
        firstTry: cleared && fails === 0 && !usedHint && !watchedSolution,
        usedHint,
        usedSolution: watchedSolution || !cleared,
        attempts: fails + 1,
      })
    },
    [onFinish, fails, usedHint, watchedSolution],
  )

  // 盤に出す局面（お手本のあいだはお手本の局面）
  const solutionState: BoardState | null =
    phase === 'solution' ? solutionLine.game.states[solutionIndex] : null
  const solutionLast =
    phase === 'solution' && solutionIndex > 0 ? solutionLine.game.moves[solutionIndex - 1] : null
  const hintSquares: Position[] = hintVisible
    ? (content.hint.squares ?? []).flatMap((s) => {
        const p = usiToSquare(s)
        return p ? [p] : []
      })
    : []

  return {
    content,
    side,
    phase,
    /** 目的の状態（playing のあいだも、残りの手数などに使う） */
    status: finalStatus ?? status,
    /** 失敗した回数 */
    fails,
    cpu,
    board: {
      state: solutionState ?? cpu.boardState,
      lastMove: solutionLast
        ? solutionLast.type === 'move'
          ? { from: solutionLast.from, to: solutionLast.to }
          : { to: solutionLast.to }
        : cpu.lastMove,
    },
    hint: {
      canShow: fails >= 1,
      visible: hintVisible,
      text: content.hint.text,
      squares: hintSquares,
      show: showHint,
    },
    solution: {
      canWatch: fails >= MATCH_SOLUTION_AFTER_FAILS,
      index: solutionIndex,
      total: solutionLine.game.moves.length,
      done: solutionDone,
      watch: watchSolution,
      /** お手本を閉じて結果にもどる */
      close: () => setPhase('result'),
    },
    canSkip: fails >= MATCH_SKIP_AFTER_FAILS,
    start,
    /** 達成したあとの「つづける」 */
    proceed: () => finish(true),
    /** とばす（目的は未達成のまま進む） */
    skip: () => finish(false),
  }
}

export type UseMatchGameReturn = ReturnType<typeof useMatchGame>
