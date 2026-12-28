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
          <View style={styles.diagram}>
            <BoardDiagram
              diagram={content.diagram}
              maxWidth={width - spacing.xxl * 2}
              maxHeight={height * 0.42}
            />
          </View>
        ) : null}

        <View style={styles.spacer} />

        <View style={styles.speech}>
          <Image source={characterImage} style={styles.character} resizeMode="contain" />
          <SpeechBubble style={styles.bubble} textStyle={styles.body}>
            {content.body}
          </SpeechBubble>
        </View>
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
  spacer: {
    flexGrow: 1,
    minHeight: spacing.lg,
  },
  speech: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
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
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
  },
})
