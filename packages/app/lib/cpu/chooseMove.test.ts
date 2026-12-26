import { describe, expect, it } from 'vitest'

import { createGame, currentState, isLegalMove, playMoveUnchecked } from '../shogi/game'
import { applyMove } from '../shogi/moveGenerator'
import { parseSfen } from '../shogi/sfen'
import type { Move, Position } from '../shogi/types'
import {
  attackersOf,
  bestReplyGain,
  chooseMove,
  chooseMoveAsync,
  createSeededRng,
} from './chooseMove'
import { evaluate } from './evaluate'
import { CPU_LEVELS, getCpuLevel } from './levels'

const sq = (file: number, rank: number): Position => ({ row: rank - 1, col: 9 - file })
const seeds = Array.from({ length: 20 }, (_, i) => i + 1)

describe('強さの段階', () => {
  it('3〜5段階あり、星が順に増える', () => {
    expect(CPU_LEVELS.length).toBeGreaterThanOrEqual(3)
    expect(CPU_LEVELS.length).toBeLessThanOrEqual(5)
    CPU_LEVELS.forEach((level, i) => expect(level.stars).toBe(i + 1))
  })

  it('知らない id は「はじめて」になる', () => {
    expect(getCpuLevel('nope').id).toBe('hajimete')
  })
})

describe('評価', () => {
  it('初期局面は互角（0）', () => {
    const state = createGame().states[0]
    expect(evaluate(state, 'sente')).toBe(0)
    expect(evaluate(state, 'gote')).toBe(0)
  })

  it('駒得している側がプラス', () => {
    const state = parseSfen('4k4/9/9/9/9/9/9/9/4K4 b R 1')
    expect(evaluate(state, 'sente')).toBeGreaterThan(900)
    expect(evaluate(state, 'gote')).toBeLessThan(-900)
  })
})

describe('attackersOf / bestReplyGain', () => {
  it('ひも（自分の駒が利いているか）が分かる', () => {
    // 先手金 5八 が 5七 の銀に利いている
    const state = parseSfen('4k4/9/9/9/9/9/4S4/4G4/K8 b - 1')
    expect(attackersOf(state.board, sq(5, 7), 'sente')).toEqual(['kin'])
  })

  it('タダで取れる駒があれば、その分の得', () => {
    // 後手番。後手飛 5一 の前に先手の金 5五（ひもなし）
    const state = parseSfen('4r4/9/9/9/4G4/9/9/9/K7k w - 1')
    expect(bestReplyGain(state)).toBeGreaterThan(1000)
  })

  it('取っても取り返されて損なら 0', () => {
    // 後手飛 5一、先手歩 5五 に先手金 5六 のひも
    const state = parseSfen('4r4/9/9/9/4P4/4G4/9/9/K7k w - 1')
    expect(bestReplyGain(state)).toBe(0)
  })
})

describe('はじめて', () => {
  it('タダで取れる駒があれば、ほとんどの場合は取る', () => {
    // 先手金 5五 の前に後手飛 5四（ひもなし）
    const state = parseSfen('k8/9/9/4r4/4G4/9/9/9/K8 b - 1')
    let captures = 0
    for (const seed of seeds) {
      const move = chooseMove(state, 'hajimete', { rng: createSeededRng(seed) })
      if (move?.type === 'move' && move.to.row === sq(5, 4).row && move.to.col === sq(5, 4).col) {
        captures++
      }
    }
    expect(captures).toBeGreaterThanOrEqual(15)
  })

  it('取れる駒がなければ、いろいろな手を指す（乱択）', () => {
    const state = createGame().states[0]
    const moves = new Set(
      seeds.map((seed) =>
        JSON.stringify(chooseMove(state, 'hajimete', { rng: createSeededRng(seed) })),
      ),
    )
    expect(moves.size).toBeGreaterThanOrEqual(8)
  })
})

