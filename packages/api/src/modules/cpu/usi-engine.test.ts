/**
 * USI エンジンの部品のテスト（偽物のエンジン __fixtures__/fake-usi-engine.mjs を使う）
 */

import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

import { MATE_SCORE, UsiEngine, UsiEngineError, parseInfo } from './usi-engine.js'

const FAKE = fileURLToPath(new URL('./__fixtures__/fake-usi-engine.mjs', import.meta.url))

const started: UsiEngine[] = []
async function startFake(mode: string) {
  process.env.FAKE_USI_MODE = mode
  const engine = await UsiEngine.start({ bin: FAKE, evalDir: '/nowhere' })
  started.push(engine)
  return engine
}

afterEach(async () => {
  for (const e of started.splice(0)) e.kill()
  process.env.FAKE_USI_MODE = undefined
})

const search = { position: 'startpos', moves: [], nodes: 1000, timeMs: 300, multipv: 3 }

describe('parseInfo', () => {
  it('点数・順位・読み筋を読む', () => {
    const info = parseInfo(
      'info depth 8 seldepth 10 score cp -35 multipv 2 nodes 1234 pv 7g7f 3c3d',
    )
    expect(info.nodes).toBe(1234)
    expect(info.candidate).toEqual({
      rank: 2,
      score: -35,
      mate: undefined,
      move: '7g7f',
      pv: ['7g7f', '3c3d'],
      depth: 8,
    })
  })

  it('詰みの点数は ±(MATE_SCORE - 手数)', () => {
    expect(parseInfo('info depth 5 score mate 3 pv G*5b').candidate?.score).toBe(MATE_SCORE - 3)
    const lose = parseInfo('info depth 5 score mate -4 multipv 3 pv 5i4h')
    expect(lose.candidate?.score).toBe(-(MATE_SCORE - 4))
    expect(lose.candidate?.mate).toBe(-4)
  })

  it('途中の値（lowerbound・upperbound）は候補にしない', () => {
    expect(
      parseInfo('info depth 5 score cp 30 lowerbound nodes 9 pv 7g7f').candidate,
    ).toBeUndefined()
  })
})

describe('UsiEngine', () => {
  it('候補手を順位の順に返す', async () => {
    const engine = await startFake('normal')
    const result = await engine.search(search)
    expect(result.bestmove).toBe('7g7f')
    expect(result.candidates.map((c) => c.move)).toEqual(['7g7f', '2g2f', '9g9f'])
    expect(result.nodes).toBe(300)
    // 同じプロセスで続けて考えられる
    const again = await engine.search(search)
    expect(again.bestmove).toBe('7g7f')
  })

  it('時間が来たら stop を送って、そこまでの手を返す', async () => {
    const engine = await startFake('slow')
    const result = await engine.search({ ...search, timeMs: 100 })
    expect(result.stoppedByTime).toBe(true)
    expect(result.bestmove).toBe('5g5f')
    expect(engine.isAlive).toBe(true)
  })

  it('stop にも答えなければプロセスを止めて失敗にする', async () => {
    const engine = await startFake('hang')
    await expect(engine.search({ ...search, timeMs: 50 })).rejects.toBeInstanceOf(UsiEngineError)
    await new Promise((r) => setTimeout(r, 50))
    expect(engine.isAlive).toBe(false)
  })

  it('考えている途中で落ちたら失敗にする', async () => {
    const engine = await startFake('crash')
    await expect(engine.search(search)).rejects.toBeInstanceOf(UsiEngineError)
    expect(engine.isAlive).toBe(false)
  })

  it('実行ファイルがなければ起動に失敗する', async () => {
    await expect(UsiEngine.start({ bin: '/no/such/engine', evalDir: '/x' })).rejects.toBeInstanceOf(
      UsiEngineError,
    )
  })
})
