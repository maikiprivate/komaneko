/**
 * 駒猫と対局: 対局画面
 *
 * 上から: 駒猫の吹き出し / 手番・手数・最後の手 / 駒猫の持ち駒・盤・あなたの持ち駒 /
 * 「待った」「投了」（終局後は演出のあと、結果と「もう一回」「強さを変える」）
 */

import { Stack, router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { KomanekoComment } from '@/components/KomanekoComment'
import { RetryIcon } from '@/components/icons/AppIcons'
import { PieceStand } from '@/components/shogi/PieceStand'
import { PromotionDialog } from '@/components/shogi/PromotionDialog'
import { ShogiBoard } from '@/components/shogi/ShogiBoard'
import { Card, PrimaryButton, SecondaryButton, Text, TextButton } from '@/components/ui'
import { GameResultOverlay } from '@/components/vs-cpu/GameResultOverlay'
import Colors from '@/constants/Colors'
import { radius, spacing, typography } from '@/constants/Theme'
import { useBoardLayout } from '@/hooks/useBoardLayout'
import { useCpuGame } from '@/hooks/useCpuGame'
import { getCpuLevel } from '@/lib/cpu/levels'
import { getDisplayCpuLevel } from '@/lib/cpu/serverLevels'
import {
  type AdvantageBand,
  type GameScene,
  gameMoment,
  pickGameLine,
  toneForLevel,
} from '@/lib/dialogue/gameLines'
import { reasonLabel, resultPresentation } from '@/lib/gameResult/presentation'
import { formatMove } from '@/lib/shogi/notation'
import { getPieceStandOrder } from '@/lib/shogi/perspective'
import type { Player } from '@/lib/shogi/types'

const { palette } = Colors

/** 終局から演出が出るまでの間（詰みは最後の一手を盤で見せてから） */
const RESULT_OVERLAY_DELAY = { checkmate: 700, other: 250 }

/** CPU がこれより長く考えているときは「長考中」のセリフにする（強い段だけで起きる） */
const LONG_THINK_MS = 1200

export default function VsCpuPlayScreen() {
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ level?: string; side?: string }>()
  const level = getDisplayCpuLevel(params.level)
  const playerSide: Player = params.side === 'gote' ? 'gote' : 'sente'

  const g = useCpuGame(level.id, playerSide)
  const { game, boardState } = g
  // 終局の結果カードでフッターが高くなっても、盤の大きさは変えない
  const boardLayout = useBoardLayout({ freeze: !!game.result })

  // 駒猫のセリフ（場面の決め方と選び方は lib/dialogue/gameLines.ts）
  const tone = toneForLevel(level.id)
  // 場面ごとに前に出したセリフ（同じものを続けて出さない）
  const lastLineRef = useRef<Partial<Record<GameScene, string>>>({})
  const say = useCallback(
    (scene: GameScene, piece?: string) => {
      const line = pickGameLine(scene, { tone, piece, avoid: [lastLineRef.current[scene]] })
      lastLineRef.current[scene] = line.id
      return line.message
    },
    [tone],
  )
  const [message, setMessage] = useState(() => say('start'))
  const movesCountRef = useRef(0)
  // 言い終えた優勢・劣勢の段階
  const bandRef = useRef<AdvantageBand>(0)
  // 「もう一回」で始め直したか（待ったで0手にもどったときと分ける）
  const restartingRef = useRef(false)
  const isFirstRenderRef = useRef(true)
  useEffect(() => {
    const count = game.moves.length
    const undone = count < movesCountRef.current
    movesCountRef.current = count
    if (isFirstRenderRef.current) {
      // 最初のセリフは useState で決めてある（すぐ別のセリフに変わらないように）
      isFirstRenderRef.current = false
      if (count === 0 && !game.result) return
    }
    if (restartingRef.current) {
      restartingRef.current = false
      bandRef.current = 0
      setMessage(say('start'))
      return
    }
    if (undone || (count === 0 && !game.result)) {
      bandRef.current = 0
      setMessage(say(undone ? 'undo' : 'start'))
      return
    }
    const moment = gameMoment(game, playerSide, bandRef.current)
    bandRef.current = moment.announcedBand
    setMessage(say(moment.scene, moment.piece))
  }, [game, playerSide, say])

  // サーバーに聞けなかったときは、駒猫が理由を言う
  useEffect(() => {
    if (g.serverError) setMessage(g.serverError)
  }, [g.serverError])

  // 長考: CPU がしばらく考えているときのひとこと
  useEffect(() => {
    if (!g.isCpuThinking) return
    const timer = setTimeout(() => setMessage(say('long_thinking')), LONG_THINK_MS)
    return () => clearTimeout(timer)
  }, [g.isCpuThinking, say])

  // 終局の演出。終局したら少し待って出す。「盤面を見る」で閉じ、待ったや「もう一回」で消える
  const [showResult, setShowResult] = useState(false)
  useEffect(() => {
    if (!game.result) {
      setShowResult(false)
      return
    }
    const delay =
      game.result.reason === 'checkmate'
        ? RESULT_OVERLAY_DELAY.checkmate
        : RESULT_OVERLAY_DELAY.other
    const timer = setTimeout(() => setShowResult(true), delay)
    return () => clearTimeout(timer)
  }, [game.result])

  const handleRestart = () => {
    restartingRef.current = true
    g.restart()
  }

  // 強さを選ぶ画面へもどる（選んでいた強さ・手番はその画面に残っている）
  const handleChangeLevel = () => {
    if (router.canGoBack()) router.back()
    else router.replace({ pathname: '/vs-cpu', params: { level: level.id, side: playerSide } })
  }

  const handleResign = () => {
    Alert.alert('投了しますか？', 'この対局は駒猫の勝ちになるにゃ', [
      { text: 'つづける', style: 'cancel' },
      { text: '投了する', style: 'destructive', onPress: g.resign },
    ])
  }

  // 盤の大きさ（画面幅から余白を引いて9マス）
  const { cellSize, boardWidth } = boardLayout

  const { top: topStand, bottom: bottomStand } = getPieceStandOrder(
    boardState.capturedPieces.sente,
    boardState.capturedPieces.gote,
    playerSide,
  )

  const lastMove = game.moves[game.moves.length - 1]
  const lastMoveText = lastMove
    ? formatMove(lastMove, game.states[game.moves.length - 1].turn)
    : '対局開始'
  const moveNumber = game.moves.length + 1

  return (
    <>
      <Stack.Screen
        options={{
          title: g.localFallback
            ? `駒猫と対局 ・ ${getCpuLevel(g.localFallback).label}（代わり）`
            : `駒猫と対局 ・ ${level.label}`,
        }}
      />
      <View style={styles.screen}>
        <View style={styles.commentArea}>
          <KomanekoComment message={message} />
        </View>

        <View style={styles.statusRow}>
          <TurnBadge
            isPlayerTurn={g.isPlayerTurn}
            isCpuThinking={g.isCpuThinking}
            isOver={!!game.result}
            isInCheck={g.isInCheck}
            isStopped={!!g.serverError}
          />
          <Text style={styles.statusText} numberOfLines={1}>
            {game.result ? `${game.moves.length}手で終局` : `${moveNumber}手目`} ・ {lastMoveText}
          </Text>
        </View>

        <View style={styles.boardArea} onLayout={boardLayout.onAreaLayout}>
          <View style={[styles.board, !boardLayout.isReady && styles.hidden]}>
            <PieceStand pieces={topStand.pieces} isOpponent label="駒猫" width={boardWidth} />
            <ShogiBoard
              board={boardState.board}
              perspective={playerSide}
              cellSize={cellSize}
              onCellPress={g.handleCellPress}
              selectedPosition={g.selectedPosition}
              possibleMoves={g.possibleMoves}
              lastMove={g.lastMove}
            />
            <PieceStand
              pieces={bottomStand.pieces}
              label="あなた"
              width={boardWidth}
              onPiecePress={g.handleCapturedPress}
              selectedPiece={g.selectedCaptured}
            />
          </View>
        </View>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
          {game.result ? (
            <Card raised contentStyle={styles.resultCard}>
              <View style={styles.resultHeader}>
                <View style={styles.resultHeading}>
                  <Text style={styles.resultTitle}>
                    {resultPresentation(game.result, playerSide).title}
                  </Text>
                  <Text style={styles.resultReason}>
                    {reasonLabel(game.result.reason)} ・ {game.moves.length}手
                  </Text>
                </View>
                {g.canUndo && <TextButton label="1手もどす" onPress={g.undo} />}
              </View>
              <View style={styles.resultButtons}>
                <SecondaryButton
                  label="強さを変える"
                  onPress={handleChangeLevel}
                  style={styles.resultButton}
                />
                <PrimaryButton
                  label="もう一回"
                  size="small"
                  onPress={handleRestart}
                  style={styles.resultButton}
                />
              </View>
            </Card>
          ) : g.serverError ? (
            <Card raised contentStyle={styles.resultCard}>
              <Text style={styles.resultReason}>
                サーバーの駒猫に聞けなかったにゃ。もう一度聞くか、アプリの駒猫（
                {getCpuLevel('honki').label}）に代わって続けられるにゃ
              </Text>
              <View style={styles.resultButtons}>
                <SecondaryButton
                  label={`${getCpuLevel('honki').label}で続ける`}
                  onPress={g.switchToLocal}
                  style={styles.resultButton}
                />
                <PrimaryButton
                  label="もう一度"
                  size="small"
                  onPress={g.retryServer}
                  style={styles.resultButton}
                />
              </View>
            </Card>
          ) : (
            <View style={styles.actions}>
              <SecondaryButton
                label="待った"
                icon={<RetryIcon />}
                onPress={g.undo}
                disabled={!g.canUndo}
                style={styles.actionButton}
              />
              <SecondaryButton label="投了" onPress={handleResign} style={styles.actionButton} />
            </View>
          )}
        </View>

        <PromotionDialog visible={!!g.pendingPromotion} onSelect={g.handlePromotionSelect} />

        {game.result && showResult && (
          <GameResultOverlay
            {...resultPresentation(game.result, playerSide)}
            message={message}
            detail={`${reasonLabel(game.result.reason)} ・ ${game.moves.length}手 ・ ${level.label}`}
            onRetry={handleRestart}
            onChangeLevel={handleChangeLevel}
            onDismiss={() => setShowResult(false)}
          />
        )}
      </View>
    </>
  )
}

