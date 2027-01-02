/**
 * 駒猫と対局（CPU 対局）のフック
 *
 * 1局の流れは lib/shogi/game.ts、CPU の手は lib/cpu/chooseMove.ts。
 * ここは盤のタップ（駒を選ぶ・動かす・打つ・成るか選ぶ）と、CPU の手番の進め方だけを扱う。
 */

import { useCallback, useEffect, useMemo, useState } from 'react'

import { chooseMoveAsync } from '@/lib/cpu/chooseMove'
import type { CpuLevelId } from '@/lib/cpu/levels'
import {
  type GameRecord,
  createGame,
  currentState,
  opponentOf,
  playMoveUnchecked,
  resign as resignGame,
  undoCountForPlayer,
  undoMoves,
} from '@/lib/shogi/game'
import { getAllLegalMoves, isCheck } from '@/lib/shogi/rules'
import type { BoardState, Move, PieceType, Player, Position } from '@/lib/shogi/types'

/** CPU が指すまでの最低の間（プレイヤーが自分の手を見られるように） */
const CPU_MIN_DELAY_MS = 600

interface PendingPromotion {
  from: Position
  to: Position
}

export interface UseCpuGameReturn {
  game: GameRecord
  boardState: BoardState
  playerSide: Player
  cpuSide: Player
  isPlayerTurn: boolean
  isCpuThinking: boolean
  /** いま手番の側が王手されているか */
  isInCheck: boolean
  selectedPosition: Position | null
  selectedCaptured: PieceType | null
  possibleMoves: Position[]
  pendingPromotion: PendingPromotion | null
  lastMove: { from?: Position; to: Position } | null
  canUndo: boolean
  handleCellPress: (row: number, col: number) => void
  handleCapturedPress: (pieceType: PieceType) => void
  handlePromotionSelect: (promote: boolean) => void
  undo: () => void
  resign: () => void
  restart: () => void
}

const samePos = (a: Position, b: Position) => a.row === b.row && a.col === b.col

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export interface UseCpuGameOptions {
  /** 始める局面（省略 = 平手）。レッスンの対局で、途中の局面から始める */
  initialState?: BoardState
  /** 駒猫の手のしぼり（その手番で指してよい手。undefined ならしぼらない）。lib/lesson/match/cpu.ts */
  cpuMoveFilter?: (game: GameRecord) => ((move: Move) => boolean) | undefined
  /** true のあいだは、駒猫も指さず、盤のタップも受けない（対局のステップで目的が決まったとき） */
  paused?: boolean
}

