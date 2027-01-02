/**
 * ゲストに登録を勧めるモーダル（レッスンを何回か終えたあとに1回だけ）
 *
 * 出すかどうかは lib/auth/registerPrompt.ts。「あとで」を押したら二度と出さない。
 */

import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Image, Modal, StyleSheet, View } from 'react-native'

import { PrimaryButton, Text, TextButton } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius } from '@/constants/Theme'
import { useAuth } from '@/lib/auth/AuthContext'
import { countGuestLessonAndCheckPrompt, markRegisterPromptShown } from '@/lib/auth/registerPrompt'

const characterImage = require('@/assets/images/character/sitting.png')

const { palette } = Colors

/**
 * レッスン結果の画面に置く。ゲストのときだけ、終えたレッスンを数えて、決めた回数で1回だけ出す
 */
export function RegisterPromptModal({ onShown }: { onShown?: () => void } = {}) {
  const { isGuest } = useAuth()
  const [visible, setVisible] = useState(false)
  // 出すと決めたときに知らせる（変わっても数え直さないよう ref で持つ）
  const onShownRef = useRef(onShown)
  onShownRef.current = onShown

  useEffect(() => {
    if (!isGuest) return
    let cancelled = false
    countGuestLessonAndCheckPrompt().then((show) => {
      if (cancelled || !show) return
      setVisible(true)
      markRegisterPromptShown()
      onShownRef.current?.()
    })
    return () => {
      cancelled = true
    }
  }, [isGuest])

  const handleRegister = () => {
    setVisible(false)
    router.push('/(auth)/signup')
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => setVisible(false)}
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          <Image source={characterImage} style={styles.character} resizeMode="contain" />
          <Text style={styles.title}>進み具合を残すために{'\n'}登録しよう</Text>
          <Text style={styles.message}>
            いまはゲストで遊んでいます。メールアドレスを登録すると、機種を変えても続きから遊べます。いままでの記録もそのまま残ります。
          </Text>
          <Text style={styles.caution}>アプリを消すと、ゲストの記録はたどれなくなります。</Text>
          <PrimaryButton
            label="登録する"
            onPress={handleRegister}
            style={styles.button}
            accessibilityLabel="アカウントを登録する"
          />
          <TextButton label="あとで" onPress={() => setVisible(false)} />
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: palette.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  container: {
    backgroundColor: palette.white,
    borderRadius: radius.card,
    borderWidth: borderWidth.card,
    borderColor: palette.line,
    padding: 24,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    gap: 10,
  },
  character: {
    width: 88,
    height: 88,
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
    color: palette.ink,
    textAlign: 'center',
    lineHeight: 28,
  },
  message: {
    fontSize: 15,
    fontWeight: '500',
    color: palette.inkSub,
    lineHeight: 22,
  },
  caution: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.orangeInk,
    lineHeight: 20,
    alignSelf: 'stretch',
  },
  button: {
    width: '100%',
    marginTop: 6,
  },
})
