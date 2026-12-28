/**
 * 座学: 説明のステップ
 *
 * 見出し、任意の盤の図、駒猫のせりふ（本文）。「次へ」で進む（最後のステップなら「完了」）。
 * 詳細: docs/designs/lesson-lecture-steps.md
 */

import type { SlideStepContent } from '@komaneko/shared'
import { Image, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'

import { BoardDiagram } from '@/components/shogi/BoardDiagram'
import { PrimaryButton, SpeechBubble, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { spacing, typography } from '@/constants/Theme'

const { palette } = Colors
const characterImage = require('@/assets/images/character/sitting.png')

interface LectureSlideStepProps {
  content: SlideStepContent
  /** 見出しの上の小さな文字（「美濃囲いの形と特徴 · 2 / 6」） */
  label: string
  isLast: boolean
  onNext: () => void
}

/** 盤の図に使える高さの割合（画面の高さに対して） */
const DIAGRAM_HEIGHT_RATIO = 0.46
/** 座学の盤の図の1マスの最大（3段などの狭い図でも大きく見せる） */
const DIAGRAM_MAX_CELL = 84
/** 図がないときの駒猫の大きさ */
const BIG_CHARACTER = 132

export function LectureSlideStep({ content, label, isLast, onNext }: LectureSlideStepProps) {
  const { width, height } = useWindowDimensions()

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.heading}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.title} accessibilityRole="header">
            {content.title}
          </Text>
        </View>

        {content.diagram ? (
          // 図があるとき: 盤のすぐ下に駒猫のせりふを続ける（段数が少なくても間が空かない）
          <>
            <View style={styles.diagram}>
              <BoardDiagram
                diagram={content.diagram}
                maxWidth={width - spacing.lg * 2}
                maxHeight={height * DIAGRAM_HEIGHT_RATIO}
                maxCell={DIAGRAM_MAX_CELL}
              />
            </View>
            <View style={styles.speech}>
              <Image source={characterImage} style={styles.character} resizeMode="contain" />
              <SpeechBubble style={styles.bubble} textStyle={styles.body}>
                {content.body}
              </SpeechBubble>
            </View>
          </>
        ) : (
          // 図がないとき: 吹き出しを画面の中ほどに置き、その下に駒猫を大きめに出す
          <View style={styles.centered}>
            <SpeechBubble style={styles.bigBubble} textStyle={styles.bigBody}>
              {content.body}
            </SpeechBubble>
            <Image source={characterImage} style={styles.bigCharacter} resizeMode="contain" />
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton label={isLast ? '完了' : '次へ'} onPress={onNext} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    paddingBottom: spacing.lg,
  },
  heading: {
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.xxl,
    gap: spacing.xs,
  },
  label: {
    ...typography.label,
    color: palette.orangeInk,
  },
  title: {
    ...typography.title,
    color: palette.ink,
  },
  diagram: {
    paddingTop: spacing.lg,
    alignItems: 'center',
  },
  speech: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  character: {
    width: 76,
    height: 76,
  },
  bubble: {
    flex: 1,
  },
  body: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 25,
    color: palette.ink,
  },
  centered: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xl,
  },
  bigBubble: {
    alignSelf: 'stretch',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  bigBody: {
    fontSize: 17,
    fontWeight: '500',
    lineHeight: 29,
    color: palette.ink,
  },
  bigCharacter: {
    width: BIG_CHARACTER,
    height: BIG_CHARACTER,
    marginTop: spacing.sm,
    marginLeft: spacing.xs,
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
  },
})
