/**
 * 「正解の条件」を書くだけで型を作る部品（最小コース用）
 *
 * 型ごとに書くのは:
 *   - sample()  … 駒の置き方（シード付き乱数）
 *   - correct() … 合法手のうち、どれを正解にするか（指示文どおりの手か）
 *   - 文章
 * 正解の手は、合法手（lib/shogi の getAllLegalMoves）を correct() で絞ったものになる。手で書かない。
 *
 * 共通の不採用条件:
 *   - 正解の手がない／多すぎる／少なすぎる
 *   - 指せる手がすべて正解（allCorrect を付けた「どこでも正解」の型を除く）
 *   - まだ「成る」を習っていないレッスンで、成る／成らないの選択が出る手がある
 */

import type { MoveHint } from '@komaneko/shared'
import type { PieceType, Position } from '../../../src/lib/shogi/types'
import { inBoard, samePos } from '../board'
import type {
  BoardMarks,
  Difficulty,
  LegalMove,
  Pattern,
  PatternContext,
  Sampled,
} from '../generator'
import type { Rng } from '../rng'

type Params = Record<string, unknown>

export interface RuleSpec<P extends Params = Params> {
  id: string
  description: string
  sample(rng: Rng): Sampled & { params?: P }
  /** 正解の手か（指示文どおりの手か） */
  correct(m: LegalMove, ctx: PatternContext, params: P): boolean
  /** 型ごとの追加の不採用条件（正解の手が決まった後に呼ぶ） */
  check?(ctx: PatternContext, params: P, correct: LegalMove[]): string | null
  /**
   * forbid（既定）: 盤上のどの手にも成りが出ない局面だけ使う（「成る」を習う前のレッスン）
   * allow: 成りが出てもよい
   */
  promotion?: 'forbid' | 'allow'
  /** 指せる手がすべて正解でもよい（「好きな所へ動かす」型） */
  allCorrect?: boolean
  minCorrect?: number
  maxCorrect?: number
  instruction(ctx: PatternContext, params: P, correct: LegalMove[]): string
  explanation(ctx: PatternContext, params: P, correct: LegalMove[]): string
  signature?(ctx: PatternContext, params: P): string
  marks?(ctx: PatternContext, params: P, correct: LegalMove[]): BoardMarks
  /** 問題の意図（テスト用。生成とは別にアプリ側のルールで確かめるための情報） */
  meta?(ctx: PatternContext, params: P): unknown
  /** 駒の損得が関わる型（正解の手が、ほかのどの手より駒の損得で得な局面だけを使う。material.ts） */
  material?: boolean
  /** 問題の確かめで見る項目（generator.ts の Pattern.soundness） */
  soundness?: Pattern['soundness']
  /** 問題の確かめに落ちた問題を作り直すときの置き方（generator.ts の Pattern.soundSample） */
  soundSample?(rng: Rng): Sampled & { params?: P }
  /** 問題の確かめに足す条件（generator.ts の Pattern.soundCheck） */
  soundCheck?(ctx: PatternContext, params: P, correct: LegalMove[]): string | null
  /** ヒント（generator.ts の Pattern.hint。答えの駒・升は言わない） */
  hint?(ctx: PatternContext, params: P, correct: LegalMove[]): MoveHint
  /** 局面を作り直す回数の上限（generator.ts の Pattern.maxAttempts） */
  maxAttempts?: number
}

function correctMoves<P extends Params>(
  spec: RuleSpec<P>,
  ctx: PatternContext,
  params: P,
): LegalMove[] {
  return ctx.legal.filter((m) => spec.correct(m, ctx, params))
}

export function rulePattern<P extends Params>(spec: RuleSpec<P>): Pattern {
  const asP = (params: Params) => params as P
  return {
    id: spec.id,
    description: spec.description,
    sample: spec.sample,
    ...(spec.material && { material: 'single' as const }),
    ...(spec.soundness !== undefined && { soundness: spec.soundness }),
    ...(spec.soundSample && { soundSample: spec.soundSample }),
    ...(spec.maxAttempts !== undefined && { maxAttempts: spec.maxAttempts }),
    ...(spec.hint && {
      hint: (ctx, params) =>
        spec.hint?.(ctx, asP(params), correctMoves(spec, ctx, asP(params))) ?? { text: '' },
    }),
    ...(spec.soundCheck && {
      soundCheck: (ctx, params) =>
        spec.soundCheck?.(ctx, asP(params), correctMoves(spec, ctx, asP(params))) ?? null,
    }),
    reject: (ctx, params) => {
      const p = asP(params)
      if ((spec.promotion ?? 'forbid') === 'forbid' && ctx.legal.some(isPromotion)) {
        return '成る/成らないの選択が出る（まだ習っていない）'
      }
      const correct = correctMoves(spec, ctx, p)
      if (correct.length === 0) return '正解の手がない'
      if (correct.length < (spec.minCorrect ?? 1)) return '正解の手が少なすぎる'
      if (spec.maxCorrect !== undefined && correct.length > spec.maxCorrect) {
        return '正解の手が多すぎる'
      }
      if (!spec.allCorrect && correct.length === ctx.legal.length) {
        return '指せる手がすべて正解（間違えようがない）'
      }
      return spec.check?.(ctx, p, correct) ?? null
    },
    solve: (ctx, params) => correctMoves(spec, ctx, asP(params)).map((m) => [m.sfen]),
    instruction: (ctx, params) =>
      spec.instruction(ctx, asP(params), correctMoves(spec, ctx, asP(params))),
    explanation: (ctx, params) =>
      spec.explanation(ctx, asP(params), correctMoves(spec, ctx, asP(params))),
    ...(spec.meta && { meta: (ctx, params) => spec.meta?.(ctx, asP(params)) }),
    ...(spec.signature && { signature: (ctx, params) => spec.signature?.(ctx, asP(params)) ?? '' }),
    ...(spec.marks && {
      marks: (ctx, params) =>
        spec.marks?.(ctx, asP(params), correctMoves(spec, ctx, asP(params))) ?? {
          from: [],
          to: [],
          targets: [],
        },
    }),
  }
}

