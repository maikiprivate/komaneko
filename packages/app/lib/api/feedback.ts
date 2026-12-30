/**
 * ご意見 API 関数
 */

import type { FeedbackRating } from '@komaneko/shared'
import { Platform } from 'react-native'

import { getAppVersion } from '../version/versionUtils'
import { apiRequest } from './client'

/** 送信結果 */
export interface FeedbackReceipt {
  id: string
  createdAt: string
}

/** 送った端末の情報（管理画面で読むとき、どの版の話かがわかるように） */
function clientInfo(): { appVersion: string; platform?: 'ios' | 'android' | 'web' } {
  const os = Platform.OS
  return {
    appVersion: getAppVersion(),
    ...(os === 'ios' || os === 'android' || os === 'web' ? { platform: os } : {}),
  }
}

/** 設定画面からご意見を送る */
export async function sendGeneralFeedback(message: string): Promise<FeedbackReceipt> {
  return apiRequest<FeedbackReceipt>('/api/feedback', {
    method: 'POST',
    body: { kind: 'general', message, ...clientInfo() },
  })
}

/** レッスンのあとに評価を送る（ひとことは任意） */
export async function sendLessonFeedback(request: {
  lessonId: string
  rating: FeedbackRating
  message?: string
}): Promise<FeedbackReceipt> {
  return apiRequest<FeedbackReceipt>('/api/feedback', {
    method: 'POST',
    body: { kind: 'lesson', ...request, ...clientInfo() },
  })
}

/** 送ったご意見に書き足す（評価の付け直し・ひとこと） */
export async function updateFeedback(
  id: string,
  request: { rating?: FeedbackRating; message?: string },
): Promise<FeedbackReceipt> {
  return apiRequest<FeedbackReceipt>(`/api/feedback/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: request,
  })
}
