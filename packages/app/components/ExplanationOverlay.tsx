/**
 * 解説オーバーレイコンポーネント（ボトムシート形式）
 *
 * 問題正解後に画面下部からスライドアップして表示。
 * 盤は暗くしない（駒が動いた先が見えるように）。上の帯で「正解！」、下に駒猫のワンポイント。
 */

import { useEffect, useRef } from 'react'
import { Animated, Image, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { CheckIcon } from '@/components/icons/AppIcons'
import { PrimaryButton, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { radius, spacing } from '@/constants/Theme'
import { type OnePointDiagram, buildOnePointDiagram } from '@/lib/lesson/onePointDiagram'
import type { PieceType } from '@/lib/shogi/types'

const { palette } = Colors
const characterImage = require('@/assets/images/character/peek.png')

interface ExplanationOverlayProps {
  /** 表示するかどうか */
  visible: boolean
  /** 解説文 */
  explanation: string
  /** 次へ押下時のコールバック */
  onNext: () => void
  /** 最後の問題かどうか（ボタンラベル切り替え用） */
  isLastProblem: boolean
  /** 「2 / 4 クリア」の数字（何問目か・全部で何問か） */
  progress?: { current: number; total: number }
  /** 解いた手で動かした駒。1マスずつ動く駒なら 3x3 の図を出す */
  pieceType?: PieceType | null
}

export function ExplanationOverlay({
  visible,
  explanation,
  onNext,
  isLastProblem,
  progress,
  pieceType,
}: ExplanationOverlayProps) {
  const insets = useSafeAreaInsets()
  const diagram = pieceType ? buildOnePointDiagram(pieceType) : null

  const translateY = useRef(new Animated.Value(400)).current
  const backdropOpacity = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (visible) {
      // 表示アニメーション（下からスライドアップ）
      translateY.setValue(400)
      backdropOpacity.setValue(0)

      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          friction: 8,
          tension: 65,
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start()
    }
  }, [visible, translateY, backdropOpacity])

  if (!visible) {
    return null
  }

  return (
    <View style={styles.overlay}>
      {/* 盤は暗くせず、タップだけ止める */}
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]} />

      {/* ボトムシート */}
      <Animated.View
        style={[
          styles.bottomSheet,
          { paddingBottom: insets.bottom + 26, transform: [{ translateY }] },
        ]}
      >
        {/* 正解の帯 */}
        <View style={styles.header}>
          <View style={styles.checkIcon}>
            <CheckIcon size={24} strokeWidth={3.2} />
          </View>
          <View style={styles.headerTexts}>
            <Text style={styles.headerText} accessibilityRole="header">
              正解！
            </Text>
            {progress ? (
              <Text style={styles.headerSub}>
                {progress.current} / {progress.total} クリア
              </Text>
            ) : null}
          </View>
          <Image source={characterImage} style={styles.characterImage} resizeMode="contain" />
        </View>

        {/* ワンポイント */}
        {explanation ? (
          <View style={styles.onePoint}>
            {diagram ? <OnePointBoard diagram={diagram} /> : null}
            <View style={styles.onePointTexts}>
              <Text style={styles.cardTitle}>駒猫のワンポイント</Text>
              <Text style={styles.explanationText}>{explanation}</Text>
            </View>
          </View>
        ) : null}

        <PrimaryButton
          label={isLastProblem ? '完了' : 'つぎの問題へ'}
          onPress={onNext}
          style={styles.nextButton}
        />
      </Animated.View>
    </View>
  )
}

/** 3x3 の小さな図: 動けるマス・駒のマス・行けないマス（×） */
function OnePointBoard({ diagram }: { diagram: OnePointDiagram }) {
  const movable = diagram.cells.flat().filter((c) => c === 'movable').length
  return (
    <View
      style={styles.diagram}
      accessible
      accessibilityLabel={`${diagram.label}が動けるマスの図（まわり8マスのうち${movable}マス）`}
    >
      {diagram.cells.map((row, r) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 3x3 の位置そのものがキー
        <View key={r} style={styles.diagramRow}>
          {row.map((cell, c) => (
            <View
              // biome-ignore lint/suspicious/noArrayIndexKey: 3x3 の位置そのものがキー
              key={c}
              style={[
                styles.diagramCell,
                cell === 'piece' && styles.diagramPiece,
                cell === 'movable' && styles.diagramMovable,
                cell === 'blocked' && styles.diagramBlocked,
              ]}
            >
              {cell === 'piece' ? (
                <Text style={styles.diagramLabel}>{diagram.label}</Text>
              ) : cell === 'blocked' ? (
                <Text style={styles.diagramCross}>×</Text>
              ) : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

const DIAGRAM_CELL = 22
const DIAGRAM_GAP = 2

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    zIndex: 200,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: palette.transparent,
  },
  bottomSheet: {
    backgroundColor: palette.white,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    // 例外: 正解シートだけ上向きにぼかした影
    shadowColor: palette.shadow,
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 12,
  },
  header: {
    height: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    backgroundColor: palette.greenSoft,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  checkIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: palette.green,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTexts: {
    flex: 1,
  },
  headerText: {
    fontSize: 26,
    fontWeight: '900',
    lineHeight: 32,
    color: palette.greenInk,
  },
  headerSub: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.greenInk,
  },
  // 帯の右に、上へはみ出させてのせる
  characterImage: {
    position: 'absolute',
    right: 20,
    bottom: 0,
    width: 92,
    height: 108,
  },
  onePoint: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    gap: 14,
  },
  onePointTexts: {
    flex: 1,
    gap: 4,
  },
  diagram: {
    padding: DIAGRAM_GAP,
    gap: DIAGRAM_GAP,
    borderRadius: 10,
    backgroundColor: Colors.light.shogi.frame,
    marginTop: 2,
  },
  diagramRow: {
    flexDirection: 'row',
    gap: DIAGRAM_GAP,
  },
  diagramCell: {
    width: DIAGRAM_CELL,
    height: DIAGRAM_CELL,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  diagramPiece: {
    backgroundColor: palette.white,
  },
  diagramMovable: {
    backgroundColor: Colors.light.shogi.selected,
  },
  diagramBlocked: {
    backgroundColor: palette.board,
  },
  diagramLabel: {
    fontSize: 12,
    fontWeight: '900',
    color: palette.ink,
  },
  diagramCross: {
    fontSize: 11,
    fontWeight: '700',
    color: palette.inkSub,
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: palette.orangeInk,
  },
  explanationText: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 24,
    color: palette.ink,
  },
  nextButton: {
    marginTop: spacing.sm,
    marginHorizontal: spacing.screen,
  },
})
