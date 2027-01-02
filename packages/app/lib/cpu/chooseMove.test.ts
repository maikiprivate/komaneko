import { describe, expect, it } from 'vitest'

import { createGame, currentState, isLegalMove, playMoveUnchecked } from '../shogi/game'
import { applyMove, promote } from '../shogi/moveGenerator'
import { getAllLegalMoves, isCheckmate } from '../shogi/rules'
import { parseSfen } from '../shogi/sfen'
import type { BoardState, Move, Position } from '../shogi/types'
import { chooseMove, chooseMoveAsync, createSeededRng, think } from './chooseMove'
import { evaluatePosition } from './engine/evaluate'
import { SearchPosition } from './engine/position'
import { CPU_LEVELS, getCpuLevel } from './levels'
import { bestReplyGain, boardValue, captureSwing } from './testOracle'

const sq = (file: number, rank: number): Position => ({ row: rank - 1, col: 9 - file })
const seeds = Array.from({ length: 20 }, (_, i) => i + 1)
const isAt = (move: Move | null, pos: Position) =>
  move !== null && move.to.row === pos.row && move.to.col === pos.col

/** 上の段（駒をタダで取られる手・1手で詰まされる手を指さない段） */
const UPPER = ['tsuyoi', 'totemotsuyoi', 'honki'] as const

/** 指したあと、相手に1手で詰まされるか */
function allowsMateInOne(state: BoardState, move: Move): boolean {
  const after = applyMove(state, move)
  const mover = state.turn
  return getAllLegalMoves(after, after.turn).some((reply) =>
    isCheckmate(applyMove(after, reply), mover),
  )
}

describe('強さの段階', () => {
  it('6〜7段階あり、星が順に増え、上の段ほど深く読む', () => {
    expect(CPU_LEVELS.length).toBeGreaterThanOrEqual(6)
    expect(CPU_LEVELS.length).toBeLessThanOrEqual(7)
    CPU_LEVELS.forEach((level, i) => {
      expect(level.stars).toBe(i + 1)
      if (i > 0) {
        const lower = CPU_LEVELS[i - 1]
        expect(level.maxDepth).toBeGreaterThanOrEqual(lower.maxDepth)
        expect(level.temperature).toBeLessThanOrEqual(lower.temperature)
        expect(level.maxNodes + level.maxDepth * 1000).toBeGreaterThan(
          lower.maxNodes + lower.maxDepth * 1000 - 1,
        )
      }
      // 遅い端末でも1手は2秒くらいまで
      expect(level.timeMs).toBeLessThanOrEqual(2000)
    })
  })

  it('知らない id は「はじめて」になる', () => {
    expect(getCpuLevel('nope').id).toBe('hajimete')
  })
})

describe('評価', () => {
  it('初期局面は互角（0）', () => {
    const pos = SearchPosition.fromBoardState(createGame().states[0])
    expect(evaluatePosition(pos)).toBe(0)
  })

  it('駒得している側がプラス、手番の側から見た点数', () => {
    const sente = SearchPosition.fromBoardState(parseSfen('4k4/9/9/9/9/9/9/9/4K4 b R 1'))
    expect(evaluatePosition(sente)).toBeGreaterThan(900)
    const gote = SearchPosition.fromBoardState(parseSfen('4k4/9/9/9/9/9/9/9/4K4 w R 1'))
    expect(evaluatePosition(gote)).toBeLessThan(-900)
  })

  it('持ち駒は盤上の同じ駒より少し高い', () => {
    const hand = SearchPosition.fromBoardState(parseSfen('4k4/9/9/9/9/9/9/9/4K4 b S 1'))
    const board = SearchPosition.fromBoardState(parseSfen('4k4/9/9/9/9/9/9/S8/4K4 b - 1'))
    expect(evaluatePosition(hand)).toBeGreaterThan(evaluatePosition(board))
  })

  it('玉のまわりに金銀がいるほうが良い', () => {
    const guarded = SearchPosition.fromBoardState(parseSfen('4k4/9/9/9/9/9/9/3GS4/4K4 b - 1'))
    const apart = SearchPosition.fromBoardState(parseSfen('4k4/9/9/9/9/9/9/9/GS2K4 b - 1'))
    expect(evaluatePosition(guarded)).toBeGreaterThan(evaluatePosition(apart))
  })
})

