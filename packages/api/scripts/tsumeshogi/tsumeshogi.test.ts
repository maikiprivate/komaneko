/**
 * 詰将棋の問題選び（ソルバー・調べ方・選び方・取り込みの番号付け）のテスト
 */

import { describe, expect, it } from 'vitest'

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { type Analysis, analyzeLine, stripMoveNumber, toSenteToMove } from './analyze'
import { appIsCheckmate, appMakeDrop, appParseSfen } from './appBridge'
import { planImport } from './importPlan'
import { pickForViewer } from './render-viewer'

import {
  DEFAULT_CRITERIA,
  attackerInCheck,
  difficultyScore,
  isAcceptable,
  passesPrefilter,
  rankProblems,
} from './select'
import { MateSolver } from './solver'
import { createRng, sampleIndices } from './source'
import { spearman } from './survey'

// 元データ（mate3.sfen・mate7.sfen）の先頭の行
const MATE3_LINE0 = 'ln1gkg1nl/6+P2/2sppps1p/2p3p2/p8/P1P1P3P/2NP1PP2/3s1KSR1/L1+b2G1NL w R2Pbgp 42'
const MATE7_LINE0 = 'ln1g3+Rl/2sk1s+P2/2ppppb1p/p1b3p2/8P/P4P3/2PPP1P2/1+r2GS3/LN+p2KGNL w GN2Ps 36'

describe('stripMoveNumber', () => {
  it('末尾の手数を外す', () => {
    expect(stripMoveNumber('9/9/9/9/9/9/9/9/9 b - 1')).toBe('9/9/9/9/9/9/9/9/9 b -')
  })
  it('手数がなければそのまま', () => {
    expect(stripMoveNumber(' 9/9/9/9/9/9/9/9/9 b G ')).toBe('9/9/9/9/9/9/9/9/9 b G')
  })
})

describe('toSenteToMove', () => {
  it('先手番はそのまま（持ち駒は飛角金銀桂香歩の順にそろえる）', () => {
    expect(toSenteToMove('4k4/9/4P4/9/9/9/9/9/4K4 b PG2p 1')).toBe('4k4/9/4P4/9/9/9/9/9/4K4 b GP2p')
  })

  it('後手番は盤を180度回して先後を入れ替える', () => {
    // 後手の玉が9九・後手の金が9八・先手の玉が5一 → 先手の玉が1一・先手の金が1二・後手の玉が5九
    const flipped = toSenteToMove('4K4/9/9/9/9/9/9/g8/k8 w Pr 1')
    expect(flipped).toBe('8K/8G/9/9/9/9/9/9/4k4 b Rp')
  })

  it('後手番の問題を回しても、詰みの手数は変わらない', () => {
    const original = new MateSolver(stripMoveNumber(MATE3_LINE0))
    const flipped = new MateSolver(toSenteToMove(MATE3_LINE0))
    expect(original.shortestMate(5)).toBe(3)
    expect(flipped.shortestMate(5)).toBe(3)
    expect(flipped.attacker).toBe(0) // 先手
  })
})

describe('MateSolver', () => {
  it('頭金は1手詰め', () => {
    const solver = new MateSolver('4k4/9/4P4/9/9/9/9/9/4K4 b G')
    expect(solver.shortestMate(5)).toBe(1)
    expect(solver.matingMoves(1)).toHaveLength(1)
  })

  it('打ち歩詰めは詰みと数えない', () => {
    // 1一玉、2一香・2二歩（玉方）、2三銀、持ち駒に歩。▲1二歩打は打ち歩詰め
    const sfen = '7lk/7p1/7S1/9/9/9/9/9/K8 b P'
    const solver = new MateSolver(sfen)
    expect(solver.attack(1)).toBe(false)
    // 王手は銀の2手（1二・同歩）とその成りだけ。歩を打つ手は反則なので入らない
    const buf = new Int32Array(700)
    const n = solver.checkMoves(buf)
    const checks = Array.from(buf.slice(0, n), (m) => solver.pos.toMove(m))
    expect(checks).toHaveLength(4)
    expect(checks.every((m) => m.type === 'move' && m.piece === 'gin')).toBe(true)
    // 参考: アプリの isCheckmate は、歩を打った局面を「詰み」と判定する（打ち歩詰めを見ていない）
    const after = appMakeDrop(appParseSfen(sfen), 'fu', { row: 1, col: 8 }, 'sente')
    expect(appIsCheckmate(after, 'gote')).toBe(true)
  })

  it('王手がなければ詰まない', () => {
    const solver = new MateSolver('4k4/9/9/9/9/9/9/9/4K4 b -')
    expect(solver.shortestMate(5)).toBeNull()
  })

  it('元データの3手詰め・7手詰めは、その手数でちょうど詰む', () => {
    expect(new MateSolver(toSenteToMove(MATE3_LINE0)).shortestMate(5)).toBe(3)
    expect(new MateSolver(toSenteToMove(MATE7_LINE0)).shortestMate(7)).toBe(7)
  })

  it('局面の数の上限を超えたら投げる', () => {
    const solver = new MateSolver(toSenteToMove(MATE7_LINE0), { nodeLimit: 5 })
    expect(() => solver.shortestMate(7)).toThrow('search limit')
  })
})

