/**
 * 手筋（両取り）の型
 *
 * 型 = 「持ち駒を打つマス D」と「D から利く2つのマス」に相手の駒を置く。
 * 正解の手順は [打つ, 相手の一番よい応手, 残った駒を取る] の3手。
 *
 * 採用の条件（tactics.ts の浅い読みで機械的に確かめる）:
 *   - D に打つと、ねらう2枚の両方に利いている
 *   - 相手のどの応手でも、先手は駒得できる（＝相手の1手で両方は守れない／取られても得）
 *   - D に打つ以外の手では駒得できない（＝正解が1つに決まる）
 *   - どの手でも相手が詰まない（詰みを教える問題にしない）
 */

import { getPossibleMoves } from '../../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../../src/lib/shogi/rules'
import { createEmptyBoard } from '../../../src/lib/shogi/sfen'
import type { PieceType, Position } from '../../../src/lib/shogi/types'
import type { Placement } from '../board'
import { moveToSfen, samePos, squareName } from '../board'
import type { BoardMarks, Pattern } from '../generator'
import type { Rng } from '../rng'
import {
  type FirstMoveAnalysis,
  analyzeAll,
  applyMove,
  bestCaptures,
  captureMoves,
  withTurn,
} from '../tactics'

/** 文章に使う駒の名前 */
export const PIECE_LABEL: Partial<Record<PieceType, string>> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛車',
  ou: '玉',
}
const label = (t: PieceType) => PIECE_LABEL[t] ?? t

interface Area {
  rows: [number, number]
  cols: [number, number]
}

/** 読みの結果から作る、文章用の情報 */
export interface ForkStory {
  drop: Position
  targetTypes: [PieceType, PieceType]
  /** 相手が応手で動かした駒（ねらわれた駒を逃がしたなら、その駒） */
  movedType: PieceType
  movedTarget: boolean
  /** 3手目で取った駒 */
  capturedType: PieceType
  /** 3手目で取った駒を取り返されるか */
  recaptured: boolean
  gain: number
}

export interface ForkOptions {
  id: string
  description: string
  piece: { type: PieceType; name: string }
  /** 打つマスの範囲 */
  dropArea: Area
  /** D から利くマス（空の盤）の中から、ねらう2マスと駒の種類を選ぶ。選べなければ null */
  chooseTargets(
    rng: Rng,
    drop: Position,
    reach: Position[],
  ): { squares: [Position, Position]; types: [PieceType, PieceType] } | null
  /** 最低限の駒得（駒の価値の差） */
  minGain: number
  /** 打った手が王手でなければならないか（王手飛車） */
  requireCheck?: boolean
  instruction(story: ForkStory): string
  explanation(story: ForkStory): string
}

function randomSquare(rng: Rng, area: Area): Position {
  return { row: rng.int(area.rows[0], area.rows[1]), col: rng.int(area.cols[0], area.cols[1]) }
}

/** 空の盤で、先手の駒を pos に置いたときに利くマス */
export function reachOnEmpty(type: PieceType, pos: Position): Position[] {
  return getPossibleMoves(createEmptyBoard(), pos, { type, owner: 'sente' })
}

function hasNifu(placements: Placement[]): boolean {
  const cols = placements.filter((p) => p.type === 'fu' && p.owner === 'gote').map((p) => p.pos.col)
  return new Set(cols).size !== cols.length
}

interface ForkParams {
  drop: Position
  squares: [Position, Position]
  types: [PieceType, PieceType]
  invalid?: string
  // reject() で計算して solve() / 文章で使う
  intended?: FirstMoveAnalysis
  story?: ForkStory
  third?: string[]
}

