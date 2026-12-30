/**
 * レッスンの終わりの「どうだったにゃ？」カード
 *
 * - 「よかった」「わかりにくかった」をワンタップで送る（押したらすぐ保存）
 * - 送ったあとは「ひとことも書く」から、同じご意見にひとことを書き足せる（任意）
 * - もう一方を押すと評価を付け直す
 * - 送らなくても、下のボタンでそのまま次へ進める（このカードは流れを止めない）
 */

import type { FeedbackRating } from '@komaneko/shared'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Text, TextButton } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius } from '@/constants/Theme'
import { ApiError } from '@/lib/api/client'
import { sendLessonFeedback, updateFeedback } from '@/lib/api/feedback'
import {
  LESSON_COMMENT_TEXT,
  LESSON_RATING_TEXT,
  feedbackErrorMessage,
  ratingThanks,
} from '@/lib/feedback/feedback'

import { FeedbackFormModal } from './FeedbackFormModal'

const { palette } = Colors

interface LessonFeedbackCardProps {
  lessonId: string
}

export function LessonFeedbackCard({ lessonId }: LessonFeedbackCardProps) {
  const [rating, setRating] = useState<FeedbackRating | null>(null)
  const [feedbackId, setFeedbackId] = useState<string | null>(null)
  const [comment, setComment] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [formVisible, setFormVisible] = useState(false)

  const handleRate = async (next: FeedbackRating) => {
    if (sending || next === rating) return
    const previous = rating
    setRating(next)
    setSending(true)
    setError(null)
    try {
      if (feedbackId) {
        await updateFeedback(feedbackId, { rating: next })
      } else {
        const receipt = await sendLessonFeedback({ lessonId, rating: next })
        setFeedbackId(receipt.id)
      }
    } catch (e) {
      setRating(previous)
      setError(
        e instanceof ApiError && e.code !== 'UNKNOWN_ERROR'
          ? feedbackErrorMessage(e.code)
          : LESSON_RATING_TEXT.failed,
      )
    } finally {
      setSending(false)
    }
  }

  const handleSubmitComment = async (message: string) => {
    if (!feedbackId) return
    await updateFeedback(feedbackId, { message })
    setComment(message)
  }

  const sent = feedbackId !== null && rating !== null

  return (
    <View style={styles.card}>
      <Text style={styles.question} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {sent ? ratingThanks(rating, comment.length > 0) : LESSON_RATING_TEXT.question}
      </Text>
      <View style={styles.options}>
        <RatingButton
          label={LESSON_RATING_TEXT.good}
          selected={rating === 'good'}
          disabled={sending}
          onPress={() => handleRate('good')}
        />
        <RatingButton
          label={LESSON_RATING_TEXT.confusing}
          selected={rating === 'confusing'}
          disabled={sending}
          onPress={() => handleRate('confusing')}
        />
      </View>
      {error && (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
      {sent && (
        <TextButton
          label={comment ? LESSON_RATING_TEXT.editComment : LESSON_RATING_TEXT.addComment}
          onPress={() => setFormVisible(true)}
          style={styles.commentButton}
        />
      )}

      <FeedbackFormModal
        visible={formVisible}
        onClose={() => setFormVisible(false)}
        text={LESSON_COMMENT_TEXT}
        required
        initialMessage={comment}
        onSubmit={handleSubmitComment}
      />
    </View>
  )
}

function RatingButton({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string
  selected: boolean
  disabled: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        styles.option,
        selected ? styles.optionSelected : styles.optionIdle,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.optionLabel, { color: selected ? palette.white : palette.inkSub }]}>
        {label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: palette.white,
    borderWidth: borderWidth.card,
    borderColor: palette.line,
    borderRadius: radius.tile,
    paddingTop: 12,
    paddingBottom: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 8,
  },
  question: {
    fontSize: 14,
    fontWeight: '900',
    color: palette.ink,
    textAlign: 'center',
  },
  options: {
    flexDirection: 'row',
    gap: 10,
    alignSelf: 'stretch',
  },
  option: {
    flex: 1,
    height: 40,
    borderRadius: radius.pill,
    borderWidth: borderWidth.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionIdle: {
    backgroundColor: palette.white,
    borderColor: palette.line,
  },
  optionSelected: {
    backgroundColor: palette.ink,
    borderColor: palette.ink,
  },
  optionLabel: {
    fontSize: 14,
    fontWeight: '900',
  },
  pressed: {
    opacity: 0.8,
  },
  error: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.red,
    textAlign: 'center',
  },
  commentButton: {
    marginTop: -2,
  },
})
