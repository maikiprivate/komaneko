/**
 * はじめての人に「将棋はどのくらい知ってる？」を聞く画面
 *
 * 新規登録のあとに1回だけ出す（(tabs)/_layout が開く）。
 * ルールを知っている・対局したことがある と答えた人には、駒塾の最初で飛び級テストを案内する。
 * 答えは端末に残すだけ（合否やレッスンを開くことには関わらない）。
 * 詳細: docs/designs/lesson-skip.md
 */

import type { ShogiExperience } from '@komaneko/shared'
import { suggestsSkipTest } from '@komaneko/shared'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { KomanekoComment } from '@/components/KomanekoComment'
import { CheckIcon } from '@/components/icons/AppIcons'
import { PrimaryButton, Raised, Text, TextButton } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius, spacing, step } from '@/constants/Theme'
import { EXPERIENCE_OPTIONS, saveExperience } from '@/lib/skipTest/experience'

const { palette } = Colors

export default function ExperienceScreen() {
  const insets = useSafeAreaInsets()
  const [selected, setSelected] = useState<ShogiExperience | null>(null)
  const [saving, setSaving] = useState(false)

  const finish = async (value: ShogiExperience) => {
    if (saving) return
    setSaving(true)
    await saveExperience(value)
    // 経験者は駒塾へ（最初に飛び級テストの案内が出る）。はじめての人はホームへ
    router.replace(suggestsSkipTest(value) ? '/(tabs)/lesson' : '/(tabs)')
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.xl }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>将棋はどのくらい知ってる？</Text>
        <KomanekoComment message="あなたに合ったところから始められるように教えてほしいにゃ" />

        <View style={styles.options}>
          {EXPERIENCE_OPTIONS.map((option) => {
            const isSelected = selected === option.value
            return (
              <Pressable
                key={option.value}
                onPress={() => setSelected(option.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected }}
                testID={`experience-${option.value}`}
              >
                {({ pressed }) => (
                  <Raised
                    stepColor={isSelected ? palette.orange : palette.line}
                    step={step.tile}
                    borderRadius={radius.tile}
                    pressed={pressed}
                    faceStyle={[styles.option, isSelected && styles.optionSelected]}
                  >
                    <View style={styles.optionText}>
                      <Text style={[styles.optionLabel, isSelected && styles.optionLabelSelected]}>
                        {option.label}
                      </Text>
                      <Text style={styles.optionNote}>{option.note}</Text>
                    </View>
                    <View style={[styles.radio, isSelected && styles.radioSelected]}>
                      {isSelected && <CheckIcon size={14} color={palette.white} />}
                    </View>
                  </Raised>
                )}
              </Pressable>
            )
          })}
        </View>

        {selected && suggestsSkipTest(selected) && (
          <Text style={styles.hint}>
            駒塾の章のはじめにある「飛び級テスト」に合格すると、その章までのレッスンをとばせるにゃ
          </Text>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}>
        <PrimaryButton
          label="これではじめる"
          onPress={() => selected && finish(selected)}
          disabled={!selected}
          loading={saving}
          testID="experience-submit"
        />
        <TextButton label="あとで" onPress={() => finish('beginner')} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.cream },
  content: { paddingHorizontal: spacing.screen, gap: spacing.lg, paddingBottom: spacing.xxl },
  title: {
    fontSize: 22,
    lineHeight: 30,
    fontWeight: '800',
    color: palette.ink,
    textAlign: 'center',
  },
  options: { gap: spacing.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.lg,
    backgroundColor: palette.white,
    borderWidth: borderWidth.card,
    borderColor: palette.line,
  },
  optionSelected: { borderColor: palette.orange, backgroundColor: palette.orangeTint },
  optionText: { flex: 1, gap: 2 },
  optionLabel: { fontSize: 17, lineHeight: 24, fontWeight: '800', color: palette.ink },
  optionLabelSelected: { color: palette.orangeText },
  optionNote: { fontSize: 13, lineHeight: 18, color: palette.inkSub },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: borderWidth.button,
    borderColor: palette.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: palette.orange, backgroundColor: palette.orange },
  hint: { fontSize: 14, lineHeight: 21, color: palette.inkSub, textAlign: 'center' },
  footer: { paddingHorizontal: spacing.screen, gap: spacing.sm },
})
