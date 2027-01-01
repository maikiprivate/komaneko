/**
 * 使われなくなったゲストの掃除のテスト
 */

import { describe, expect, it, vi } from 'vitest'

import type { PrismaClient } from '@prisma/client'
import { GUEST_RETENTION_DAYS, cleanupStaleGuests, staleGuestWhere } from './guestCleanup.js'

const NOW = new Date('2027-07-01T00:00:00Z')
const CUTOFF = new Date(NOW.getTime() - GUEST_RETENTION_DAYS * 24 * 60 * 60 * 1000)

describe('staleGuestWhere', () => {
  it('ゲストで、最後に使ってから（なければ作ってから）180日たった人だけ', () => {
    expect(staleGuestWhere(NOW)).toEqual({
      isAnonymous: true,
      email: null,
      OR: [{ lastActiveAt: { lt: CUTOFF } }, { lastActiveAt: null, createdAt: { lt: CUTOFF } }],
    })
  })
})

describe('cleanupStaleGuests', () => {
  function makePrisma() {
    return {
      user: {
        count: vi.fn().mockResolvedValue(3),
        deleteMany: vi.fn().mockResolvedValue({ count: 3 }),
      },
    }
  }

  it('既定は数えるだけで、消さない', async () => {
    const prisma = makePrisma()
    const count = await cleanupStaleGuests(prisma as unknown as PrismaClient, { now: NOW })
    expect(count).toBe(3)
    expect(prisma.user.deleteMany).not.toHaveBeenCalled()
  })

  it('apply のときは消す', async () => {
    const prisma = makePrisma()
    const count = await cleanupStaleGuests(prisma as unknown as PrismaClient, {
      now: NOW,
      apply: true,
    })
    expect(count).toBe(3)
    expect(prisma.user.deleteMany).toHaveBeenCalledWith({ where: staleGuestWhere(NOW) })
  })
})
