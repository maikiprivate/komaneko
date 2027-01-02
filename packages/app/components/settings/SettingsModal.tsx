/**
 * 設定画面モーダル
 * - 下からスライドインで全画面表示
 * - ログアウト、退会機能を提供
 * - ゲストには「アカウントを登録」「ログイン」「アカウントを削除」を出す（ログアウトは出さない）
 * - プライバシーポリシー・利用規約へのリンク
 * - ご意見・ご要望のフォーム
 */

import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { FeedbackFormModal } from '@/components/feedback/FeedbackFormModal'
import { ChevronIcon, CloseIcon } from '@/components/icons/AppIcons'
import { Card, IconButton, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, spacing, typography } from '@/constants/Theme'
import { ApiError, getErrorMessage } from '@/lib/api/client'
import { sendGeneralFeedback } from '@/lib/api/feedback'
import { useAuth } from '@/lib/auth/AuthContext'
import { GENERAL_FEEDBACK_TEXT } from '@/lib/feedback/feedback'
import { PRIVACY_POLICY_URL, TERMS_URL } from '@/lib/legal/links'
import { openLegalPage } from '@/lib/legal/openLegalPage'
import { clearDemoToday, resetStreakData, setDemoStreakData } from '@/lib/streak/streakStorage'
import { getAppVersionLabel } from '@/lib/version/versionUtils'

const { palette } = Colors

interface SettingsModalProps {
  visible: boolean
  onClose: () => void
}

export function SettingsModal({ visible, onClose }: SettingsModalProps) {
  const insets = useSafeAreaInsets()
  const { user, isGuest, logout, deleteAccount } = useAuth()
  // ログアウト/退会時はアニメーションを無効にして白い画面が見えるのを防ぐ
  const [disableAnimation, setDisableAnimation] = useState(false)
  // ご意見・ご要望のフォーム
  const [feedbackVisible, setFeedbackVisible] = useState(false)

  // モーダルが閉じられたときにアニメーション状態をリセット
  useEffect(() => {
    if (!visible) {
      setDisableAnimation(false)
      setFeedbackVisible(false)
    }
  }, [visible])

  const handleLogout = async () => {
    // アニメーションを無効にしてからログアウト
    setDisableAnimation(true)
    try {
      await logout()
    } catch (error) {
      console.error('[SettingsModal] Logout failed:', error)
      setDisableAnimation(false)
      Alert.alert('エラー', 'ログアウトに失敗しました。もう一度お試しください。')
    }
  }

  // ゲスト: 登録・ログインの画面へ（設定を閉じてから開く）
  const openAuthScreen = (path: '/(auth)/signup' | '/(auth)/login') => {
    onClose()
    router.push(path)
  }

  const handleDeleteAccount = () => {
    Alert.alert(
      isGuest ? 'アカウントの削除' : '退会の確認',
      isGuest
        ? 'ゲストのアカウントを削除しますか？\n\n進み具合・連続記録などの記録がすべて削除され、復元できません。'
        : '本当に退会しますか？\n\nアカウントと全てのデータが削除され、復元できません。',
      [
        { text: 'キャンセル', style: 'cancel' },
        {
          text: isGuest ? '削除する' : '退会する',
          style: 'destructive',
          onPress: async () => {
            setDisableAnimation(true)
            try {
              await deleteAccount()
            } catch (error) {
              console.error('[SettingsModal] Delete account failed:', error)
              setDisableAnimation(false)
              if (error instanceof ApiError) {
                Alert.alert('エラー', getErrorMessage(error.code))
              } else {
                Alert.alert('エラー', '退会に失敗しました。もう一度お試しください。')
              }
            }
          },
        },
      ],
    )
  }

  // 開発用: ストリークリセット
  const handleResetStreak = async () => {
    try {
      await resetStreakData()
      await clearDemoToday()
      Alert.alert('リセット完了', 'ストリークデータをリセットしました')
    } catch (error) {
      console.error('[SettingsModal] Reset streak failed:', error)
      Alert.alert('エラー', 'ストリークのリセットに失敗しました')
    }
  }

  // 開発用: デモデータ設定
  const handleSetDemoData = async () => {
    try {
      await setDemoStreakData()
      Alert.alert(
        'デモデータ設定完了',
        '仮の今日を金曜日に設定し、月曜と木曜に学習したデータを設定しました',
      )
    } catch (error) {
      console.error('[SettingsModal] Set demo data failed:', error)
      Alert.alert('エラー', 'デモデータの設定に失敗しました')
    }
  }

  return (
    <Modal
      visible={visible}
      animationType={disableAnimation ? 'none' : 'slide'}
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={[styles.container, { paddingTop: insets.top }]}>
        {/* ヘッダー（帯なし。左に閉じる、真ん中に見出し） */}
        <View style={styles.header}>
          <IconButton accessibilityLabel="閉じる" onPress={onClose}>
            <CloseIcon />
          </IconButton>
          <Text style={styles.headerTitle} accessibilityRole="header">
            設定
          </Text>
          <View style={styles.headerRight} />
        </View>

        <ScrollView
          style={styles.content}
          contentContainerStyle={[styles.contentContainer, { paddingBottom: insets.bottom + 24 }]}
        >
          {/* 会員情報 */}
          <Text style={styles.sectionTitle}>会員情報</Text>
          <Card contentStyle={styles.card}>
            {isGuest ? (
              <View style={styles.listItem}>
                <Text style={styles.listItemValue}>ゲスト（登録していません）</Text>
                <Text style={styles.guestNote}>
                  アプリを消すと、ゲストの記録はたどれなくなります。登録すると、機種を変えても続きから遊べます。
                </Text>
              </View>
            ) : (
              <>
                {user?.username && (
                  <View style={styles.listItem}>
                    <Text style={styles.listItemLabel}>ユーザー名</Text>
                    <Text style={styles.listItemValue}>{user.username}</Text>
                  </View>
                )}
                {user?.email && (
                  <View style={[styles.listItem, user?.username ? styles.listItemDivider : null]}>
                    <Text style={styles.listItemLabel}>メールアドレス</Text>
                    <Text style={styles.listItemValue}>{user.email}</Text>
                  </View>
                )}
              </>
            )}
          </Card>

          {/* このアプリについて */}
          <Text style={styles.sectionTitle}>このアプリについて</Text>
          <Card contentStyle={styles.card}>
            <SettingsRow label="ご意見・ご要望を送る" onPress={() => setFeedbackVisible(true)} />
            <SettingsRow
              label="プライバシーポリシー"
              onPress={() => openLegalPage(PRIVACY_POLICY_URL)}
              accessibilityRole="link"
              divider
            />
            <SettingsRow
              label="利用規約"
              onPress={() => openLegalPage(TERMS_URL)}
              accessibilityRole="link"
              divider
            />
            <View
              style={[styles.listItem, styles.row, styles.listItemDivider]}
              accessible
              accessibilityLabel={`バージョン ${getAppVersionLabel()}`}
              testID="app-version"
            >
              <Text style={styles.listItemText}>バージョン</Text>
              <Text style={styles.versionText}>{getAppVersionLabel()}</Text>
            </View>
          </Card>

          {/* アカウント */}
          <Text style={styles.sectionTitle}>アカウント</Text>
          <Card contentStyle={styles.card}>
            {isGuest ? (
              <>
                <SettingsRow
                  label="アカウントを登録"
                  onPress={() => openAuthScreen('/(auth)/signup')}
                />
                <SettingsRow
                  label="ログイン"
                  onPress={() => openAuthScreen('/(auth)/login')}
                  divider
                />
                <SettingsRow
                  label="アカウントを削除"
                  onPress={handleDeleteAccount}
                  subtle
                  divider
                />
              </>
            ) : (
              <>
                <SettingsRow label="ログアウト" onPress={handleLogout} />
                <SettingsRow label="退会" onPress={handleDeleteAccount} subtle divider />
              </>
            )}
          </Card>

          {/* 開発用（DEVモードのみ） */}
          {__DEV__ && (
            <>
              <Text style={styles.sectionTitle}>開発用</Text>
              <Card contentStyle={styles.card}>
                <SettingsRow label="ストリークリセット" onPress={handleResetStreak} />
                <SettingsRow label="デモデータ設定" onPress={handleSetDemoData} divider />
              </Card>
            </>
          )}
        </ScrollView>
      </View>

      <FeedbackFormModal
        visible={feedbackVisible}
        onClose={() => setFeedbackVisible(false)}
        text={GENERAL_FEEDBACK_TEXT}
        required
        onSubmit={async (message) => {
          await sendGeneralFeedback(message)
        }}
      />
    </Modal>
  )
}

