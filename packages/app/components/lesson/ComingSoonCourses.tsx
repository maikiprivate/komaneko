/**
 * 駒塾の「近日公開」のコース（押せない見た目。押すと一言だけ出す）
 *
 * - ComingSoonRows: コースを切り替えるシートの、本物のコースの下に並べる
 * - ComingSoonPathEnd: 最後の章の道の下に「この先のコース」として並べる
 * 出すものは lib/lesson/comingSoon.ts（アプリに固定）。
 */

import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { LockIcon } from '@/components/icons/AppIcons'
import { Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius, spacing } from '@/constants/Theme'
import {
  COMING_SOON_COURSES,
  COMING_SOON_LABEL,
  COMING_SOON_MESSAGE,
} from '@/lib/lesson/comingSoon'

const { palette } = Colors

/** 近日公開のコースの行（押したら、その行の下の文が一言に変わる） */
export function ComingSoonRows() {
  const [tappedKey, setTappedKey] = useState<string | null>(null)
  return (
    <>
      {COMING_SOON_COURSES.map((c) => {
        const tapped = tappedKey === c.key
        return (
          <Pressable
            key={c.key}
            onPress={() => setTappedKey(c.key)}
            accessibilityRole="text"
            accessibilityLabel={`${c.title} ${COMING_SOON_LABEL}。${COMING_SOON_MESSAGE}`}
            style={styles.row}
          >
            <View style={styles.icon}>
              <LockIcon size={18} color={palette.inkFaint} />
            </View>
            <View style={styles.body}>
              <View style={styles.titleRow}>
                <Text style={styles.title} numberOfLines={1}>
                  {c.title}
                </Text>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{COMING_SOON_LABEL}</Text>
                </View>
              </View>
              <Text style={[styles.note, tapped && styles.noteTapped]} numberOfLines={1}>
                {tapped ? COMING_SOON_MESSAGE : 'もうすぐ'}
              </Text>
            </View>
          </Pressable>
        )
      })}
    </>
  )
}

/** 最後の章の道の下（「この先のコース」） */
export function ComingSoonPathEnd() {
  return (
    <View style={styles.pathEnd}>
      <Text style={styles.pathEndTitle}>この先のコース</Text>
      <View style={styles.pathEndList}>
        <ComingSoonRows />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    borderWidth: borderWidth.card,
    borderColor: palette.lockLine,
    borderStyle: 'dashed',
    backgroundColor: palette.lockFill,
    borderRadius: radius.tile,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: radius.small,
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '900',
    color: palette.inkMute,
    flexShrink: 1,
  },
  badge: {
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.lockLine,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: palette.inkMute,
  },
  note: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '700',
    color: palette.inkFaint,
  },
  noteTapped: {
    color: palette.orangeInk,
  },
  pathEnd: {
    marginTop: spacing.xl,
    paddingHorizontal: spacing.screen,
    gap: 10,
  },
  pathEndTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: palette.inkSub,
    textAlign: 'center',
  },
  pathEndList: {
    gap: 10,
  },
})
