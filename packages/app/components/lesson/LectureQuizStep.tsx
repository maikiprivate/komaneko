/**
 * 座学: 選択クイズのステップ
 *
 * 問い、任意の盤の図、選択肢 2〜4。選ぶと正誤と解説のシートを出す。
 * - 正解: 選んだ答えを緑で示し、シートは緑の「正解！」
 * - 間違い: 選んだ答えは赤い枠、正解の答えを緑で示す。シートはオレンジの「おしい！」
 * 間違えてもハートは減らない。点数はサーバーに送らない（正誤は onAnswer で知らせる。飛び級の勧めの「連続正解」に使う）。
 *
 * 詳細: docs/designs/lesson-lecture-steps.md
 */

import type { QuizStepContent } from '@komaneko/shared'
import { type ComponentRef, useEffect, useRef, useState } from 'react'
import { Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'

import { CheckIcon, CloseIcon } from '@/components/icons/AppIcons'
import { BoardDiagram } from '@/components/shogi/BoardDiagram'
import { PrimaryButton, SpeechBubble, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { radius, spacing, typography } from '@/constants/Theme'

const { palette } = Colors
const characterImage = require('@/assets/images/character/peek.png')
const sittingImage = require('@/assets/images/character/sitting.png')

/** 盤の図に使える高さの割合（選択肢と解説のシートの場所を残す） */
const DIAGRAM_HEIGHT_RATIO = 0.34
/** 座学の盤の図の1マスの最大（説明と同じ） */
const DIAGRAM_MAX_CELL = 84

const CHOICE_MARKS = ['A', 'B', 'C', 'D']

interface LectureQuizStepProps {
  content: QuizStepContent
  /** 問いの上の小さな文字（「美濃囲いの形と特徴 · 4 / 6」） */
  label: string
  isLast: boolean
  onNext: () => void
  /** 答えたとき（1回だけ。正解なら true） */
  onAnswer?: (correct: boolean) => void
}

type ChoiceState = 'idle' | 'correct' | 'wrong' | 'dimmed'

export function LectureQuizStep({
  content,
  label,
  isLast,
  onNext,
  onAnswer,
}: LectureQuizStepProps) {
  const { width, height } = useWindowDimensions()
  const [picked, setPicked] = useState<number | null>(null)
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)

  const answered = picked !== null
  const isRight = picked === content.answerIndex
  const answerText = content.choices[content.answerIndex] ?? ''

  // 答えたら下までスクロールする（解説のシートで選択肢、特に正解の緑が隠れないように）
  useEffect(() => {
    if (!answered) return
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50)
    return () => clearTimeout(timer)
  }, [answered])

  const stateOf = (index: number): ChoiceState => {
    if (!answered) return 'idle'
    if (index === content.answerIndex) return 'correct'
    if (index === picked) return 'wrong'
    return 'dimmed'
  }

  return (
    <View style={styles.container}>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.scroll}>
        <View style={styles.heading}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.title} accessibilityRole="header">
            {content.question}
          </Text>
        </View>

        {content.diagram ? (
          <View style={styles.diagram}>
            <BoardDiagram
              diagram={content.diagram}
              maxWidth={width - spacing.lg * 2}
              maxHeight={height * DIAGRAM_HEIGHT_RATIO}
              maxCell={DIAGRAM_MAX_CELL}
            />
          </View>
        ) : null}

        {/* 図がないときは、選択肢のまとまりを画面の中ほどに置く（下が大きく空かないように） */}
        <View style={content.diagram ? null : styles.centered}>
          <View style={styles.choices}>
            {content.choices.map((choice, index) => (
              <ChoiceButton
                // biome-ignore lint/suspicious/noArrayIndexKey: 選択肢の番号そのものがキー
                key={index}
                mark={CHOICE_MARKS[index] ?? String(index + 1)}
                text={choice}
                state={stateOf(index)}
                disabled={answered}
                onPress={() => {
                  if (answered) return
                  setPicked(index)
                  onAnswer?.(index === content.answerIndex)
                }}
              />
            ))}
          </View>

          {!answered && (
            <View style={styles.hintRow}>
              <Image source={sittingImage} style={styles.hintCharacter} resizeMode="contain" />
              <SpeechBubble style={styles.hintBubble} textStyle={styles.hintText}>
                答えを選ぶと、駒猫が解説するにゃ。間違えてもハートは減らないにゃ。
              </SpeechBubble>
            </View>
          )}
        </View>
      </ScrollView>

      {answered && (
        <View style={[styles.sheet, isRight ? styles.sheetRight : styles.sheetWrong]}>
          <View style={styles.sheetHeader}>
            <View style={[styles.sheetIcon, isRight ? styles.iconRight : styles.iconWrong]}>
              {isRight ? (
                <CheckIcon size={22} strokeWidth={3.2} />
              ) : (
                <CloseIcon size={20} strokeWidth={3.2} color={palette.white} />
              )}
            </View>
            <Text
              style={[styles.verdict, isRight ? styles.verdictRight : styles.verdictWrong]}
              accessibilityLiveRegion="polite"
              accessibilityRole="header"
            >
              {isRight ? '正解！' : `おしい！正解は「${answerText}」`}
            </Text>
            <Image source={characterImage} style={styles.character} resizeMode="contain" />
          </View>
          {content.explanation ? (
            <Text style={styles.explanation}>{content.explanation}</Text>
          ) : null}
          <PrimaryButton label={isLast ? '完了' : '次へ'} onPress={onNext} />
        </View>
      )}
    </View>
  )
}

