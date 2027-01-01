import { describe, expect, it } from 'vitest'

import {
  formatDate,
  formatDateTime,
  formatRate,
  formatRelative,
  formatUntil,
  nextSort,
  parseUsersQuery,
  rateOf,
  tsumeshogiLabel,
} from './format'

describe('parseUsersQuery', () => {
  it('既定は登録の新しい順・1ページ目', () => {
    expect(parseUsersQuery(new URLSearchParams())).toEqual({
      sort: 'createdAt',
      order: 'desc',
      page: 1,
      perPage: 20,
    })
  })

  it('URL の条件を読み、知らない値は既定にする', () => {
    expect(
      parseUsersQuery(new URLSearchParams('q=%20taro%20&sort=lastActiveAt&order=asc&page=3')),
    ).toEqual({ q: 'taro', sort: 'lastActiveAt', order: 'asc', page: 3, perPage: 20 })
    expect(parseUsersQuery(new URLSearchParams('sort=hearts&order=x&page=-1'))).toMatchObject({
      sort: 'createdAt',
      order: 'desc',
      page: 1,
    })
  })
})

describe('parseUsersQuery（ゲストの絞り込み）', () => {
  it('ゲストだけ・登録した人だけを読み、知らない値は付けない（すべて）', () => {
    expect(parseUsersQuery(new URLSearchParams('kind=guest')).kind).toBe('guest')
    expect(parseUsersQuery(new URLSearchParams('kind=registered')).kind).toBe('registered')
    expect(parseUsersQuery(new URLSearchParams('kind=all'))).not.toHaveProperty('kind')
  })
})

describe('nextSort', () => {
  it('同じ項目ならむきを変える', () => {
    expect(nextSort({ sort: 'createdAt', order: 'desc' }, 'createdAt')).toEqual({
      sort: 'createdAt',
      order: 'asc',
    })
  })
  it('ちがう項目なら、日時は新しい順・名前は昇順から', () => {
    expect(nextSort({ sort: 'createdAt', order: 'asc' }, 'lastActiveAt').order).toBe('desc')
    expect(nextSort({ sort: 'createdAt', order: 'desc' }, 'username').order).toBe('asc')
  })
})

describe('日時の表示', () => {
  it('日本時間で出す', () => {
    expect(formatDate('2026-12-30T15:30:00Z')).toBe('2026/12/31')
    expect(formatDateTime('2026-12-30T15:30:00Z')).toBe('2026/12/31 00:30')
    expect(formatDate(null)).toBe('—')
  })

  it('どれくらい前か', () => {
    const now = new Date('2026-12-31T03:00:00Z')
    expect(formatRelative('2026-12-31T02:59:30Z', now)).toBe('たった今')
    expect(formatRelative('2026-12-31T02:15:00Z', now)).toBe('45分前')
    expect(formatRelative('2026-12-30T22:00:00Z', now)).toBe('5時間前')
    expect(formatRelative('2026-12-28T03:00:00Z', now)).toBe('3日前')
    expect(formatRelative('2026-10-01T03:00:00Z', now)).toBe('2026/10/01')
    expect(formatRelative(null, now)).toBe('—')
  })

  it('次の回復まで', () => {
    const now = new Date('2026-12-31T03:00:00Z')
    expect(formatUntil(null, now)).toBe('満タン')
    expect(formatUntil('2026-12-31T03:42:00Z', now)).toBe('あと42分')
    expect(formatUntil('2026-12-31T04:05:00Z', now)).toBe('あと1時間5分')
    expect(formatUntil('2026-12-31T04:00:00Z', now)).toBe('あと1時間')
    expect(formatUntil('2026-12-31T02:00:00Z', now)).toBe('まもなく')
  })
})

describe('正解率・問題の名前', () => {
  it('正解率', () => {
    expect(formatRate(rateOf(3, 4))).toBe('75%')
    expect(formatRate(rateOf(0, 0))).toBe('—')
  })
  it('詰将棋の問題', () => {
    expect(tsumeshogiLabel({ moveCount: 3, problemNumber: 12 })).toBe('3手詰 #12')
    expect(tsumeshogiLabel({ moveCount: null, problemNumber: null })).toBe('（今はない問題）')
  })
})
