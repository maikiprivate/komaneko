/**
 * レッスンの「対局」ステップ（駒猫とのミニ対局）
 *
 * - 対局の前: 駒猫の一言、目的、はじめの局面の図、決まり。「対局をはじめる」
 * - 対局中: 目的と残りの手数、駒猫の一言、盤、「待った」「ヒント」（1回失敗してから）「やり直す」
 * - 達成: 「目的たっせい！」、何手で果たしたか、ふりかえり。「つづける」
 * - 失敗: 「あと一歩にゃ」、理由、ヒント。「もう一度対局する」、2回失敗で「お手本を見る」、3回で「とばす」
 * - お手本: 盤でお手本を進めて見せる（合格にはならない）
 *
 * 動きは hooks/useMatchGame.ts。詳細: docs/designs/lesson-match.md
 */

import type { MatchStepContent } from '@komaneko/shared'
import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'

import { KomanekoComment } from '@/components/KomanekoComment'
import { RetryIcon } from '@/components/icons/AppIcons'
import { BoardDiagram } from '@/components/shogi/BoardDiagram'
import { PieceStand } from '@/components/shogi/PieceStand'
import { PromotionDialog } from '@/components/shogi/PromotionDialog'
import { ShogiBoard } from '@/components/shogi/ShogiBoard'
import { Card, PrimaryButton, SecondaryButton, Text, TextButton } from '@/components/ui'
import Colors from '@/constants/Colors'
import { radius, spacing, typography } from '@/constants/Theme'
import { useBoardLayout } from '@/hooks/useBoardLayout'
import { type MatchFinish, useMatchGame } from '@/hooks/useMatchGame'
import {
  matchClearText,
  matchFailText,
  matchGoalText,
  matchNextHelp,
  matchProgressText,
  matchRules,
} from '@/lib/lesson/match/text'
import { moveToUsi } from '@/lib/lesson/match/usi'
import { getPieceStandOrder } from '@/lib/shogi/perspective'

const { palette } = Colors

interface MatchStepProps {
  sfen: string
  content: MatchStepContent
  /** 見出しの上の小さな文字（「駒猫と対局してみよう · 6 / 6」） */
  label: string
  onFinish: (result: MatchFinish) => void
}

export function MatchStep({ sfen, content, label, onFinish }: MatchStepProps) {
  const m = useMatchGame({ sfen, content, onFinish })
  if (m.phase === 'intro') return <MatchIntro m={m} sfen={sfen} label={label} />
  return <MatchBoard m={m} />
}

type Match = ReturnType<typeof useMatchGame>

function MatchIntro({ m, sfen, label }: { m: Match; sfen: string; label: string }) {
  const { width, height } = useWindowDimensions()
  const content = m.content
  const rules = matchRules(sfen, content)
  // 盤の図は段・筋の数字を含めて収まる幅にする（カードの内側いっぱいまで）
  const diagramWidth = Math.min(260, width - 96)
  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={styles.introScroll}>
        <KomanekoComment variant="peek" message={content.intro} />
        <Card raised contentStyle={styles.introCard}>
          <Text style={styles.eyebrow}>{label}</Text>
          <Text style={styles.introTitle}>{content.title}</Text>
          <View
            style={styles.goalBox}
            accessible
            accessibilityLabel={`目的 ${matchGoalText(content)}`}
          >
            <Text style={styles.goalTag}>目的</Text>
            <Text style={styles.goalText}>{matchGoalText(content)}</Text>
          </View>
          <View style={styles.introRow}>
            <View style={styles.introDiagram}>
              <BoardDiagram
                diagram={{ sfen }}
                maxWidth={diagramWidth}
                maxHeight={height * 0.22}
                maxCell={22}
              />
            </View>
            <View style={styles.rules}>
              {rules.map((rule) => (
                <View key={rule} style={styles.ruleRow}>
                  <View style={styles.ruleDot} />
                  <Text style={styles.ruleText}>{rule}</Text>
                </View>
              ))}
            </View>
          </View>
        </Card>
      </ScrollView>
      <View style={styles.introFooter}>
        <PrimaryButton label="対局をはじめる" onPress={m.start} testID="match-start" />
      </View>
    </View>
  )
}

