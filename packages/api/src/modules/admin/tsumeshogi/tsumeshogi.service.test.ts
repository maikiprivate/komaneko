/**
 * 詰将棋 管理サービスのテスト（TDD）
 */

import type { Tsumeshogi } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { AdminTsumeshogiRepository } from './tsumeshogi.repository.js'
import { AdminTsumeshogiService, normalizeSfen } from './tsumeshogi.service.js'

const mockDate = new Date('2026-01-01')
const SFEN = '7nl/7k1/9/7G1/9/9/9/9/9 b G'

const makeProblem = (overrides: Partial<Tsumeshogi> = {}): Tsumeshogi => ({
  id: 't1',
  sfen: SFEN,
  moveCount: 1,
  problemNumber: 1,
  status: 'draft',
  solution: [],
  explanation: '',
  createdAt: mockDate,
  updatedAt: mockDate,
  ...overrides,
})

function createMockRepository(): AdminTsumeshogiRepository {
  return {
    findAll: vi.fn().mockResolvedValue([]),
    findById: vi.fn().mockResolvedValue(null),
    findBySfen: vi.fn().mockResolvedValue(null),
    findIdsByMoveCount: vi.fn().mockResolvedValue([]),
    getMaxProblemNumber: vi.fn().mockResolvedValue(0),
    getPlayStats: vi.fn().mockResolvedValue(new Map()),
    isInUse: vi.fn().mockResolvedValue(false),
    create: vi.fn().mockImplementation(async (data) => makeProblem({ ...data, id: 'new' })),
    update: vi.fn().mockImplementation(async (id, data) => makeProblem({ id, ...data })),
    delete: vi.fn().mockResolvedValue(undefined),
    renumber: vi.fn().mockResolvedValue(undefined),
    moveToMoveCount: vi.fn().mockImplementation(async (id, data) => makeProblem({ id, ...data })),
  }
}

describe('normalizeSfen', () => {
  it('末尾の手数と余分な空白を外す', () => {
    expect(normalizeSfen('  7nl/7k1/9/7G1/9/9/9/9/9   b G 1 ')).toBe(SFEN)
  })
  it('手数がなければそのまま', () => {
    expect(normalizeSfen(SFEN)).toBe(SFEN)
  })
})

