import { Redirect, Tabs } from 'expo-router'
import { useEffect, useState } from 'react'

import { TabBar } from '@/components/ui/TabBar'
import { useTheme } from '@/components/useTheme'
import { useAuth } from '@/lib/auth/AuthContext'
import { isExperienceQuestionPending } from '@/lib/skipTest/experience'

/**
 * タブ（ホーム・駒塾・詰将棋）
 *
 * ヘッダーは各画面が ScreenHeader で描く（帯なし・クリームの背景で全タブ共通）。
 * タブバーは components/ui/TabBar。
 */
export default function TabLayout() {
  const { palette } = useTheme()
  const { isAuthenticated, isLoading } = useAuth()

  // 新規登録のあと、まだ答えていなければ「将棋はどのくらい知ってる？」を出す（読み終わるまで null）
  const [experiencePending, setExperiencePending] = useState<boolean | null>(null)
  useEffect(() => {
    if (isLoading || !isAuthenticated) return
    let cancelled = false
    isExperienceQuestionPending().then((pending) => {
      if (!cancelled) setExperiencePending(pending)
    })
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, isLoading])

  // 認証状態の読み込み中は何も表示しない
  if (isLoading) {
    return null
  }

  // 未認証の場合はウェルカム画面へリダイレクト
  if (!isAuthenticated) {
    return <Redirect href="/(auth)" />
  }

  if (experiencePending === null) {
    return null
  }
  if (experiencePending) {
    return <Redirect href="/onboarding/experience" />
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
