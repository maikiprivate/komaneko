/**
 * 囲いの型（あと N 手で囲いを完成させる）
 *
 * 型 = 囲いが完成した局面（テンプレート）から、囲いの駒をいくつか「組む前のマス」に戻す。
 * 正解は、先手の合法手をすべて読んで「N手で囲いが完成する手順」を全部集める（手では書かない）。
 *
 * アプリのレッスンは「自分 → 相手 → 自分 …」の交互の手順しか出せないので、
 * 自分の手の間に、相手の手（端歩を突くなど、囲いに関係しない手）をはさむ。
 *
 * 採用の条件:
 *   - 囲いの完成まで、ちょうど指定の手数（それより短い手順がない）
 *   - どちらの玉にも王手がかかっていない
 *   - 相手のはさむ手が合法
 */

import { isCheck } from '../../../src/lib/shogi/rules'
import { parseSfen } from '../../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Position } from '../../../src/lib/shogi/types'
import { type Placement, legalMoves, samePos, squareName } from '../board'
import type { BoardMarks, Pattern } from '../generator'
import { applyMove, withTurn } from '../tactics'
import { PIECE_LABEL } from './tesuji'

/** 囲いの駒1つ（このマスにこの駒があれば完成） */
export interface CastleSquare {
  type: PieceType
  pos: Position
}

/** 組む前のマスに戻せる駒 */
export interface UndoOption {
  /** 囲いのどのマスの駒か */
  at: Position
  /** 組む前にいたマス（ここから1つ選ぶ） */
  priors: Position[]
}

export interface CastleOptions {
  id: string
  name: string
  /** 囲いが完成した局面（先手番・持ち駒なし） */
  completedSfen: string
  formation: CastleSquare[]
  undo: UndoOption[]
  /** 相手がはさむ手（前から順に、合法なものを使う） */
  fillers: string[]
  /** 完成までの手数 */
  distance: number
  explanation: string
}

/** "5h" のような書き方 → Position（例: ５八 = { row: 7, col: 4 }） */
export function sq(file: number, rank: number): Position {
  return { row: rank - 1, col: 9 - file }
}

function placementsOf(state: BoardState): Placement[] {
  const result: Placement[] = []
  state.board.forEach((row, r) =>
    row.forEach((p, c) => {
      if (p) result.push({ type: p.type, owner: p.owner, pos: { row: r, col: c } })
    }),
  )
  return result
}

/** 囲いのマスのうち、まだ駒がそろっていない数 */
export function missingCount(state: BoardState, formation: CastleSquare[]): number {
  return formation.filter(({ type, pos }) => {
    const p = state.board[pos.row][pos.col]
    return !(p && p.owner === 'sente' && p.type === type)
  }).length
}

/**
 * N手で囲いが完成する手順をすべて集める（自分の手の間に相手の手をはさむ）
 * 1手で埋まる囲いのマスは高々1つなので、「残りの手数 < 足りないマスの数」になったら読みを打ち切る。
 */
export function findCompletions(
  start: BoardState,
  formation: CastleSquare[],
  fillers: string[],
  depth: number,
): string[][] {
  const results: string[][] = []
  const walk = (state: BoardState, left: number, line: string[]) => {
    const missing = missingCount(state, formation)
    if (missing === 0) {
      if (left === 0) results.push(line)
      return
    }
    if (missing > left) return
    for (const m of legalMoves(withTurn(state, 'sente'), 'sente')) {
      const next = applyMove(withTurn(state, 'sente'), m.move)
      if (left === 1) {
        if (missingCount(next, formation) === 0) results.push([...line, m.sfen])
        continue
      }
      // 相手の手をはさむ
      const filler = fillers[line.length / 2]
      const gote = filler
        ? legalMoves(withTurn(next, 'gote'), 'gote').find((g) => g.sfen === filler)
        : undefined
      if (!gote) continue
      walk(applyMove(withTurn(next, 'gote'), gote.move), left - 1, [...line, m.sfen, gote.sfen])
    }
  }
  walk(start, depth, [])
  return results
}

interface CastleParams {
  moved: { from: Position; to: Position }[]
  distance?: number
  sequences?: string[][]
}

