/**
 * ハートのシート（下から出る）
 *
 * ハートの数を押すと出す。次の1つの回復まで（1秒ごとに進む）・満タンまで・回復のしくみを見せる。
 * 満タンなら「満タンにゃ」。
 */

import { Modal, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { HeartIcon } from '@/components/icons/AppIcons'
import { Text, TextButton } from '@/components/ui'
import Colors from '@/constants/Colors'
import { radius, spacing } from '@/constants/Theme'
import { HEARTS_RECOVERY_RULE, heartsTimeInfo } from '@/lib/hearts/heartsTimeText'
import type { HeartsCalculation } from '@/lib/hearts/heartsUtils'
import { useNow } from '@/lib/hearts/useNow'

const { palette } = Colors

interface Props {
  visible: boolean
  hearts: HeartsCalculation | null
  onClose: () => void
}

export function HeartsInfoSheet({ visible, hearts, onClose }: Props) {
  const insets = useSafeAreaInsets()
  const now = useNow(visible && hearts !== null && !hearts.isFull)
  const info = hearts ? heartsTimeInfo(hearts, now) : null

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="閉じる" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]} testID="hearts-sheet">
        <View style={styles.head}>
          <View style={styles.mark}>
            <HeartIcon size={26} color={palette.white} />
          </View>
          <View style={styles.headText}>
            <Text style={styles.kicker}>ハート</Text>
            <Text style={styles.title}>{hearts ? `${hearts.current} / ${hearts.max}` : '-'}</Text>
          </View>
        </View>

        {hearts === null ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>ハートを読み込めなかったにゃ</Text>
          </View>
        ) : hearts.isFull || !info?.nextRecovery ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>満タンにゃ</Text>
          </View>
        ) : (
          <View style={styles.list}>
            <View
              style={styles.row}
              accessible
              accessibilityLabel={`次の回復まで ${info.nextRecovery}`}
            >
              <Text style={styles.rowLabel}>次の回復まで</Text>
              <Text style={styles.countdown} testID="hearts-next-recovery">
                {info.nextRecovery}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.row} accessible accessibilityLabel={`満タンまで ${info.untilFull}`}>
              <Text style={styles.rowLabel}>満タンまで</Text>
              <Text style={styles.rowValue}>{info.untilFull}</Text>
            </View>
          </View>
        )}

        <Text style={styles.lead}>
          {HEARTS_RECOVERY_RULE}。詰将棋を解いたり、レッスンを終えたりすると減るにゃ
        </Text>
        <TextButton label="とじる" onPress={onClose} />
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
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mark: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headText: { flex: 1, gap: 2 },
  kicker: { fontSize: 12, fontWeight: '800', color: palette.orangeText },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '900', color: palette.ink },
  lead: { fontSize: 13, lineHeight: 20, fontWeight: '700', color: palette.inkSub },
  list: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: radius.tile,
    backgroundColor: palette.white,
    borderWidth: 1.5,
    borderColor: palette.line,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  divider: { height: 1, backgroundColor: palette.line },
  rowLabel: { fontSize: 14, fontWeight: '800', color: palette.inkSub },
  countdown: {
    fontSize: 24,
    fontWeight: '900',
    color: palette.ink,
    fontVariant: ['tabular-nums'],
  },
  rowValue: { fontSize: 16, fontWeight: '900', color: palette.ink },
  notice: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: radius.tile,
    backgroundColor: palette.orangeSoft,
  },
  noticeText: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '900',
    color: palette.orangeText,
    textAlign: 'center',
  },
})
