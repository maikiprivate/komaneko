/**
 * 駒の動きを教える「型」の部品（駒の種類に依存しない）
 *
 * 駒ごとの違い（駒名・方向・解説文）は引数で渡す。
 * 銀や桂を足すときは、これらの関数に別の駒の設定を渡せばよい。
 */

import type { PieceType, Position } from '../../../src/lib/shogi/types'
import { buildState, inBoard, legalMoves, samePos, squareName } from '../board'
import type { LegalMove, Pattern, PatternContext } from '../generator'
import type { Rng } from '../rng'

/** 方向（先手から見て。row -1 が前、col -1 が左＝9筋側） */
export interface Direction {
  dr: number
  dc: number
  label: string
}

/** マスの範囲（両端を含む） */
export interface Area {
  rows: [number, number]
  cols: [number, number]
}

/** 駒の設定 */
export interface PieceSpec {
  type: PieceType
  /** 表示名（例: "金"） */
  name: string
}

function randomSquare(rng: Rng, area: Area): Position {
  return { row: rng.int(area.rows[0], area.rows[1]), col: rng.int(area.cols[0], area.cols[1]) }
}

/** 盤の真ん中に1枚だけ置いたときの動ける数（その駒が本来持つ動きの数） */
export function fullMobility(type: PieceType): number {
  const state = buildState([{ type, owner: 'sente', pos: { row: 4, col: 4 } }])
  return legalMoves(state, 'sente').length
}

/** 盤にその駒1枚だけを置いたときの、動ける先 */
function movesOnEmptyBoard(type: PieceType, pos: Position): Position[] {
  const state = buildState([{ type, owner: 'sente', pos }])
  return legalMoves(state, 'sente').map((m) => m.move.to)
}

function hasPromotion(moves: LegalMove[]): boolean {
  return moves.some((m) => m.move.type === 'move' && m.move.promote)
}

/** 主役の駒の、成らない手すべてを 1手ずつの正解にする */
function allSubjectMoves(ctx: PatternContext): string[][] {
  return ctx.subjectMoves
    .filter((m) => !(m.move.type === 'move' && m.move.promote))
    .map((m) => [m.sfen])
}

// =============================================================================
// 型1: 1枚だけ置いて、どこへ動かしても正解
// =============================================================================

export function freeMovePattern(opts: {
  piece: PieceSpec
  area: Area
  instruction: string
  explanation: string
}): Pattern {
  const full = fullMobility(opts.piece.type)
  return {
    id: `${opts.piece.type}-free-move`,
    description: `${opts.piece.name}だけを置き、動ける所ならどこでも正解（動ける数が${full}未満なら不採用）`,
    sample: (rng) => {
      const pos = randomSquare(rng, opts.area)
      return { placements: [{ type: opts.piece.type, owner: 'sente', pos }], subject: pos }
    },
    reject: (ctx) => {
      if (ctx.subjectMoves.length < full) {
        return `動ける所が${full}未満（盤の端などで動きが欠ける）`
      }
      if (hasPromotion(ctx.subjectMoves)) return '成る/成らないの選択が出る'
      return null
    },
    solve: allSubjectMoves,
    instruction: () => opts.instruction,
    explanation: () => opts.explanation,
  }
}

// =============================================================================
// 型2: 盤の端に置き、動ける所が減ることを見せる
// =============================================================================

export function edgePattern(opts: {
  piece: PieceSpec
  /** 本来の動ける数より、最低いくつ減っていればよいか */
  minReduction: number
  instruction: (ctx: { square: string }) => string
  explanation: (ctx: { square: string; count: number; full: number }) => string
}): Pattern {
  const full = fullMobility(opts.piece.type)
  return {
    id: `${opts.piece.type}-edge`,
    description: `${opts.piece.name}を盤の端に置き、動ける所が減ることを見せる（${opts.minReduction}以上減らなければ不採用）`,
    sample: (rng) => {
      // 端のマス（1段目・9段目・9筋・1筋）から選ぶ
      const side = rng.int(0, 3)
      const k = rng.int(0, 8)
      const pos =
        side === 0
          ? { row: 0, col: k }
          : side === 1
            ? { row: 8, col: k }
            : side === 2
              ? { row: k, col: 0 }
              : { row: k, col: 8 }
      return { placements: [{ type: opts.piece.type, owner: 'sente', pos }], subject: pos }
    },
    reject: (ctx) => {
      const n = ctx.subjectMoves.length
      if (n === 0) return '1つも動けない'
      if (full - n < opts.minReduction)
        return `動ける所の減り方が${opts.minReduction}未満で、端の効果が伝わりにくい`
      if (hasPromotion(ctx.subjectMoves)) return '成る/成らないの選択が出る'
      return null
    },
    solve: allSubjectMoves,
    instruction: (ctx) => opts.instruction({ square: squareName(ctx.subject) }),
    explanation: (ctx) =>
      opts.explanation({ square: squareName(ctx.subject), count: ctx.subjectMoves.length, full }),
  }
}

