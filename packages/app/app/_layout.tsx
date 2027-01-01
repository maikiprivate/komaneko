import {
  ZenMaruGothic_500Medium,
  ZenMaruGothic_700Bold,
  ZenMaruGothic_900Black,
} from '@expo-google-fonts/zen-maru-gothic'
import { useFonts } from 'expo-font'
import { type ErrorBoundaryProps, ErrorBoundary as RouterErrorBoundary, Stack } from 'expo-router'
import { DefaultTheme, ThemeProvider } from 'expo-router/react-navigation'
import * as SplashScreen from 'expo-splash-screen'
import { useEffect, useState } from 'react'
import 'react-native-reanimated'

import { ForceUpdateModal } from '@/components/ForceUpdateModal'
import { useTheme } from '@/components/useTheme'
import Colors from '@/constants/Colors'
import { fontFamily } from '@/constants/Theme'
import { getStreak } from '@/lib/api/learning'
import { AuthProvider, useAuth } from '@/lib/auth/AuthContext'
import { initErrorReporting, reportError } from '@/lib/monitoring/errorReporting'
import { preloadPieceImages } from '@/lib/shogi/preloadPieceImages'
import { saveStreakData } from '@/lib/streak/streakStorage'
import { useAppUpdateCheck } from '@/lib/version/useAppUpdateCheck'

/** ナビゲーションの背景もクリームにそろえる（画面遷移中に白が見えないように） */
const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: Colors.palette.cream,
    card: Colors.palette.cream,
    text: Colors.palette.ink,
    border: Colors.palette.line,
    primary: Colors.palette.orange,
  },
}

// 落ちたときのエラーを Sentry に送る（EXPO_PUBLIC_SENTRY_DSN がないときは何もしない）
initErrorReporting()

/** 画面で落ちたエラーを Sentry に送ってから、expo-router のエラー画面を出す */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  useEffect(() => {
    reportError(props.error)
  }, [props.error])
  return <RouterErrorBoundary {...props} />
}

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync()

export default function RootLayout() {
  const [loaded, error] = useFonts({
    // キーは constants/Theme.ts の fontFamily と同じ名前にする
    ZenMaruGothic_500Medium,
    ZenMaruGothic_700Bold,
    ZenMaruGothic_900Black,
  })
  // 駒の画像もスプラッシュのあいだに読んでおく（Expo Go で駒が遅れて出ないように）
  const [piecesReady, setPiecesReady] = useState(false)
  useEffect(() => {
    preloadPieceImages().then(() => setPiecesReady(true))
  }, [])

  // Expo Router uses Error Boundaries to catch errors in the navigation tree.
  useEffect(() => {
    if (error) throw error
  }, [error])

  if (!loaded || !piecesReady) {
    return null
  }

  return (
    <AuthProvider>
      <RootLayoutNav />
    </AuthProvider>
  )
}

function RootLayoutNav() {
  const { palette } = useTheme()
  const { isLoading, isAuthenticated, user } = useAuth()
  const userId = user?.userId

  // 強制アップデート: 起動したとき・前面に戻ったときに確かめる（ログインの前・ゲストでも）
  useAppUpdateCheck()

  // 認証状態の読み込みが完了したらスプラッシュを非表示
  useEffect(() => {
    if (!isLoading) {
      SplashScreen.hideAsync()
    }
  }, [isLoading])

  // アプリ起動時にサーバーと同期（認証時と、ゲストからほかのアカウントに切りかえたとき）
  useEffect(() => {
    const syncStreak = async () => {
      try {
        const apiData = await getStreak()
        await saveStreakData({
          currentCount: apiData.currentCount,
          longestCount: apiData.longestCount,
          lastActiveDate: apiData.lastActiveDate,
          completedDates: apiData.completedDates,
        })
      } catch {
        // オフライン時は何もしない（キャッシュを使用）
      }
    }
    if (isAuthenticated && userId) {
      syncStreak()
    }
  }, [isAuthenticated, userId])

  // 認証状態の読み込み中は何も表示しない（スプラッシュを維持）
  if (isLoading) {
    return null
  }

  // 戻る付きの画面のヘッダー: 帯なし（クリームの背景に、こげ茶の見出し）
  const stackHeaderOptions = {
    headerStyle: { backgroundColor: palette.cream },
    headerShadowVisible: false,
    headerTintColor: palette.ink,
    headerTitleStyle: { fontFamily: fontFamily.black, fontSize: 18, color: palette.ink },
    headerBackButtonDisplayMode: 'minimal' as const,
    contentStyle: { backgroundColor: palette.cream },
  }

  // 常に同じStack構造をレンダリング
  // 認証ガードは各グループのネストレイアウトで行う
  return (
    <ThemeProvider value={navigationTheme}>
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.cream } }}
      >
        <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
        <Stack.Screen name="(auth)" options={{ animation: 'none' }} />
        <Stack.Screen
          name="tsumeshogi/[id]"
          options={{ ...stackHeaderOptions, headerShown: true, title: '詰将棋' }}
        />
        <Stack.Screen
          name="daily/index"
          options={{ ...stackHeaderOptions, headerShown: true, title: '今日の1問' }}
        />
        <Stack.Screen
          name="vs-cpu/index"
          options={{ ...stackHeaderOptions, headerShown: true, title: '駒猫と対局' }}
        />
        <Stack.Screen
          name="vs-cpu/play"
          options={{
            ...stackHeaderOptions,
            headerShown: true,
            title: '駒猫と対局',
            // 対局中にスワイプで戻って対局が消えないように
            gestureEnabled: false,
          }}
        />
        <Stack.Screen
          name="skip-test/[courseId]"
          options={{ ...stackHeaderOptions, headerShown: true, title: '飛び級テスト' }}
        />
        <Stack.Screen
          name="onboarding/experience"
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen name="lesson/[courseId]/index" options={{ headerShown: false }} />
        <Stack.Screen
          name="lesson/[courseId]/[lessonId]"
          options={{
            headerShown: false,
          }}
        />
      </Stack>
      <ForceUpdateModal />
    </ThemeProvider>
  )
}
