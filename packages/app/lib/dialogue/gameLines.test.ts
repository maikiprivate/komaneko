import { describe, expect, it } from 'vitest'

import { createGame, playMove, resign } from '../shogi/game'
import { parseSfen } from '../shogi/sfen'
import type { Move, PieceType, Position } from '../shogi/types'

import {
  ADVANTAGE_ENTER,
  ADVANTAGE_EXIT,
  GAME_LINES,
  type GameScene,
  type GameTone,
  advantageBand,
  bigPieceName,
  gameMoment,
  pickGameLine,
  toneForLevel,
} from './gameLines'

const move = (
  piece: PieceType,
  from: [number, number],
  to: [number, number],
  promote = false,
): Move => ({
  type: 'move',
  piece,
  from: { row: from[0], col: from[1] } as Position,
  to: { row: to[0], col: to[1] } as Position,
  promote,
})

const fromSfen = (sfen: string) => createGame(parseSfen(sfen))

describe('セリフの中身', () => {
  const scenes = Object.keys(GAME_LINES) as GameScene[]
  const tones: GameTone[] = ['gentle', 'normal', 'proud']

  it('吹き出し（2行）に収まるよう、どのセリフも25文字まで', () => {
    for (const scene of scenes) {
      for (const entry of GAME_LINES[scene]) {
        const text = entry.message.replace('{piece}', '飛車')
        expect([...text].length, `${entry.id}: ${text}`).toBeLessThanOrEqual(25)
      }
    }
  })

  it('id は重ならない', () => {
    const ids = scenes.flatMap((s) => GAME_LINES[s].map((e) => e.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('どの場面・どの口調でも3種類以上ある', () => {
    for (const scene of scenes) {
      for (const tone of tones) {
        const n = GAME_LINES[scene].filter((e) => !e.tones || e.tones.includes(tone)).length
        expect(n, `${scene} / ${tone}`).toBeGreaterThanOrEqual(3)
      }
    }
  })

  it('画面に「ねこ」とは出さない（呼び名は駒猫）', () => {
    for (const scene of scenes) {
      for (const entry of GAME_LINES[scene]) {
        expect(entry.message.replace('駒猫', '')).not.toMatch(/ねこ|猫/)
      }
    }
  })
})

describe('toneForLevel', () => {
  it('弱い段はやさしく、ほんきは得意げ、ほかはふつう', () => {
    expect(toneForLevel('hajimete')).toBe('gentle')
    expect(toneForLevel('yasashii')).toBe('gentle')
    expect(toneForLevel('futsuu')).toBe('normal')
    expect(toneForLevel('totemotsuyoi')).toBe('normal')
    expect(toneForLevel('honki')).toBe('proud')
  })
})

describe('pickGameLine', () => {
  it('rng で候補から選ぶ', () => {
    const first = pickGameLine('player_turn', { rng: () => 0 })
    expect(first).toEqual({ id: 'turn_1', message: 'あなたの番にゃ' })
    const lastOne = pickGameLine('player_turn', { rng: () => 0.9999 })
    expect(lastOne.id).toBe('turn_4')
  })

  it('避けたいセリフは選ばない', () => {
    for (let i = 0; i < 20; i++) {
      const line = pickGameLine('thinking', { avoid: ['thinking_1'], rng: () => i / 20 })
      expect(line.id).not.toBe('thinking_1')
    }
  })

  it('全部避けるときは避けずに選ぶ', () => {
    const all = GAME_LINES.thinking.map((e) => e.id)
    expect(pickGameLine('thinking', { avoid: all, rng: () => 0 }).id).toBe('thinking_1')
  })

  it('口調に合うセリフだけを選ぶ', () => {
    const proud = new Set<string>()
    const gentle = new Set<string>()
    for (let i = 0; i < 50; i++) {
      proud.add(pickGameLine('start', { tone: 'proud', rng: () => i / 50 }).id)
      gentle.add(pickGameLine('start', { tone: 'gentle', rng: () => i / 50 }).id)
    }
    expect(proud.has('start_6')).toBe(true)
    expect(proud.has('start_4')).toBe(false)
    expect(gentle.has('start_5')).toBe(true)
    expect(gentle.has('start_6')).toBe(false)
  })

  it('{piece} を駒の名前にする', () => {
    const line = pickGameLine('cpu_capture_big', { piece: '飛車', rng: () => 0 })
    expect(line.message).toBe('飛車をいただきにゃ！')
  })
})

describe('bigPieceName', () => {
  it('飛車・角（成った竜・馬も）だけ大駒', () => {
    expect(bigPieceName('hi')).toBe('飛車')
    expect(bigPieceName('ryu')).toBe('飛車')
    expect(bigPieceName('kaku')).toBe('角')
    expect(bigPieceName('uma')).toBe('角')
    expect(bigPieceName('kin')).toBeNull()
    expect(bigPieceName('fu')).toBeNull()
  })
})

describe('advantageBand', () => {
  it('境を超えると優勢・劣勢', () => {
    expect(advantageBand(ADVANTAGE_ENTER, 0)).toBe(1)
    expect(advantageBand(-ADVANTAGE_ENTER, 0)).toBe(-1)
    expect(advantageBand(ADVANTAGE_ENTER - 1, 0)).toBe(0)
  })

  it('一度入ったら、抜ける境までは同じ段階のまま', () => {
    expect(advantageBand(ADVANTAGE_EXIT, 1)).toBe(1)
    expect(advantageBand(ADVANTAGE_EXIT - 1, 1)).toBe(0)
    expect(advantageBand(-ADVANTAGE_EXIT, -1)).toBe(-1)
    expect(advantageBand(-ADVANTAGE_ENTER, 1)).toBe(-1)
  })
})

describe('gameMoment', () => {
  it('あなたが角を取ると大駒のセリフ（駒の名前つき）', () => {
    const g = playMove(fromSfen('4k4/9/9/9/2b6/9/9/2R6/4K4 b - 1'), move('hi', [7, 2], [4, 2]))
    expect(gameMoment(g, 'sente', 0)).toEqual({
      scene: 'player_capture_big',
      piece: '角',
      announcedBand: 0,
    })
  })

  it('駒を取ったときは優勢を言わず、次のふつうの手で言う', () => {
    let g = playMove(fromSfen('4k4/9/9/9/2b6/9/9/2R6/4K4 b - 1'), move('hi', [7, 2], [4, 2]))
    const m1 = gameMoment(g, 'sente', 0)
    g = playMove(g, move('ou', [0, 4], [0, 3]))
    const m2 = gameMoment(g, 'sente', m1.announcedBand)
    expect(m2).toEqual({ scene: 'cpu_behind', announcedBand: -1 })
    // 言ったあとはふつうの手にもどる
    g = playMove(g, move('ou', [8, 4], [8, 3]))
    expect(gameMoment(g, 'sente', m2.announcedBand)).toEqual({
      scene: 'thinking',
      announcedBand: -1,
    })
  })

  it('駒猫が歩を取る', () => {
    const g = playMove(fromSfen('4k4/9/9/4p4/4P4/9/9/9/4K4 w - 1'), move('fu', [3, 4], [4, 4]))
    expect(gameMoment(g, 'sente', 0).scene).toBe('cpu_capture')
  })

  it('成ったとき', () => {
    const g = playMove(fromSfen('4k4/9/9/S8/9/9/9/9/4K4 b - 1'), move('gin', [3, 0], [2, 0], true))
    expect(gameMoment(g, 'sente', 0).scene).toBe('player_promote')
    // 後手から見ると駒猫が成った
    expect(gameMoment(g, 'gote', 0).scene).toBe('cpu_promote')
  })

  it('王手は駒を取るより先に言う', () => {
    const g = playMove(fromSfen('4k4/9/9/9/9/9/9/R8/4K4 b - 1'), move('hi', [7, 0], [0, 0]))
    expect(gameMoment(g, 'sente', 0).scene).toBe('player_check')
    expect(gameMoment(g, 'gote', 0).scene).toBe('cpu_check')
  })

  it('ふつうの手: あなたが指したら考え中、駒猫が指したらあなたの番', () => {
    let g = playMove(createGame(), move('fu', [6, 2], [5, 2]))
    expect(gameMoment(g, 'sente', 0).scene).toBe('thinking')
    g = playMove(g, move('fu', [2, 6], [3, 6]))
    expect(gameMoment(g, 'sente', 0).scene).toBe('player_turn')
  })

  it('終局', () => {
    const g = playMove(createGame(), move('fu', [6, 2], [5, 2]))
    expect(gameMoment(resign(g, 'sente'), 'sente', 0).scene).toBe('player_resign')
    expect(gameMoment(resign(g, 'gote'), 'sente', 0).scene).toBe('player_win')
    const mate = { ...g, result: { winner: 'gote' as const, reason: 'checkmate' as const } }
    expect(gameMoment(mate, 'sente', 0).scene).toBe('cpu_win')
    const draw = { ...g, result: { winner: null, reason: 'sennichite' as const } }
    expect(gameMoment(draw, 'sente', 0).scene).toBe('draw')
  })
})
