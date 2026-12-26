/**
 * ステータスのバッジ（連続日数・体力）
 * 高さ 34、角丸 999、地 白、ふち 1.5px line、アイコン 18 ＋ 数字 16/900
 */

import { StyleSheet, View } from 'react-native'

import { FlameIcon, HeartIcon } from '@/components/icons/AppIcons'
import { Text } from '@/components/ui/Text'
import Colors from '@/constants/Colors'
import { borderWidth, radius } from '@/constants/Theme'

const { palette } = Colors

interface StatusBadgeProps {
  kind: 'streak' | 'hearts'
  /** 表示する数。未取得のときは null（「-」を出す） */
  value: number | null
}

export function StatusBadge({ kind, value }: StatusBadgeProps) {
  const label = kind === 'streak' ? `${value ?? 0}日連続` : `体力 ${value ?? '-'}`
  return (
    <View style={styles.badge} accessible accessibilityLabel={label}>
      {kind === 'streak' ? <FlameIcon size={18} /> : <HeartIcon size={18} />}
      <Text style={styles.value}>{value ?? '-'}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: palette.white,
    borderWidth: borderWidth.card,
    borderColor: palette.line,
  },
  value: {
    fontSize: 16,
    fontWeight: '900',
    color: palette.ink,
    minWidth: 10,
    textAlign: 'center',
  },
})
