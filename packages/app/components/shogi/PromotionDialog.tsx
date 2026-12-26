/**
 * 成り選択ダイアログ
 *
 * 駒を成るか成らないかを選択するダイアログ
 * Modalを使用して画面全体にオーバーレイを表示
 */

import { Modal, StyleSheet, View } from 'react-native'

import { PrimaryButton, SecondaryButton, Text } from '@/components/ui'
import { useTheme } from '@/components/useTheme'
import { borderWidth, radius } from '@/constants/Theme'

interface PromotionDialogProps {
  /** ダイアログを表示するか */
  visible: boolean
  /** 成り/不成りを選択した時のコールバック */
  onSelect: (promote: boolean) => void
}

export function PromotionDialog({ visible, onSelect }: PromotionDialogProps) {
  const { colors, palette } = useTheme()

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      statusBarTranslucent={true}
    >
      <View style={[styles.overlay, { backgroundColor: palette.scrim }]}>
        <View
          style={[
            styles.dialog,
            { backgroundColor: colors.card.background, borderColor: colors.card.border },
          ]}
        >
          <Text style={[styles.title, { color: colors.text.primary }]}>
            成りますか？
          </Text>
          <View style={styles.buttons}>
            <PrimaryButton label="成る" size="small" onPress={() => onSelect(true)} style={styles.button} />
            <SecondaryButton label="不成" onPress={() => onSelect(false)} style={styles.button} />
          </View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dialog: {
    padding: 24,
    borderRadius: radius.card,
    borderWidth: borderWidth.card,
    alignItems: 'center',
    gap: 16,
    minWidth: 280,
  },
  title: {
    fontSize: 18,
    fontWeight: '900',
  },
  buttons: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
  },
  button: {
    flex: 1,
  },
})
