import { describe, expect, it } from 'vitest'

import { kifuQueryString } from '../../api/kifu'
import { resolveApiEnv } from '../safety/apiEnv'
import { hasKifuFilter, isKifuMenuEnabled, lastMoveOf, parseKifuQuery, resultLabel } from './kifu'

describe('parseKifuQuery', () => {
  it('既定値', () => {
    const q = parseKifuQuery(new URLSearchParams())
    expect(q).toMatchObject({
      page: 1,
      perPage: 50,
      styleSide: 'any',
      castleSide: 'any',
      sort: 'newest',
    })
    expect(hasKifuFilter(q)).toBe(false)
  })

  it('条件を読み、知らない値は無視する', () => {
    const q = parseKifuQuery(
      new URLSearchParams(
        'style=shiken&styleSide=sente&castle=hon_mino&minMoves=40&maxMoves=x&minRate=3000&maxRate=abc&from=2025-01-01&to=2025/2/1&result=gote&sort=longest&page=3&matchup=nope',
      ),
    )
    expect(q).toMatchObject({
      style: 'shiken',
      styleSide: 'sente',
      castle: 'hon_mino',
      minMoves: 40,
      maxMoves: undefined,
      minRate: 3000,
      maxRate: undefined,
      from: '2025-01-01',
      to: undefined,
      result: 'gote',
      sort: 'longest',
      page: 3,
      matchup: undefined,
    })
    expect(hasKifuFilter(q)).toBe(true)
  })

  it('API へのクエリ文字列は既定値を省く', () => {
    const q = parseKifuQuery(new URLSearchParams('style=naka'))
    expect(kifuQueryString(q)).toBe('page=1&perPage=50&style=naka&sort=newest')
  })

  it('やねうら王の棋譜: 出典・戦法・攻め方で絞る（戦法の key は英小文字・数字・ハイフンだけ）', () => {
    const q = parseKifuQuery(
      new URLSearchParams(
        'source=yaneuraou&strategy=ibisha-bougin-vs-shiken&attack=bougin&attackSide=sente',
      ),
    )
    expect(q).toMatchObject({
      source: 'yaneuraou',
      strategy: 'ibisha-bougin-vs-shiken',
      attack: 'bougin',
      attackSide: 'sente',
    })
    expect(hasKifuFilter(q)).toBe(true)
    expect(kifuQueryString(q)).toBe(
      'page=1&perPage=50&source=yaneuraou&attack=bougin&attackSide=sente&strategy=ibisha-bougin-vs-shiken&sort=newest',
    )
    expect(parseKifuQuery(new URLSearchParams('strategy=DROP%20TABLE&attack=nope'))).toMatchObject({
      strategy: undefined,
      attack: undefined,
    })
  })
})

describe('resultLabel', () => {
  it('勝ち負けと終わり方', () => {
    expect(resultLabel({ result: 'sente', endReason: 'resign' })).toBe('先手勝ち（投了）')
    expect(resultLabel({ result: 'draw', endReason: 'sennichite' })).toBe('千日手')
    expect(resultLabel({ result: 'unknown', endReason: '' })).toBe('わからない')
  })
})

describe('lastMoveOf', () => {
  it('USI の手を盤のマスにする', () => {
    expect(lastMoveOf('7g7f')).toEqual({ from: { row: 6, col: 2 }, to: { row: 5, col: 2 } })
    expect(lastMoveOf('8h2b+')).toEqual({ from: { row: 7, col: 1 }, to: { row: 1, col: 7 } })
    expect(lastMoveOf('P*5e')).toEqual({ to: { row: 4, col: 4 } })
    expect(lastMoveOf(null)).toBeNull()
  })
})

describe('isKifuMenuEnabled', () => {
  it('本番の API につないでいるときは出さない', () => {
    expect(isKifuMenuEnabled(resolveApiEnv('https://komaneko-api.fly.dev', undefined))).toBe(false)
    expect(isKifuMenuEnabled(resolveApiEnv('http://localhost:3010', undefined))).toBe(true)
    expect(isKifuMenuEnabled(resolveApiEnv('http://localhost:3010', 'production'))).toBe(false)
  })
})
