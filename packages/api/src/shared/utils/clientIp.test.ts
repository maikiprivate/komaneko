import { describe, expect, it } from 'vitest'

import { getClientIp, isBehindFlyProxy } from './clientIp.js'

const req = (headers: Record<string, string | string[]>, ip = '172.16.0.2') => ({ headers, ip })

describe('getClientIp', () => {
  it('Fly の後ろでは Fly-Client-IP を使う', () => {
    expect(getClientIp(req({ 'fly-client-ip': '203.0.113.7' }), true)).toBe('203.0.113.7')
    expect(getClientIp(req({ 'fly-client-ip': '2001:db8::1' }), true)).toBe('2001:db8::1')
  })

  it('Fly の外では Fly-Client-IP を無視する', () => {
    expect(getClientIp(req({ 'fly-client-ip': '203.0.113.7' }), false)).toBe('172.16.0.2')
  })

  it('X-Forwarded-For は使わない', () => {
    expect(getClientIp(req({ 'x-forwarded-for': '198.51.100.1' }), true)).toBe('172.16.0.2')
  })

  it('IP でない値・2つ以上のヘッダーは使わない', () => {
    expect(getClientIp(req({ 'fly-client-ip': 'evil' }), true)).toBe('172.16.0.2')
    expect(getClientIp(req({ 'fly-client-ip': ['203.0.113.1', '203.0.113.2'] }), true)).toBe(
      '172.16.0.2',
    )
  })
})

describe('isBehindFlyProxy', () => {
  it('FLY_APP_NAME があるときだけ true', () => {
    expect(isBehindFlyProxy({ FLY_APP_NAME: 'komaneko-api' })).toBe(true)
    expect(isBehindFlyProxy({})).toBe(false)
  })
})
