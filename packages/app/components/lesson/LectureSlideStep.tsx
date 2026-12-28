/**
 * 座学: 説明のステップ
 *
 * 見出し、任意の盤の図、駒猫のせりふ（本文）。「次へ」で進む（最後のステップなら「完了」）。
 * 詳細: docs/designs/lesson-lecture-steps.md
 */

import { type SlideStepContent, resolveSlideLayout } from '@komaneko/shared'
import { Image, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'

import { BoardDiagram } from '@/components/shogi/BoardDiagram'
import { PrimaryButton, SpeechBubble, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { spacing, typography } from '@/constants/Theme'
import { CharacterLayout, ChartLayout, PointsLayout } from './SlideLayouts'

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
          // 図がないとき: 見せ方（駒猫が主役・ポイントカード・図解つき）で出し分ける
          <NoDiagram content={content} />
        )}
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton label={isLast ? '完了' : '次へ'} onPress={onNext} />
      </View>
    </View>
  )
}

/** 図がない説明。見せ方に合う中身がなければ「駒猫が主役」にする */
function NoDiagram({ content }: { content: SlideStepContent }) {
  const layout = resolveSlideLayout(content)
  if (layout === 'points' && content.points) {
    return <PointsLayout points={content.points} body={content.body} />
  }
  if (layout === 'chart' && content.chart) {
    return <ChartLayout chart={content.chart} body={content.body} />
  }
  return <CharacterLayout body={content.body} />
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
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
  },
})