describe('analyzeLine', () => {
  it('元データの7手詰めを調べる（本手順・アプリでの手順・目安）', () => {
    const a = analyzeLine(MATE7_LINE0, 0, 7)
    expect(a.ok).toBe(true)
    expect(a.mateLength).toBe(7)
    expect(a.sfen.split(' ')[1]).toBe('b')
    expect(a.bookLine).toHaveLength(7)
    expect(a.appLine).toHaveLength(7)
    expect(a.bookLine!.map((m) => m.kif)).toEqual([
      '▲５二龍',
      '△同玉',
      '▲４一銀打',
      '△４二玉',
      '▲３二と',
      '△５一玉',
      '▲５二金打',
    ])
    expect(a.unique).toBe(true)
    expect(a.metrics!.attackerHand).toBe(1)
  })

  it('手数を多く書いた問題は「もっと短く詰む」で落とす', () => {
    const a = analyzeLine(MATE3_LINE0, 0, 5)
    expect(a.ok).toBe(false)
    expect(a.reject).toBe('shorter_mate')
    expect(a.mateLength).toBe(3)
  })

  it('手数を少なく書いた問題は「詰まない」で落とす', () => {
    const a = analyzeLine(MATE7_LINE0, 0, 5)
    expect(a.reject).toBe('not_mate')
  })

  it('SFEN が壊れていれば parse_error', () => {
    expect(analyzeLine('xxx', 0, 3).reject).toBe('parse_error')
  })
})

