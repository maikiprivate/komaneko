/**
 * ハートが足りないときの画面（詰将棋・レッスン）
 *
 * あとどれくらいで足りるかを1秒ごとに進めて見せる。足りたら「はじめる」を出す。
 */

import { StyleSheet, View } from 'react-native'

import { HeartIcon } from '@/components/icons/AppIcons'
import { PrimaryButton, SecondaryButton, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { radius } from '@/constants/Theme'
import { HEARTS_RECOVERY_RULE, heartsWaitText } from '@/lib/hearts/heartsTimeText'
import type { HeartsCalculation } from '@/lib/hearts/heartsUtils'
import { useNow } from '@/lib/hearts/useNow'

const { palette } = Colors

interface Props {
  hearts: HeartsCalculation | null
  /** いるハートの数 */
  required: number
  /** 足りたあとに押す（なければ「はじめる」を出さない） */
  onStart?: () => void
  onBack: () => void
}

export function HeartsShortage({ hearts, required, onStart, onBack }: Props) {
  const enough = hearts !== null && hearts.current >= required
  const now = useNow(!enough && hearts !== null)
  const wait = hearts && !enough ? heartsWaitText(hearts, required, now) : null

  return (
    <View style={styles.container} testID="hearts-shortage">
      <HeartIcon size={48} />
      <Text style={styles.title}>{enough ? 'ハートが回復したにゃ' : 'ハートが足りません'}</Text>
      <Text style={styles.count}>
        いまのハート {hearts?.current ?? '-'} / {hearts?.max ?? '-'}
        {required > 1 ? `（${required}つ必要）` : ''}
      </Text>
      {wait && (
        <View style={styles.notice}>
          <Text style={styles.noticeText} testID="hearts-shortage-wait">
            {wait}
          </Text>
        </View>
      )}
      <Text style={styles.rule}>{HEARTS_RECOVERY_RULE}</Text>
      <View style={styles.buttons}>
        {enough && onStart && <PrimaryButton label="はじめる" onPress={onStart} />}
        <SecondaryButton label="戻る" onPress={onBack} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
    backgroundColor: palette.cream,
  },
  title: { fontSize: 20, fontWeight: '900', color: palette.ink, marginTop: 4 },
  count: { fontSize: 14, fontWeight: '800', color: palette.inkSub },
  notice: {
    alignSelf: 'stretch',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: radius.tile,
    backgroundColor: palette.orangeSoft,
  },
  noticeText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '900',
    color: palette.orangeText,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  rule: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '700',
    color: palette.inkSub,
    textAlign: 'center',
  },
  buttons: { alignSelf: 'stretch', gap: 10, marginTop: 8 },
})
