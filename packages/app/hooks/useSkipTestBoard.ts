/**
 * 飛び級テストの盤の操作（駒を選ぶ・動かす・打つ・成る）
 *
 * 正解かどうかはここでは決めない。指した手を onMove に渡し、画面がサーバーに送る。
 * 駒の選び方はレッスン画面（useLessonGame）と同じ。
 */

import { useCallback, useEffect, useState } from 'react'

import {
  getDropPositions,
  getPossibleMoves,
  getPromotionOptions,
  makeDrop,
  makeMove,
} from '@/lib/shogi/moveGenerator'
import { parseSfen } from '@/lib/shogi/sfen'
import type { BoardState, PieceType, Position } from '@/lib/shogi/types'
import type { SequenceMove } from '@/mocks/lessonData'

interface Options {
  /** 問題の局面（変わると盤を置き直す） */
  sfen: string | null
  /** 手を受け付けない（サーバーの返事を待っている・○×の表示中など） */
  locked: boolean
  /** 自分が手を指した（盤はもう動かしてある。before は指す前の局面） */
  onMove: (move: SequenceMove, after: BoardState, before: BoardState) => void
}

export function useSkipTestBoard({ sfen, locked, onMove }: Options) {
  const [boardState, setBoardState] = useState<BoardState | null>(() =>
    sfen ? parseSfen(sfen) : null,
  )
  const [selectedPosition, setSelectedPosition] = useState<Position | null>(null)
  const [selectedCaptured, setSelectedCaptured] = useState<PieceType | null>(null)
  const [possibleMoves, setPossibleMoves] = useState<Position[]>([])
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Position; to: Position } | null>(
    null,
  )
  const [lastMove, setLastMove] = useState<{ from?: Position; to: Position } | null>(null)

  const clearSelection = useCallback(() => {
    setSelectedPosition(null)
    setSelectedCaptured(null)
    setPossibleMoves([])
  }, [])

  // 問題が変わったら盤を置き直す
  useEffect(() => {
    setBoardState(sfen ? parseSfen(sfen) : null)
    setLastMove(null)
    setPendingPromotion(null)
    clearSelection()
  }, [sfen, clearSelection])

  const play = useCallback(
    (move: SequenceMove) => {
      if (!boardState) return
      const after =
        move.type === 'drop' && move.piece
          ? makeDrop(boardState, move.piece, move.to, 'sente')
          : move.from
            ? makeMove(boardState, move.from, move.to, move.promote ?? false)
            : null
      clearSelection()
      if (!after) return
      setBoardState(after)
      setLastMove({ from: move.from, to: move.to })
      onMove(move, after, boardState)
    },
    [boardState, clearSelection, onMove],
  )

  const handleCellPress = useCallback(
    (row: number, col: number) => {
      if (locked || !boardState) return
      const target = { row, col }
      const piece = boardState.board[row]?.[col] ?? null
      const canGo = possibleMoves.some((p) => p.row === row && p.col === col)

      if (selectedCaptured) {
        if (canGo) {
          play({ type: 'drop', to: target, piece: selectedCaptured })
          return
        }
        clearSelection()
        if (piece?.owner === 'sente') {
          setSelectedPosition(target)
          setPossibleMoves(getPossibleMoves(boardState.board, target, piece))
        }
        return
      }

      if (selectedPosition) {
        if (selectedPosition.row === row && selectedPosition.col === col) {
          clearSelection()
          return
        }
        if (canGo) {
          const moving = boardState.board[selectedPosition.row]?.[selectedPosition.col]
          if (!moving) {
            clearSelection()
            return
          }
          const promotions = getPromotionOptions(moving.type, selectedPosition, target, 'sente')
          if (promotions.length === 2) {
            setPendingPromotion({ from: selectedPosition, to: target })
            clearSelection()
          } else {
            play({
              type: 'move',
              from: selectedPosition,
              to: target,
              ...(promotions[0] && { promote: true }),
            })
          }
          return
        }
        if (piece?.owner === 'sente') {
          setSelectedPosition(target)
          setPossibleMoves(getPossibleMoves(boardState.board, target, piece))
        } else {
          clearSelection()
        }
        return
      }

      if (piece?.owner === 'sente') {
        setSelectedPosition(target)
        setPossibleMoves(getPossibleMoves(boardState.board, target, piece))
      }
    },
    [locked, boardState, possibleMoves, selectedCaptured, selectedPosition, clearSelection, play],
  )

  const handleCapturedPress = useCallback(
    (pieceType: PieceType) => {
      if (locked || !boardState) return
      if (!boardState.capturedPieces.sente[pieceType]) return
      if (selectedCaptured === pieceType) {
        clearSelection()
        return
      }
      clearSelection()
      setSelectedCaptured(pieceType)
      setPossibleMoves(getDropPositions(boardState.board, pieceType, 'sente'))
    },
    [locked, boardState, selectedCaptured, clearSelection],
  )

  const handlePromotionSelect = useCallback(
    (promote: boolean) => {
      if (!pendingPromotion) return
      const { from, to } = pendingPromotion
      setPendingPromotion(null)
      play({ type: 'move', from, to, ...(promote && { promote: true }) })
    },
    [pendingPromotion, play],
  )

  /** 相手の手などで盤を進める */
  const setBoard = useCallback(
    (state: BoardState, move: { from?: Position; to: Position } | null) => {
      setBoardState(state)
      setLastMove(move)
      clearSelection()
    },
    [clearSelection],
  )

  return {
    boardState,
    selectedPosition,
    selectedCaptured,
    possibleMoves,
    lastMove,
    pendingPromotion,
    handleCellPress,
    handleCapturedPress,
    handlePromotionSelect,
    setBoard,
  }
}
