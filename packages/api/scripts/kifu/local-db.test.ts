import { describe, expect, it } from 'vitest'

import { isLocalDatabaseUrl } from './local-db.js'

describe('isLocalDatabaseUrl', () => {
  it('localhost・127.0.0.1・::1 だけ手元とみなす', () => {
    expect(isLocalDatabaseUrl('postgresql://me@localhost:5432/komaneko_kifu')).toBe(true)
    expect(isLocalDatabaseUrl('postgresql://me@127.0.0.1/komaneko_kifu')).toBe(true)
    expect(isLocalDatabaseUrl('postgresql://me@[::1]/komaneko_kifu')).toBe(true)
    expect(isLocalDatabaseUrl('postgresql://me@komaneko-db.flycast:5432/x')).toBe(false)
    expect(isLocalDatabaseUrl(undefined)).toBe(false)
    expect(isLocalDatabaseUrl('not a url')).toBe(false)
  })
})