/** 型に難しさを付ける（同じ型をレッスンのどこに置くかで決める） */
export function level(pattern: Pattern, difficulty: Difficulty): Pattern {
  return { ...pattern, difficulty }
}

// =============================================================================
// 手の性質
// =============================================================================

export function isPromotion(m: LegalMove): boolean {
  return m.move.type === 'move' && m.move.promote === true
}

export function isDrop(m: LegalMove, piece?: PieceType): boolean {
  return m.move.type === 'drop' && (piece === undefined || m.move.piece === piece)
}

/** pos にいる駒を動かす手か */
export function movesFrom(m: LegalMove, pos: Position): boolean {
  return m.move.type === 'move' && samePos(m.move.from, pos)
}

/** 相手の駒を取る手か */
export function isCapture(m: LegalMove, ctx: PatternContext): boolean {
  const target = ctx.state.board[m.move.to.row][m.move.to.col]
  return target?.owner === 'gote'
}

export function movesTo(m: LegalMove, pos: Position): boolean {
  return samePos(m.move.to, pos)
}

// =============================================================================
// 盤の位置
// =============================================================================

export const sq = (row: number, col: number): Position => ({ row, col })

export function add(pos: Position, dr: number, dc: number): Position {
  return { row: pos.row + dr, col: pos.col + dc }
}

/** 方向（先手から見て。dr -1 が前、dc -1 が左＝9筋側） */
export interface Dir {
  dr: number
  dc: number
  /** 「右斜め後ろ」など */
  label: string
}

export const DIRS: Record<string, Dir> = {
  front: { dr: -1, dc: 0, label: 'まっすぐ前' },
  back: { dr: 1, dc: 0, label: '真後ろ' },
  left: { dr: 0, dc: -1, label: '左' },
  right: { dr: 0, dc: 1, label: '右' },
  frontLeft: { dr: -1, dc: -1, label: '左斜め前' },
  frontRight: { dr: -1, dc: 1, label: '右斜め前' },
  backLeft: { dr: 1, dc: -1, label: '左斜め後ろ' },
  backRight: { dr: 1, dc: 1, label: '右斜め後ろ' },
}

/** pos から dir の方向へ、盤の端までのマス（pos 自身は含まない） */
export function ray(pos: Position, dir: Dir): Position[] {
  const squares: Position[] = []
  let p = add(pos, dir.dr, dir.dc)
  while (inBoard(p)) {
    squares.push(p)
    p = add(p, dir.dr, dir.dc)
  }
  return squares
}

/** 相手の駒の候補（盤のどこに置いても動ける駒。行き場のない駒にならない） */
export const ENEMY_TYPES: PieceType[] = ['kin', 'gin', 'kaku', 'hi']

/** やさしい日本語の駒の名前 */
export const PIECE_LABEL: Record<PieceType, string> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛車',
  ou: '玉',
  to: 'と金',
  narikyo: '成香',
  narikei: '成桂',
  narigin: '成銀',
  uma: '馬',
  ryu: '龍',
}

// =============================================================================
// 問題の確かめに通りやすい置き方（generator.ts の soundSample）
// =============================================================================

const NEIGHBORS: [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
]

/**
 * 置き方 base に駒を足す。
 * - target のまわりに、相手（後手）の駒を blockers 枚（ねらう駒が逃げにくくなる。blockerOwner で自分の駒にもできる）
 * - support があれば、そのマスのとなりに自分（先手）の金か銀を1枚（打った駒・動いた駒にひもを付ける）
 * 足した駒で問題の確かめに通るかは、生成が確かめる（通らなければ置き直す）。
 */
export function crowd<S extends Sampled>(
  rng: Rng,
  base: S,
  target: Position,
  opts: {
    blockers: [number, number]
    support?: Position
    blockerTypes?: PieceType[]
    /** 足す駒の持ち主（既定は相手） */
    blockerOwner?: 'sente' | 'gote'
  },
): S {
  const placements = [...base.placements]
  const free = (p: Position) =>
    inBoard(p) &&
    !placements.some((x) => samePos(x.pos, p)) &&
    !(opts.support && samePos(opts.support, p))
  // ねらう駒と同じ種類の駒は足さない（「相手の銀」がどれか分からなくなるため）
  const targetType = placements.find((x) => samePos(x.pos, target))?.type
  const types = (opts.blockerTypes ?? ['fu', 'gin', 'kin', 'kei', 'kyo']).filter(
    (t) => t !== targetType,
  )
  const n = rng.int(opts.blockers[0], opts.blockers[1])
  for (let i = 0; i < n; i++) {
    const [dr, dc] = rng.pick(NEIGHBORS)
    const pos = add(target, dr, dc)
    if (free(pos))
      placements.push({ type: rng.pick(types), owner: opts.blockerOwner ?? 'gote', pos })
  }
  if (opts.support) {
    const [dr, dc] = rng.pick(NEIGHBORS)
    const pos = add(opts.support, dr, dc)
    if (free(pos)) {
      placements.push({ type: rng.pick(['kin', 'gin'] as PieceType[]), owner: 'sente', pos })
    }
  }
  return { ...base, placements, params: { ...base.params, sound: true } }
}