function TurnBadge({
  isPlayerTurn,
  isCpuThinking,
  isOver,
  isInCheck,
  isStopped,
}: {
  isPlayerTurn: boolean
  isCpuThinking: boolean
  isOver: boolean
  isInCheck: boolean
  /** サーバーに聞けずに止まっている */
  isStopped: boolean
}) {
  if (isOver) {
    return (
      <View style={[styles.badge, styles.badgeOver]}>
        <Text style={[styles.badgeText, { color: palette.white }]}>終局</Text>
      </View>
    )
  }
  if (isStopped) {
    return (
      <View style={[styles.badge, styles.badgeCpu]}>
        <Text style={[styles.badgeText, { color: palette.inkSub }]}>つながりません</Text>
      </View>
    )
  }
  if (isInCheck) {
    return (
      <View style={[styles.badge, styles.badgeCheck]}>
        <Text style={[styles.badgeText, { color: palette.white }]}>
          {isPlayerTurn ? '王手されています' : '王手！'}
        </Text>
      </View>
    )
  }
  return (
    <View style={[styles.badge, isPlayerTurn ? styles.badgePlayer : styles.badgeCpu]}>
      <Text style={[styles.badgeText, { color: isPlayerTurn ? palette.white : palette.inkSub }]}>
        {isCpuThinking ? '駒猫が考え中…' : 'あなたの番'}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: palette.cream,
  },
  commentArea: {
    paddingTop: 8,
    paddingBottom: 4,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.screen,
    paddingBottom: 8,
  },
  statusText: {
    ...typography.label,
    fontSize: 13,
    color: palette.inkSub,
    flexShrink: 1,
  },
  badge: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePlayer: {
    backgroundColor: palette.orange,
  },
  badgeCpu: {
    backgroundColor: palette.track,
  },
  badgeCheck: {
    backgroundColor: palette.red,
  },
  badgeOver: {
    backgroundColor: palette.ink,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '900',
  },
  board: {
    alignItems: 'center',
    gap: 4,
  },
  boardArea: {
    flex: 1,
  },
  hidden: {
    opacity: 0,
  },
  footer: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.sm,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  actionButton: {
    flex: 1,
  },
  resultCard: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 10,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resultHeading: {
    flex: 1,
  },
  resultTitle: {
    ...typography.title,
    fontSize: 22,
    color: palette.ink,
  },
  resultReason: {
    ...typography.body,
    fontSize: 13,
    lineHeight: 18,
    color: palette.inkSub,
  },
  resultButtons: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
  },
  resultButton: {
    flex: 1,
  },
})
