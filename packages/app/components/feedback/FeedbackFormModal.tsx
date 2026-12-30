/**
 * ご意見のフォーム（下からのシート）
 *
 * 設定画面の「ご意見・ご要望を送る」と、レッスンの終わりの「ひとことも書く」で使う。
 * - 上に駒猫のセリフ、その下に自由に書ける欄と文字数
 * - 送ると、駒猫のお礼に切りかわる
 * - 送れなかったときは、書いた文はそのまま残して駒猫の言葉で知らせる
 */

import { useEffect, useState } from 'react'
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { KomanekoComment } from '@/components/KomanekoComment'
import { CloseIcon } from '@/components/icons/AppIcons'
import { IconButton, PrimaryButton, Text, TextInput } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius, spacing, typography } from '@/constants/Theme'
import { ApiError } from '@/lib/api/client'
import {
  canSubmitMessage,
  feedbackErrorMessage,
  formatCharCount,
  isOverLimit,
} from '@/lib/feedback/feedback'

const { palette } = Colors

const thanksImage = require('@/assets/images/character/sitting.png')

export interface FeedbackFormText {
  title: string
  lead: string
  placeholder: string
  thanksTitle: string
  thanksBody: string
}

interface FeedbackFormModalProps {
  visible: boolean
  onClose: () => void
  text: FeedbackFormText
  /** 空では送れないとき true */
  required: boolean
  /** 書き直すときの最初の文 */
  initialMessage?: string
  /** 送る（失敗したら投げる） */
  onSubmit: (message: string) => Promise<void>
}

export function FeedbackFormModal({
  visible,
  onClose,
  text,
  required,
  initialMessage = '',
  onSubmit,
}: FeedbackFormModalProps) {
  const insets = useSafeAreaInsets()
  const [message, setMessage] = useState(initialMessage)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 開くたびに最初の状態に戻す
  useEffect(() => {
    if (visible) {
      setMessage(initialMessage)
      setSending(false)
      setSent(false)
      setError(null)
    }
  }, [visible, initialMessage])

  const overLimit = isOverLimit(message)
  const canSubmit = canSubmitMessage(message, required) && !sending

  const handleSubmit = async () => {
    if (!canSubmit) return
    setSending(true)
    setError(null)
    try {
      await onSubmit(message.trim())
      setSent(true)
    } catch (e) {
      setError(feedbackErrorMessage(e instanceof ApiError ? e.code : undefined))
    } finally {
      setSending(false)
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <IconButton accessibilityLabel="閉じる" onPress={onClose}>
            <CloseIcon />
          </IconButton>
          <Text style={styles.headerTitle} accessibilityRole="header">
            {text.title}
          </Text>
          <View style={styles.headerRight} />
        </View>

        {sent ? (
          <View style={[styles.thanks, { paddingBottom: insets.bottom + 24 }]}>
            <View style={styles.thanksBody}>
              <View style={styles.thanksFrame}>
                <Image source={thanksImage} style={styles.thanksImage} resizeMode="contain" />
              </View>
              <Text style={styles.thanksTitle} accessibilityRole="header">
                {text.thanksTitle}
              </Text>
              <Text style={styles.thanksText}>{text.thanksBody}</Text>
            </View>
            <PrimaryButton label="とじる" onPress={onClose} />
          </View>
        ) : (
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              style={styles.flex}
              contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.comment}>
                <KomanekoComment message={text.lead} />
              </View>

              <TextInput
                value={message}
                onChangeText={setMessage}
                placeholder={text.placeholder}
                multiline
                textAlignVertical="top"
                accessibilityLabel={text.title}
                style={[styles.input, overLimit && styles.inputError]}
                editable={!sending}
              />
              <Text style={[styles.count, overLimit && styles.countError]}>
                {formatCharCount(message.trim())}
              </Text>

              {error && (
                <Text style={styles.error} accessibilityLiveRegion="polite">
                  {error}
                </Text>
              )}

              <PrimaryButton
                label="送る"
                onPress={handleSubmit}
                disabled={!canSubmit}
                loading={sending}
                style={styles.submit}
              />
            </ScrollView>
          </KeyboardAvoidingView>
        )}
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: palette.cream,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingTop: 8,
    minHeight: 56,
  },
  headerTitle: {
    ...typography.title,
    fontSize: 20,
    color: palette.ink,
  },
  headerRight: {
    width: 44,
  },
  content: {
    paddingHorizontal: spacing.screen,
  },
  comment: {
    marginHorizontal: -16,
    marginTop: 8,
    marginBottom: 16,
  },
  input: {
    minHeight: 180,
    backgroundColor: palette.white,
    borderRadius: radius.small,
    borderWidth: borderWidth.card,
    borderColor: palette.line,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    fontSize: 16,
    lineHeight: 24,
    color: palette.ink,
  },
  inputError: {
    borderColor: palette.red,
  },
  count: {
    ...typography.label,
    color: palette.inkSub,
    textAlign: 'right',
    marginTop: 6,
  },
  countError: {
    color: palette.red,
  },
  error: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '700',
    color: palette.red,
    marginTop: 12,
  },
  submit: {
    marginTop: 20,
  },
  thanks: {
    flex: 1,
    paddingHorizontal: spacing.screen,
  },
  thanksBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  thanksFrame: {
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: palette.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 8,
  },
  thanksImage: {
    width: 190,
    height: 190,
    marginTop: 28,
  },
  thanksTitle: {
    ...typography.title,
    color: palette.orange,
  },
  thanksText: {
    ...typography.body,
    fontSize: 15,
    color: palette.inkSub,
    textAlign: 'center',
  },
})