export function castlePattern(opts: CastleOptions): Pattern {
  const completed = parseSfen(opts.completedSfen)
  const base = placementsOf(completed)
  const formationText = opts.formation
    .map((f) => `${PIECE_LABEL[f.type]}${squareName(f.pos)}`)
    .join('・')

  return {
    id: opts.id,
    description: `${opts.name}の完成形から囲いの駒を組む前のマスに戻し、あと${opts.distance}手で完成する局面だけ採用（正解は合法手を読んで全部集める）`,
    sample: (rng) => {
      // 戻す駒を1つ以上選ぶ
      let chosen = opts.undo.filter(() => rng.int(0, 1) === 1)
      if (chosen.length === 0) chosen = [rng.pick(opts.undo)]
      const moved = chosen.map((u) => ({ from: rng.pick(u.priors), to: u.at }))
      const placements = base.map((p) => {
        const m = moved.find((mv) => samePos(mv.to, p.pos))
        return m ? { ...p, pos: m.from } : p
      })
      return { placements, subject: moved[0].from, params: { moved } }
    },
    reject: (ctx, raw) => {
      const params = raw as unknown as CastleParams
      if (isCheck(ctx.state.board, 'sente') || isCheck(ctx.state.board, 'gote')) {
        return '王手がかかっている'
      }
      for (let d = 1; d < opts.distance; d++) {
        if (findCompletions(ctx.state, opts.formation, opts.fillers, d).length > 0) {
          return `${d}手で完成してしまう（指定の${opts.distance}手より短い）`
        }
      }
      const sequences = findCompletions(ctx.state, opts.formation, opts.fillers, opts.distance)
      if (sequences.length === 0) return `${opts.distance}手では完成しない`
      params.sequences = sequences
      return null
    },
    solve: (_ctx, raw) => (raw as unknown as CastleParams).sequences ?? [],
    instruction: () =>
      `${opts.name}を完成させるにゃ！完成形は「${formationText}」にゃ。あと${opts.distance}手で完成するにゃ。${opts.distance >= 2 ? '相手も1手ずつ指してくるにゃ。' : ''}`,
    explanation: () => opts.explanation,
    marks: (ctx, raw): BoardMarks => {
      const params = raw as unknown as CastleParams
      return {
        from: params.moved.map((m) => m.from),
        to: opts.formation
          .filter(({ type, pos }) => {
            const p = ctx.state.board[pos.row][pos.col]
            return !(p && p.owner === 'sente' && p.type === type)
          })
          .map((f) => f.pos),
        targets: [],
      }
    },
  }
}

// =============================================================================
// 美濃囲い（四間飛車）
// =============================================================================

/** 四間飛車・本美濃の完成形（後手は初期配置のまま） */
const MINO_COMPLETED = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/2PPPP3/PPB3PPP/2SRG1SK1/LN3G1NL b - 1'

const MINO_FORMATION: CastleSquare[] = [
  { type: 'ou', pos: sq(2, 8) },
  { type: 'gin', pos: sq(3, 8) },
  { type: 'kin', pos: sq(4, 9) },
  { type: 'kin', pos: sq(5, 8) },
]

const MINO_UNDO: UndoOption[] = [
  { at: sq(2, 8), priors: [sq(3, 8), sq(3, 9), sq(4, 8)] }, // 玉: ４八 → ３八 → ２八 と移る途中
  { at: sq(3, 8), priors: [sq(3, 9)] }, // 銀: 初期位置の３九から
  { at: sq(5, 8), priors: [sq(6, 9)] }, // 金: 初期位置の６九から（５八金左）
]

/** 端歩など、囲いに関係しない相手の手 */
const FILLERS = ['9c9d', '1c1d', '8c8d', '4c4d']

const MINO_EXPLANATION =
  '美濃囲いの完成にゃ！玉を２八まで動かして、銀と金2枚で守る形にゃ。振り飛車でよく使う囲いで、横からの攻めに強いにゃ。'

export const minoPatterns = [1, 2, 3].map((distance) =>
  castlePattern({
    id: `castle-mino-${distance}`,
    name: '美濃囲い',
    completedSfen: MINO_COMPLETED,
    formation: MINO_FORMATION,
    undo: MINO_UNDO,
    fillers: FILLERS,
    distance,
    explanation: MINO_EXPLANATION,
  }),
)

// =============================================================================
// 舟囲い（居飛車）
// =============================================================================

/** 居飛車・舟囲いの完成形 */
const FUNE_COMPLETED = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/2P1P2P1/PP1P1PP1P/1BK1G2R1/LNSG2SNL b - 1'

const FUNE_FORMATION: CastleSquare[] = [
  { type: 'ou', pos: sq(7, 8) },
  { type: 'kin', pos: sq(6, 9) },
  { type: 'kin', pos: sq(5, 8) },
]

const FUNE_UNDO: UndoOption[] = [
  { at: sq(7, 8), priors: [sq(6, 8), sq(5, 9)] }, // 玉: 初期位置の５九 → ６八 → ７八
  { at: sq(5, 8), priors: [sq(4, 9)] }, // 金: 初期位置の４九から
]

const FUNE_EXPLANATION =
  '舟囲いの完成にゃ！玉を７八に寄せて、金2枚で守る形にゃ。少ない手数で組めるから、早く攻めたいときに使う囲いにゃ。ただし上からの攻めには少し弱いにゃ。'

export const funePatterns = [1, 2].map((distance) =>
  castlePattern({
    id: `castle-fune-${distance}`,
    name: '舟囲い',
    completedSfen: FUNE_COMPLETED,
    formation: FUNE_FORMATION,
    undo: FUNE_UNDO,
    fillers: FILLERS,
    distance,
    explanation: FUNE_EXPLANATION,
  }),
)
