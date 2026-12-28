/**
 * 詰将棋の判定（ソルバー・玉方の最長の応手・打ち歩詰め）のテスト
 */
import { describe, expect, it } from 'vitest'

import { encodeMove } from '../cpu/engine/position'
import { getBestEvasion } from '../shogi/ai'
import { applyMove, makeDrop, makeMove } from '../shogi/moveGenerator'
import { getAllLegalMoves } from '../shogi/rules'
import { parseSfen } from '../shogi/sfen'
import type { BoardState, Move } from '../shogi/types'
import { DEFENSE_NODE_LIMIT, chooseDefense } from './defense'
import { judgePlayerMove } from './judge'
import { MateSolver } from './mateSolver'

/** 頭金で1手詰め */
const ATAMAKIN = '4k4/9/4P4/9/9/9/9/9/4K4 b G'
/** 1一玉、2一香・2二歩（玉方）、2三銀、持ち駒に歩。▲1二歩打は打ち歩詰め */
const DROP_PAWN_MATE = '7lk/7p1/7S1/9/9/9/9/9/K8 b P'
/**
 * 7手詰め（元データ mate7.sfen の2行目）。▲2二角成のあと、以前の応手（△1三玉）だと
 * 5手目で詰んでしまうが、本手順の△2四玉〜△2二角打と粘れば7手かかる
 */
const MATE7 = 'ln1g2B+Rl/2s6/pPppppk2/6p1p/9/4P1P1P/P1PPSP3/3+psK3/L+r3G1NL b SNb2gn2p'

function play(state: BoardState, move: Move): BoardState {
  return applyMove(state, move)
}

describe('MateSolver', () => {
  it('頭金は1手詰め', () => {
    const solver = new MateSolver(parseSfen(ATAMAKIN))
    expect(solver.shortestMate(5)).toBe(1)
    expect(solver.matingMoves(1)).toHaveLength(1)
  })

  it('打ち歩詰めは詰みと数えず、王手の候補にも入れない', () => {
    const solver = new MateSolver(parseSfen(DROP_PAWN_MATE))
    expect(solver.attack(1)).toBe(false)
    const buf = new Int32Array(700)
    const n = solver.checkMoves(buf)
    const checks = Array.from(buf.slice(0, n), (m) => solver.pos.toMove(m))
    expect(checks.some((m) => m.type === 'drop')).toBe(false)
  })

  it('7手詰めは7手で、それより短くは詰まない', () => {
    const solver = new MateSolver(parseSfen(MATE7))
    expect(solver.shortestMate(9)).toBe(7)
  })

  it('上限で読みを打ち切っても、局面は元に戻る', () => {
    const state = play(parseSfen(MATE7), {
      type: 'move',
      from: { row: 0, col: 6 },
      to: { row: 1, col: 7 },
      piece: 'kaku',
      promote: true,
    })
    const solver = new MateSolver(state, { nodeLimit: 3 })
    const before = [solver.pos.hashLo, solver.pos.hashHi, solver.pos.ply]
    const codes = getAllLegalMoves(state, 'gote').map(encodeMove)
    const result = solver.longestDefense(codes, 5)
    expect(result?.complete).toBe(false)
    expect([solver.pos.hashLo, solver.pos.hashHi, solver.pos.ply]).toEqual(before)
  })
})

