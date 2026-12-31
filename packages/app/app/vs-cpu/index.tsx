/**
 * 駒猫と対局: 強さと先後を選ぶ画面
 */

import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PrimaryButton, Raised, Segment, SpeechBubble, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius, spacing, step, typography } from '@/constants/Theme'
import { getServerCpuLevels, serverCpuErrorMessage } from '@/lib/api/cpu'
import { CPU_LEVELS, DEFAULT_CPU_LEVEL } from '@/lib/cpu/levels'
import {
  type DisplayCpuLevel,
  SERVER_CPU_LEVELS,
  type ServerCpuLevelId,
  getDisplayCpuLevel,
  isServerCpuLevelId,
} from '@/lib/cpu/serverLevels'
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
  const [levelId, setLevelId] = useState(getDisplayCpuLevel(params.level ?? DEFAULT_CPU_LEVEL).id)
  const [side, setSide] = useState<Player>(params.side === 'gote' ? 'gote' : 'sente')
  const level = getDisplayCpuLevel(levelId)

  // サーバーの段が使えるか（サーバーに CPU の設定がなければ使えない）
  const [server, setServer] = useState<
    | { state: 'checking' }
    | { state: 'ready'; levels: ServerCpuLevelId[] }
    | { state: 'unavailable'; message: string }
  >({ state: 'checking' })
  useEffect(() => {
    let cancelled = false
    getServerCpuLevels()
      .then((levels) => {
        if (!cancelled) setServer({ state: 'ready', levels })
      })
      .catch((error) => {
        if (!cancelled) setServer({ state: 'unavailable', message: serverCpuErrorMessage(error) })
      })
    return () => {
      cancelled = true
    }
  }, [])
  const serverLevelEnabled = (id: ServerCpuLevelId) =>
    server.state === 'ready' && server.levels.includes(id)
  const canStart = !isServerCpuLevelId(levelId) || serverLevelEnabled(levelId)

  const handleStart = () => {
    if (!canStart) return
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
              level={{ ...l, server: false }}
              selected={l.id === levelId}
              onPress={() => setLevelId(l.id)}
            />
          ))}
        </View>

        <Text style={styles.sectionTitle}>もっと強い相手</Text>
        <Text style={styles.serverNote}>
          {server.state === 'unavailable'
            ? server.message
            : server.state === 'checking'
              ? 'サーバーの駒猫に聞いているにゃ…'
              : 'インターネットにつないで、サーバーの駒猫が考えるにゃ'}
        </Text>
        <View style={styles.levels}>
          {SERVER_CPU_LEVELS.map((l) => (
            <LevelRow
              key={l.id}
              level={l}
              selected={l.id === levelId}
              disabled={!serverLevelEnabled(l.id)}
              onPress={() => setLevelId(l.id)}
            />
          ))}
        </View>

        <Text style={styles.sectionTitle}>あなたの手番</Text>
        <Segment options={SIDE_OPTIONS} value={side} onChange={setSide} />
        <Text style={styles.note}>平手（駒落ちなし）で指すにゃ。ハートは使わないにゃ</Text>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <PrimaryButton
          label="対局をはじめる"
          showChevron
          onPress={handleStart}
          disabled={!canStart}
        />
      </View>
    </View>
  )
}

function LevelRow({
  level,
  selected,
  disabled = false,
  onPress,
}: {
  level: DisplayCpuLevel
  selected: boolean
  disabled?: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={disabled && styles.disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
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
            <View style={styles.labelRow}>
              <Text style={styles.levelLabel}>{level.label}</Text>
              {level.server && (
                <View style={styles.serverPill}>
                  <Text style={styles.serverPillText}>通信</Text>
                </View>
              )}
            </View>
            <Text style={styles.levelSummary}>{level.summary}</Text>
          </View>
          <Stars
            count={Math.min(level.stars, CPU_LEVELS.length)}
            max={CPU_LEVELS.length}
            extra={Math.max(0, level.stars - CPU_LEVELS.length)}
          />
        </Raised>
      )}
    </Pressable>
  )
}

/** extra: 星7つより強い段（サーバーの段）の「+1」など */
function Stars({ count, max, extra = 0 }: { count: number; max: number; extra?: number }) {
  return (
    <View style={styles.stars} accessibilityElementsHidden>
      {Array.from({ length: max }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 星は並び順だけで区別する
        <Text key={i} style={[styles.star, { color: i < count ? palette.orange : palette.line }]}>
          ★
        </Text>
      ))}
      {extra > 0 && <Text style={[styles.star, styles.starExtra]}>+{extra}</Text>}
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
  starExtra: {
    color: palette.orangeDeep,
    marginLeft: 2,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  serverPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
    backgroundColor: palette.track,
  },
  serverPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: palette.inkSub,
  },
  serverNote: {
    ...typography.body,
    fontSize: 13,
    color: palette.inkSub,
    marginTop: -4,
    marginBottom: spacing.sm,
  },
  disabled: {
    opacity: 0.45,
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
