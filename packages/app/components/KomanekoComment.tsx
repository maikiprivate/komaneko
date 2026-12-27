/**
 * 駒猫コメントコンポーネント
 * 左に駒猫、右に吹き出し（左下だけ角を小さくして、しっぽの代わりにする）
 *
 * variant="peek" はレッスンの出題（peek.png 84x99、文字 17/900）。
 * label を渡すと吹き出しの上に小さく出す（「問題 2 / 4」）。
 *
 * 吹き出しの高さはセリフの長さに関わらず一定（variant ごとの行数ぶん）にする。
 * 高さが変わると、下にある将棋盤が上下にずれるため。文字は吹き出しの中で上下中央にそろえ、
 * 行数を超える長いセリフは文字を小さくして収める。
 * - peek（レッスンの指示文）: 4行。いちばん長い指示文（約64文字）は5行になるので縮める
 * - sitting（詰将棋・駒猫と対局のセリフ）: 2行。セリフは最長で約25文字
 */

import { Image, StyleSheet, View } from 'react-native'

import { SpeechBubble } from '@/components/ui/SpeechBubble'
import { Text } from '@/components/ui/Text'
import Colors from '@/constants/Colors'
import { borderWidth } from '@/constants/Theme'

const { palette } = Colors

const characterImages = {
  sitting: require('@/assets/images/character/sitting.png'),
  peek: require('@/assets/images/character/peek.png'),
}

type CharacterVariant = keyof typeof characterImages

/** 吹き出しの上下の余白（SpeechBubble の paddingVertical 12 × 2） */
const BUBBLE_PADDING_VERTICAL = 24

/** variant ごとの文字の行の高さと、吹き出しに確保する行数 */
const BUBBLE_TEXT = {
  sitting: { lineHeight: 24, lines: 2 },
  peek: { lineHeight: 26, lines: 4 },
} as const satisfies Record<CharacterVariant, { lineHeight: number; lines: number }>

/** 吹き出しの高さ（セリフの長さに関わらず一定） */
export function getBubbleHeight(variant: CharacterVariant): number {
  const { lineHeight, lines } = BUBBLE_TEXT[variant]
  return lineHeight * lines + BUBBLE_PADDING_VERTICAL + borderWidth.card * 2
}

interface KomanekoCommentProps {
  message: string
  variant?: CharacterVariant
  /** 吹き出しの上に出す小さな文字 */
  label?: string
}

export function KomanekoComment({ message, variant = 'sitting', label }: KomanekoCommentProps) {
  const isPeek = variant === 'peek'
  return (
    <View style={styles.container}>
      <Image
        source={characterImages[variant]}
        style={isPeek ? styles.peekIcon : styles.characterIcon}
        resizeMode="contain"
      />
      <View style={[styles.bubbleColumn, isPeek && styles.bubbleColumnPeek]}>
        {label ? <Text style={styles.label}>{label}</Text> : null}
        <SpeechBubble
          style={[styles.bubble, { height: getBubbleHeight(variant) }]}
          textStyle={isPeek ? styles.peekMessage : styles.message}
          maxLines={BUBBLE_TEXT[variant].lines}
        >
          {message}
        </SpeechBubble>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    gap: 6,
  },
  characterIcon: {
    width: 72,
    height: 84,
  },
  peekIcon: {
    width: 84,
    height: 99,
  },
  bubbleColumn: {
    flex: 1,
    marginBottom: 20,
  },
  bubbleColumnPeek: {
    marginBottom: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.orangeInk,
    marginBottom: 6,
    marginLeft: 4,
  },
  bubble: {
    justifyContent: 'center',
  },
  message: {
    fontSize: 16,
    fontWeight: '900',
    lineHeight: BUBBLE_TEXT.sitting.lineHeight,
  },
  peekMessage: {
    fontSize: 17,
    fontWeight: '900',
    lineHeight: BUBBLE_TEXT.peek.lineHeight,
  },
})