describe('AdminTsumeshogiService', () => {
  let repo: AdminTsumeshogiRepository
  let service: AdminTsumeshogiService

  beforeEach(() => {
    repo = createMockRepository()
    service = new AdminTsumeshogiService(repo)
  })

  describe('list', () => {
    it('遊んだ人・解いた人の数を付ける（記録がなければ 0）', async () => {
      vi.mocked(repo.findAll).mockResolvedValue([
        makeProblem({ id: 'a' }),
        makeProblem({ id: 'b', problemNumber: 2 }),
      ])
      vi.mocked(repo.getPlayStats).mockResolvedValue(
        new Map([['a', { playedUsers: 3, solvedUsers: 2 }]]),
      )
      const result = await service.list({})
      expect(result.map((p) => [p.id, p.playedUsers, p.solvedUsers])).toEqual([
        ['a', 3, 2],
        ['b', 0, 0],
      ])
    })
  })

  describe('get', () => {
    it('なければ TSUMESHOGI_NOT_FOUND', async () => {
      await expect(service.get('x')).rejects.toMatchObject({ code: 'TSUMESHOGI_NOT_FOUND' })
    })
  })

  describe('create', () => {
    it('その手数の最後の番号の次に入れる', async () => {
      vi.mocked(repo.getMaxProblemNumber).mockResolvedValue(12)
      await service.create({
        sfen: `${SFEN} 1`,
        moveCount: 3,
        status: 'draft',
        solution: [],
        explanation: '',
      })
      expect(repo.getMaxProblemNumber).toHaveBeenCalledWith(3)
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ sfen: SFEN, moveCount: 3, problemNumber: 13 }),
      )
    })

    it('同じ局面があれば TSUMESHOGI_DUPLICATE_SFEN', async () => {
      vi.mocked(repo.findBySfen).mockResolvedValue(makeProblem())
      await expect(
        service.create({
          sfen: SFEN,
          moveCount: 1,
          status: 'draft',
          solution: [],
          explanation: '',
        }),
      ).rejects.toMatchObject({ code: 'TSUMESHOGI_DUPLICATE_SFEN' })
      expect(repo.create).not.toHaveBeenCalled()
    })
  })

  describe('update', () => {
    it('なければ TSUMESHOGI_NOT_FOUND', async () => {
      await expect(service.update('x', { status: 'published' })).rejects.toMatchObject({
        code: 'TSUMESHOGI_NOT_FOUND',
      })
    })

    it('ほかの問題と同じ局面にはできない', async () => {
      vi.mocked(repo.findById).mockResolvedValue(makeProblem({ id: 't1' }))
      vi.mocked(repo.findBySfen).mockResolvedValue(makeProblem({ id: 't2' }))
      await expect(service.update('t1', { sfen: SFEN })).rejects.toMatchObject({
        code: 'TSUMESHOGI_DUPLICATE_SFEN',
      })
    })

    it('自分と同じ局面ならそのまま更新できる', async () => {
      vi.mocked(repo.findById).mockResolvedValue(makeProblem({ id: 't1' }))
      vi.mocked(repo.findBySfen).mockResolvedValue(makeProblem({ id: 't1' }))
      await service.update('t1', { sfen: SFEN, explanation: '金を打つ' })
      expect(repo.update).toHaveBeenCalledWith('t1', { sfen: SFEN, explanation: '金を打つ' })
    })

    it('正解手順の長さが手数と合わなければ INVALID_INPUT', async () => {
      vi.mocked(repo.findById).mockResolvedValue(makeProblem({ moveCount: 3 }))
      await expect(service.update('t1', { solution: ['G*2c'] })).rejects.toMatchObject({
        code: 'INVALID_INPUT',
      })
    })

    it('手数を変えると、新しい手数の最後に移す', async () => {
      vi.mocked(repo.findById).mockResolvedValue(makeProblem({ moveCount: 1 }))
      await service.update('t1', { moveCount: 3, solution: [] })
      expect(repo.moveToMoveCount).toHaveBeenCalledWith('t1', { moveCount: 3, solution: [] }, 1)
      expect(repo.update).not.toHaveBeenCalled()
    })

    it('手数を変えるとき、前の正解手順が残って長さが合わなければ INVALID_INPUT', async () => {
      vi.mocked(repo.findById).mockResolvedValue(makeProblem({ moveCount: 1, solution: ['G*2c'] }))
      await expect(service.update('t1', { moveCount: 3 })).rejects.toMatchObject({
        code: 'INVALID_INPUT',
      })
    })
  })

  describe('delete', () => {
    it('遊んだ記録があれば TSUMESHOGI_IN_USE（消さない）', async () => {
      vi.mocked(repo.findById).mockResolvedValue(makeProblem())
      vi.mocked(repo.isInUse).mockResolvedValue(true)
      await expect(service.delete('t1')).rejects.toMatchObject({ code: 'TSUMESHOGI_IN_USE' })
      expect(repo.delete).not.toHaveBeenCalled()
    })

    it('消したあと、その手数の番号を詰め直す', async () => {
      vi.mocked(repo.findById).mockResolvedValue(makeProblem({ moveCount: 3 }))
      vi.mocked(repo.findIdsByMoveCount).mockResolvedValue(['a', 'b'])
      await service.delete('t1')
      expect(repo.delete).toHaveBeenCalledWith('t1')
      expect(repo.renumber).toHaveBeenCalledWith(3, ['a', 'b'])
    })
  })

  describe('reorder', () => {
    it('その手数の問題をすべて並べれば番号を振り直す', async () => {
      vi.mocked(repo.findIdsByMoveCount).mockResolvedValue(['a', 'b', 'c'])
      await service.reorder({ moveCount: 3, orderedIds: ['c', 'a', 'b'] })
      expect(repo.renumber).toHaveBeenCalledWith(3, ['c', 'a', 'b'])
    })

    it('足りない・ほかの手数の ID・重なりがあれば INVALID_INPUT', async () => {
      vi.mocked(repo.findIdsByMoveCount).mockResolvedValue(['a', 'b', 'c'])
      for (const ids of [
        ['a', 'b'],
        ['a', 'b', 'x'],
        ['a', 'a', 'b'],
      ]) {
        await expect(service.reorder({ moveCount: 3, orderedIds: ids })).rejects.toMatchObject({
          code: 'INVALID_INPUT',
        })
      }
      expect(repo.renumber).not.toHaveBeenCalled()
    })
  })
})
