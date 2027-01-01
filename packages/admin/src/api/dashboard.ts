/**
 * ダッシュボード 管理APIクライアント
 */

import { apiRequest } from './client'

/** 1日分の推移 */
export interface TrendDay {
  /** JST の YYYY-MM-DD */
  date: string
  activeUsers: number
  signups: number
  lessonCompletions: number
  dailyAttempts: number
  dailyCorrect: number
}

export interface DashboardStats {
  /** 今日（JST の YYYY-MM-DD） */
  today: string
  /** total・today などはゲストも含めた数。registered・guests は今の内訳 */
  users: {
    total: number
    today: number
    yesterday: number
    last7Days: number
    prev7Days: number
    registered: number
    guests: number
    /** 今日始めた人のうち、いまゲストの人 */
    guestsToday: number
  }
  activeUsers: { today: number; yesterday: number; last7Days: number; prev7Days: number }
  daily: {
    attempts: number
    correct: number
    correctRate: number | null
    yesterdayAttempts: number
    yesterdayCorrectRate: number | null
  }
  lessons: { completionsToday: number; completionsYesterday: number; usersToday: number }
  feedback: { today: number; last7Days: number }
  content: {
    tsumeshogi: { total: number; published: number }
    courses: number
    publishedCourses: number
    lessons: number
  }
  /** 日ごとの推移（古い順、30日。最後が今日） */
  trend: TrendDay[]
}

export async function getDashboardStats(): Promise<DashboardStats> {
  return apiRequest<DashboardStats>('/api/admin/dashboard')
}
