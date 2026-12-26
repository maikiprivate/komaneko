/**
 * 詰将棋一覧のタイル（4列）
 *
 * 状態: 解いた（緑・右上にチェック）/ 挑戦中（薄いオレンジ）/ つぎ（オレンジの太いふち）/ 未解答（白）
 */

import { Pressable, StyleSheet, View } from 'react-native'

import { CheckIcon } from '@/components/icons/AppIcons'
import { Raised, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius, step } from '@/constants/Theme'
import type { TsumeshogiStatus } from '@/lib/api/tsumeshogi'

const { palette } = Colors

export type TileState = 'solved' | 'in_progress' | 'next' | 'unsolved'

export const TILE_HEIGHT = 76

export function tileStateOf(status: TsumeshogiStatus, isNext: boolean): TileState {
  if (status === 'solved') return 'solved'
  if (isNext) return 'next'
  return status
}

const TILE_STYLES: Record<
  TileState,
  { face: object; stepColor: string; label: string | null; labelColor: string; a11y: string }
> = {
  solved: {
    face: {
      backgroundColor: palette.greenTint,
      borderColor: palette.greenLine,
      borderWidth: borderWidth.card,
    },
    stepColor: palette.greenLine,
    label: '解いた',
    labelColor: palette.greenInk,
    a11y: '解いた',
  },
  in_progress: {
    face: {
      backgroundColor: palette.orangeTint,
      borderColor: palette.line,
      borderWidth: borderWidth.card,
    },
    stepColor: palette.cardStep,
    label: '挑戦中',
    labelColor: palette.orangeText,
    a11y: '挑戦中',
  },
  next: {
    face: { backgroundColor: palette.white, borderColor: palette.orange, borderWidth: 3 },
    stepColor: palette.orangeDeep,
    label: 'つぎ',
    labelColor: palette.orangeInk,
    a11y: 'つぎの問題',
  },
  unsolved: {
    face: {
      backgroundColor: palette.white,
      borderColor: palette.line,
      borderWidth: borderWidth.card,
    },
    stepColor: palette.cardStep,
    label: null,
    labelColor: palette.inkSub,
    a11y: '未解答',
  },
}

interface ProblemTileProps {
  number: number
  state: TileState
  width: number
  onPress: () => void
}

export function ProblemTile({ number, state, width, onPress }: ProblemTileProps) {
  const style = TILE_STYLES[state]
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`問題 ${number} ${style.a11y}`}
      style={{ width }}
    >
      {({ pressed }) => (
        <>
          <Raised
            stepColor={style.stepColor}
            step={step.tile}
            borderRadius={radius.tile}
            pressed={pressed}
            faceStyle={[styles.face, style.face]}
          >
            <Text style={styles.number}>{number}</Text>
            {style.label ? (
              <Text style={[styles.label, { color: style.labelColor }]}>{style.label}</Text>
            ) : null}
          </Raised>
          {state === 'solved' && (
            <View
              style={[styles.check, pressed && { transform: [{ translateY: step.tile }] }]}
              pointerEvents="none"
            >
              <CheckIcon size={12} strokeWidth={3.5} />
            </View>
          )}
        </>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  face: {
    height: TILE_HEIGHT - step.tile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: {
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 28,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
  },
  check: {
    position: 'absolute',
    top: -5,
    right: -5,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: palette.white,
    backgroundColor: palette.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
