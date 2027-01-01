/**
 * 強制アップデート（アプリの版）サービスのテスト
 */

import { describe, expect, it, vi } from 'vitest'

import type { AppVersionRepository, AppVersionSettingRecord } from './app-version.repository.js'
import { AppVersionService } from './app-version.service.js'

const updatedAt = new Date('2027-01-01T00:00:00Z')
const admin = { id: 'admin-1', username: 'owner', email: 'owner@example.com' }

function record(overrides: Partial<AppVersionSettingRecord> = {}): AppVersionSettingRecord {
  return {
    platform: 'ios',
    minVersion: '1.1.0',
    recommendedVersion: '1.2.0',
    storeUrl: 'https://apps.apple.com/app/id123',
    message: 'たいせつな直しがあるにゃ',
    updatedAt,
    updatedBy: admin,
    ...overrides,
  }
}

function makeRepository(overrides: Partial<AppVersionRepository> = {}): AppVersionRepository {
  return {
    findByPlatform: vi.fn().mockResolvedValue(null),
    findAll: vi.fn().mockResolvedValue([]),
    upsert: vi.fn(),
    ...overrides,
  }
}

describe('AppVersionService.getPolicy', () => {
  it('まだ決めていなければ全部 null（何も求めない）', async () => {
    const service = new AppVersionService(makeRepository())
    await expect(service.getPolicy('android')).resolves.toEqual({
      platform: 'android',
      minVersion: null,
      recommendedVersion: null,
      storeUrl: null,
      message: null,
    })
  })

  it('決めた値を返す（変えた人・時刻は出さない）', async () => {
    const findByPlatform = vi.fn().mockResolvedValue(record())
    const service = new AppVersionService(makeRepository({ findByPlatform }))
    const policy = await service.getPolicy('ios')
    expect(findByPlatform).toHaveBeenCalledWith('ios')
    expect(policy).toEqual({
      platform: 'ios',
      minVersion: '1.1.0',
      recommendedVersion: '1.2.0',
      storeUrl: 'https://apps.apple.com/app/id123',
      message: 'たいせつな直しがあるにゃ',
    })
    expect(policy).not.toHaveProperty('updatedBy')
  })
})

describe('AppVersionService.listForAdmin', () => {
  it('行がなくても ios・android の順に両方出す', async () => {
    const findAll = vi
      .fn()
      .mockResolvedValue([record({ platform: 'android', storeUrl: null, message: null })])
    const service = new AppVersionService(makeRepository({ findAll }))
    const list = await service.listForAdmin()
    expect(list.map((s) => s.platform)).toEqual(['ios', 'android'])
    expect(list[0]).toEqual({
      platform: 'ios',
      minVersion: null,
      recommendedVersion: null,
      storeUrl: null,
      message: null,
      updatedAt: null,
      updatedBy: null,
    })
    expect(list[1]).toMatchObject({ platform: 'android', minVersion: '1.1.0', updatedBy: admin })
  })
})

describe('AppVersionService.update', () => {
  it('変えた管理者を控えて書く', async () => {
    const values = {
      minVersion: '1.0.0',
      recommendedVersion: null,
      storeUrl: null,
      message: null,
    }
    const upsert = vi.fn().mockResolvedValue(record({ ...values, platform: 'android' }))
    const service = new AppVersionService(makeRepository({ upsert }))
    const result = await service.update('android', values, 'admin-1')
    expect(upsert).toHaveBeenCalledWith('android', values, 'admin-1')
    expect(result).toMatchObject({ platform: 'android', minVersion: '1.0.0', updatedAt })
  })
})
