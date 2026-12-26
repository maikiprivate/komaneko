import { Redirect, Tabs } from 'expo-router'

import { TabBar } from '@/components/ui/TabBar'
import { useTheme } from '@/components/useTheme'
import { useAuth } from '@/lib/auth/AuthContext'

/**
 * タブ（ホーム・駒塾・詰将棋）
 *
 * ヘッダーは各画面が ScreenHeader で描く（帯なし・クリームの背景で全タブ共通）。
 * タブバーは components/ui/TabBar。
 */
export default function TabLayout() {
  const { palette } = useTheme()
  const { isAuthenticated, isLoading } = useAuth()

  // 認証状態の読み込み中は何も表示しない
  if (isLoading) {
    return null
  }

  // 未認証の場合はウェルカム画面へリダイレクト
  if (!isAuthenticated) {
    return <Redirect href="/(auth)" />
  }

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: palette.cream },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'ホーム' }} />
      <Tabs.Screen name="lesson" options={{ title: '駒塾' }} />
      <Tabs.Screen name="tsumeshogi" options={{ title: '詰将棋' }} />
    </Tabs>
  )
}
