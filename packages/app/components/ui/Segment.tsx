/**
 * セグメント（詰将棋の手数など）
 * 溝: 地 track、角丸 999、内側 4。各ボタン 高さ 40、15/900
 * 選択中: 地 白・下の段 2px cardStep・文字 ink / 未選択: 透明・文字 inkSub
 */

import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'

import { Text } from '@/components/ui/Text'
import Colors from '@/constants/Colors'
import { radius, step } from '@/constants/Theme'

import { Raised } from './Raised'

const { palette } = Colors

interface SegmentProps<T extends string | number> {
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  style?: StyleProp<ViewStyle>
}

export function Segment<T extends string | number>({
  options,
  value,
  onChange,
  style,
}: SegmentProps<T>) {
  return (
    <View style={[styles.track, style]} accessibilityRole="tablist">
      {options.map((option) => {
        const selected = option.value === value
        return (
          <Pressable
            key={String(option.value)}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={styles.item}
          >
            {selected ? (
              <Raised
                step={step.segment}
                stepColor={palette.cardStep}
                borderRadius={radius.pill}
                faceStyle={styles.face}
              >
                <Text style={[styles.label, { color: palette.ink }]}>{option.label}</Text>
              </Raised>
            ) : (
              <View style={styles.idle}>
                <Text style={[styles.label, { color: palette.inkSub }]}>{option.label}</Text>
              </View>
            )}
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: palette.track,
    borderRadius: radius.pill,
    padding: 4,
  },
  item: {
    flex: 1,
  },
  face: {
    height: 40 - step.segment,
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  idle: {
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 15,
    fontWeight: '900',
  },
})
