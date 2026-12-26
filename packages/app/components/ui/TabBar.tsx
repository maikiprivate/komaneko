/**
 * タブバー（expo-router の Tabs の tabBar に渡す）
 *
 * 地 白、上に 1.5px line。アイコン 24・線 2.2 の線画。
 * 選択中: アイコンの後ろに 52x32 の orangeSoft、アイコン orange、ラベル orangeInk 12/900
 * 未選択: inkMute、12/700
 */

import type { BottomTabBarProps } from 'expo-router/js-tabs'
import type { ComponentType } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { BookIcon, HomeIcon, ShogiPieceIcon } from '@/components/icons/AppIcons'
import { Text } from '@/components/ui/Text'
import Colors from '@/constants/Colors'
import { borderWidth, radius } from '@/constants/Theme'

const { palette } = Colors

const TAB_ITEMS: Record<string, { label: string; Icon: ComponentType<{ color?: string }> }> = {
  index: { label: 'ホーム', Icon: HomeIcon },
  lesson: { label: '駒塾', Icon: BookIcon },
  tsumeshogi: { label: '詰将棋', Icon: ShogiPieceIcon },
}

export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom - 6, 8) }]}>
      {state.routes.map((route, index) => {
        const item = TAB_ITEMS[route.name]
        if (!item) return null
        const focused = state.index === index
        const { Icon } = item

        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          })
          if (!focused && !event.defaultPrevented) {
            navigateToTab(route.key)
          }
        }

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={item.label}
            style={styles.item}
          >
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <Icon color={focused ? palette.orange : palette.inkMute} />
            </View>
            <Text style={[styles.label, focused && styles.labelActive]}>{item.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: 10,
    backgroundColor: palette.white,
    borderTopWidth: borderWidth.card,
    borderTopColor: palette.line,
  },
  item: {
    minWidth: 72,
    minHeight: 52,
    alignItems: 'center',
    gap: 2,
  },
  iconWrap: {
    width: 52,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapActive: {
    backgroundColor: palette.orangeSoft,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.inkMute,
  },
  labelActive: {
    fontWeight: '900',
    color: palette.orangeInk,
  },
})
