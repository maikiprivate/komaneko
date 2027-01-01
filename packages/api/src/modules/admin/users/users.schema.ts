/**
 * ユーザー 管理API 用 Zod スキーマと型
 */

import { z } from 'zod'

/** 一覧で並べ替えられる項目（DB で並べ替えられるものだけ） */
export const USER_SORT_KEYS = ['createdAt', 'lastActiveAt', 'username'] as const
export type UserSortKey = (typeof USER_SORT_KEYS)[number]

/** 一覧の絞り込み（すべて・登録した人・ゲスト） */
export const USER_KIND_FILTERS = ['all', 'registered', 'guest'] as const
export type UserKindFilter = (typeof USER_KIND_FILTERS)[number]

/** 一覧の1ページの既定の件数・上限 */
export const USERS_DEFAULT_PER_PAGE = 20
export const USERS_MAX_PER_PAGE = 100

export const listUsersQuerySchema = z.object({
  /** 名前・メールの一部（大文字・小文字を区別しない） */
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => (v ? v : undefined)),
  /** 登録した人だけ・ゲストだけ（省略はすべて） */
  kind: z.enum(USER_KIND_FILTERS).default('all'),
  sort: z.enum(USER_SORT_KEYS).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(USERS_MAX_PER_PAGE).default(USERS_DEFAULT_PER_PAGE),
})

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>

export const userIdParamsSchema = z.object({
  userId: z.string().uuid(),
})
