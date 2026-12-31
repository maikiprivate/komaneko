/**
 * ダッシュボード 管理APIクライアント
 */

import { apiRequest } from './client'

export interface DashboardStats {
  /** 今日（JST の YYYY-MM-DD） */
  today: string
  users: { total: number; today: number; last7Days: number }
  activeUsers: { today: number; last7Days: number }
  daily: { attempts: number; correct: number; correctRate: number | null }
  lessons: { completionsToday: number; usersToday: number }
  feedback: { today: number; last7Days: number }
  content: {
    tsumeshogi: { total: number; published: number }
    courses: number
    publishedCourses: number
    lessons: number
  }
}

export async function getDashboardStats(): Promise<DashboardStats> {
  return apiRequest<DashboardStats>('/api/admin/dashboard')
}
