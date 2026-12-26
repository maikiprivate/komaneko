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
}

export function ExplanationOverlay({
  visible,
  explanation,
  onNext,
  isLastProblem,
}: ExplanationOverlayProps) {
  const insets = useSafeAreaInsets()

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
          <Text style={styles.headerText} accessibilityRole="header">
            正解！
          </Text>
          <Image source={characterImage} style={styles.characterImage} resizeMode="contain" />
        </View>

        {/* ワンポイント */}
        {explanation ? (
          <View style={styles.onePoint}>
            <Text style={styles.cardTitle}>駒猫のワンポイント</Text>
            <Text style={styles.explanationText}>{explanation}</Text>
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
  headerText: {
    flex: 1,
    fontSize: 26,
    fontWeight: '900',
    color: palette.greenInk,
  },
  characterImage: {
    width: 92,
    height: 108,
    marginTop: -40,
  },
  onePoint: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    gap: 4,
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