function MatchBoard({ m }: { m: Match }) {
  const content = m.content
  const side = content.playerSide
  const cpu = m.cpu
  const done = m.phase === 'result'
  // 盤と駒台のあいだの gap（4 × 2）も数える
  const boardLayout = useBoardLayout({ freeze: done || m.phase === 'solution', reservedHeight: 8 })
  // 小さい画面（SE など）は駒猫の吹き出しを2行にして、盤を小さくしすぎない
  const { height: windowHeight } = useWindowDimensions()
  const commentVariant = windowHeight < 760 ? 'sitting' : 'peek'
  const { cellSize, boardWidth } = boardLayout
  const { top, bottom } = getPieceStandOrder(
    m.board.state.capturedPieces.sente,
    m.board.state.capturedPieces.gote,
    side,
  )
  const progress = matchProgressText(content, m.status)

  // 駒猫の一言（対局中）
  const [thinkingLong, setThinkingLong] = useState(false)
  useEffect(() => {
    if (!cpu.isCpuThinking) {
      setThinkingLong(false)
      return
    }
    const t = setTimeout(() => setThinkingLong(true), 400)
    return () => clearTimeout(t)
  }, [cpu.isCpuThinking])
  const message =
    m.phase === 'solution'
      ? m.solution.done
        ? 'これがお手本にゃ。もう一度やってみるにゃ'
        : 'お手本を見せるにゃ。よく見るにゃ'
      : m.hint.visible
        ? m.hint.text
        : m.status.outcome === 'cleared'
          ? 'にゃにゃっ、やられたにゃ！'
          : m.status.outcome === 'failed'
            ? 'にゃふふ、駒猫の勝ちにゃ'
            : cpu.isInCheck && cpu.isPlayerTurn
              ? '王手にゃ！よけるにゃ'
              : thinkingLong
                ? '駒猫が考え中…'
                : cpu.game.moves.length === 0
                  ? content.intro
                  : 'さあ、あなたの番にゃ'

  return (
    <View style={styles.flex}>
      <View style={styles.statusRow}>
        <View style={[styles.pill, styles.goalPill]}>
          <Text style={styles.pillLabel}>目的</Text>
          <Text style={styles.pillValue} numberOfLines={2}>
            {matchGoalText(content)}
          </Text>
          {progress && <Text style={styles.pillSub}>{progress}</Text>}
        </View>
        <View style={[styles.pill, styles.leftPill]}>
          <Text style={styles.pillLabel}>{m.phase === 'solution' ? 'お手本' : '残り'}</Text>
          <Text style={[styles.pillValue, styles.leftValue]} testID="match-moves-left">
            {m.phase === 'solution'
              ? `${m.solution.index} / ${m.solution.total}`
              : `${m.status.movesLeft}手`}
          </Text>
        </View>
      </View>
      <View style={styles.commentArea}>
        <KomanekoComment
          variant={commentVariant}
          message={message}
          label={m.hint.visible ? 'ヒント' : undefined}
        />
      </View>

      <View style={styles.flex} onLayout={boardLayout.onAreaLayout}>
        <View style={[styles.board, !boardLayout.isReady && styles.hidden]}>
          <PieceStand pieces={top.pieces} isOpponent label="駒猫" width={boardWidth} />
          <ShogiBoard
            board={m.board.state.board}
            perspective={side}
            cellSize={cellSize}
            onCellPress={m.phase === 'playing' ? cpu.handleCellPress : undefined}
            selectedPosition={m.phase === 'playing' ? cpu.selectedPosition : null}
            possibleMoves={m.phase === 'playing' ? cpu.possibleMoves : []}
            lastMove={m.board.lastMove}
            hintHighlight={
              m.hint.visible && m.hint.squares.length > 0 && m.phase === 'playing'
                ? { to: m.hint.squares[0], area: m.hint.squares }
                : null
            }
          />
          <PieceStand
            pieces={bottom.pieces}
            label={side === 'sente' ? 'あなた（先手）' : 'あなた（後手）'}
            width={boardWidth}
            onPiecePress={m.phase === 'playing' ? cpu.handleCapturedPress : undefined}
            selectedPiece={m.phase === 'playing' ? cpu.selectedCaptured : null}
          />
        </View>
      </View>

      {/* 開発中だけ: 指した手（USI）。自動で画面を動かして確かめるときに読む */}
      {__DEV__ && (
        <Text testID="match-moves" style={styles.devMoves}>
          {cpu.game.moves.length > 0 ? cpu.game.moves.map(moveToUsi).join(' ') : '-'}
        </Text>
      )}
      <View style={styles.footer}>
        {m.phase === 'solution' ? (
          <PrimaryButton
            label={m.solution.done ? '結果にもどる' : 'とちゅうでもどる'}
            onPress={m.solution.close}
          />
        ) : (
          <View style={styles.actions}>
            <SecondaryButton
              label="待った"
              icon={<RetryIcon />}
              onPress={cpu.undo}
              disabled={!cpu.canUndo}
              style={styles.action}
            />
            <SecondaryButton
              label="ヒント"
              onPress={m.hint.show}
              disabled={!m.hint.canShow || m.hint.visible}
              style={styles.action}
            />
            <SecondaryButton label="やり直す" onPress={m.start} style={styles.action} />
          </View>
        )}
      </View>

      <PromotionDialog visible={!!cpu.pendingPromotion} onSelect={cpu.handlePromotionSelect} />
      {done && <MatchResult m={m} />}
    </View>
  )
}