// =============================================================================
// 型3: 指定したマスへ動かす（正解は1手）
// =============================================================================

export function targetPattern(opts: {
  piece: PieceSpec
  area: Area
  /** 目標にする方向（ここから1つランダムに選ぶ） */
  directions: Direction[]
  instruction: (ctx: { target: string }) => string
  explanation: (ctx: { target: string; direction: Direction }) => string
}): Pattern {
  return {
    id: `${opts.piece.type}-to-target`,
    description: `${opts.piece.name}を指定したマスへ動かす（${opts.directions.map((d) => d.label).join('/')}）。正解が1手に決まらなければ不採用`,
    sample: (rng) => {
      const pos = randomSquare(rng, opts.area)
      const direction = rng.pick(opts.directions)
      const target = { row: pos.row + direction.dr, col: pos.col + direction.dc }
      return {
        placements: [{ type: opts.piece.type, owner: 'sente', pos }],
        subject: pos,
        params: { target, direction },
      }
    },
    reject: (ctx, params) => {
      const target = params.target as Position
      if (!inBoard(target)) return '目標マスが盤の外'
      const toTarget = ctx.legal.filter((m) => samePos(m.move.to, target))
      if (!ctx.subjectMoves.some((m) => samePos(m.move.to, target))) return '目標マスに動けない'
      if (toTarget.length !== 1) return '目標マスへ行く手が1つに決まらない'
      return null
    },
    solve: (ctx, params) => {
      const target = params.target as Position
      return ctx.subjectMoves.filter((m) => samePos(m.move.to, target)).map((m) => [m.sfen])
    },
    instruction: (_ctx, params) =>
      opts.instruction({ target: squareName(params.target as Position) }),
    explanation: (_ctx, params) =>
      opts.explanation({
        target: squareName(params.target as Position),
        direction: params.direction as Direction,
      }),
  }
}

// =============================================================================
// 型4: 相手の駒を取る。味方の駒があるマスには動けない
// =============================================================================

export function captureWithBlockerPattern(opts: {
  piece: PieceSpec
  area: Area
  instruction: (ctx: { enemy: string }) => string
  explanation: (ctx: { enemy: string; blocker: string }) => string
}): Pattern {
  return {
    id: `${opts.piece.type}-capture-blocker`,
    description: `${opts.piece.name}の動ける先に相手の歩と味方の歩を1枚ずつ置き、相手の歩を取る。取る手が1つに決まらなければ不採用`,
    sample: (rng) => {
      const pos = randomSquare(rng, opts.area)
      const reach = movesOnEmptyBoard(opts.piece.type, pos)
      const enemy = rng.pick(reach)
      const rest = reach.filter((p) => !samePos(p, enemy))
      const blocker = rng.pick(rest.length > 0 ? rest : reach)
      return {
        placements: [
          { type: opts.piece.type, owner: 'sente', pos },
          { type: 'fu', owner: 'gote', pos: enemy },
          { type: 'fu', owner: 'sente', pos: blocker },
        ],
        subject: pos,
        params: { enemy, blocker },
      }
    },
    reject: (ctx, params) => {
      const enemy = params.enemy as Position
      const captures = ctx.legal.filter((m) => ctx.state.board[m.move.to.row][m.move.to.col])
      if (captures.length !== 1) return '取る手が1つに決まらない（味方の歩でも取れる等）'
      if (!ctx.subjectMoves.some((m) => samePos(m.move.to, enemy)))
        return `${opts.piece.name}で相手の歩を取れない`
      if (hasPromotion(ctx.legal)) return '成る/成らないの選択が出る'
      return null
    },
    solve: (ctx, params) => {
      const enemy = params.enemy as Position
      return ctx.subjectMoves.filter((m) => samePos(m.move.to, enemy)).map((m) => [m.sfen])
    },
    instruction: (_ctx, params) =>
      opts.instruction({ enemy: squareName(params.enemy as Position) }),
    explanation: (_ctx, params) =>
      opts.explanation({
        enemy: squareName(params.enemy as Position),
        blocker: squareName(params.blocker as Position),
      }),
  }
}
