import { describe, expect, it } from 'vitest'

import { createGame, currentState, isSameMove, playMoveUnchecked } from '../../shogi/game'
import { getAllLegalMoves, isCheck } from '../../shogi/rules'
import { parseSfen } from '../../shogi/sfen'
import type { BoardState, Move } from '../../shogi/types'
import { createSeededRng } from '../chooseMove'
import { MAX_MOVES, SearchPosition, dropType, encodeMove, isDrop, moveTo } from './position'
import { Searcher } from './search'

const moveKey = (m: Move) =>
  m.type === 'drop'
    ? `${m.piece}*${m.to.row}${m.to.col}`
    : `${m.from.row}${m.from.col}-${m.to.row}${m.to.col}${m.promote ? '+' : ''}`

/** 乱択で進めた局面をいくつも作る（駒の取り合い・持ち駒・成駒が出てくるように） */
function randomPositions(count: number, seed: number): BoardState[] {
  const rng = createSeededRng(seed)
  const states: BoardState[] = []
  let game = createGame()
  while (states.length < count) {
    const state = currentState(game)
    const moves = getAllLegalMoves(state, state.turn)
    if (game.result || moves.length === 0 || game.moves.length > 160) {
      game = createGame()
      continue
    }
    // 駒を取る手を選びやすくする
    const captures = moves.filter(
      (m) => m.type === 'move' && state.board[m.to.row][m.to.col] !== null,
    )
    const pool = captures.length > 0 && rng() < 0.5 ? captures : moves
    const move = pool[Math.floor(rng() * pool.length)]
    game = playMoveUnchecked(game, move)
    if (game.moves.length % 3 === 0) states.push(currentState(game))
  }
  return states
}

function engineLegalMoves(state: BoardState): Move[] {
  const pos = SearchPosition.fromBoardState(state)
  pos.fullPromotions = true
  const searcher = new Searcher(pos)
  return searcher.legalRootMoves().map((m) => pos.toMove(m))
}

describe('探索用の局面', () => {
  const positions = randomPositions(300, 42)

  it('合法手が lib/shogi の合法手と同じ（禁じ手を含まない・漏れもない）', () => {
    for (const state of positions) {
      const expected = getAllLegalMoves(state, state.turn).map(moveKey).sort()
      const actual = engineLegalMoves(state).map(moveKey).sort()
      expect(actual).toEqual(expected)
    }
  })

  it('打ち歩詰めは指さない', () => {
    // 後手玉 1一。先手の金 2三（1二・2二に利く）と桂 3三（2一に利く）。1二に歩を打つと詰み
    const state = parseSfen('8k/9/6NG1/9/9/9/9/9/K8 b P 1')
    const moves = engineLegalMoves(state)
    expect(moves.some((m) => m.type === 'drop' && m.to.row === 1 && m.to.col === 8)).toBe(false)
    const shogi = getAllLegalMoves(state, 'sente')
    expect(shogi.some((m) => m.type === 'drop' && m.to.row === 1 && m.to.col === 8)).toBe(false)
  })

  it('指して戻すと元に戻り、ハッシュは一から計算したものと同じ', () => {
    const buf = new Int32Array(MAX_MOVES)
    for (const state of positions.slice(0, 60)) {
      const pos = SearchPosition.fromBoardState(state)
      const before = { board: pos.board.slice(), hands: pos.hands.slice(), lo: pos.hashLo }
      const n = pos.generate(buf)
      for (let i = 0; i < n; i++) {
        pos.doMove(buf[i])
        const lo = pos.hashLo
        const hi = pos.hashHi
        pos.computeHash()
        expect([pos.hashLo, pos.hashHi]).toEqual([lo, hi])
        pos.undoMove(buf[i])
        expect(pos.board).toEqual(before.board)
        expect(pos.hands).toEqual(before.hands)
        expect(pos.hashLo).toBe(before.lo)
      }
    }
  })

  it('王手の判定が lib/shogi と同じ', () => {
    for (const state of positions) {
      const pos = SearchPosition.fromBoardState(state)
      expect(pos.inCheck(0)).toBe(isCheck(state.board, 'sente'))
      expect(pos.inCheck(1)).toBe(isCheck(state.board, 'gote'))
    }
  })

  it('直接の王手の見分け（並べ替え用）が、指したあとの王手と食い違わない', () => {
    const buf = new Int32Array(MAX_MOVES)
    for (const state of positions.slice(0, 100)) {
      const pos = SearchPosition.fromBoardState(state)
      const n = pos.generate(buf)
      for (let i = 0; i < n; i++) {
        const m = buf[i]
        const direct = pos.givesDirectCheck(m)
        pos.doMove(m)
        const check = pos.inCheck()
        pos.undoMove(m)
        // 直接の王手なら必ず王手（開き王手は direct では見ないので逆は成り立たない）
        if (direct) expect(check).toBe(true)
      }
    }
  })

  it('打つと王手になるマスの表が、打ったあとの王手と同じ', () => {
    const buf = new Int32Array(MAX_MOVES)
    const checks = new Uint8Array(81)
    for (const state of positions.slice(0, 100)) {
      const pos = SearchPosition.fromBoardState(state)
      pos.computeDropChecks(checks)
      const n = pos.generate(buf)
      for (let i = 0; i < n; i++) {
        const m = buf[i]
        if (!isDrop(m)) continue
        const predicted = ((checks[moveTo(m)] >> dropType(m)) & 1) === 1
        pos.doMove(m)
        const check = pos.inCheck()
        pos.undoMove(m)
        expect(predicted).toBe(check)
      }
    }
  })

  it('手の変換が往復する', () => {
    for (const state of positions.slice(0, 30)) {
      const pos = SearchPosition.fromBoardState(state)
      for (const move of getAllLegalMoves(state, state.turn)) {
        const back = pos.toMove(encodeMove(move))
        expect(isSameMove(back, move)).toBe(true)
      }
    }
  })
})