/** 設定の1行（押せる） */
function SettingsRow({
  label,
  onPress,
  subtle = false,
  divider = false,
  accessibilityRole = 'button',
}: {
  label: string
  onPress: () => void
  /** 退会など、目立たせない行 */
  subtle?: boolean
  /** 上に区切り線を引く */
  divider?: boolean
  /** ページを開く行は link */
  accessibilityRole?: 'button' | 'link'
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.listItem,
        styles.row,
        divider && styles.listItemDivider,
        pressed && styles.pressed,
      ]}
    >
      <Text style={subtle ? styles.subtleText : styles.listItemText}>{label}</Text>
      {!subtle && <ChevronIcon size={18} />}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: palette.cream,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingTop: 8,
    minHeight: 56,
  },
  headerTitle: {
    ...typography.title,
    fontSize: 20,
    color: palette.ink,
  },
  headerRight: {
    width: 44,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: spacing.screen,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.inkSub,
    marginTop: 18,
    marginBottom: 8,
    marginLeft: 4,
  },
  card: {
    paddingVertical: 0,
  },
  listItem: {
    paddingVertical: 14,
    minHeight: 52,
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  listItemDivider: {
    borderTopWidth: borderWidth.card,
    borderTopColor: palette.line,
  },
  pressed: {
    opacity: 0.6,
  },
  listItemLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.inkSub,
    marginBottom: 2,
  },
  listItemValue: {
    fontSize: 16,
    fontWeight: '700',
    color: palette.ink,
  },
  guestNote: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    color: palette.inkSub,
  },
  listItemText: {
    fontSize: 16,
    fontWeight: '700',
    color: palette.ink,
  },
  versionText: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.inkSub,
  },
  subtleText: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.inkSub,
    textDecorationLine: 'underline',
  },
})