export function useCpuGame(
  levelId: CpuLevelId,
  playerSide: Player,
  options: UseCpuGameOptions = {},
): UseCpuGameReturn {
  const { initialState, cpuMoveFilter, paused = false } = options
  const cpuSide = opponentOf(playerSide)
  const [game, setGame] = useState<GameRecord>(() => createGame(initialState))
  const [selectedPosition, setSelectedPosition] = useState<Position | null>(null)
  const [selectedCaptured, setSelectedCaptured] = useState<PieceType | null>(null)
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null)

  const boardState = currentState(game)
  const isPlayerTurn = !paused && !game.result && boardState.turn === playerSide
  const isCpuThinking = !paused && !game.result && boardState.turn === cpuSide
  const isInCheck = isCheck(boardState.board, boardState.turn)

  // プレイヤーの合法手（禁じ手はここで除かれる）
  const legalMoves = useMemo(
    () => (isPlayerTurn ? getAllLegalMoves(boardState, playerSide) : []),
    [boardState, isPlayerTurn, playerSide],
  )

  const clearSelection = useCallback(() => {
    setSelectedPosition(null)
    setSelectedCaptured(null)
  }, [])

  // 選んでいる駒の行き先（合法手だけ）
  const possibleMoves = useMemo(() => {
    if (selectedPosition) {
      return legalMoves
        .filter((m) => m.type === 'move' && samePos(m.from, selectedPosition))
        .map((m) => m.to)
    }
    if (selectedCaptured) {
      return legalMoves
        .filter((m) => m.type === 'drop' && m.piece === selectedCaptured)
        .map((m) => m.to)
    }
    return []
  }, [legalMoves, selectedPosition, selectedCaptured])

  const play = useCallback(
    (move: Move) => {
      clearSelection()
      setPendingPromotion(null)
      setGame((g) => (g.result ? g : playMoveUnchecked(g, move)))
    },
    [clearSelection],
  )

  // CPU の手番: 考えて指す（UI を止めないよう chooseMoveAsync で少しずつ考える）
  useEffect(() => {
    if (paused || game.result || currentState(game).turn !== cpuSide) return
    let cancelled = false
    const state = currentState(game)
    const allowMove = cpuMoveFilter?.(game)
    const think = async () => {
      const [move] = await Promise.all([
        chooseMoveAsync(state, levelId, { isCancelled: () => cancelled, game, allowMove }),
        delay(CPU_MIN_DELAY_MS),
      ])
      if (cancelled || !move) return
      // 考えている間に待った・投了などで局面が変わっていたら指さない
      setGame((g) => (g === game ? playMoveUnchecked(g, move) : g))
    }
    think()
    return () => {
      cancelled = true
    }
  }, [game, cpuSide, levelId, paused, cpuMoveFilter])

  const selectBoardPiece = useCallback((pos: Position) => {
    setSelectedCaptured(null)
    setSelectedPosition(pos)
  }, [])

  const handleCellPress = useCallback(
    (row: number, col: number) => {
      if (!isPlayerTurn || pendingPromotion) return
      const target = { row, col }
      const piece = boardState.board[row][col]

      if (selectedPosition || selectedCaptured) {
        const candidates = legalMoves.filter((m) => {
          if (!samePos(m.to, target)) return false
          if (selectedPosition) return m.type === 'move' && samePos(m.from, selectedPosition)
          return m.type === 'drop' && m.piece === selectedCaptured
        })
        if (candidates.length === 1) {
          play(candidates[0])
          return
        }
        if (candidates.length === 2 && selectedPosition) {
          // 成る・成らないを選ぶ
          setPendingPromotion({ from: selectedPosition, to: target })
          clearSelection()
          return
        }
        // 動かせないマス: 自分の駒なら選び直し、そうでなければ選択を外す
        if (
          piece?.owner === playerSide &&
          !(selectedPosition && samePos(selectedPosition, target))
        ) {
          selectBoardPiece(target)
        } else {
          clearSelection()
        }
        return
      }

      if (piece?.owner === playerSide) selectBoardPiece(target)
    },
    [
      isPlayerTurn,
      pendingPromotion,
      boardState,
      selectedPosition,
      selectedCaptured,
      legalMoves,
      playerSide,
      play,
      clearSelection,
      selectBoardPiece,
    ],
  )

  const handleCapturedPress = useCallback(
    (pieceType: PieceType) => {
      if (!isPlayerTurn || pendingPromotion) return
      setSelectedPosition(null)
      setSelectedCaptured((current) => (current === pieceType ? null : pieceType))
    },
    [isPlayerTurn, pendingPromotion],
  )

  const handlePromotionSelect = useCallback(
    (promote: boolean) => {
      if (!pendingPromotion) return
      const move = legalMoves.find(
        (m) =>
          m.type === 'move' &&
          samePos(m.from, pendingPromotion.from) &&
          samePos(m.to, pendingPromotion.to) &&
          m.promote === promote,
      )
      setPendingPromotion(null)
      if (move) play(move)
    },
    [pendingPromotion, legalMoves, play],
  )

  const undoCount = undoCountForPlayer(game, playerSide)
  // 投了・千日手のあとは戻さない（詰みのあとは、最後の手を考え直せるように戻せる）
  const canUndo =
    !paused &&
    undoCount > 0 &&
    (!game.result || game.result.reason === 'checkmate') &&
    !pendingPromotion

  const undo = useCallback(() => {
    if (!canUndo) return
    clearSelection()
    setGame((g) => undoMoves(g, undoCountForPlayer(g, playerSide)))
  }, [canUndo, clearSelection, playerSide])

  const resign = useCallback(() => {
    clearSelection()
    setPendingPromotion(null)
    setGame((g) => resignGame(g, playerSide))
  }, [clearSelection, playerSide])

  const restart = useCallback(() => {
    clearSelection()
    setPendingPromotion(null)
    setGame(createGame(initialState))
  }, [clearSelection, initialState])

  const last = game.moves[game.moves.length - 1]
  const lastMove = last
    ? last.type === 'move'
      ? { from: last.from, to: last.to }
      : { to: last.to }
    : null

  return {
    game,
    boardState,
    playerSide,
    cpuSide,
    isPlayerTurn,
    isCpuThinking,
    isInCheck,
    selectedPosition,
    selectedCaptured,
    possibleMoves,
    pendingPromotion,
    lastMove,
    canUndo,
    handleCellPress,
    handleCapturedPress,
    handlePromotionSelect,
    undo,
    resign,
    restart,
  }
}
