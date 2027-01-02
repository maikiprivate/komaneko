import type { MatchStepContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'

import { type GameRecord, createGame, currentState, playMoveUnchecked } from '../../shogi/game'
import { getAllLegalMoves } from '../../shogi/rules'
import { parseSfen } from '../../shogi/sfen'

function must<T>(value: T | null | undefined): T {
  if (value == null) throw new Error('値がありません')
  return value
}

import { cpuMoveFilter } from './cpu'
import { judgeMatch, materialBalance } from './judge'
import { moveToUsi, usiToMove } from './usi'

const content = (patch: Partial<MatchStepContent>): MatchStepContent => ({
  title: 't',
  intro: 'i',
  playerSide: 'sente',
  goal: { type: 'mate' },
  maxMoves: 3,
  cpuLevel: 'hajimete',
  hint: { text: 'h' },
  solution: ['G*5b'],
  ...patch,
})

/** USI の手を順に指す */
function play(sfen: string, usis: string[]): GameRecord {
  let game = createGame(parseSfen(sfen))
  for (const usi of usis) {
    const move = usiToMove(currentState(game), usi)
    if (!move) throw new Error(`指せない手: ${usi}`)
    game = playMoveUnchecked(game, move)
  }
  return game
}

describe('USI', () => {
  const sfen = '4k4/9/9/9/9/9/4P4/9/4K4 b G 1'
  it('手と USI を行き来する', () => {
    const state = parseSfen(sfen)
    for (const move of getAllLegalMoves(state, 'sente')) {
      expect(usiToMove(state, moveToUsi(move))).toEqual(move)
    }
    expect(moveToUsi(must(usiToMove(state, 'G*5b')))).toBe('G*5b')
    expect(moveToUsi(must(usiToMove(state, '5g5f')))).toBe('5g5f')
  })

  it('指せない手・形の違う手は null', () => {
    const state = parseSfen(sfen)
    expect(usiToMove(state, '5g5e')).toBeNull()
    expect(usiToMove(state, 'S*5b')).toBeNull()
    expect(usiToMove(state, 'xx')).toBeNull()
  })

  it('成る・成らないを分ける', () => {
    const state = parseSfen('4k4/9/9/4P4/9/9/9/9/4K4 b - 1')
    // 5d→5c は成れる
    expect(usiToMove(state, '5d5c+')).toMatchObject({ promote: true })
    expect(usiToMove(state, '5d5c')).toMatchObject({ promote: false })
  })
})

describe('materialBalance', () => {
  it('成り駒は元の駒として数え、持ち駒も数える', () => {
    // 先手: 玉・と(歩1)・持ち駒 金(6)  後手: 玉・歩(1)
    const state = parseSfen('4k4/4p4/9/9/9/9/4+P4/9/4K4 b G 1')
    expect(materialBalance(state, 'sente')).toBe(6)
    expect(materialBalance(state, 'gote')).toBe(-6)
  })
})

describe('judgeMatch: 詰ます', () => {
  const sfen = '4k4/9/4P4/9/9/9/9/9/4K4 b G 1'
  it('詰ませたら達成', () => {
    const game = play(sfen, ['G*5b'])
    expect(judgeMatch(game, content({}), 'sente')).toMatchObject({
      outcome: 'cleared',
      movesUsed: 1,
    })
  })

  it('途中は playing で、残りの手数を数える', () => {
    const game = play(sfen, ['5i4h'])
    expect(judgeMatch(game, content({}), 'sente')).toMatchObject({
      outcome: 'playing',
      movesUsed: 1,
      movesLeft: 2,
    })
  })

  it('手数を使い切ったら失敗', () => {
    const game = play(sfen, ['5i4h', '5a4a', '4h3h', '4a5a', '3h4h'])
    expect(judgeMatch(game, content({}), 'sente')).toMatchObject({
      outcome: 'failed',
      reason: 'moves',
      movesUsed: 3,
    })
  })

  it('詰まされたら失敗', () => {
    // 後手が G*5h で詰ます
    const game = play('4k4/9/9/9/9/9/4p4/9/4K4 w g 1', [])
    const after = playMoveUnchecked(game, must(usiToMove(currentState(game), 'G*5h')))
    const result = judgeMatch(after, content({ playerSide: 'sente' }), 'sente')
    expect(result).toMatchObject({ outcome: 'failed', reason: 'mated' })
  })
})

describe('judgeMatch: 駒を取る', () => {
  // 先手: 飛 5e  後手: 歩 5c・歩 3e・玉 1a
  const sfen = '8k/9/4p4/9/4R1p2/9/9/9/K8 b - 1'
  it('決めた数を取ったらすぐ達成（取り返されても数える）', () => {
    const game = play(sfen, ['5e5c+'])
    const c = content({ goal: { type: 'capture', count: 1 } })
    expect(judgeMatch(game, c, 'sente')).toMatchObject({ outcome: 'cleared', captured: 1 })
    const two = content({ goal: { type: 'capture', count: 2 } })
    expect(judgeMatch(game, two, 'sente')).toMatchObject({ outcome: 'playing', captured: 1 })
  })

  it('駒の種類をしぼると、ほかの駒は数えない', () => {
    const game = play(sfen, ['5e5c+'])
    const c = content({ goal: { type: 'capture', count: 1, pieces: ['kyo'] } })
    expect(judgeMatch(game, c, 'sente')).toMatchObject({ outcome: 'playing', captured: 0 })
  })

  it('駒得は駒猫が応じたあとで数える', () => {
    const c = content({ goal: { type: 'capture', material: 1 } })
    const afterMine = play(sfen, ['5e5c+'])
    expect(judgeMatch(afterMine, c, 'sente').outcome).toBe('playing')
    const afterReply = play(sfen, ['5e5c+', '1a2a'])
    expect(judgeMatch(afterReply, c, 'sente')).toMatchObject({ outcome: 'cleared', balance: 1 })
  })

  it('駒得が取り返されたら数えない・上限で失敗', () => {
    // 先手 歩 5d が 5c の歩を取ると、後手の金 5b が取り返す
    const s = '4k4/4g4/4p4/4P4/9/9/9/9/K8 b - 1'
    const c = content({ goal: { type: 'capture', material: 1 }, maxMoves: 1 })
    const game = play(s, ['5d5c+', '5b5c'])
    expect(judgeMatch(game, c, 'sente')).toMatchObject({ outcome: 'failed', reason: 'moves' })
  })
})

describe('judgeMatch: 守りきる', () => {
  const sfen = '4k4/9/9/9/9/9/9/9/4K4 b R 1'
  it('上限まで指して、駒猫が応じたら達成', () => {
    const c = content({ goal: { type: 'survive' }, maxMoves: 1 })
    expect(judgeMatch(play(sfen, ['5i4h']), c, 'sente').outcome).toBe('playing')
    expect(judgeMatch(play(sfen, ['5i4h', '5a4a']), c, 'sente').outcome).toBe('cleared')
  })

  it('駒損が許す数より大きければ失敗', () => {
    // 先手の飛車を後手の玉が取る
    const s = '4k4/4R4/9/9/9/9/9/9/4K4 b - 1'
    const c = content({ goal: { type: 'survive', maxLoss: 3 }, maxMoves: 1 })
    const game = play(s, ['5i4h', '5a5b'])
    expect(judgeMatch(game, c, 'sente')).toMatchObject({ outcome: 'failed', reason: 'loss' })
    const loose = content({ goal: { type: 'survive', maxLoss: 10 }, maxMoves: 1 })
    expect(judgeMatch(game, loose, 'sente').outcome).toBe('cleared')
  })
})

describe('judgeMatch: マスへ・成る', () => {
  const sfen = '8k/9/9/4P4/9/9/9/9/K8 b - 1'
  it('成ったあと、駒猫が応じても残っていれば達成', () => {
    const c = content({ goal: { type: 'reach', piece: 'fu', squares: ['5c'], promote: true } })
    expect(judgeMatch(play(sfen, ['5d5c+']), c, 'sente').outcome).toBe('playing')
    expect(judgeMatch(play(sfen, ['5d5c+', '1a2a']), c, 'sente').outcome).toBe('cleared')
  })

  it('成らなければ数えない', () => {
    const c = content({ goal: { type: 'reach', piece: 'fu', squares: ['5c'], promote: true } })
    expect(judgeMatch(play(sfen, ['5d5c', '1a2a']), c, 'sente').outcome).toBe('playing')
  })

  it('取られたら数えない', () => {
    const s = '8k/4g4/9/4P4/9/9/9/9/K8 b - 1'
    const c = content({ goal: { type: 'reach', piece: 'fu', squares: ['5c'] }, maxMoves: 1 })
    expect(judgeMatch(play(s, ['5d5c', '5b5c']), c, 'sente')).toMatchObject({
      outcome: 'failed',
      reason: 'moves',
    })
  })
})

describe('judgeMatch: 形を作る', () => {
  const sfen = '4k4/9/9/9/9/9/9/4G4/4K4 b - 1'
  const c = content({
    goal: {
      type: 'shape',
      placements: [
        { piece: 'ou', square: '4h' },
        { piece: 'kin', square: '5h' },
      ],
    },
  })
  it('そろったらすぐ達成', () => {
    expect(judgeMatch(play(sfen, ['5i4h']), c, 'sente').outcome).toBe('cleared')
  })
  it('上限までにそろわなければ失敗', () => {
    const one = { ...c, maxMoves: 1 }
    expect(judgeMatch(play(sfen, ['5i6h']), one, 'sente')).toMatchObject({
      outcome: 'failed',
      reason: 'moves',
    })
  })
})

describe('judgeMatch: 後手番', () => {
  it('後手番でも自分の手だけを数える', () => {
    // 後手の番。後手が先手玉を G*5h で詰ます
    const sfen = '4k4/9/9/9/9/9/4p4/9/4K4 w g 1'
    const c = content({ playerSide: 'gote', solution: ['G*5h'] })
    const game = play(sfen, ['G*5h'])
    expect(judgeMatch(game, c, 'gote')).toMatchObject({ outcome: 'cleared', movesUsed: 1 })
  })
})

describe('cpuMoveFilter（駒猫の手のしぼり）', () => {
  // 後手: 玉 5a・金 4a・歩 9c  先手: 玉 5i
  const sfen = '4kg3/9/p8/9/9/9/9/9/4K4 w - 1'
  const state = parseSfen(sfen)
  const legal = getAllLegalMoves(state, 'gote')

  it('しぼらなければ undefined', () => {
    expect(cpuMoveFilter(content({}), createGame(state), 'gote')).toBeUndefined()
  })

  it('動かしてよい駒だけ', () => {
    const f = must(cpuMoveFilter(content({ cpuPieces: ['ou'] }), createGame(state), 'gote'))
    const allowed = legal.filter(f)
    expect(allowed.length).toBeGreaterThan(0)
    expect(allowed.every((m) => m.piece === 'ou')).toBe(true)
  })

  it('はじめの決まった手（何手目かで変わる）', () => {
    const c = content({ cpuOpening: [['5a6b', '4a3a']], cpuPieces: ['ou'] })
    const f = must(cpuMoveFilter(c, createGame(state), 'gote'))
    expect(legal.filter(f).map(moveToUsi).sort()).toEqual(['4a3a', '5a6b'])
    // 駒猫の2手目は決まった手がないので、駒のしぼりだけ
    const game = play(sfen, ['5a6b', '5i4h'])
    const f2 = must(cpuMoveFilter(c, game, 'gote'))
    const legal2 = getAllLegalMoves(currentState(game), 'gote')
    expect(legal2.filter(f2).every((m) => m.piece === 'ou')).toBe(true)
  })

  it('決まった手・しぼった駒で指せる手がなければ、しぼらない', () => {
    const c = content({ cpuOpening: [['1a1b']], cpuPieces: ['hi'] })
    expect(cpuMoveFilter(c, createGame(state), 'gote')).toBeUndefined()
  })

  it('成り駒は元の駒として数える', () => {
    const s = parseSfen('4k4/9/9/9/9/9/9/4+p4/K8 w - 1')
    const f = must(cpuMoveFilter(content({ cpuPieces: ['fu'] }), createGame(s), 'gote'))
    const moves = getAllLegalMoves(s, 'gote').filter(f)
    expect(moves.length).toBeGreaterThan(0)
    expect(moves.every((m) => m.piece === 'to')).toBe(true)
  })
})
