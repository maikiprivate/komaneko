import type { ReactNode } from 'react'
/**
 * React Router設定
 */
import { Navigate, createBrowserRouter } from 'react-router-dom'
import { Layout } from './components/Layout'
import { useAuth } from './hooks/useAuth'
import { isKifuMenuEnabled } from './lib/kifu/kifu'
import { AppVersion } from './pages/AppVersion'
import { Backup } from './pages/Backup'
import { Dashboard } from './pages/Dashboard'
import { Feedback } from './pages/Feedback'
import { Login } from './pages/Login'
import { SkipTest } from './pages/SkipTest'
import { KifuImport } from './pages/kifu/KifuImport'
import { KifuList } from './pages/kifu/KifuList'
import { KifuView } from './pages/kifu/KifuView'
import { LessonList } from './pages/lesson/LessonList'
import { LessonOverview } from './pages/lesson/LessonOverview'
import { LessonPlayer } from './pages/lesson/LessonPlayer'
import { ProblemEdit } from './pages/lesson/ProblemEdit'
import { TsumeshogiEdit } from './pages/tsumeshogi/TsumeshogiEdit'
import { TsumeshogiList } from './pages/tsumeshogi/TsumeshogiList'
import { UserDetail } from './pages/users/UserDetail'
import { UserList } from './pages/users/UserList'

/**
 * 認証必須ルートのラッパー
 */
function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-gray-500">読み込み中...</div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

/**
 * ログイン済みならリダイレクト
 */
function GuestRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-gray-500">読み込み中...</div>
      </div>
    )
  }

  if (user) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}

export const router = createBrowserRouter([
  {
    path: '/login',
    element: (
      <GuestRoute>
        <Login />
      </GuestRoute>
    ),
  },
  {
    path: '/',
    element: (
      <ProtectedRoute>
        <Layout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: <Dashboard />,
      },
      {
        path: 'tsumeshogi',
        element: <TsumeshogiList />,
      },
      {
        path: 'tsumeshogi/new',
        element: <TsumeshogiEdit />,
      },
      {
        path: 'tsumeshogi/:id',
        element: <TsumeshogiEdit />,
      },
      {
        path: 'lessons',
        element: <LessonList />,
      },
      {
        path: 'lessons/overview',
        element: <LessonOverview />,
      },
      {
        path: 'lessons/play/:lessonId',
        element: <LessonPlayer />,
      },
      {
        path: 'lessons/problems/:lessonId',
        element: <ProblemEdit />,
      },
      // 参考棋譜は手元だけ（本番の API につないでいるときは出さない）
      ...(isKifuMenuEnabled()
        ? [
            { path: 'kifu', element: <KifuList /> },
            { path: 'kifu/import', element: <KifuImport /> },
            { path: 'kifu/:id', element: <KifuView /> },
          ]
        : []),
      {
        path: 'app-version',
        element: <AppVersion />,
      },
      {
        path: 'backup',
        element: <Backup />,
      },
      {
        path: 'feedback',
        element: <Feedback />,
      },
      {
        path: 'skip-test',
        element: <SkipTest />,
      },
      {
        path: 'users',
        element: <UserList />,
      },
      {
        path: 'users/:userId',
        element: <UserDetail />,
      },
    ],
  },
])
