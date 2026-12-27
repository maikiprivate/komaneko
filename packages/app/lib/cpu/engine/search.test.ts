import { describe, expect, it } from 'vitest'

import { parseSfen } from '../../shogi/sfen'
import { SearchPosition } from './position'
import { MATE_BOUND, type SearchLimits, type SearchResult, Searcher } from './search'

function run(
  sfen: string,
  extra: Partial<SearchLimits>,
  pos = SearchPosition.fromBoardState(parseSfen(sfen)),
): SearchResult {
  const steps = new Searcher(pos).search({
    maxDepth: 2,
    maxNodes: 100_000,
    qsearchDepth: 4,
    margin: 100_000,
    softTimeMs: 1e9,
    hardTimeMs: 1e9,
    ...extra,
  })
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

const mated = (r: SearchResult) => r.rootMoves.filter((m) => m.score <= -MATE_BOUND).length

describe('見落とし（弱い段の間違い）', () => {
  // 後手は 1八 に金を打てば詰み（1七 のと金がひも）
  const dropMate = 'k8/9/9/9/9/9/8+p/9/R7K b g 1'

  it('見落とさなければ、相手の駒打ちで詰まされる手が分かる', () => {
    expect(mated(run(dropMate, {}))).toBeGreaterThan(5)
  })

  it('駒打ちを見落とすと、その詰みに気づかない', () => {
    expect(mated(run(dropMate, { overlook: { drops: true, range: 0 } }))).toBe(0)
  })

  it('遠くからの飛び駒を見落とすと、角で取られる駒に気づかない', () => {
    // 先手の銀 5五 は、後手の角 9一 に当たっている（4マス先）
    const sfen = 'b3k4/9/9/9/4S4/9/9/9/4K4 b - 1'
    // 玉を 5八 に上がる手（銀を見捨てる手）の点数
    const kingUp = (extra: Partial<SearchLimits>) => {
      const pos = SearchPosition.fromBoardState(parseSfen(sfen))
      const r = run(sfen, extra, pos)
      const found = r.rootMoves.find((m) => {
        const mv = pos.toMove(m.move)
        return mv.type === 'move' && mv.piece === 'ou' && mv.to.row === 7 && mv.to.col === 4
      })
      if (!found) throw new Error('5八玉 が見つからない')
      return found.score
    }
    // 見えていれば銀を取られて損、見落とすと損に気づかない
    expect(kingUp({ overlook: { drops: false, range: 3 } })).toBeGreaterThan(kingUp({}) + 300)
  })
})
