import { describe, expect, it } from 'vitest'

import {
  SKIP_TEST_HEART_COST,
  SKIP_TEST_PASS_COUNT,
  SKIP_TEST_QUESTION_COUNT,
  isShogiExperience,
  isSkipTestPassed,
  judgeSkipTestMoves,
  pickSkipTestProblems,
  suggestsSkipTest,
} from './skipTest.js'

describe('飛び級テストの決まり', () => {
  it('10問・9問以上で合格・ハート5つ', () => {
    expect(SKIP_TEST_QUESTION_COUNT).toBe(10)
    expect(SKIP_TEST_PASS_COUNT).toBe(9)
    expect(SKIP_TEST_HEART_COST).toBe(5)
    expect(isSkipTestPassed(10)).toBe(true)
    expect(isSkipTestPassed(9)).toBe(true)
    expect(isSkipTestPassed(8)).toBe(false)
    expect(isSkipTestPassed(0)).toBe(false)
  })
})

describe('judgeSkipTestMoves', () => {
  it('1手の問題: 正解のどれかなら correct、それ以外は wrong', () => {
    const tree = [['5c5b'], ['G*5b']]
    expect(judgeSkipTestMoves(tree, ['5c5b'])).toEqual({ result: 'correct' })
    expect(judgeSkipTestMoves(tree, ['G*5b'])).toEqual({ result: 'correct' })
    expect(judgeSkipTestMoves(tree, ['5c4b'])).toEqual({ result: 'wrong' })
  })

  it('成り・不成りは別の手', () => {
    expect(judgeSkipTestMoves([['2c2b+']], ['2c2b'])).toEqual({ result: 'wrong' })
    expect(judgeSkipTestMoves([['2c2b+']], ['2c2b+'])).toEqual({ result: 'correct' })
  })

  it('指示文つきの手（{ move, instruction }）も読む', () => {
    expect(judgeSkipTestMoves([[{ move: '7g7f', instruction: 'x' }]], ['7g7f'])).toEqual({
      result: 'correct',
    })
  })

  it('空の手・空の手順・読めない手順は wrong', () => {
    expect(judgeSkipTestMoves([['7g7f']], [])).toEqual({ result: 'wrong' })
    expect(judgeSkipTestMoves([], ['7g7f'])).toEqual({ result: 'wrong' })
    expect(judgeSkipTestMoves('x', ['7g7f'])).toEqual({ result: 'wrong' })
    expect(judgeSkipTestMoves([[1]], ['7g7f'])).toEqual({ result: 'wrong' })
  })

  it('3手の問題: 1手目のあと相手の応手と次の指示文を返し、3手目で判定する', () => {
    const tree = [
      ['2c2b', '3a2b', { move: 'G*3b', instruction: '詰ますにゃ' }],
      ['2c2b', '1a2b', 'G*1b'],
      ['P*2b', '3a2b', 'G*3b'],
    ]
    expect(judgeSkipTestMoves(tree, ['2c2b'])).toEqual({
      result: 'continue',
      reply: '3a2b',
      instruction: '詰ますにゃ',
    })
    expect(judgeSkipTestMoves(tree, ['2c2b', 'G*3b'])).toEqual({ result: 'correct' })
    // 相手は最初の手順の手（3a2b）を指したので、1a2b の手順の 3手目は正解にならない
    expect(judgeSkipTestMoves(tree, ['2c2b', 'G*1b'])).toEqual({ result: 'wrong' })
    // 1手目を間違えたらそこで wrong
    expect(judgeSkipTestMoves(tree, ['5e5d', 'G*3b'])).toEqual({ result: 'wrong' })
    // 指示文のない手順では instruction を返さない
    expect(judgeSkipTestMoves(tree, ['P*2b'])).toEqual({ result: 'continue', reply: '3a2b' })
  })

  it('相手が pass する手順も進める', () => {
    const tree = [['7g7f', 'pass', '7f7e']]
    expect(judgeSkipTestMoves(tree, ['7g7f'])).toEqual({ result: 'continue', reply: 'pass' })
    expect(judgeSkipTestMoves(tree, ['7g7f', '7f7e'])).toEqual({ result: 'correct' })
  })

  it('相手の手で終わる手順は、自分の手のあと正解（相手の手も返す）', () => {
    expect(judgeSkipTestMoves([['7g7f', '3c3d']], ['7g7f'])).toEqual({
      result: 'correct',
      reply: '3c3d',
    })
  })

  it('手順が終わったあとにまだ手を送ったら wrong', () => {
    expect(judgeSkipTestMoves([['7g7f']], ['7g7f', '2g2f'])).toEqual({ result: 'wrong' })
  })
})

describe('pickSkipTestProblems', () => {
  const pool = [
    ...Array.from({ length: 12 }, (_, i) => ({ id: `a${i}`, patternId: 'a', difficulty: 2 })),
    ...Array.from({ length: 12 }, (_, i) => ({ id: `b${i}`, patternId: 'b', difficulty: 3 })),
    ...Array.from({ length: 2 }, (_, i) => ({ id: `c${i}`, patternId: 'c', difficulty: 2 })),
  ]
  const seq = (seed: number) => {
    let x = seed
    return () => {
      x = (x * 1103515245 + 12345) % 2147483648
      return x / 2147483648
    }
  }

  it('10問を重ならずに選び、型をまんべんなく使い、やさしい順に並べる', () => {
    const picked = pickSkipTestProblems(pool, 10, seq(1))
    expect(picked).toHaveLength(10)
    expect(new Set(picked.map((p) => p.id)).size).toBe(10)
    const count = (id: string) => picked.filter((p) => p.patternId === id).length
    expect(count('c')).toBe(2)
    expect(count('a')).toBe(4)
    expect(count('b')).toBe(4)
    const diffs = picked.map((p) => p.difficulty)
    expect([...diffs].sort()).toEqual(diffs)
  })

  it('乱数がちがえば、ちがう問題になる', () => {
    const ids = (seed: number) =>
      pickSkipTestProblems(pool, 10, seq(seed))
        .map((p) => p.id)
        .sort()
        .join(',')
    const all = new Set([1, 2, 3, 4, 5].map(ids))
    expect(all.size).toBeGreaterThan(1)
  })

  it('足りなければあるだけ返す', () => {
    expect(pickSkipTestProblems(pool.slice(0, 3), 10, seq(1))).toHaveLength(3)
    expect(pickSkipTestProblems([], 10, seq(1))).toEqual([])
  })
})

describe('将棋の経験', () => {
  it('ルールを知っている人と対局したことがある人に飛び級を案内する', () => {
    expect(suggestsSkipTest('beginner')).toBe(false)
    expect(suggestsSkipTest('knows_rules')).toBe(true)
    expect(suggestsSkipTest('has_played')).toBe(true)
    expect(suggestsSkipTest(null)).toBe(false)
    expect(isShogiExperience('has_played')).toBe(true)
    expect(isShogiExperience('pro')).toBe(false)
  })
})