describe('選び方', () => {
  const base = (over: Partial<Analysis>): Analysis => ({
    line: 0,
    sourceSfen: 's',
    sfen: 's',
    moveCount: 3,
    ok: true,
    mateLength: 3,
    uniqueExceptLast: true,
    bookLine: [
      { usi: 'a', kif: 'a', alternatives: 1 },
      { usi: 'b', kif: 'b' },
      { usi: 'c', kif: 'c', alternatives: 2 },
    ],
    appLine: [
      { usi: 'a', kif: 'a' },
      { usi: 'b', kif: 'b' },
      { usi: 'c', kif: 'c' },
    ],
    metrics: {
      boardPieces: 30,
      attackerHand: 1,
      defenderHand: 2,
      nearKing: 5,
      rootChecks: 3,
      nodes: 10,
    },
    ...over,
  })

  it('アプリの玉方で早く詰んでしまう問題は外す', () => {
    expect(isAcceptable(base({}), DEFAULT_CRITERIA)).toBe(true)
    expect(isAcceptable(base({ appLine: [{ usi: 'a', kif: 'a' }] }), DEFAULT_CRITERIA)).toBe(false)
  })

  it('攻め方の玉に王手がかかっている局面は外す（実戦の終盤から取った局面にある）', () => {
    // 見直しで毎日の1問から外した3問（攻め方の玉が王手されたまま）
    const inCheck = [
      'l3+R3+P/1R1g5/p+S1p1pg2/3k3p1/2nsp3p/1PKP2P2/P3PL1+n1/1BGS1+p3/LN6L b Bgsn5p',
      'l3B2gl/6+P1g/p2+PK1rS1/1N+B1s2kS/2P1pp1n1/PP2n1pp1/1pG2PN1p/1+s4R2/L4G3 b L2P3p',
      'ln1g5/5p3/1B1pBs+R1p/p1n2lp2/1p1kP4/P3rPP1P/1P2KS3/1S1G5/L4G2L b GPs2n5p',
    ]
    for (const sfen of inCheck) {
      expect(attackerInCheck(sfen)).toBe(true)
      expect(isAcceptable(base({ sfen }), DEFAULT_CRITERIA)).toBe(false)
    }
    // 選んだ3手詰め（毎日の1問に出る）には、攻め方の玉に王手がかかった局面がない
    const file = path.join(__dirname, 'output', 'selected', 'mate3.json')
    const selected = JSON.parse(readFileSync(file, 'utf8')) as { items: { sfen: string }[] }
    expect(selected.items.length).toBe(100)
    expect(selected.items.filter((x) => attackerInCheck(x.sfen))).toEqual([])
  })

  it('途中に別解がある問題・持ち駒が多い問題は外す', () => {
    expect(isAcceptable(base({ uniqueExceptLast: false }), DEFAULT_CRITERIA)).toBe(false)
    const many = base({ metrics: { ...base({}).metrics!, attackerHand: 5 } })
    expect(isAcceptable(many, DEFAULT_CRITERIA)).toBe(false)
  })

  it('簡単な順に並べ、同じ SFEN は1つにする', () => {
    const hard = base({ line: 1, sfen: 'hard', metrics: { ...base({}).metrics!, nodes: 1000 } })
    const easy = base({ line: 2, sfen: 'easy', metrics: { ...base({}).metrics!, nodes: 4 } })
    const dup = base({ line: 3, sfen: 'easy', metrics: { ...base({}).metrics!, nodes: 4 } })
    const ng = base({ line: 4, sfen: 'ng', ok: false })
    const ranked = rankProblems([hard, easy, dup, ng], 10, DEFAULT_CRITERIA)
    expect(ranked.map((r) => [r.rank, r.sfen])).toEqual([
      [1, 'easy'],
      [2, 'hard'],
    ])
    expect(ranked[0]!.lastMoveAlternatives).toBe(2)
  })

  it('簡単さの目安は、読む局面・王手・持ち駒が多いほど大きい', () => {
    const m = {
      boardPieces: 30,
      attackerHand: 1,
      defenderHand: 2,
      nearKing: 5,
      rootChecks: 3,
      nodes: 10,
    }
    expect(difficultyScore({ ...m, nodes: 100 })).toBeGreaterThan(difficultyScore(m))
    expect(difficultyScore({ ...m, rootChecks: 6 })).toBeGreaterThan(difficultyScore(m))
    expect(difficultyScore({ ...m, attackerHand: 3 })).toBeGreaterThan(difficultyScore(m))
  })

  it('持ち駒の枚数で先にふるう（後手番は回してから数える）', () => {
    // 後手番で後手の持ち駒が5枚 → 回すと攻め方（先手）の持ち駒5枚
    expect(passesPrefilter('4K4/9/9/9/9/9/9/9/4k4 w 5p 1', DEFAULT_CRITERIA)).toBe(false)
    expect(passesPrefilter('4K4/9/9/9/9/9/9/9/4k4 w 2p 1', DEFAULT_CRITERIA)).toBe(true)
  })
})

describe('planImport', () => {
  it('手数ごとにいまの最大の番号の次から付け、すでにある SFEN は飛ばす', () => {
    const plan = planImport(
      [
        { sfen: 'a', moveCount: 3 },
        { sfen: 'old', moveCount: 3 },
        { sfen: 'b', moveCount: 3 },
        { sfen: 'c', moveCount: 5 },
        { sfen: 'b', moveCount: 3 },
      ],
      new Set(['old']),
      new Map([[3, 10]]),
    )
    expect(plan.create).toEqual([
      { sfen: 'a', moveCount: 3, problemNumber: 11 },
      { sfen: 'b', moveCount: 3, problemNumber: 12 },
      { sfen: 'c', moveCount: 5, problemNumber: 1 },
    ])
    expect(plan.skipped).toEqual(['old', 'b'])
  })
})

describe('補助', () => {
  it('sampleIndices は重ならず、同じ種なら同じ', () => {
    const a = sampleIndices(1000, 50, createRng(1))
    const b = sampleIndices(1000, 50, createRng(1))
    expect(a).toEqual(b)
    expect(new Set(a).size).toBe(50)
    expect(sampleIndices(5, 10, createRng(1))).toEqual([0, 1, 2, 3, 4])
  })

  it('spearman', () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1)
    expect(spearman([1, 2, 3, 4], [40, 30, 20, 10])).toBeCloseTo(-1)
  })

  it('pickForViewer は前の半分と、残りを等間隔に取る', () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ rank: i + 1 }))
    const picked = pickForViewer(items, 20).map((i) => i.rank)
    expect(picked).toHaveLength(20)
    expect(picked.slice(0, 10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(picked[picked.length - 1]).toBe(100)
  })
})