export function forkPattern(opts: ForkOptions): Pattern {
  return {
    id: opts.id,
    description: opts.description,
    sample: (rng) => {
      const drop = randomSquare(rng, opts.dropArea)
      const chosen = opts.chooseTargets(rng, drop, reachOnEmpty(opts.piece.type, drop))
      if (!chosen) {
        return {
          placements: [],
          subject: drop,
          hand: { [opts.piece.type]: 1 },
          params: { drop, invalid: 'ねらう2マスを選べない（盤の端・玉が相手陣の外など）' },
        }
      }
      const placements: Placement[] = chosen.squares.map((pos, i) => ({
        type: chosen.types[i],
        owner: 'gote',
        pos,
      }))
      // 玉がねらう駒に入っていなければ、相手陣（1〜2段目）に置く
      if (!chosen.types.includes('ou')) {
        placements.push({
          type: 'ou',
          owner: 'gote',
          pos: { row: rng.int(0, 1), col: rng.int(0, 8) },
        })
      }
      // 相手の歩（0〜2枚）を3〜4段目に置く。両取りのじゃまになるかは読みで判定する
      const pawns = rng.int(0, 2)
      for (let i = 0; i < pawns; i++) {
        placements.push({
          type: 'fu',
          owner: 'gote',
          pos: { row: rng.int(2, 3), col: rng.int(0, 8) },
        })
      }
      return {
        placements,
        subject: drop,
        hand: { [opts.piece.type]: 1 },
        params: { drop, squares: chosen.squares, types: chosen.types },
      }
    },

    reject: (ctx, raw) => {
      const params = raw as unknown as ForkParams
      if (params.invalid) return params.invalid
      if (hasNifu(ctx.placements)) return '相手の歩が同じ筋に2枚ある（二歩）'
      if (isCheck(ctx.state.board, 'gote')) return '最初から相手の玉に王手がかかっている'

      const all = analyzeAll(ctx.state)
      if (all.some((a) => a.mate)) return '詰ませる手がある（手筋より詰みの問題になる）'

      const dropSfen = moveToSfen({ type: 'drop', piece: opts.piece.type, to: params.drop })
      const intended = all.find((a) => a.sfen === dropSfen)
      if (!intended) return `${squareName(params.drop)}に${opts.piece.name}を打てない`

      // 打った駒が、ねらう2枚の両方に利いているか
      const afterDrop = applyMove(withTurn(ctx.state, 'sente'), intended.move)
      const reach = getPossibleMoves(afterDrop.board, params.drop, {
        type: opts.piece.type,
        owner: 'sente',
      })
      if (!params.squares.every((sq) => reach.some((r) => samePos(r, sq)))) {
        return '打った駒が2枚に利いていない（間に駒がある）'
      }
      if (opts.requireCheck && !isCheck(afterDrop.board, 'gote')) return '王手になっていない'

      if (intended.gain < opts.minGain) {
        return '両取りが決まらない（相手が1手で守れる／打った駒を取られる）'
      }
      const rival = all.find((a) => a.sfen !== dropSfen && a.gain > 0)
      if (rival) return `ほかの手（${rival.sfen}）でも駒得できる（正解が1つに決まらない）`

      // 3手目: 相手の一番よい応手のあと、取る手
      if (!intended.bestReply) return '相手の応手がない'
      const afterReply = applyMove(withTurn(afterDrop, 'gote'), intended.bestReply)
      const captures = bestCaptures(afterReply)
      const targetCaptures = captures.filter((c) => {
        const t = afterReply.board[c.move.to.row][c.move.to.col]
        return t && params.types.includes(t.type)
      })
      if (targetCaptures.length === 0 || targetCaptures.length !== captures.length) {
        return '3手目に取る一番よい駒が、両取りした駒ではない'
      }

      const first = targetCaptures[0].move
      const capturedPiece = afterReply.board[first.to.row][first.to.col]
      const afterCapture = applyMove(withTurn(afterReply, 'sente'), first)
      const recaptured = captureMoves(afterCapture, 'gote').some((r) => samePos(r.to, first.to))
      const reply = intended.bestReply
      const movedPiece =
        reply.type === 'move' ? afterDrop.board[reply.from.row][reply.from.col] : null
      const movedTarget =
        reply.type === 'move' && params.squares.some((sq) => samePos(sq, reply.from))

      params.intended = intended
      params.third = targetCaptures.map((c) => moveToSfen(c.move))
      params.story = {
        drop: params.drop,
        targetTypes: params.types,
        movedType: movedPiece?.type ?? 'fu',
        movedTarget,
        capturedType: capturedPiece?.type ?? 'fu',
        recaptured,
        gain: intended.gain,
      }
      return null
    },

    solve: (_ctx, raw) => {
      const params = raw as unknown as ForkParams
      if (!params.intended?.bestReply || !params.third) return []
      const first = params.intended.sfen
      const reply = moveToSfen(params.intended.bestReply)
      return params.third.map((third) => [first, reply, third])
    },

    instruction: (_ctx, raw) => opts.instruction((raw as unknown as ForkParams).story as ForkStory),
    explanation: (_ctx, raw) => opts.explanation((raw as unknown as ForkParams).story as ForkStory),
    // 同じレッスンでは、ねらう駒・相手の応手・取る駒・取り返されるかの組み合わせが重ならないようにする
    signature: (_ctx, raw) => {
      const s = (raw as unknown as ForkParams).story as ForkStory
      return `${opts.id}:${[...s.targetTypes].sort().join('+')}:${s.movedType}:${s.capturedType}:${s.recaptured}`
    },
    marks: (_ctx, raw): BoardMarks => {
      const params = raw as unknown as ForkParams
      return { from: [], to: [params.drop], targets: [...(params.squares ?? [])] }
    },
  }
}