describe('詰み', () => {
  const mateIn1 = parseSfen('4k4/9/4P4/9/9/9/9/9/K8 b G 1')
  const isMateMove = (move: Move | null) =>
    move?.type === 'drop' && move.piece === 'kin' && move.to.row === 1 && move.to.col === 4

  it.each(['yasashii', 'futsuu', 'tsuyome'] as const)('%s は1手詰めを必ず指す', (id) => {
    for (const seed of seeds.slice(0, 5)) {
      expect(isMateMove(chooseMove(mateIn1, id, { rng: createSeededRng(seed) }))).toBe(true)
    }
  })

  it('指せる手がなければ null', () => {
    const mated = applyMove(mateIn1, { type: 'drop', to: sq(5, 2), piece: 'kin' })
    expect(chooseMove(mated, 'tsuyome')).toBeNull()
  })
})

describe('駒の取られ方', () => {
  // 先手銀 5五 に後手桂 4三 が当たっている（銀は桂を取れない）
  const attacked = parseSfen('4k4/9/5n3/9/4S4/9/PPP3PPP/9/3GKG3 b - 1')

  it('つよめ は当たっている駒を逃がす（2手読み）', () => {
    for (const seed of seeds.slice(0, 10)) {
      const move = chooseMove(attacked, 'tsuyome', { rng: createSeededRng(seed) })
      expect(move).not.toBeNull()
      if (!move) continue
      expect(bestReplyGain(applyMove(attacked, move))).toBe(0)
    }
  })

  it('ふつう は動かした駒しか確かめないので、当たりの駒を放っておくことがある', () => {
    const left = seeds.filter((seed) => {
      const move = chooseMove(attacked, 'futsuu', { rng: createSeededRng(seed) })
      return move && bestReplyGain(applyMove(attacked, move)) > 0
    })
    expect(left.length).toBeGreaterThan(0)
  })

  it.each(['yasashii', 'futsuu', 'tsuyome'] as const)('%s はひものある歩を飛車で取らない', (id) => {
    // 先手飛 5八、後手歩 5四 に後手金 5三 のひも
    const state = parseSfen('4k4/9/4g4/4p4/9/9/9/4R4/K8 b - 1')
    for (const seed of seeds.slice(0, 10)) {
      const move = chooseMove(state, id, { rng: createSeededRng(seed) })
      const takesPawn = move?.type === 'move' && move.piece === 'hi' && move.to.row === sq(5, 4).row
      expect(takesPawn).toBe(false)
    }
  })
})

describe('禁じ手を指さない', () => {
  it.each(CPU_LEVELS.map((l) => l.id))('%s は 80 手指しても合法手だけ', (id) => {
    const rng = createSeededRng(42)
    let game = createGame()
    for (let i = 0; i < 80 && !game.result; i++) {
      const state = currentState(game)
      const move = chooseMove(state, id, { rng })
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
})

describe('考える時間', () => {
  it('時間切れでも合法手を返す', () => {
    let t = 0
    const now = () => {
      t += 1000
      return t
    }
    const state = createGame().states[0]
    const move = chooseMove(state, 'tsuyome', { rng: createSeededRng(1), now, timeBudgetMs: 1 })
    expect(move && isLegalMove(state, move)).toBe(true)
  })

  it('非同期版も合法手を返す', async () => {
    const state = createGame().states[0]
    const move = await chooseMoveAsync(state, 'tsuyome', { rng: createSeededRng(3), sliceMs: 0 })
    expect(move && isLegalMove(state, move)).toBe(true)
  })

  it('非同期版は取り消されたら null', async () => {
    const state = createGame().states[0]
    const move = await chooseMoveAsync(state, 'tsuyome', { isCancelled: () => true })
    expect(move).toBeNull()
  })

  it('中盤の局面でも、つよめ の1手は Node で 100ms 以内', () => {
    // 角換わりのあと、互いに角を持っている局面
    const state = parseSfen(
      'ln1g1gsnl/1r1s2k2/p1pppp1pp/6p2/1p7/2P6/PPSPPPPPP/7R1/LN1GKGSNL b Bb 1',
    )
    const start = Date.now()
    chooseMove(state, 'tsuyome', { rng: createSeededRng(9) })
    expect(Date.now() - start).toBeLessThan(100)
  })
})