describe('はじめて', () => {
  it('タダで取れる駒があれば、ほとんどの場合は取る', () => {
    // 先手金 5五 の前に後手飛 5四（ひもなし）
    const state = parseSfen('k8/9/9/4r4/4G4/9/9/9/K8 b - 1')
    const captures = seeds.filter((seed) =>
      isAt(chooseMove(state, 'hajimete', { rng: createSeededRng(seed) }), sq(5, 4)),
    )
    expect(captures.length).toBeGreaterThanOrEqual(15)
  })

  it('初期局面では、いろいろな手を指す（気まぐれ）', () => {
    const state = createGame().states[0]
    const moves = new Set(
      seeds.map((seed) =>
        JSON.stringify(chooseMove(state, 'hajimete', { rng: createSeededRng(seed) })),
      ),
    )
    expect(moves.size).toBeGreaterThanOrEqual(6)
  })
})

describe('詰み', () => {
  const mateIn1 = parseSfen('4k4/9/4P4/9/9/9/9/9/K8 b G 1')
  const isMateMove = (move: Move | null) =>
    move?.type === 'drop' && move.piece === 'kin' && move.to.row === 1 && move.to.col === 4

  it.each(CPU_LEVELS.map((l) => l.id))('%s は1手詰めを必ず指す', (id) => {
    for (const seed of seeds.slice(0, 5)) {
      expect(isMateMove(chooseMove(mateIn1, id, { rng: createSeededRng(seed) }))).toBe(true)
    }
  })

  it('指せる手がなければ null', () => {
    const mated = applyMove(mateIn1, { type: 'drop', to: sq(5, 2), piece: 'kin' })
    expect(chooseMove(mated, 'honki')).toBeNull()
  })

  it.each(UPPER)('%s は1手で詰まされる手を指さない', (id) => {
    // 後手は 1八 に金を打てば詰み（1七 のと金がひも）。先手はそれを防がないといけない
    const state = parseSfen('k8/9/9/9/9/9/8+p/9/R7K b g 1')
    expect(
      getAllLegalMoves(state, 'sente').filter((m) => allowsMateInOne(state, m)).length,
    ).toBeGreaterThan(5)
    for (const seed of seeds.slice(0, 8)) {
      const move = chooseMove(state, id, { rng: createSeededRng(seed) })
      expect(move).not.toBeNull()
      if (move) expect(allowsMateInOne(state, move)).toBe(false)
    }
  })
})

