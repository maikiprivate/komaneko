/**
 * ステータスのバッジ（連続日数・体力）
 * 高さ 34、角丸 999、地 白、ふち 1.5px line、アイコン 18 ＋ 数字 16/900
 */

import { Pressable, StyleSheet, View } from 'react-native'

import { FlameIcon, HeartIcon } from '@/components/icons/AppIcons'
import { Text } from '@/components/ui/Text'
import Colors from '@/constants/Colors'
import { borderWidth, radius } from '@/constants/Theme'

const { palette } = Colors

interface StatusBadgeProps {
  kind: 'streak' | 'hearts'
  /** 表示する数。未取得のときは null（「-」を出す） */
  value: number | null
  /** 押したとき（あれば押せるバッジになる） */
  onPress?: () => void
}

export function StatusBadge({ kind, value, onPress }: StatusBadgeProps) {
  const label = kind === 'streak' ? `${value ?? 0}日連続` : `体力 ${value ?? '-'}`
  const content = (
    <>
      {kind === 'streak' ? <FlameIcon size={18} /> : <HeartIcon size={18} />}
      <Text style={styles.value}>{value ?? '-'}</Text>
    </>
  )
  if (onPress) {
    return (
      <Pressable
        style={({ pressed }) => [styles.badge, pressed && styles.pressed]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={6}
        testID={`status-badge-${kind}`}
      >
        {content}
      </Pressable>
    )
  }
  return (
    <View style={styles.badge} accessible accessibilityLabel={label}>
      {content}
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
  pressed: { opacity: 0.7 },
  value: {
    fontSize: 16,
    fontWeight: '900',
    color: palette.ink,
    minWidth: 10,
    textAlign: 'center',
  },
})
