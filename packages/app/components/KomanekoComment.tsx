/**
 * 駒猫コメントコンポーネント
 * 左に駒猫、右に吹き出し（左下だけ角を小さくして、しっぽの代わりにする）
 */

import { Image, StyleSheet, View } from 'react-native'

import { SpeechBubble } from '@/components/ui/SpeechBubble'

const characterImages = {
  sitting: require('@/assets/images/character/sitting.png'),
  peek: require('@/assets/images/character/peek.png'),
}

type CharacterVariant = keyof typeof characterImages

interface KomanekoCommentProps {
  message: string
  variant?: CharacterVariant
}

export function KomanekoComment({ message, variant = 'sitting' }: KomanekoCommentProps) {
  return (
    <View style={styles.container}>
      <Image source={characterImages[variant]} style={styles.characterIcon} resizeMode="contain" />
      <SpeechBubble style={styles.bubble} textStyle={styles.message}>
        {message}
      </SpeechBubble>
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
  bubble: {
    flex: 1,
    marginBottom: 20,
  },
  message: {
    fontSize: 16,
    fontWeight: '900',
    lineHeight: 24,
  },
})