describe('chooseDefense（玉方の最長の応手）', () => {
  const start = parseSfen(MATE7)
  const first: Move = {
    type: 'move',
    from: { row: 0, col: 6 },
    to: { row: 1, col: 7 },
    piece: 'kaku',
    promote: true,
  }
  const afterFirst = play(start, first)

  it('いちばん長く粘る手を選ぶ（以前の応手より長く粘る）', () => {
    // ▲2二角成 △2四玉 ▲3二馬 のあと。以前の応手は△1三玉で、次の1手で詰む
    const third = [
      {
        type: 'move',
        from: { row: 2, col: 6 },
        to: { row: 3, col: 7 },
        piece: 'ou',
        promote: false,
      },
      {
        type: 'move',
        from: { row: 1, col: 7 },
        to: { row: 1, col: 6 },
        piece: 'uma',
        promote: false,
      },
    ].reduce<BoardState>((s, m) => play(s, m as Move), afterFirst)

    const result = chooseDefense(third, 'gote', 3)
    expect(result?.complete).toBe(true)
    expect(result?.mateIn).toBe(3)

    const old = getBestEvasion(third, 'gote')
    expect(old).not.toBeNull()
    expect(new MateSolver(play(third, old!)).shortestMate(3)).toBe(1)
  })

  it('アプリと同じ進め方で、ちょうど7手かかる', () => {
    let state = start
    let plies = 0
    while (plies < 7) {
      const solver = new MateSolver(state)
      const best = solver.fastestMatingMove(7 - plies)
      expect(best).not.toBeNull()
      const move = solver.pos.toMove(best!.move)
      state = play(state, move)
      plies++
      const judgement = judgePlayerMove(
        state,
        'gote',
        move.type === 'drop' ? move.piece : undefined,
      )
      if (judgement === 'mate') break
      expect(judgement).toBe('continue')
      const defense = chooseDefense(state, 'gote', 7 - plies - 1)
      expect(defense).not.toBeNull()
      expect(defense!.nodes).toBeLessThanOrEqual(DEFENSE_NODE_LIMIT)
      state = play(state, defense!.move)
      plies++
    }
    expect(plies).toBe(7)
  })

  it('詰まない王手のあとは、逃れる手を選ぶ', () => {
    // 5一玉・5三歩・持ち駒に金。▲5二金打ではなく▲4二金打（王手だが詰まない）のあと
    const state = makeDrop(parseSfen(ATAMAKIN), 'kin', { row: 1, col: 5 }, 'sente')
    const result = chooseDefense(state, 'gote', 1)
    expect(result?.complete).toBe(true)
    expect(result?.mateIn).toBeNull()
    const solver = new MateSolver(play(state, result!.move))
    expect(solver.shortestMate(1)).toBeNull()
  })

  it('時間の上限が 0 でも、合法な手を返す', () => {
    const result = chooseDefense(afterFirst, 'gote', 5, { timeLimitMs: 0, nodeLimit: 1 })
    expect(result).not.toBeNull()
    const legal = getAllLegalMoves(afterFirst, 'gote').map(encodeMove)
    expect(legal).toContain(encodeMove(result!.move))
  })

  it('指せる手がなければ null', () => {
    const mated = makeDrop(parseSfen(ATAMAKIN), 'kin', { row: 1, col: 4 }, 'sente')
    expect(chooseDefense(mated, 'gote', 3)).toBeNull()
  })
})

describe('judgePlayerMove', () => {
  it('王手でない手は not_check', () => {
    const state = makeMove(parseSfen(ATAMAKIN), { row: 8, col: 4 }, { row: 7, col: 4 })
    expect(judgePlayerMove(state, 'gote')).toBe('not_check')
  })

  it('詰ませれば mate', () => {
    const state = makeDrop(parseSfen(ATAMAKIN), 'kin', { row: 1, col: 4 }, 'sente')
    expect(judgePlayerMove(state, 'gote', 'kin')).toBe('mate')
  })

  it('歩を打って詰ませるのは打ち歩詰め（正解にしない）', () => {
    const state = makeDrop(parseSfen(DROP_PAWN_MATE), 'fu', { row: 1, col: 8 }, 'sente')
    expect(judgePlayerMove(state, 'gote', 'fu')).toBe('drop_pawn_mate')
  })

  it('歩を打つ王手でも、詰まなければ続ける', () => {
    // 5一玉・持ち駒に歩。▲5二歩打は王手だが、玉で取れる
    const state = makeDrop(
      parseSfen('4k4/9/9/9/9/9/9/9/4K4 b P'),
      'fu',
      { row: 1, col: 4 },
      'sente',
    )
    expect(judgePlayerMove(state, 'gote', 'fu')).toBe('continue')
  })

  it('盤上の歩を突いて詰ませるのは mate（突き歩詰めは反則ではない）', () => {
    // 打ち歩詰めの局面で、持ち駒の歩ではなく1三の歩を1二に突く
    const state = makeMove(
      parseSfen('7lk/7p1/7SP/9/9/9/9/9/K8 b -'),
      { row: 2, col: 8 },
      { row: 1, col: 8 },
    )
    expect(judgePlayerMove(state, 'gote')).toBe('mate')
  })
})