// =============================================================================
// 文章の部品
// =============================================================================

const pair = (s: ForkStory) => `${label(s.targetTypes[0])}と${label(s.targetTypes[1])}`
const hasKing = (s: ForkStory) => s.targetTypes.includes('ou')
const otherThanKing = (s: ForkStory) => label(s.targetTypes.find((t) => t !== 'ou') ?? 'fu')

function replySentence(s: ForkStory): string {
  if (hasKing(s)) return '相手は王手を防ぐのが先だから、'
  if (s.movedTarget) return `相手は${label(s.movedType)}を逃がしたから、残った`
  return '相手は1手で両方は守れないから、'
}

function recaptureSentence(s: ForkStory, piece: string): string {
  if (!s.recaptured) return ''
  return `取った${piece}は取り返されるけど、${piece}より${label(s.capturedType)}のほうが価値が高いから得をしているにゃ。`
}

// =============================================================================
// 型の定義
// =============================================================================

const pickPair = (rng: Rng, pool: PieceType[]): [PieceType, PieceType] => [
  rng.pick(pool),
  rng.pick(pool),
]

/** ふんどしの桂: 桂を打って、2マス前の左右にいる2枚を両取り */
export const keiForkPattern = forkPattern({
  id: 'tesuji-kei-fork',
  description:
    '持ち駒の桂を打ち、桂が利く2マス（2つ前の左右）に相手の駒を置く。相手のどの応手でも駒得し、ほかの手では駒得できない局面だけ採用',
  piece: { type: 'kei', name: '桂' },
  // 打つのは4〜6段目（ねらう駒は2〜4段目）
  dropArea: { rows: [3, 5], cols: [1, 7] },
  chooseTargets: (rng, _drop, reach) => {
    if (reach.length !== 2) return null
    // 3回に1回は玉を入れる（王手○○取り）
    let types: [PieceType, PieceType]
    if (rng.int(0, 2) === 0) {
      const other = rng.pick<PieceType>(['hi', 'kin', 'gin'])
      types = rng.int(0, 1) === 0 ? ['ou', other] : [other, 'ou']
    } else {
      types = pickPair(rng, ['hi', 'kaku', 'kin', 'gin'])
    }
    // 相手の玉は相手陣（1〜3段目）に置く
    const kingIndex = types.indexOf('ou')
    if (kingIndex >= 0 && reach[kingIndex].row > 2) return null
    return { squares: [reach[0], reach[1]], types }
  },
  minGain: 2,
  instruction: (s) =>
    hasKing(s)
      ? `持ち駒の桂を打って、王手をしながら${otherThanKing(s)}をねらうにゃ！相手が逃げたら、${otherThanKing(s)}を取るにゃ。`
      : `持ち駒の桂を打って、相手の${pair(s)}を両取りするにゃ！相手が逃げたら、残った駒を取るにゃ。`,
  explanation: (s) =>
    `${squareName(s.drop)}に桂を打つと、${pair(s)}の両方に利きがあるにゃ。${replySentence(s)}${label(s.capturedType)}を取れたにゃ！${recaptureSentence(s, '桂')}桂は駒を飛び越えて利くから、両取りにぴったりにゃ。この形を「ふんどしの桂」というにゃ。`,
})

