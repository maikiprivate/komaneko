/**
 * 駒猫と対局（CPU 対局）のフック
 *
 * 1局の流れは lib/shogi/game.ts、CPU の手は lib/cpu/chooseMove.ts。
 * ここは盤のタップ（駒を選ぶ・動かす・打つ・成るか選ぶ）と、CPU の手番の進め方だけを扱う。
 *
 * サーバーの段（応用・上級・初段。lib/cpu/serverLevels.ts）は、CPU の手をサーバーに聞く。
 * 通信できないときは serverError に理由を入れて止まる。「もう一度」（retryServer）か、
 * 自作 CPU に切りかえる（switchToLocal。その対局の終わりまで）を選んでもらう。
 */

import { useCallback, useEffect, useMemo, useState } from 'react'

import { getServerCpuMove, serverCpuErrorMessage } from '@/lib/api/cpu'
import { chooseMoveAsync } from '@/lib/cpu/chooseMove'
import type { CpuLevelId } from '@/lib/cpu/levels'
import { fromUsiMove, toUsiMove } from '@/lib/cpu/server/usi'
import { type AnyCpuLevelId, getServerCpuLevel, isServerCpuLevelId } from '@/lib/cpu/serverLevels'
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
  /** サーバーの段で、サーバーに聞けなかったときの理由（駒猫のセリフ） */
  serverError: string | null
  /** 自作 CPU に切りかえたときの段（サーバーの段で通信できなかったとき） */
  localFallback: CpuLevelId | null
  retryServer: () => void
  switchToLocal: () => void
  handleCellPress: (row: number, col: number) => void
  handleCapturedPress: (pieceType: PieceType) => void
  handlePromotionSelect: (promote: boolean) => void
  undo: () => void
  resign: () => void
  restart: () => void
}

const samePos = (a: Position, b: Position) => a.row === b.row && a.col === b.col

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function useCpuGame(levelId: AnyCpuLevelId, playerSide: Player): UseCpuGameReturn {
  const cpuSide = opponentOf(playerSide)
  const isServerLevel = isServerCpuLevelId(levelId)
  const [serverError, setServerError] = useState<string | null>(null)
  const [localFallback, setLocalFallback] = useState<CpuLevelId | null>(null)
  // 「もう一度」でサーバーに聞き直すための合図
  const [retryCount, setRetryCount] = useState(0)
  const [game, setGame] = useState<GameRecord>(() => createGame())
  const [selectedPosition, setSelectedPosition] = useState<Position | null>(null)
  const [selectedCaptured, setSelectedCaptured] = useState<PieceType | null>(null)
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null)

  const boardState = currentState(game)
  const isPlayerTurn = !game.result && boardState.turn === playerSide
  const isCpuThinking = !game.result && boardState.turn === cpuSide && !serverError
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
  // サーバーの段はサーバーに聞く（切りかえたあとは自作 CPU）
  const askServer = isServerLevel && !localFallback
  // biome-ignore lint/correctness/useExhaustiveDependencies: retryCount は「もう一度」の合図
  useEffect(() => {
    if (game.result || currentState(game).turn !== cpuSide) return
    let cancelled = false
    const state = currentState(game)
    const thinkLocal = (id: CpuLevelId) =>
      chooseMoveAsync(state, id, { isCancelled: () => cancelled, game })
    const thinkServer = async () => {
      if (!isServerCpuLevelId(levelId)) return null
      const reply = await getServerCpuMove({ level: levelId, moves: game.moves.map(toUsiMove) })
      if (reply.move === 'resign') return 'resign' as const
      const move = fromUsiMove(state, reply.move)
      if (!move) throw new Error(`サーバーの手が指せない: ${reply.move}`)
      return move
    }
    const think = async () => {
      setServerError(null)
      try {
        const [move] = await Promise.all([
          askServer
            ? thinkServer()
            : thinkLocal(localFallback ?? (isServerCpuLevelId(levelId) ? 'honki' : levelId)),
          delay(CPU_MIN_DELAY_MS),
        ])
        if (cancelled || !move) return
        if (move === 'resign') {
          setGame((g) => (g === game ? resignGame(g, cpuSide) : g))
          return
        }
        // 考えている間に待った・投了などで局面が変わっていたら指さない
        setGame((g) => (g === game ? playMoveUnchecked(g, move) : g))
      } catch (error) {
        if (!cancelled) setServerError(serverCpuErrorMessage(error))
      }
    }
    think()
    return () => {
      cancelled = true
    }
  }, [game, cpuSide, levelId, askServer, localFallback, retryCount])

  const retryServer = useCallback(() => {
    setServerError(null)
    setRetryCount((n) => n + 1)
  }, [])

  const switchToLocal = useCallback(() => {
    if (!isServerCpuLevelId(levelId)) return
    setServerError(null)
    setLocalFallback(getServerCpuLevel(levelId).fallback)
  }, [levelId])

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
    undoCount > 0 && (!game.result || game.result.reason === 'checkmate') && !pendingPromotion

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
    setGame(createGame())
  }, [clearSelection])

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
    serverError,
    localFallback,
    retryServer,
    switchToLocal,
    handleCellPress,
    handleCapturedPress,
    handlePromotionSelect,
    undo,
    resign,
    restart,
  }
}