describe('駒の取られ方', () => {
  // 先手銀 5五 に後手桂 4三 が当たっている（銀は桂を取れない）
  const attacked = parseSfen('4k4/9/5n3/9/4S4/9/PPP3PPP/9/3GKG3 b - 1')

  it.each(UPPER)('%s は当たっている駒を逃がす', (id) => {
    for (const seed of seeds.slice(0, 10)) {
      const move = chooseMove(attacked, id, { rng: createSeededRng(seed) })
      expect(move).not.toBeNull()
      if (move) expect(bestReplyGain(applyMove(attacked, move))).toBe(0)
    }
  })

  it.each(['yasashii', ...UPPER] as const)('%s はひものある歩を飛車で取らない', (id) => {
    // 先手飛 5八、後手歩 5四 に後手金 5三 のひも
    const state = parseSfen('4k4/9/4g4/4p4/9/9/9/4R4/K8 b - 1')
    for (const seed of seeds.slice(0, 10)) {
      const move = chooseMove(state, id, { rng: createSeededRng(seed) })
      const takesPawn = move?.type === 'move' && move.piece === 'hi' && isAt(move, sq(5, 4))
      expect(takesPawn).toBe(false)
    }
  })

  it.each(UPPER)('%s は対局の途中でも、駒をタダで取られる手を指さない', (id) => {
    // 「ふつう」を相手に進めた局面で、毎手「指した手の得 − 相手のすぐの駒得」が大きく損になっていないか
    // （歩の突き捨てはよくある手なので、歩1枚ぶんまでの損は数えない）
    const rng = createSeededRng(5)
    let game = createGame()
    let hung = 0
    let moves = 0
    for (let i = 0; i < 40 && !game.result; i++) {
      const state = currentState(game)
      const move = chooseMove(state, i % 2 === 0 ? id : 'futsuu', { rng, game })
      if (!move) break
      if (i % 2 === 0) {
        moves++
        const opponent = state.turn === 'sente' ? 'gote' : 'sente'
        // 指す前から取られそうな駒があった局面は数えない（逃げきれないことがある）
        const before = bestReplyGain({ ...state, turn: opponent })
        if (before === 0 && moveGain(state, move) - bestReplyGain(applyMove(state, move)) < -250) {
          hung++
        }
      }
      game = playMoveUnchecked(game, move)
    }
    expect(hung / moves).toBeLessThan(0.1)
  })
})

/** 指した手そのものの駒得（取った駒と成り） */
function moveGain(state: BoardState, move: Move): number {
  if (move.type !== 'move') return 0
  const target = state.board[move.to.row][move.to.col]
  let gain = target ? captureSwing(target.type) : 0
  if (move.promote) gain += boardValue(promote(move.piece)) - boardValue(move.piece)
  return gain
}

describe('禁じ手を指さない', () => {
  it.each(CPU_LEVELS.map((l) => l.id))('%s は 40 手指しても合法手だけ', (id) => {
    const rng = createSeededRng(42)
    let game = createGame()
    for (let i = 0; i < 40 && !game.result; i++) {
      const state = currentState(game)
      const move = chooseMove(state, id, { rng, game })
      expect(move).not.toBeNull()
      if (!move) break
      expect(isLegalMove(state, move)).toBe(true)
      game = playMoveUnchecked(game, move)
    }
  })

  it('打ち歩詰めになる歩は打たない（金・歩を持っていても金で詰ませる）', () => {
    const state = parseSfen('7nk/9/7G1/9/9/9/9/9/K8 b GP 1')
    for (const level of CPU_LEVELS) {
      for (const seed of seeds.slice(0, 5)) {
        const move = chooseMove(state, level.id, { rng: createSeededRng(seed) })
        expect(move && isLegalMove(state, move)).toBe(true)
        expect(
          move?.type === 'drop' && move.piece === 'fu' && move.to.row === 1 && move.to.col === 8,
        ).toBe(false)
      }
    }
  })

  it('連続王手の千日手で負けになる手は指さない', () => {
    // 先手の飛車が 2一・2二 を往復して王手をかけ続け、後手玉が 1一・1二 を往復する形を3回くり返したところ
    let game = createGame(parseSfen('8k/9/9/9/9/9/9/9/K6R1 b - 1'))
    const loop: Move[] = [
      { type: 'move', from: sq(2, 9), to: sq(2, 1), piece: 'hi', promote: false },
      { type: 'move', from: sq(1, 1), to: sq(1, 2), piece: 'ou', promote: false },
      { type: 'move', from: sq(2, 1), to: sq(2, 2), piece: 'hi', promote: false },
      { type: 'move', from: sq(1, 2), to: sq(1, 1), piece: 'ou', promote: false },
    ]
    const back: Move[] = [
      { type: 'move', from: sq(2, 2), to: sq(2, 1), piece: 'hi', promote: false },
      { type: 'move', from: sq(1, 1), to: sq(1, 2), piece: 'ou', promote: false },
      { type: 'move', from: sq(2, 1), to: sq(2, 2), piece: 'hi', promote: false },
      { type: 'move', from: sq(1, 2), to: sq(1, 1), piece: 'ou', promote: false },
    ]
    for (const m of loop) game = playMoveUnchecked(game, m)
    for (let i = 0; i < 2; i++) for (const m of back) game = playMoveUnchecked(game, m)
    expect(game.result).toBeNull()
    // ここで 2二→2一 と王手すると同じ局面が4回目（連続王手の千日手で先手の負け）
    const losing = playMoveUnchecked(game, back[0])
    expect(losing.result?.winner).toBe('gote')
    for (const level of CPU_LEVELS) {
      const move = chooseMove(currentState(game), level.id, { rng: createSeededRng(1), game })
      expect(move).not.toBeNull()
      if (move) expect(playMoveUnchecked(game, move).result?.winner).not.toBe('gote')
    }
  })
})

