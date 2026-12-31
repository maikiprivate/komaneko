/**
 * 詰将棋 管理サービス
 *
 * - 一覧（遊んだ人・解いた人の数つき）・取得・作成・更新・削除・並べ替え
 * - 問題番号は手数ごとに 1 から連番（アプリの一覧の並び順）。削除・手数の変更で詰め直す
 * - 遊んだ記録・今日の1問で使った問題は削除しない（記録を消さないため。アーカイブにする）
 */

import type { Tsumeshogi } from '@prisma/client'

import { AppError } from '../../../shared/errors/AppError.js'
import type { AdminTsumeshogiRepository, UpdateTsumeshogiData } from './tsumeshogi.repository.js'
import type {
  CreateTsumeshogiInput,
  ListTsumeshogiQuery,
  ReorderTsumeshogiInput,
  UpdateTsumeshogiInput,
} from './tsumeshogi.schema.js'

export interface AdminTsumeshogiItem extends Tsumeshogi {
  playedUsers: number
  solvedUsers: number
}

/** SFEN の空白をそろえ、末尾の手数を外す（DB の SFEN は手数なし） */
export function normalizeSfen(sfen: string): string {
  const parts = sfen.trim().split(/\s+/)
  if (parts.length >= 4 && /^\d+$/.test(parts[parts.length - 1]!)) parts.pop()
  return parts.join(' ')
}

export class AdminTsumeshogiService {
  constructor(private readonly repository: AdminTsumeshogiRepository) {}

  async list(filter: ListTsumeshogiQuery): Promise<AdminTsumeshogiItem[]> {
    const problems = await this.repository.findAll(filter)
    const stats = await this.repository.getPlayStats(
      filter.moveCount !== undefined || filter.status !== undefined
        ? problems.map((p) => p.id)
        : undefined,
    )
    return problems.map((p) => ({
      ...p,
      playedUsers: stats.get(p.id)?.playedUsers ?? 0,
      solvedUsers: stats.get(p.id)?.solvedUsers ?? 0,
    }))
  }

  async get(id: string): Promise<AdminTsumeshogiItem> {
    const problem = await this.repository.findById(id)
    if (!problem) throw new AppError('TSUMESHOGI_NOT_FOUND')
    const stats = (await this.repository.getPlayStats([id])).get(id)
    return {
      ...problem,
      playedUsers: stats?.playedUsers ?? 0,
      solvedUsers: stats?.solvedUsers ?? 0,
    }
  }

  async create(input: CreateTsumeshogiInput): Promise<Tsumeshogi> {
    const sfen = normalizeSfen(input.sfen)
    if (await this.repository.findBySfen(sfen)) throw new AppError('TSUMESHOGI_DUPLICATE_SFEN')
    const max = await this.repository.getMaxProblemNumber(input.moveCount)
    return this.repository.create({ ...input, sfen, problemNumber: max + 1 })
  }

  async update(id: string, input: UpdateTsumeshogiInput): Promise<Tsumeshogi> {
    const current = await this.repository.findById(id)
    if (!current) throw new AppError('TSUMESHOGI_NOT_FOUND')

    const data: UpdateTsumeshogiData = { ...input }
    if (input.sfen !== undefined) {
      data.sfen = normalizeSfen(input.sfen)
      const same = await this.repository.findBySfen(data.sfen)
      if (same && same.id !== id) throw new AppError('TSUMESHOGI_DUPLICATE_SFEN')
    }

    const moveCount = input.moveCount ?? current.moveCount
    const solution = input.solution ?? current.solution
    if (solution.length > 0 && solution.length !== moveCount) {
      throw new AppError('INVALID_INPUT', {
        errors: { solution: ['正解手順の手数が問題の手数と合いません'] },
      })
    }

    if (input.moveCount !== undefined && input.moveCount !== current.moveCount) {
      return this.repository.moveToMoveCount(
        id,
        { ...data, moveCount: input.moveCount },
        current.moveCount,
      )
    }
    return this.repository.update(id, data)
  }

  async delete(id: string): Promise<void> {
    const current = await this.repository.findById(id)
    if (!current) throw new AppError('TSUMESHOGI_NOT_FOUND')
    if (await this.repository.isInUse(id)) throw new AppError('TSUMESHOGI_IN_USE')
    await this.repository.delete(id)
    const rest = await this.repository.findIdsByMoveCount(current.moveCount)
    await this.repository.renumber(current.moveCount, rest)
  }

  async reorder(input: ReorderTsumeshogiInput): Promise<void> {
    const existing = await this.repository.findIdsByMoveCount(input.moveCount)
    const given = new Set(input.orderedIds)
    const valid =
      given.size === input.orderedIds.length &&
      given.size === existing.length &&
      existing.every((id) => given.has(id))
    if (!valid) {
      throw new AppError('INVALID_INPUT', {
        errors: { orderedIds: ['その手数の問題を、重ならずにすべて並べてください'] },
      })
    }
    await this.repository.renumber(input.moveCount, input.orderedIds)
  }
}
