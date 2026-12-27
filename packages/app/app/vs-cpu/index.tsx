/**
 * 駒猫と対局: 強さと先後を選ぶ画面
 */

import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PrimaryButton, Raised, Segment, SpeechBubble, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius, spacing, step, typography } from '@/constants/Theme'
import { CPU_LEVELS, type CpuLevel, DEFAULT_CPU_LEVEL, getCpuLevel } from '@/lib/cpu/levels'
import type { Player } from '@/lib/shogi/types'

const { palette } = Colors
const characterSitting = require('@/assets/images/character/sitting.png')

const SIDE_OPTIONS: { value: Player; label: string }[] = [
  { value: 'sente', label: '先手（先に指す）' },
  { value: 'gote', label: '後手' },
]

export default function VsCpuSetupScreen() {
  const insets = useSafeAreaInsets()
  // 前回の対局から戻ってきたときなどに、選んでいた強さを引きつぐ
  const params = useLocalSearchParams<{ level?: string; side?: string }>()
  const [levelId, setLevelId] = useState(getCpuLevel(params.level ?? DEFAULT_CPU_LEVEL).id)
  const [side, setSide] = useState<Player>(params.side === 'gote' ? 'gote' : 'sente')
  const level = getCpuLevel(levelId)

  const handleStart = () => {
    router.push({ pathname: '/vs-cpu/play', params: { level: levelId, side } })
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.characterRow}>
          <Image
            source={characterSitting}
            style={styles.character}
            resizeMode="contain"
            accessibilityLabel="駒猫"
          />
          <SpeechBubble style={styles.bubble}>{level.description}</SpeechBubble>
        </View>

        <Text style={styles.sectionTitle}>強さ</Text>
        <View style={styles.levels}>
          {CPU_LEVELS.map((l) => (
            <LevelRow
              key={l.id}
              level={l}
              selected={l.id === levelId}
              onPress={() => setLevelId(l.id)}
            />
          ))}
        </View>

        <Text style={styles.sectionTitle}>あなたの手番</Text>
        <Segment options={SIDE_OPTIONS} value={side} onChange={setSide} />
        <Text style={styles.note}>平手（駒落ちなし）で指すにゃ。ハートは使わないにゃ</Text>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <PrimaryButton label="対局をはじめる" showChevron onPress={handleStart} />
      </View>
    </View>
  )
}

function LevelRow({
  level,
  selected,
  onPress,
}: {
  level: CpuLevel
  selected: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${level.label} ${level.summary} 星${level.stars}`}
    >
      {({ pressed }) => (
        <Raised
          step={step.tile}
          stepColor={selected ? palette.orangeDeep : palette.cardStep}
          borderRadius={radius.tile}
          pressed={pressed}
          faceStyle={[styles.levelFace, selected && styles.levelFaceSelected]}
        >
          <View style={[styles.radio, selected && styles.radioSelected]}>
            {selected && <View style={styles.radioDot} />}
          </View>
          <View style={styles.levelText}>
            <Text style={styles.levelLabel}>{level.label}</Text>
            <Text style={styles.levelSummary}>{level.summary}</Text>
          </View>
          <Stars count={level.stars} max={CPU_LEVELS.length} />
        </Raised>
      )}
    </Pressable>
  )
}

function Stars({ count, max }: { count: number; max: number }) {
  return (
    <View style={styles.stars} accessibilityElementsHidden>
      {Array.from({ length: max }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 星は並び順だけで区別する
        <Text key={i} style={[styles.star, { color: i < count ? palette.orange : palette.line }]}>
          ★
        </Text>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: palette.cream,
  },
  content: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xxl,
  },
  characterRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    paddingHorizontal: 4,
    minHeight: 128,
  },
  character: {
    width: 100,
    height: 116,
  },
  bubble: {
    flexShrink: 1,
    marginBottom: 40,
  },
  sectionTitle: {
    ...typography.heading,
    color: palette.ink,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  levels: {
    gap: 10,
  },
  levelFace: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 16,
    backgroundColor: palette.white,
    borderWidth: borderWidth.button,
    borderColor: palette.line,
  },
  levelFaceSelected: {
    backgroundColor: palette.orangeTint,
    borderColor: palette.orange,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: palette.dashed,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.white,
  },
  radioSelected: {
    borderColor: palette.orange,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: palette.orange,
  },
  levelText: {
    flex: 1,
    paddingVertical: 8,
  },
  levelLabel: {
    ...typography.heading,
    fontSize: 17,
    color: palette.ink,
  },
  levelSummary: {
    ...typography.body,
    fontSize: 12,
    color: palette.inkSub,
  },
  stars: {
    flexDirection: 'row',
    gap: 2,
  },
  star: {
    fontSize: 13,
    fontWeight: '900',
  },
  note: {
    ...typography.body,
    fontSize: 13,
    color: palette.inkSub,
    marginTop: spacing.md,
  },
  footer: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.sm,
  },
})
