/**
 * ゲーム画面共通フッター
 *
 * 詰将棋・駒塾で共通のアクション: 副ボタン「やり直し」「ヒント」（等分）＋ 文字ボタン「答えを見る」
 */

import { StyleSheet, View } from 'react-native'

import { HintIcon, RetryIcon } from '@/components/icons/AppIcons'
import { SecondaryButton, TextButton } from '@/components/ui'
import { spacing } from '@/constants/Theme'

interface GameFooterProps {
  /** やり直しボタン押下時 */
  onReset: () => void
  /** ヒントボタン押下時 */
  onHint: () => void
  /** 解答ボタン押下時 */
  onSolution: () => void
  /** ボタンを無効化するか */
  disabled?: boolean
}

export function GameFooter({ onReset, onHint, onSolution, disabled = false }: GameFooterProps) {
  return (
    <View style={styles.footer}>
      <View style={styles.row}>
        <SecondaryButton
          label="やり直し"
          icon={<RetryIcon />}
          onPress={onReset}
          disabled={disabled}
          style={styles.button}
        />
        <SecondaryButton
          label="ヒント"
          icon={<HintIcon />}
          onPress={onHint}
          disabled={disabled}
          style={styles.button}
        />
      </View>
      <TextButton label="答えを見る" onPress={onSolution} disabled={disabled} />
    </View>
  )
}

const styles = StyleSheet.create({
  footer: {
    paddingHorizontal: spacing.screen,
    paddingTop: 8,
    gap: 2,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  button: {
    flex: 1,
  },
})
