/**
 * 強制アップデート（アプリの版）API 用 Zod スキーマと型
 */

import {
  APP_PLATFORMS,
  APP_STORE_URL_MAX_LENGTH,
  APP_VERSION_MESSAGE_MAX_LENGTH,
  appVersionPolicyError,
  isAppVersionString,
} from '@komaneko/shared'
import { z } from 'zod'

/** 空の文字（前後の空白だけも）は null に */
function nullableTrimmed(max: number) {
  return z
    .string()
    .max(max * 4)
    .nullable()
    .transform((value) => {
      const trimmed = value?.trim() ?? ''
      return trimmed === '' ? null : trimmed
    })
}

const versionSchema = nullableTrimmed(32).refine(
  (value) => value === null || isAppVersionString(value),
  { message: '版は 1.2.3 のように数字と点で書いてください' },
)

export const platformSchema = z.enum(APP_PLATFORMS)

/** GET /api/app-version のクエリ */
export const appVersionQuerySchema = z.object({ platform: platformSchema })

/** PUT /api/admin/app-version/:platform の本文（4つの値をまとめて書く。null で消す） */
export const updateAppVersionSettingSchema = z
  .object({
    minVersion: versionSchema,
    recommendedVersion: versionSchema,
    storeUrl: nullableTrimmed(APP_STORE_URL_MAX_LENGTH).refine(
      (value) => {
        if (value === null) return true
        if (value.length > APP_STORE_URL_MAX_LENGTH) return false
        try {
          const url = new URL(value)
          return url.protocol === 'https:' && url.hostname !== ''
        } catch {
          return false
        }
      },
      {
        message: `ストアの URL は https:// で始まる${APP_STORE_URL_MAX_LENGTH}文字までの URL です`,
      },
    ),
    message: nullableTrimmed(APP_VERSION_MESSAGE_MAX_LENGTH).refine(
      (value) => value === null || [...value].length <= APP_VERSION_MESSAGE_MAX_LENGTH,
      { message: `文は${APP_VERSION_MESSAGE_MAX_LENGTH}文字までです` },
    ),
  })
  .superRefine((value, ctx) => {
    const error = appVersionPolicyError(value.minVersion, value.recommendedVersion)
    if (error) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['recommendedVersion'], message: error })
    }
  })

export type UpdateAppVersionSettingInput = z.infer<typeof updateAppVersionSettingSchema>
