/**
 * チップ（絞り込み）
 * 高さ 34、横の余白 14、角丸 999、13/900
 * 未選択: 地 白・ふち line・文字 inkSub / 選択中: 地 ink・文字 白
 */

import { Pressable, type StyleProp, StyleSheet, type ViewStyle } from 'react-native'

import { Text } from '@/components/ui/Text'
import Colors from '@/constants/Colors'
import { borderWidth, radius } from '@/constants/Theme'

const { palette } = Colors

interface ChipProps {
  label: string
  selected: boolean
  onPress: () => void
  style?: StyleProp<ViewStyle>
}

export function Chip({ label, selected, onPress, style }: ChipProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={{ top: 5, bottom: 5 }}
      style={({ pressed }) => [
        styles.chip,
        selected ? styles.chipSelected : styles.chipIdle,
        pressed && styles.pressed,
        style,
      ]}
    >
      <Text style={[styles.label, { color: selected ? palette.white : palette.inkSub }]}>
        {label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  chip: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: borderWidth.card,
  },
  chipIdle: {
    backgroundColor: palette.white,
    borderColor: palette.line,
  },
  chipSelected: {
    backgroundColor: palette.ink,
    borderColor: palette.ink,
  },
  pressed: {
    opacity: 0.8,
  },
  label: {
    fontSize: 13,
    fontWeight: '900',
  },
})
