import { describe, expect, it } from 'vitest'

import {
  createGame,
  currentState,
  isLegalMove,
  playMove,
  positionKey,
  resign,
  undoCountForPlayer,
  undoMoves,
} from './game'
import { getAllLegalMoves } from './rules'
import { parseSfen } from './sfen'
import type { Move, Position } from './types'

/** 将棋の符号（筋・段）から盤の座標へ。例: sq(7, 6) = ７六 */
const sq = (file: number, rank: number): Position => ({ row: rank - 1, col: 9 - file })

const mv = (from: Position, to: Position, piece: Move['piece'], promote = false): Move => ({
  type: 'move',
  from,
  to,
  piece,
  promote,
})

describe('createGame / playMove', () => {
  it('平手の初期局面・先手番で始まる', () => {
    const game = createGame()
    const state = currentState(game)
    expect(state.turn).toBe('sente')
    expect(getAllLegalMoves(state, 'sente')).toHaveLength(30)
    expect(game.result).toBeNull()
  })

  it('合法手を指すと手番が替わり、棋譜に残る', () => {
    const game = playMove(createGame(), mv(sq(7, 7), sq(7, 6), 'fu'))
    expect(game.moves).toHaveLength(1)
    expect(currentState(game).turn).toBe('gote')
    expect(game.checks).toEqual([false])
  })

  it('合法でない手は指せない', () => {
    // 歩を2マス進める
    expect(() => playMove(createGame(), mv(sq(7, 7), sq(7, 5), 'fu'))).toThrow('Illegal move')
  })
})

describe('禁じ手', () => {
  it('二歩: 自分の歩がある筋には歩を打てない', () => {
    const state = parseSfen('4k4/9/9/9/9/9/4P4/9/4K4 b P 1')
    const drops = getAllLegalMoves(state, 'sente').filter((m) => m.type === 'drop')
    expect(drops.length).toBeGreaterThan(0)
    expect(drops.some((m) => m.to.col === sq(5, 1).col)).toBe(false)
  })

  it('行き所のない駒: 歩・香は一段目、桂は一・二段目に打てない', () => {
    const state = parseSfen('4k4/9/9/9/9/9/9/9/4K4 b PLN 1')
    const drops = getAllLegalMoves(state, 'sente').filter((m) => m.type === 'drop')
    expect(drops.some((m) => m.piece === 'fu' && m.to.row === 0)).toBe(false)
    expect(drops.some((m) => m.piece === 'kyo' && m.to.row === 0)).toBe(false)
    expect(drops.some((m) => m.piece === 'kei' && m.to.row <= 1)).toBe(false)
    expect(drops.some((m) => m.piece === 'kei' && m.to.row === 2)).toBe(true)
  })

  it('行き所のない駒: 一段目に進む歩は成るしかない', () => {
    const state = parseSfen('k8/4P4/9/9/9/9/9/9/4K4 b - 1')
    const pawnMoves = getAllLegalMoves(state, 'sente').filter((m) => m.piece === 'fu')
    expect(pawnMoves).toHaveLength(1)
    expect(pawnMoves[0]).toMatchObject({ to: sq(5, 1), promote: true })
  })

  it('打ち歩詰め: 歩を打って詰ませる手は指せない（金なら詰ませられる）', () => {
    // 後手玉 1一、後手桂 2一、先手金 2三。１二に歩を打つと詰みになる
    const state = parseSfen('7nk/9/7G1/9/9/9/9/9/K8 b GP 1')
    const pawnDrop: Move = { type: 'drop', to: sq(1, 2), piece: 'fu' }
    const goldDrop: Move = { type: 'drop', to: sq(1, 2), piece: 'kin' }
    expect(isLegalMove(state, pawnDrop)).toBe(false)
    expect(isLegalMove(state, goldDrop)).toBe(true)

    const game = playMove(createGame(state), goldDrop)
    expect(game.result).toEqual({ winner: 'sente', reason: 'checkmate' })
  })

  it('自玉を王手にさらす手は指せない', () => {
    // 先手玉 5九、先手金 5八、後手飛 5一。金を横に動かすと玉が取られる
    const state = parseSfen('4r4/9/9/9/9/9/9/4G4/4K4 b - 1')
    expect(isLegalMove(state, mv(sq(5, 8), sq(4, 8), 'kin'))).toBe(false)
    expect(isLegalMove(state, mv(sq(5, 8), sq(5, 7), 'kin'))).toBe(true)
  })
})

