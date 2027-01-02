/**
 * 章が終わったときの「次の章へ」（駒塾の画面の下に固定）
 *
 * 飛び級テストに合格した章と、レッスンをぜんぶクリアした章で出す。
 * 最後の章（次の章がない）では、ボタンを出さずに「次のコースは準備中」の一言だけにする。
 */

import { StyleSheet, View } from 'react-native'

import { PrimaryButton, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { spacing } from '@/constants/Theme'
import type { ChapterDone } from '@/lib/lesson/chapterDone'
import { NEXT_COURSE_COMING_SOON } from '@/lib/lesson/comingSoon'

const { palette } = Colors

interface Props {
  done: ChapterDone
  /** 次の章の名前（最後の章なら null: 次のコースは準備中と出す） */
  nextTitle: string | null
  onPress: () => void
}

const MESSAGES: Record<ChapterDone, string> = {
  skipped: '飛び級で合格した章にゃ。レッスンはいつでも開けるにゃ',
  cleared: 'この章はぜんぶクリアにゃ！',
}

export function NextChapterFooter({ done, nextTitle, onPress }: Props) {
  return (
    <View style={styles.footer}>
      <Text style={styles.message} numberOfLines={1}>
        {MESSAGES[done]}
      </Text>
      {nextTitle !== null ? (
        <PrimaryButton
          label={`次の章へ：${nextTitle}`}
          size="small"
          showChevron
          onPress={onPress}
        />
      ) : (
        <Text style={styles.comingSoon} numberOfLines={1}>
          {NEXT_COURSE_COMING_SOON}
        </Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  footer: {
    paddingHorizontal: spacing.screen,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: palette.line,
    backgroundColor: palette.cream,
  },
  message: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.inkSub,
    textAlign: 'center',
  },
  comingSoon: {
    fontSize: 14,
    fontWeight: '900',
    color: palette.orangeInk,
    textAlign: 'center',
  },
})