interface ChoiceButtonProps {
  mark: string
  text: string
  state: ChoiceState
  disabled: boolean
  onPress: () => void
}

function ChoiceButton({ mark, text, state, disabled, onPress }: ChoiceButtonProps) {
  const resultLabel = state === 'correct' ? '（正解）' : state === 'wrong' ? '（選んだ答え）' : ''
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${mark}、${text}${resultLabel}`}
      accessibilityState={{ disabled, selected: state === 'wrong' || state === 'correct' }}
      style={({ pressed }) => [styles.choiceOuter, pressed && styles.choicePressed]}
    >
      <View
        style={[
          styles.choice,
          state === 'correct' && styles.choiceCorrect,
          state === 'wrong' && styles.choiceWrong,
        ]}
      >
        <View style={[styles.mark, state === 'correct' && styles.markCorrect]}>
          {state === 'correct' ? (
            <CheckIcon size={16} strokeWidth={3.4} />
          ) : (
            <Text style={styles.markText}>{mark}</Text>
          )}
        </View>
        <Text
          style={[
            styles.choiceText,
            state === 'correct' && styles.choiceTextCorrect,
            state === 'dimmed' && styles.choiceTextDimmed,
          ]}
        >
          {text}
        </Text>
      </View>
    </Pressable>
  )
}

const CHOICE_STEP = 3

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
  choices: {
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    gap: spacing.sm + 2,
  },
  choiceOuter: {
    borderRadius: radius.tile,
    backgroundColor: palette.cardStep,
    paddingBottom: CHOICE_STEP,
  },
  choicePressed: {
    paddingBottom: 0,
    marginTop: CHOICE_STEP,
  },
  choice: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.tile,
    borderWidth: 2,
    borderColor: palette.line,
    backgroundColor: palette.white,
  },
  choiceCorrect: {
    borderColor: palette.green,
    backgroundColor: palette.greenSoft,
  },
  choiceWrong: {
    borderColor: palette.red,
  },
  mark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: palette.track,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markCorrect: {
    backgroundColor: palette.green,
  },
  markText: {
    fontSize: 13,
    fontWeight: '900',
    color: palette.inkSub,
  },
  choiceText: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    color: palette.ink,
  },
  choiceTextCorrect: {
    color: palette.greenInk,
  },
  choiceTextDimmed: {
    color: palette.inkMute,
  },
  centered: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  hintCharacter: {
    width: 64,
    height: 64,
  },
  hintBubble: {
    flex: 1,
  },
  hintText: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 22,
    color: palette.inkSub,
  },
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderTopWidth: 2,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  sheetRight: {
    backgroundColor: palette.greenTint,
    borderColor: palette.greenLine,
  },
  sheetWrong: {
    backgroundColor: palette.orangeTint,
    borderColor: palette.orangeMid,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
    paddingRight: 84,
  },
  sheetIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconRight: {
    backgroundColor: palette.green,
  },
  iconWrong: {
    backgroundColor: palette.orangeInk,
  },
  verdict: {
    flex: 1,
    fontSize: 20,
    fontWeight: '900',
    lineHeight: 26,
  },
  verdictRight: {
    color: palette.greenInk,
  },
  verdictWrong: {
    color: palette.orangeText,
  },
  character: {
    position: 'absolute',
    right: 0,
    bottom: -spacing.xs,
    width: 76,
    height: 90,
  },
  explanation: {
    ...typography.body,
    fontSize: 15,
    lineHeight: 24,
    color: palette.ink,
  },
})