describe('終局', () => {
  it('詰み: 頭金で先手の勝ち', () => {
    const state = parseSfen('4k4/9/4P4/9/9/9/9/9/K8 b G 1')
    const game = playMove(createGame(state), { type: 'drop', to: sq(5, 2), piece: 'kin' })
    expect(game.checks).toEqual([true])
    expect(game.result).toEqual({ winner: 'sente', reason: 'checkmate' })
    expect(() => playMove(game, mv(sq(9, 9), sq(9, 8), 'ou'))).toThrow()
  })

  it('王手でも逃げられれば終局しない', () => {
    const state = parseSfen('4k4/9/9/9/9/9/9/9/K8 b G 1')
    const game = playMove(createGame(state), { type: 'drop', to: sq(5, 2), piece: 'kin' })
    expect(game.checks).toEqual([true])
    expect(game.result).toBeNull()
  })

  it('投了すると相手の勝ち', () => {
    const game = resign(createGame(), 'sente')
    expect(game.result).toEqual({ winner: 'gote', reason: 'resign' })
  })
})

describe('千日手', () => {
  it('同一局面が4回で引き分け', () => {
    const cycle: Move[] = [
      mv(sq(2, 8), sq(3, 8), 'hi'),
      mv(sq(8, 2), sq(7, 2), 'hi'),
      mv(sq(3, 8), sq(2, 8), 'hi'),
      mv(sq(7, 2), sq(8, 2), 'hi'),
    ]
    let game = createGame()
    for (let i = 0; i < 12; i++) {
      expect(game.result).toBeNull()
      game = playMove(game, cycle[i % 4])
    }
    expect(game.result).toEqual({ winner: null, reason: 'sennichite' })
  })

  it('同一局面3回まではつづく', () => {
    const cycle: Move[] = [
      mv(sq(2, 8), sq(3, 8), 'hi'),
      mv(sq(8, 2), sq(7, 2), 'hi'),
      mv(sq(3, 8), sq(2, 8), 'hi'),
      mv(sq(7, 2), sq(8, 2), 'hi'),
    ]
    let game = createGame()
    for (let i = 0; i < 11; i++) game = playMove(game, cycle[i % 4])
    expect(game.result).toBeNull()
  })

  it('連続王手の千日手は王手をかけ続けた側の負け', () => {
    // 後手玉 1一、先手飛 2五。飛車を1筋・2筋と動かして王手をかけ続ける
    const state = parseSfen('8k/9/9/9/7R1/9/9/9/K8 b - 1')
    const cycle: Move[] = [
      mv(sq(2, 5), sq(1, 5), 'hi'),
      mv(sq(1, 1), sq(2, 1), 'ou'),
      mv(sq(1, 5), sq(2, 5), 'hi'),
      mv(sq(2, 1), sq(1, 1), 'ou'),
    ]
    let game = createGame(state)
    for (let i = 0; i < 12; i++) game = playMove(game, cycle[i % 4])
    expect(game.result).toEqual({ winner: 'gote', reason: 'perpetualCheck' })
  })

  it('positionKey は持ち駒と手番も区別する', () => {
    const a = parseSfen('4k4/9/9/9/9/9/9/9/4K4 b P 1')
    const b = parseSfen('4k4/9/9/9/9/9/9/9/4K4 w P 1')
    const c = parseSfen('4k4/9/9/9/9/9/9/9/4K4 b p 1')
    expect(new Set([positionKey(a), positionKey(b), positionKey(c)]).size).toBe(3)
  })
})

describe('待った', () => {
  it('プレイヤーの手番なら2手（CPU の手と自分の手）戻す', () => {
    let game = createGame()
    game = playMove(game, mv(sq(7, 7), sq(7, 6), 'fu'))
    game = playMove(game, mv(sq(3, 3), sq(3, 4), 'fu'))
    expect(undoCountForPlayer(game, 'sente')).toBe(2)
    const undone = undoMoves(game, 2)
    expect(undone.moves).toHaveLength(0)
    expect(positionKey(currentState(undone))).toBe(positionKey(currentState(createGame())))
  })

  it('後手番のプレイヤーは、CPU の初手だけなら戻せない', () => {
    const game = playMove(createGame(), mv(sq(7, 7), sq(7, 6), 'fu'))
    expect(undoCountForPlayer(game, 'gote')).toBe(0)
  })

  it('自分の手で詰ませたあとは1手戻すと終局が取り消される', () => {
    const state = parseSfen('4k4/9/4P4/9/9/9/9/9/K8 b G 1')
    const game = playMove(createGame(state), { type: 'drop', to: sq(5, 2), piece: 'kin' })
    expect(undoCountForPlayer(game, 'sente')).toBe(1)
    const undone = undoMoves(game, 1)
    expect(undone.result).toBeNull()
    expect(undone.moves).toHaveLength(0)
  })
})