describe('考える時間', () => {
  it('時間切れでも合法手を返す', () => {
    let t = 0
    const now = () => {
      t += 1000
      return t
    }
    const state = createGame().states[0]
    const move = chooseMove(state, 'honki', { rng: createSeededRng(1), now, timeBudgetMs: 1 })
    expect(move && isLegalMove(state, move)).toBe(true)
  })

  it('読みの途中で時間切れになっても、局面を壊さずに合法手を返す', () => {
    // 角換わりのあと、互いに角を持っている局面
    const state = parseSfen(
      'ln1g1gsnl/1r1s2k2/p1pppp1pp/6p2/1p7/2P6/PPSPPPPPP/7R1/LN1GKGSNL b Bb 1',
    )
    let t = 0
    // 局面を数百読んだところで時間切れになる
    const now = () => {
      t += 0.05
      return t
    }
    for (const seed of seeds.slice(0, 3)) {
      const result = think(state, 'honki', { rng: createSeededRng(seed), now, timeBudgetMs: 40 })
      expect(result.move && isLegalMove(state, result.move)).toBe(true)
    }
  })

  it('非同期版も合法手を返す', async () => {
    const state = createGame().states[0]
    const move = await chooseMoveAsync(state, 'tsuyoi', { rng: createSeededRng(3), sliceMs: 0 })
    expect(move && isLegalMove(state, move)).toBe(true)
  })

  it('非同期版は取り消されたら null', async () => {
    const state = createGame().states[0]
    const move = await chooseMoveAsync(state, 'honki', { isCancelled: () => true })
    expect(move).toBeNull()
  })

  it('中盤の局面でも、ほんき の1手は Node で 300ms 以内（局面の数で区切っている）', () => {
    const state = parseSfen(
      'ln1g1gsnl/1r1s2k2/p1pppp1pp/6p2/1p7/2P6/PPSPPPPPP/7R1/LN1GKGSNL b Bb 1',
    )
    const start = Date.now()
    chooseMove(state, 'honki', { rng: createSeededRng(9), timeBudgetMs: 100_000 })
    expect(Date.now() - start).toBeLessThan(300)
  })
})

describe('指してよい手のしぼり（allowMove）', () => {
  it('しぼった手だけから選ぶ', () => {
    // 後手: 玉 5a・金 4a  先手: 玉 5i・飛 5e（後手の番）
    const state = parseSfen('4kg3/9/9/9/4R4/9/9/9/4K4 w - 1')
    for (const seed of seeds.slice(0, 8)) {
      const move = chooseMove(state, 'hajimete', {
        rng: createSeededRng(seed),
        allowMove: (m) => m.piece === 'ou',
      })
      expect(move?.piece).toBe('ou')
    }
  })

  it('しぼった手が1つもなければ、ふつうに選ぶ', () => {
    const state = parseSfen('4kg3/9/9/9/4R4/9/9/9/4K4 w - 1')
    const move = chooseMove(state, 'hajimete', { rng: createSeededRng(1), allowMove: () => false })
    expect(move).not.toBeNull()
    if (move) expect(isLegalMove(state, move)).toBe(true)
  })
})