/** 割り打ちの銀: 銀を打って、斜め後ろの2枚を両取り */
export const ginForkPattern = forkPattern({
  id: 'tesuji-gin-wariuchi',
  description:
    '持ち駒の銀を打ち、銀の斜め後ろ2マスに相手の金・飛車を置く。相手のどの応手でも駒得し、ほかの手では駒得できない局面だけ採用',
  piece: { type: 'gin', name: '銀' },
  dropArea: { rows: [1, 5], cols: [1, 7] },
  chooseTargets: (rng, drop, reach) => {
    const back = reach.filter((p) => p.row === drop.row + 1 && p.col !== drop.col)
    if (back.length !== 2) return null
    const types = rng.pick<[PieceType, PieceType]>([
      ['kin', 'kin'],
      ['hi', 'kin'],
      ['kin', 'hi'],
    ])
    return { squares: [back[0], back[1]], types }
  },
  minGain: 2,
  instruction: (s) =>
    `持ち駒の銀を打って、相手の${pair(s)}を両取りするにゃ！相手が逃げたら、残った駒を取るにゃ。`,
  explanation: (s) =>
    `銀は斜め後ろにも動けるにゃ。${squareName(s.drop)}に銀を打つと、${pair(s)}の両方に利きがあるにゃ。${s.targetTypes.includes('kin') ? '金は斜め後ろに動けないから、この銀を取れないにゃ。' : ''}${replySentence(s)}${label(s.capturedType)}を取れたにゃ！${recaptureSentence(s, '銀')}この打ち方を「割り打ちの銀」というにゃ。`,
})

/** 王手飛車: 角を打って、玉と飛車を同時にねらう */
export const kakuOuteHishaPattern = forkPattern({
  id: 'tesuji-kaku-oute-hisha',
  description:
    '持ち駒の角を打ち、角の利く2本の斜めの線に相手の玉と飛車を置く。王手で、相手のどの応手でも飛車を取れて、ほかの手では駒得できない局面だけ採用',
  piece: { type: 'kaku', name: '角' },
  dropArea: { rows: [2, 6], cols: [0, 8] },
  requireCheck: true,
  chooseTargets: (rng, drop, reach) => {
    // 斜めの向きごとに分ける
    const dirKey = (p: Position) => `${Math.sign(p.row - drop.row)},${Math.sign(p.col - drop.col)}`
    const dist = (p: Position) => Math.abs(p.row - drop.row)
    const kingSquares = reach.filter((p) => dist(p) >= 2 && p.row <= 2)
    if (kingSquares.length === 0) return null
    const king = rng.pick(kingSquares)
    const rookSquares = reach.filter((p) => dirKey(p) !== dirKey(king) && p.row <= 4)
    if (rookSquares.length === 0) return null
    const rook = rng.pick(rookSquares)
    return { squares: [king, rook], types: ['ou', 'hi'] }
  },
  minGain: 2,
  instruction: () =>
    '持ち駒の角を打って、王手をしながら飛車をねらうにゃ！相手が王手を防いだら、飛車を取るにゃ。',
  explanation: (s) =>
    `${squareName(s.drop)}に角を打つと、玉に王手をかけながら、同じ角で飛車もねらえるにゃ。${replySentence(s)}${label(s.capturedType)}を取れたにゃ！${recaptureSentence(s, '角')}これを「王手飛車取り」というにゃ。角は遠くまで利くから、離れた2枚を一度にねらえるにゃ。`,
})
