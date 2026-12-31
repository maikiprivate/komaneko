import { describe, expect, it } from 'vitest'

import { CPU_LEVELS } from './levels'
import { SERVER_CPU_LEVELS, getDisplayCpuLevel, isServerCpuLevelId } from './serverLevels'

describe('サーバーの段', () => {
  it('自作 CPU のどの段より星が多い', () => {
    const maxLocal = Math.max(...CPU_LEVELS.map((l) => l.stars))
    for (const level of SERVER_CPU_LEVELS) expect(level.stars).toBeGreaterThan(maxLocal)
  })

  it('id でサーバーの段か見分ける', () => {
    expect(isServerCpuLevelId('oyo')).toBe(true)
    expect(isServerCpuLevelId('honki')).toBe(false)
    expect(isServerCpuLevelId(undefined)).toBe(false)
  })

  it('getDisplayCpuLevel はどちらの段も返す（知らない id は自作のいちばん弱い段）', () => {
    expect(getDisplayCpuLevel('shodan')).toMatchObject({ label: '初段', server: true })
    expect(getDisplayCpuLevel('honki')).toMatchObject({ label: 'ほんき', server: false })
    expect(getDisplayCpuLevel('xxx')).toMatchObject({ id: CPU_LEVELS[0].id, server: false })
  })
})
