/**
 * 連続で正解した人に、飛び級テストを勧めるシート（レッスンの結果画面）
 *
 * 出すかどうかは lib/skipTest/suggest.ts。ハートが足りないときは「受ける」の代わりに、
 * あとどれくらいで足りるかを1秒ごとに進めて見せる（足りたら「受ける」に変わる）。
 */

import { Image, Modal, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { HeartIcon } from '@/components/icons/AppIcons'
import { PrimaryButton, SpeechBubble, Text, TextButton } from '@/components/ui'
import Colors from '@/constants/Colors'
import { radius, spacing } from '@/constants/Theme'
import type { SkipTestRules } from '@/lib/api/skipTest'
import { heartsWaitText } from '@/lib/hearts/heartsTimeText'
import type { HeartsCalculation } from '@/lib/hearts/heartsUtils'
import { useNow } from '@/lib/hearts/useNow'

const characterImage = require('@/assets/images/character/sitting.png')

const { palette } = Colors

/** 駒猫のセリフ */
export const SKIP_SUGGEST_MESSAGE =
  'すごいにゃ！連続で正解にゃ。飛び級テストで、この章をとばせるかためしてみるにゃ？'

interface Props {
  visible: boolean
  courseTitle: string
  rules: SkipTestRules
  hearts: HeartsCalculation | null
  onStart: () => void
  onLater: () => void
}

export function SkipSuggestSheet({ visible, courseTitle, rules, hearts, onStart, onLater }: Props) {
  const insets = useSafeAreaInsets()
  const enough = hearts !== null && hearts.current >= rules.heartCost
  const now = useNow(visible && !enough && hearts !== null)
  const wait = hearts && !enough ? heartsWaitText(hearts, rules.heartCost, now) : null

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onLater}>
      <Pressable style={styles.scrim} onPress={onLater} accessibilityLabel="あとで" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]} testID="skip-suggest">
        <View style={styles.talk}>
          <View style={styles.face}>
            <Image source={characterImage} style={styles.faceImage} resizeMode="contain" />
          </View>
          <SpeechBubble style={styles.bubble}>{SKIP_SUGGEST_MESSAGE}</SpeechBubble>
        </View>

        <View style={styles.info}>
          <View style={styles.mark}>
            <Text style={styles.markText}>飛</Text>
          </View>
          <View style={styles.infoText}>
            <Text style={styles.kicker}>飛び級テスト ・ {courseTitle}</Text>
            <Text style={styles.rule}>
              {rules.questionCount}問中{rules.passCount}
              問で合格すると、この章までのレッスンがぜんぶ開くにゃ。同じ章は1日1回まで
            </Text>
          </View>
        </View>

        {enough ? (
          <PrimaryButton
            label={`飛び級テストを受ける（ハート${rules.heartCost}）`}
            onPress={onStart}
            testID="skip-suggest-start"
          />
        ) : (
          <View style={styles.notice} testID="skip-suggest-wait">
            <View style={styles.noticeHead}>
              <HeartIcon size={14} />
              <Text style={styles.noticeHeadText}>
                ハートが{rules.heartCost}つ必要にゃ（いま {hearts?.current ?? '-'}）
              </Text>
            </View>
            {wait && <Text style={styles.noticeText}>{wait}</Text>}
          </View>
        )}
        <TextButton label="あとで" onPress={onLater} />
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: palette.scrim,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: palette.cream,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: 22,
    paddingHorizontal: spacing.header,
    gap: 14,
  },
  talk: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  face: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: palette.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  faceImage: { width: 92, height: 92, marginTop: 14 },
  bubble: { flex: 1 },
  info: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.tile,
    backgroundColor: palette.white,
    borderWidth: 1.5,
    borderColor: palette.line,
  },
  mark: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: palette.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markText: { fontSize: 18, fontWeight: '900', color: palette.white },
  infoText: { flex: 1, gap: 2 },
  kicker: { fontSize: 12, fontWeight: '800', color: palette.orangeText },
  rule: { fontSize: 13, lineHeight: 19, fontWeight: '700', color: palette.ink },
  notice: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: radius.tile,
    backgroundColor: palette.orangeSoft,
    gap: 4,
    alignItems: 'center',
  },
  noticeHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noticeHeadText: { fontSize: 13, fontWeight: '800', color: palette.orangeText },
  noticeText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '900',
    color: palette.orangeText,
    textAlign: 'center',
  },
})
