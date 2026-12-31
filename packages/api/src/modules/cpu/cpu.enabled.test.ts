import { describe, expect, it } from 'vitest'

import { readCpuEngineConfig } from './cpu.enabled.js'

describe('readCpuEngineConfig', () => {
  it('実行ファイルか評価ファイルのフォルダがなければ null（API を出さない）', () => {
    expect(readCpuEngineConfig({})).toBeNull()
    expect(readCpuEngineConfig({ YANEURAOU_BIN: '/x' })).toBeNull()
    expect(readCpuEngineConfig({ YANEURAOU_EVAL_DIR: '/y' })).toBeNull()
  })

  it('両方あれば、ほかは既定の値', () => {
    expect(readCpuEngineConfig({ YANEURAOU_BIN: '/x', YANEURAOU_EVAL_DIR: '/y' })).toEqual({
      bin: '/x',
      evalDir: '/y',
      fvScale: 24,
      hashMb: 16,
      poolSize: 1,
      maxQueue: 8,
      queueTimeoutMs: 8_000,
    })
  })

  it('数の設定を読む（読めない値は既定）', () => {
    const c = readCpuEngineConfig({
      YANEURAOU_BIN: '/x',
      YANEURAOU_EVAL_DIR: '/y',
      YANEURAOU_POOL_SIZE: '3',
      YANEURAOU_QUEUE_MAX: 'abc',
    })
    expect(c?.poolSize).toBe(3)
    expect(c?.maxQueue).toBe(8)
  })
})
