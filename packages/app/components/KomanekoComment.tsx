/**
 * 駒猫コメントコンポーネント
 * 左に駒猫、右に吹き出し（左下だけ角を小さくして、しっぽの代わりにする）
 *
 * variant="peek" はレッスンの出題（peek.png 84x99、文字 17/900）。
 * label を渡すと吹き出しの上に小さく出す（「問題 2 / 4」）。
 */

import { Image, StyleSheet, View } from 'react-native'

import { SpeechBubble } from '@/components/ui/SpeechBubble'
import { Text } from '@/components/ui/Text'
import Colors from '@/constants/Colors'

const { palette } = Colors

const characterImages = {
  sitting: require('@/assets/images/character/sitting.png'),
  peek: require('@/assets/images/character/peek.png'),
}

type CharacterVariant = keyof typeof characterImages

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
        <SpeechBubble textStyle={isPeek ? styles.peekMessage : styles.message}>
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
  message: {
    fontSize: 16,
    fontWeight: '900',
    lineHeight: 24,
  },
  peekMessage: {
    fontSize: 17,
    fontWeight: '900',
    lineHeight: 26,
  },
})