function MatchResult({ m }: { m: Match }) {
  const cleared = m.status.outcome === 'cleared'
  const help = matchNextHelp(m.fails)
  return (
    <View style={styles.scrim} testID={cleared ? 'match-cleared' : 'match-failed'}>
      <Card raised contentStyle={styles.resultCard} style={styles.resultWrap}>
        <Text style={[styles.resultTitle, !cleared && styles.resultTitleFail]}>
          {cleared ? '目的たっせい！' : 'あと一歩にゃ'}
        </Text>
        <Text style={styles.resultSub}>
          {cleared
            ? matchClearText(m.status, m.fails + 1)
            : matchFailText(m.status.reason, m.content.maxMoves)}
        </Text>
        {cleared && m.content.review ? (
          <View style={styles.resultBox}>
            <Text style={styles.resultBoxLabel}>ふりかえり</Text>
            <Text style={styles.resultBoxText}>{m.content.review}</Text>
          </View>
        ) : null}
        {!cleared && (
          <View style={styles.resultBox}>
            <Text style={styles.resultBoxLabel}>ヒント</Text>
            <Text style={styles.resultBoxText}>{m.content.hint.text}</Text>
            {help && <Text style={styles.resultHelp}>{help}</Text>}
          </View>
        )}
        <View style={styles.resultButtons}>
          {cleared ? (
            <PrimaryButton label="つづける" onPress={m.proceed} testID="match-proceed" />
          ) : (
            <>
              <PrimaryButton
                label="もう一度対局する"
                onPress={() => {
                  m.start()
                  m.hint.show()
                }}
                testID="match-retry"
              />
              {m.solution.canWatch && (
                <SecondaryButton
                  label="お手本を見る（合格にはならない）"
                  onPress={m.solution.watch}
                />
              )}
              {m.canSkip && <TextButton label="とばして先へ進む" onPress={m.skip} />}
            </>
          )}
        </View>
      </Card>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { opacity: 0 },
  devMoves: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    width: 1,
    height: 1,
    fontSize: 1,
    color: 'transparent',
  },
  introScroll: {
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  introCard: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  eyebrow: {
    ...typography.label,
    color: palette.orangeInk,
  },
  introTitle: {
    ...typography.title,
    fontSize: 22,
    color: palette.ink,
  },
  goalBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: palette.orangeTint,
    borderRadius: radius.small,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  goalTag: {
    ...typography.label,
    color: palette.white,
    backgroundColor: palette.orange,
    borderRadius: radius.pill,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  goalText: {
    ...typography.heading,
    color: palette.orangeText,
    flexShrink: 1,
  },
  introRow: {
    gap: spacing.md,
  },
  introDiagram: {
    alignItems: 'center',
  },
  rules: {
    gap: 6,
  },
  ruleRow: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'flex-start',
  },
  ruleDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.green,
    marginTop: 7,
  },
  ruleText: {
    ...typography.body,
    fontSize: 13,
    lineHeight: 20,
    color: palette.ink,
    flexShrink: 1,
  },
  introFooter: {
    paddingHorizontal: spacing.screen,
    paddingVertical: spacing.md,
  },
  statusRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.sm,
  },
  pill: {
    backgroundColor: palette.white,
    borderColor: palette.line,
    borderWidth: 1.5,
    borderRadius: radius.small,
    paddingVertical: 6,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  goalPill: { flex: 1 },
  leftPill: { minWidth: 84, alignItems: 'center' },
  pillLabel: {
    ...typography.label,
    fontSize: 11,
    color: palette.inkMute,
  },
  pillValue: {
    ...typography.heading,
    fontSize: 14,
    lineHeight: 19,
    color: palette.ink,
  },
  pillSub: {
    ...typography.label,
    color: palette.orangeInk,
  },
  leftValue: {
    fontSize: 18,
    lineHeight: 24,
    color: palette.orangeInk,
  },
  commentArea: {
    paddingTop: 6,
    paddingBottom: 4,
  },
  board: {
    alignItems: 'center',
    gap: 4,
  },
  footer: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  action: { flex: 1 },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: palette.scrim,
    justifyContent: 'flex-end',
    padding: spacing.screen,
  },
  resultWrap: {
    marginBottom: spacing.md,
  },
  resultCard: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  resultTitle: {
    ...typography.display,
    fontSize: 28,
    textAlign: 'center',
    color: palette.orange,
  },
  resultTitleFail: {
    color: palette.orangeText,
  },
  resultSub: {
    ...typography.body,
    textAlign: 'center',
    color: palette.inkSub,
  },
  resultBox: {
    backgroundColor: palette.cream,
    borderRadius: radius.small,
    padding: spacing.md,
    gap: 4,
  },
  resultBoxLabel: {
    ...typography.label,
    color: palette.orangeInk,
  },
  resultBoxText: {
    ...typography.body,
    color: palette.ink,
  },
  resultHelp: {
    ...typography.label,
    color: palette.inkSub,
    marginTop: 4,
  },
  resultButtons: {
    gap: spacing.sm,
  },
})
