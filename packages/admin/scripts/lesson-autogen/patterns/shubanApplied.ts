/**
 * 第6章「終盤の勝ち方」の応用・実戦の型と、寄せの手筋の型（docs/plans/lesson-volume-up.md の4・7。第2章と同じやり方）
 *
 * オーナーの5つの決まり:
 *   1. 指示文で答え（駒・向き・マス）を言わない
 *   2. 応用からは、両方の玉を置く（ここでは、詰ます相手の玉は囲いの中、自分の玉は遠くの隅で金・銀・歩に守られている）
 *   3. 相手の応手をつける（3手詰めは相手のどの応手にも詰む。解説にほかの応手と詰め方も書く）
 *   4. 別解をやねうら王で確かめる。詰ます問題は詰将棋のソルバーで「詰む手がちょうど1つ」、
 *      詰めろ・必至・受けは、やねうら王で「正解が、正解でないどの手より150点以上よく、正解で負けていない」局面だけを使う
 *      （choice.ts。読みは content-audit/yaneuraou/choice-ch6.json に残す。やねうら王のない Mac でも同じ問題ができる）
 *   5. 解説に理由を書く。相手の次の手は棋譜（△○○）で、まぎれの手は何をされるかを書く
 *
 * 型:
 *   - mate1Of   … 1手詰め（囲いの形・どの駒で詰むか・一間竜などの形を spec で決める）
 *   - mate3Of   … 3手詰め（捨て駒・追いこみ・合駒・金はとどめに残せ）
 *   - quietOf   … 王手をしない寄せ（詰めろ・必至。腹銀・端歩などの形を spec で決める）
 * 基本（level なし）の手筋の型も、ここで同じ作り方で作る（盤の駒を少なく、自分の玉を置かない）。
 */

import { join } from 'node:path'
import type { MoveHint } from '@komaneko/shared'
import * as solverNs from '../../../../app/lib/tsumeshogi/mateSolver'
import { isCheck } from '../../../src/lib/shogi/rules'
import type { BoardState, CapturedPieces, PieceType, Position } from '../../../src/lib/shogi/types'
import { encodeUsi, moveKey, parseSfen as parseAppSfen } from '../../content-audit/engine'
import { type ChoiceRead, kifuLine, readChoice } from '../../content-audit/yaneuraou/choice'
import { unwrap } from '../appLogic'
import { type Placement, inBoard, legalMoves as legalMovesOf, samePos } from '../board'
import { moveIdea } from '../difficulty'
import type { LegalMove, Level, Pattern, PatternContext, Sampled, Step } from '../generator'
import type { Rng } from '../rng'
import { soundnessEnabled } from '../soundness'
import {
  GOTE_CASTLES,
  SENTE_CASTLES,
  addAround,
  at,
  chebyshev,
  checkMoves,
  findKing,
  kifuOf,
  mateReason,
  mates,
  moveText,
  pieceCount,
  placeCastle,
  refuteCheck,
  sfenSquare,
  solverMates1,
} from './outeTsumiApplied'
import { add, rulePattern, sq } from './rule'
import { overSet } from './winningPatterns'
import {
  type Mate3Line,
  escapeCount,
  givesCheck,
  hasMate1,
  hasMateWithin3,
  isHisshi,
  isTsumero,
  mate3Lines,
  mateMoves,
  play,
  senteThreatened,
  withTurn,
} from './yose'

const S = 'sente' as const
const G = 'gote' as const
const solver = unwrap(solverNs, 'MateSolver')

/** 第6章のやねうら王の読み（choice.json とは別のファイル。ほかの章の作業とぶつからない） */
export const CHOICE_CH6 = join(import.meta.dirname, '../../content-audit/yaneuraou/choice-ch6.json')
/** 正解は、正解でないどの手より150点以上よい（厳しい点検 strict.ts と同じ） */
const MARGIN = 150
/** 正解で負けていない（0点以上） */
const MIN_SCORE = 0
/** 正解に残すのは、いちばんよい正解から100点以内。外れる正解がある局面は使わない（アプリの判定と合わせる） */
const KEEP = 100

// =============================================================================
// 局面を作る
// =============================================================================

export interface RealOpts {
  /** 相手の囲い（GOTE_CASTLES の name。省略は全部） */
  castles?: string[]
  /** こちらの持ち駒の候補 */
  hands?: CapturedPieces[]
  /** 攻めの駒（玉の近く）の数 */
  attackers?: [number, number]
  /** 攻めの駒の種類 */
  attackerTypes?: PieceType[]
  /** 自分の玉（囲い）を置く（既定 true。決まり2） */
  ownKing?: boolean
  /** 自分の玉のそばに相手の攻めの駒を置く数（既定 [1, 2]） */
  goteAttackers?: [number, number]
  /** 相手の持ち駒 */
  goteHands?: CapturedPieces[]
  /** 型ごとに駒を足す */
  extra?(rng: Rng, placements: Placement[], king: Position): void
}

const DEFAULT_HANDS: CapturedPieces[] = [
  { kin: 1 },
  { gin: 1 },
  { kin: 1, gin: 1 },
  { kin: 1, kei: 1 },
  { gin: 1, kei: 1 },
  { hi: 1 },
  { kaku: 1, gin: 1 },
  { kin: 1, fu: 1 },
]

/**
 * 実戦の形: 相手の玉は囲い（守りの駒がいくつかはがれた形）の中、自分の玉は下の隅の囲いの中。
 * こちらの攻めの駒は相手の玉の近く、相手の攻めの駒は自分の玉の近く（王手にならない所）
 */
export function realSample(opts: RealOpts = {}) {
  return (rng: Rng): Sampled & { params: { king: Position } } => {
    const placements: Placement[] = []
    const castles = GOTE_CASTLES.filter((c) => !opts.castles || opts.castles.includes(c.name))
    const king = placeCastle(rng, rng.pick(castles), G, placements)
    if (opts.ownKing !== false) placeCastle(rng, rng.pick(SENTE_CASTLES), S, placements)
    addAround(
      rng,
      king,
      {
        types: opts.attackerTypes ?? ['to', 'to', 'fu', 'kei', 'gin', 'kin', 'ryu', 'uma', 'kyo'],
        rows: [1, 3],
        cols: [-3, 3],
        count: opts.attackers ?? [2, 3],
      },
      S,
      placements,
    )
    addAround(
      rng,
      king,
      { types: ['ryu', 'hi', 'kaku', 'uma'], rows: [0, 5], cols: [-6, 6], count: [0, 1] },
      S,
      placements,
    )
    opts.extra?.(rng, placements, king)
    if (opts.ownKing !== false) {
      addAround(
        rng,
        at(5, 7),
        {
          types: ['to', 'gin', 'kei', 'hi', 'kaku'],
          rows: [-2, 0],
          cols: [-3, 3],
          count: opts.goteAttackers ?? [1, 2],
        },
        G,
        placements,
      )
    }
    const hand = rng.pick(opts.hands ?? DEFAULT_HANDS)
    const goteHand = rng.pick<CapturedPieces>(
      opts.goteHands ?? [{}, { fu: 1 }, { fu: 2 }, { fu: 1, gin: 1 }],
    )
    return {
      placements,
      subject: king,
      hand: { ...hand },
      goteHand: { ...goteHand },
      params: { king },
    }
  }
}

/** 駒を置いただけの小さな局面（基本）: 相手の玉（1〜2段目）と守りの駒、こちらの攻めの駒と持ち駒 */
export function smallSample(opts: {
  kingRows?: [number, number]
  kingCols?: [number, number]
  defenders?: [number, number]
  attackers?: [number, number]
  attackerTypes?: PieceType[]
  hands: CapturedPieces[]
  extra?(rng: Rng, placements: Placement[], king: Position): void
}) {
  return (rng: Rng): Sampled & { params: { king: Position } } => {
    const kr = opts.kingRows ?? [0, 1]
    const kc = opts.kingCols ?? [0, 8]
    const king = sq(rng.int(kr[0], kr[1]), rng.int(kc[0], kc[1]))
    const placements: Placement[] = [{ type: 'ou', owner: G, pos: king }]
    addAround(
      rng,
      king,
      {
        types: ['fu', 'kin', 'gin', 'kyo', 'kei'],
        rows: [-1, 1],
        cols: [-1, 1],
        count: opts.defenders ?? [1, 2],
      },
      G,
      placements,
    )
    addAround(
      rng,
      king,
      {
        types: opts.attackerTypes ?? ['to', 'fu', 'kin', 'gin', 'kei', 'kyo', 'hi', 'kaku', 'ryu'],
        rows: [1, 4],
        cols: [-3, 3],
        count: opts.attackers ?? [1, 2],
      },
      S,
      placements,
    )
    opts.extra?.(rng, placements, king)
    return { placements, subject: king, hand: { ...rng.pick(opts.hands) }, params: { king } }
  }
}

/** 空いたマスに駒を置く（盤の外・重なりなら置かない） */
export function putPiece(
  placements: Placement[],
  type: PieceType,
  owner: 'sente' | 'gote',
  p: Position,
): boolean {
  if (!inBoard(p) || placements.some((x) => samePos(x.pos, p))) return false
  placements.push({ type, owner, pos: p })
  return true
}

// =============================================================================
// 小さな部品
// =============================================================================

const idea = moveIdea
const ideasOf = (ms: LegalMove[]) => new Set(ms.map(idea)).size

export function pieceOf(state: BoardState, m: LegalMove): PieceType {
  if (m.move.type === 'drop') return m.move.piece
  return state.board[m.move.from.row][m.move.from.col]?.type ?? 'fu'
}

const goteKing = (ctx: PatternContext) => findKing(ctx, G) ?? sq(0, 0)
const hasOwnKing = (ctx: PatternContext) => findKing(ctx, S) !== null
const handOf = (ctx: PatternContext) =>
  Object.values(ctx.state.capturedPieces.sente).some((n) => (n ?? 0) > 0)

/** 成らない手を先に（解説は成らない手で書く。成っても成らなくても同じときは、そう書く） */
const byPlain = (ms: LegalMove[]) =>
  [...ms].sort(
    (a, b) =>
      Number(a.move.type === 'move' && a.move.promote) -
      Number(b.move.type === 'move' && b.move.promote),
  )

const bothPromo = (ms: LegalMove[]) =>
  ms.length === 2 && ideasOf(ms) === 1 && ms.some((m) => m.move.type === 'move' && m.move.promote)

/** 同じ局面のあいだだけ、手ごとの判定を覚える */
function memo(f: (m: LegalMove, ctx: PatternContext) => boolean) {
  const cache = new WeakMap<PatternContext, Map<string, boolean>>()
  return (m: LegalMove, ctx: PatternContext): boolean => {
    let byMove = cache.get(ctx)
    if (!byMove) {
      byMove = new Map()
      cache.set(ctx, byMove)
    }
    const hit = byMove.get(m.sfen)
    if (hit !== undefined) return hit
    const v = f(m, ctx)
    byMove.set(m.sfen, v)
    return v
  }
}

/** 詰みのヒント: 相手の玉だけを光らせて、考え方を言う */
function kingHint(ctx: PatternContext, text: string): MoveHint {
  const king = findKing(ctx, G)
  return { text, ...(king && { squares: [sfenSquare(king)] }) }
}

/** 王手で詰まないまぎれ（玉のとなりへの王手を先に。玉の頭 → 駒を取る王手 → そのほか） */
function naturalChecks(ctx: PatternContext, notIdeas: Set<string>): LegalMove[] {
  const king = goteKing(ctx)
  const head = add(king, 1, 0)
  const cs = checkMoves(ctx).filter((m) => !notIdeas.has(idea(m)) && !mates(ctx, m))
  const score = (m: LegalMove) =>
    samePos(m.move.to, head)
      ? 0
      : ctx.state.board[m.move.to.row][m.move.to.col]?.owner === G
        ? 1
        : chebyshev(m.move.to, king) === 1
          ? 2
          : 3
  return cs.sort((a, b) => score(a) - score(b) || a.sfen.localeCompare(b.sfen))
}

/** ソルバーで読んだ、n 手以内に詰む手（成る・成らないを同じに見る手のかぎ）。読み切れなければ null */
function solverMates(sfen: string, depth: number): Set<string> | null {
  try {
    const sv = new solver.MateSolver(
      { ...parseAppSfen(sfen), turn: 'sente' },
      { nodeLimit: 2_000_000 },
    )
    return new Set(sv.matingMoves(depth).map(moveKey))
  } catch {
    return null
  }
}

const keyOf = (m: LegalMove) => moveKey(encodeUsi(m.sfen))

// =============================================================================
// 1手詰め
// =============================================================================

export interface Mate1Spec {
  id: string
  description: string
  /** 省略は基本 */
  level?: Level
  sample(rng: Rng): Sampled
  /** 詰む手が型どおりか（省略はどれでも） */
  intended?(ctx: PatternContext, m: LegalMove, king: Position): boolean
  /** 王手の数の下限（既定 6） */
  minChecks?: number
  /** 盤の駒の下限（既定 16。基本は 0） */
  minPieces?: number
  /** 詰まない「玉のとなりへの王手」の数の下限（既定 1） */
  minNearTraps?: number
  /** 型ごとの追加の条件 */
  extra?(ctx: PatternContext, king: Position, correct: LegalMove[]): string | null
  /** 解説の頭に足す一言（型の名前など） */
  lead?(ctx: PatternContext, correct: LegalMove[]): string
  /** 解説に足す一言（なぜこの形が強いか） */
  note?(ctx: PatternContext, correct: LegalMove[]): string
  instruction(ctx: PatternContext): string
  hint: string
  maxAttempts?: number
}

export interface Ch6MateMeta {
  kind: 'mate'
}

export function mate1Of(spec: Mate1Spec): Pattern {
  const leveled = spec.level === 'applied' || spec.level === 'real'
  const base = rulePattern<{ king: Position }>({
    id: spec.id,
    description: spec.description,
    promotion: 'allow',
    maxCorrect: 2,
    maxAttempts: spec.maxAttempts ?? (leveled ? 60_000 : 20_000),
    sample: (rng) => spec.sample(rng) as Sampled & { params: { king: Position } },
    correct: (m, ctx) => mates(ctx, m),
    check: (ctx, _p, correct) => {
      const king = goteKing(ctx)
      if (overSet(ctx.state)) return '駒1組より多い駒がある'
      if (isCheck(ctx.state.board, S)) return '自分の玉が王手されている'
      if (ideasOf(correct) !== 1) return '詰む手がちょうど1つでない'
      if (spec.intended && !correct.every((m) => spec.intended?.(ctx, m, king)))
        return '詰ませ方が型どおりでない'
      const checks = new Set(checkMoves(ctx).map(idea))
      if (checks.size < (spec.minChecks ?? 6)) return '王手が少ない'
      if (pieceCount(ctx) < (spec.minPieces ?? (leveled ? 16 : 0))) return '盤の駒が少ない'
      const traps = naturalChecks(ctx, new Set(correct.map(idea)))
      const near = new Set(traps.filter((m) => chebyshev(m.move.to, king) === 1).map(idea))
      if (near.size < (spec.minNearTraps ?? 1)) return '詰まない「玉のとなりへの王手」が少ない'
      const extra = spec.extra?.(ctx, king, correct)
      if (extra) return extra
      if (leveled) {
        if (!hasOwnKing(ctx)) return '自分の玉がない'
        const solved = solverMates1(ctx.sfen)
        if (!solved) return 'ソルバーで読み切れない'
        const keys = new Set(correct.map(keyOf))
        if (solved.size !== keys.size || [...solved].some((k) => !keys.has(k)))
          return 'ソルバーの詰む手と合わない'
      }
      return null
    },
    meta: (): Ch6MateMeta => ({ kind: 'mate' }),
    instruction: (ctx) => spec.instruction(ctx),
    explanation: (ctx, _p, correct) => {
      const sorted = byPlain(correct)
      const first = sorted[0]
      const both = bothPromo(correct) ? '（成っても成らなくても詰みにゃ）' : ''
      const trap = naturalChecks(ctx, new Set(correct.map(idea)))[0]
      const trapText = trap
        ? `${moveText(ctx, trap)}のも王手だけど、${refuteCheck(ctx, trap)}にゃ。`
        : ''
      return `${spec.lead?.(ctx, correct) ?? ''}${moveText(ctx, first)}と詰みにゃ！${both}${mateReason(ctx, first)}${spec.note?.(ctx, correct) ?? ''}${trapText}`
    },
  })
  return {
    ...base,
    ...(spec.level && spec.level !== 'basic' && { level: spec.level }),
    difficulty: leveled ? 3 : base.difficulty,
    hint: (ctx) => kingHint(ctx, spec.hint),
  }
}

// =============================================================================
// 3手詰め
// =============================================================================

export type Ch6Mate3Shape = 'sute' | 'nige' | 'aigoma'

export interface Mate3Spec {
  id: string
  description: string
  level?: Level
  sample(rng: Rng): Sampled
  /** アプリが指す応手の形（省略はどれでも） */
  shapes?: Ch6Mate3Shape[]
  minChecks?: number
  minPieces?: number
  /** 型ごとの追加の条件 */
  extra?(ctx: PatternContext, lines: Mate3Line[]): string | null
  /** 解説に足す一言 */
  note?(ctx: PatternContext, lines: Mate3Line[]): string
  /** 解説の「いきなり…」で言わない王手（note で言うもの） */
  skipNatural?(m: LegalMove): boolean
  instruction(ctx: PatternContext): string
  hint: string
  maxAttempts?: number
}

export interface Ch6Mate3Meta {
  kind: 'mate3'
  shape: Ch6Mate3Shape
}

const lineCache = new Map<string, Mate3Line[]>()
export function linesOf(ctx: PatternContext): Mate3Line[] {
  let l = lineCache.get(ctx.sfen)
  if (!l) {
    l = mate3Lines(ctx.state)
    lineCache.set(ctx.sfen, l)
  }
  return l
}

/** 応手の形（アプリが指す応手） */
export function shapeOfLine(
  state: BoardState,
  line: Mate3Line,
  reply = line.pick.reply,
): Ch6Mate3Shape {
  if (samePos(reply.move.to, line.first.move.to)) return 'sute'
  const s1 = play(state, line.first)
  const r = reply.move
  if (s1.board[r.to.row][r.to.col] !== null) return 'sute'
  if (r.type === 'move' && s1.board[r.from.row][r.from.col]?.type === 'ou') return 'nige'
  return 'aigoma'
}

const REPLY_TEXT: Record<'capture' | 'escape' | 'aigoma' | 'aigomaMove', string> = {
  capture: '駒を取られたにゃ。でも、これで詰ませられるにゃ！',
  escape: '玉が逃げたにゃ。逃げた先で詰ませるにゃ！',
  aigoma: '間に駒を打たれたにゃ。それでも詰ませられるにゃ！',
  aigomaMove: '盤の駒を間に動かされたにゃ（これも合駒にゃ）。それでも詰ませられるにゃ！',
}

function replyKind(state: BoardState, line: Mate3Line, reply: LegalMove) {
  const s1 = play(state, line.first)
  const r = reply.move
  if (s1.board[r.to.row][r.to.col] !== null) return 'capture' as const
  if (r.type === 'move' && s1.board[r.from.row][r.from.col]?.type === 'ou') return 'escape' as const
  return r.type === 'drop' ? ('aigoma' as const) : ('aigomaMove' as const)
}

/** 手の言い方（盤の上の局面 state で、先手が m を指す） */
function textOn(state: BoardState, m: LegalMove): string {
  return moveText({ state } as PatternContext, m)
}

/**
 * 3手詰めの解説: 1手目の意味、アプリが指す応手と詰め方（棋譜）、ほかの応手と詰め方、いきなりとなりに王手したときの防がれ方
 * （3-1[7] の「△９一玉 もあり、そのときは ▲９二飛成」のように、別の応手にも触れる）
 */
export function mate3Story(
  state: BoardState,
  lines: Mate3Line[],
  ctx?: PatternContext,
  skip?: (m: LegalMove) => boolean,
): string {
  const line = lines[0]
  const s1 = play(state, line.first)
  const reply = kifuOf(s1, line.pick.reply.sfen, G)
  // 1手目の成・不成だけがちがう手順は、まとめて言う（「▲４二飛（成っても成らなくてもよいにゃ）」）
  const plain = (u: string) => u.replace(/\+$/, '')
  const group = lines.filter(
    (l) =>
      plain(l.first.sfen) === plain(line.first.sfen) && l.pick.reply.sfen === line.pick.reply.sfen,
  )
  const unpromoted = group.find((l) => !l.first.sfen.endsWith('+'))
  const first =
    group.length > 1 && unpromoted
      ? `${kifuOf(state, unpromoted.first.sfen, S)}（成っても成らなくてもよいにゃ）`
      : kifuOf(state, line.first.sfen, S)
  // 3手目の詰ませ方が2つあれば、どちらも言う（どの正解の手順を指した人にも合うように）
  // 成・不成だけがちがう詰ませ方は「▲４一飛（成っても成らなくてもよいにゃ）」とまとめる
  const mateLabels = (st: BoardState, ms: LegalMove[]) =>
    byPlain(ms)
      .filter((m) => !(m.sfen.endsWith('+') && ms.some((x) => x.sfen === plain(m.sfen))))
      .map((m) =>
        ms.some((x) => x.sfen === `${m.sfen}+`)
          ? `${kifuOf(st, m.sfen, S)}（成っても成らなくてもよいにゃ）`
          : kifuOf(st, m.sfen, S),
      )
  const matesText = (st: BoardState, ms: LegalMove[]) => mateLabels(st, ms).join('か')
  const last = [
    ...new Set(
      group.flatMap((l) => mateLabels(play(play(state, l.first), l.pick.reply, G), l.pick.mates)),
    ),
  ].join('か')
  const shape = shapeOfLine(state, line)
  const opening =
    shape === 'sute'
      ? `最初の${first}は、取られる所への王手にゃ。${reply}と取らせると、玉のまわりがふさがって、${last}で詰みにゃ。`
      : shape === 'nige'
        ? `最初の${first}で王手すると、玉は${reply}と${line.replies.length > 1 ? '逃げるにゃ' : '逃げるしかないにゃ'}。逃げた先で${last}と詰みにゃ。`
        : `最初の${first}で王手すると、相手は${reply}と間に駒を入れてくるにゃ。それでも${last}で詰みにゃ。`
  // ほかの応手（アプリが指さない応手）も、詰め方を棋譜で言う（2つまで。玉が動く・取る手を先に）
  const others = line.replies
    .filter((r) => r.reply.sfen !== line.pick.reply.sfen)
    .sort(
      (a, b) =>
        Number(a.reply.move.type === 'drop') - Number(b.reply.move.type === 'drop') ||
        a.reply.sfen.localeCompare(b.reply.sfen),
    )
  const seen = new Set<string>()
  const otherTexts: string[] = []
  for (const r of others) {
    if (otherTexts.length >= 2) break
    // 同じマスへの合駒（駒の種類がちがうだけ）はまとめる
    const k =
      r.reply.move.type === 'drop'
        ? `drop-${r.reply.move.to.row},${r.reply.move.to.col}`
        : r.reply.sfen
    if (seen.has(k)) continue
    seen.add(k)
    const sr = play(s1, r.reply, G)
    const mate = byPlain(r.mates)[0]
    otherTexts.push(`${kifuOf(s1, r.reply.sfen, G)}なら${kifuOf(sr, mate.sfen, S)}`)
  }
  const other =
    otherTexts.length > 0 ? `ほかの応手も読むにゃ。${otherTexts.join('、')}で詰みにゃ。` : ''
  // 1手目がほかにもあれば（同じ考え方の別の手）、その手順も言う
  const alt = lines
    .filter((l) => !group.includes(l))
    .map((l) => {
      const t1 = play(state, l.first)
      const t2 = play(t1, l.pick.reply, G)
      return `${kifuOf(state, l.first.sfen, S)}でも、${kifuOf(t1, l.pick.reply.sfen, G)}に${matesText(t2, l.pick.mates)}で詰みにゃ。`
    })
    .join('')
  let why = ''
  if (ctx) {
    const firstIdea = idea(line.first)
    const king = goteKing(ctx)
    const natural = checkMoves(ctx).find(
      (m) => idea(m) !== firstIdea && chebyshev(m.move.to, king) === 1 && !skip?.(m),
    )
    if (natural)
      why = `いきなり${textOn(state, natural)}手で王手しても、${refuteCheck(ctx, natural)}にゃ。`
  }
  return `${opening}${alt}${other}${why}`
}

export function mate3Of(spec: Mate3Spec): Pattern {
  const leveled = spec.level === 'applied' || spec.level === 'real'
  return {
    id: spec.id,
    description: spec.description,
    ...(leveled && { level: spec.level }),
    difficulty: leveled ? 3 : undefined,
    maxAttempts: spec.maxAttempts ?? (leveled ? 60_000 : 20_000),
    sample: spec.sample,
    reject: (ctx) => {
      if (overSet(ctx.state)) return '駒1組より多い駒がある'
      if (isCheck(ctx.state.board, S)) return '自分の玉が王手されている'
      if (pieceCount(ctx) < (spec.minPieces ?? (leveled ? 16 : 0))) return '盤の駒が少ない'
      if (hasMate1(ctx.state)) return '1手で詰む'
      if (new Set(checkMoves(ctx).map(idea)).size < (spec.minChecks ?? (leveled ? 6 : 3)))
        return '王手が少ない'
      const lines = linesOf(ctx)
      if (lines.length === 0) return '3手で詰まない'
      if (ideasOf(lines.map((l) => l.first)) !== 1) return '1手目が1つに決まらない'
      let paths = 0
      for (const line of lines) {
        if (line.pick.mates.length > 2) return '3手目の詰ませ方が多すぎる'
        paths += line.pick.mates.length
        if (spec.shapes && !spec.shapes.includes(shapeOfLine(ctx.state, line)))
          return '応手の形が型どおりでない'
      }
      if (paths > 4) return '詰ませ方が多すぎる'
      const extra = spec.extra?.(ctx, lines)
      if (extra) return extra
      if (leveled) {
        if (!hasOwnKing(ctx)) return '自分の玉がない'
        const s1 = solverMates(ctx.sfen, 1)
        const s3 = solverMates(ctx.sfen, 3)
        if (!s1 || !s3) return 'ソルバーで読み切れない'
        if (s1.size > 0) return 'ソルバーでは1手で詰む'
        const firsts = new Set(lines.map((l) => keyOf(l.first)))
        if (s3.size !== firsts.size || [...s3].some((k) => !firsts.has(k)))
          return 'ソルバーの3手詰めの1手目と合わない'
      }
      return null
    },
    solve: (ctx) => {
      const paths: Step[][] = []
      for (const line of linesOf(ctx)) {
        const kind = replyKind(ctx.state, line, line.pick.reply)
        for (const m3 of [...line.pick.mates].sort((a, b) => a.sfen.localeCompare(b.sfen))) {
          paths.push([
            line.first.sfen,
            line.pick.reply.sfen,
            { move: m3.sfen, instruction: REPLY_TEXT[kind] },
          ])
        }
      }
      return paths
    },
    instruction: (ctx) => spec.instruction(ctx),
    explanation: (ctx) => {
      const lines = linesOf(ctx)
      return `${mate3Story(ctx.state, lines, ctx, spec.skipNatural)}${spec.note?.(ctx, lines) ?? ''}`
    },
    hint: (ctx) => kingHint(ctx, spec.hint),
    meta: (ctx): Ch6Mate3Meta => ({
      kind: 'mate3',
      shape: shapeOfLine(ctx.state, linesOf(ctx)[0]),
    }),
    marks: (ctx) => {
      const lines = linesOf(ctx)
      return {
        from: lines.flatMap((l) => (l.first.move.type === 'move' ? [l.first.move.from] : [])),
        to: lines.map((l) => l.first.move.to),
        targets: [],
      }
    },
  }
}

// =============================================================================
// 王手をしない寄せ（詰めろ・必至）
// =============================================================================

export interface QuietSpec {
  id: string
  description: string
  level?: Level
  want: 'tsumero' | 'hisshi'
  sample(rng: Rng): Sampled
  /** 正解の手が型どおりか（腹銀・端歩など。省略はどれでも） */
  intended?(ctx: PatternContext, m: LegalMove, king: Position): boolean
  /** 正解の考え方の数の上限（既定 1） */
  maxIdeas?: number
  minPieces?: number
  extra?(ctx: PatternContext, king: Position, correct: LegalMove[]): string | null
  /** 解説の頭（型の名前） */
  lead?(ctx: PatternContext, correct: LegalMove[]): string
  instruction(ctx: PatternContext): string
  hint: string
  maxAttempts?: number
}

export interface Ch6QuietMeta {
  kind: 'tsumero' | 'hisshi'
}

const quietTsumero = memo((m, ctx) => !givesCheck(ctx.state, m) && isTsumero(ctx.state, m))
const quietHisshi = memo((m, ctx) => !givesCheck(ctx.state, m) && isHisshi(ctx.state, m))

/** やねうら王の読み（局面ごとに1回。読めなければ null） */
const readCache = new WeakMap<PatternContext, ChoiceRead | null>()
function readOf(ctx: PatternContext, correct: LegalMove[]): ChoiceRead | null {
  if (readCache.has(ctx)) return readCache.get(ctx) ?? null
  const r = readChoice(
    ctx.sfen,
    correct.map((m) => m.sfen),
    { path: CHOICE_CH6 },
  )
  readCache.set(ctx, r)
  return r
}

const MATE_SCORE = 90_000
const isMateScore = (v: number) => v >= MATE_SCORE

/**
 * やねうら王の決まり（正解が150点以上よい・負けていない・正解を全部残す）。合わなければ理由。
 * 正解でない手も詰みまで読めているときは、厳しい点検（strict.ts）と同じく詰みの手数でくらべる（正解のほうが速く詰む）
 */
export function engineVerdict(ctx: PatternContext, correct: LegalMove[]): string | null {
  if (!soundnessEnabled()) return null
  const read = readOf(ctx, correct)
  if (!read) return 'やねうら王で読めない'
  const sorted = [...read.answers].sort((a, b) => b.score - a.score)
  const best = sorted[0]
  const worst = sorted[sorted.length - 1]
  if (!best || sorted.length !== correct.length) return 'やねうら王で、正解が読めない'
  if (best.score < MIN_SCORE) return `やねうら王: 正解でも ${best.score}`
  if (worst.score < best.score - KEEP) return 'やねうら王で、正解の中に差がある'
  const rival = read.other
  if (!rival) return null
  if (isMateScore(rival.score)) {
    if (!isMateScore(worst.score) || rival.score >= worst.score)
      return `やねうら王: 正解でない ${rival.move} でも、同じくらい速く詰む`
    return null
  }
  if (isMateScore(worst.score)) return null
  if (rival.score > worst.score - MARGIN)
    return `やねうら王: 正解でない ${rival.move}（${rival.score}）が、正解（${worst.score}）と同じくらいかよい`
  return null
}

/** 読み筋の相手の次の手（▲正解 △次の手 ▲その次）。読んでいなければ [] */
export function pvAfter(ctx: PatternContext, move: string): string[] {
  if (!soundnessEnabled()) return []
  const read = readCache.get(ctx)
  const pv = read?.answers.find((a) => a.move === move)?.pv ?? []
  return pv.length >= 3 ? kifuLine(ctx.sfen, pv.slice(0, 3)) : []
}

/** 詰めろのあと、次に詰ます手（相手が何もしなければ） */
function nextMate(state: BoardState, m: LegalMove): string {
  const s1 = withTurn(play(state, m), S)
  const mate = byPlain(mateMoves(s1))[0]
  return mate ? kifuOf(s1, mate.sfen, S) : ''
}

/** 必至のあと、相手の受け（読み筋の手、なければ最初の合法手）と、そのあとの詰み */
function hisshiLine(ctx: PatternContext, m: LegalMove): string {
  const s1 = play(ctx.state, m)
  const pv = soundnessEnabled()
    ? readCache.get(ctx)?.answers.find((a) => a.move === m.sfen)?.pv
    : undefined
  const replies = legalMovesOf(s1, G)
  const r = (pv?.[1] && replies.find((x) => x.sfen === pv[1])) || replies[0]
  if (!r) return ''
  const s2 = play(s1, r, G)
  const mate = byPlain(mateMoves(s2))[0]
  if (!mate) return ''
  return `相手が${kifuOf(s1, r.sfen, G)}と受けても、${kifuOf(s2, mate.sfen, S)}で詰みにゃ。`
}

/** 詰めろだが必至でない手（受けがある）と、その受け */
function tsumeroRefute(ctx: PatternContext, m: LegalMove): string {
  const s1 = play(ctx.state, m)
  const r = legalMovesOf(s1, G).find((x) => !hasMate1(play(s1, x, G)))
  return r ? `${kifuOf(s1, r.sfen, G)}と受けられてしまう` : '受けられてしまう'
}

export function quietOf(spec: QuietSpec): Pattern {
  const leveled = spec.level === 'applied' || spec.level === 'real'
  const isAnswer = (m: LegalMove, ctx: PatternContext) =>
    spec.want === 'hisshi' ? quietHisshi(m, ctx) : quietTsumero(m, ctx)
  // 正解（局面ごとに1回）。型どおりの手を先に調べ、なければ重い読みをしない
  const answers = (() => {
    const cache = new WeakMap<PatternContext, LegalMove[]>()
    return (ctx: PatternContext) => {
      const hit = cache.get(ctx)
      if (hit) return hit
      const v = ctx.legal.filter((m) => isAnswer(m, ctx))
      cache.set(ctx, v)
      return v
    }
  })()
  const reject = (ctx: PatternContext): string | null => {
    const king = goteKing(ctx)
    if (overSet(ctx.state)) return '駒1組より多い駒がある'
    if (isCheck(ctx.state.board, S)) return '自分の玉が王手されている'
    if (pieceCount(ctx) < (spec.minPieces ?? (leveled ? 16 : 0))) return '盤の駒が少ない'
    if (leveled && !hasOwnKing(ctx)) return '自分の玉がない'
    const pre = spec.extra?.(ctx, king, [])
    if (pre) return pre
    if (checkMoves(ctx).length === 0) return '王手になる手がない'
    // 型どおりの手で、答えになる手があるか（軽い）
    if (spec.intended) {
      const want = ctx.legal.filter((m) => spec.intended?.(ctx, m, king))
      if (!want.some((m) => isAnswer(m, ctx))) return '型どおりの正解がない'
    }
    if (hasMate1(ctx.state)) return '1手で詰む'
    const correct = answers(ctx)
    if (correct.length === 0) return '正解の手がない'
    if (correct.length > 4) return '正解の手が多すぎる'
    if (ideasOf(correct) > (spec.maxIdeas ?? 1)) return '正解の考え方が多い'
    if (spec.intended && !correct.every((m) => spec.intended?.(ctx, m, king)))
      return '正解が型どおりでない'
    if (hasMateWithin3(ctx.state)) return '王手の連続で詰む'
    if (
      spec.want === 'hisshi' &&
      !ctx.legal.some((m) => quietTsumero(m, ctx) && !quietHisshi(m, ctx))
    )
      return '受けのある詰めろがない'
    if (leveled) {
      if (senteThreatened(ctx.state)) return '自分の玉に詰めろがかかっている'
      // 長い王手の連続で詰むなら、詰めろより詰ませるほうがよい（やねうら王で読む前に、ソルバーで落とす）
      const m5 = solverMates(ctx.sfen, 5)
      if (!m5) return 'ソルバーで読み切れない'
      if (m5.size > 0) return '王手の連続で詰む（5手）'
      const e = engineVerdict(ctx, correct)
      if (e) return e
    }
    return null
  }
  return {
    id: spec.id,
    description: spec.description,
    ...(leveled && { level: spec.level }),
    difficulty: leveled ? 3 : undefined,
    maxAttempts: spec.maxAttempts ?? (leveled ? 60_000 : 20_000),
    sample: spec.sample,
    reject,
    solve: (ctx) => answers(ctx).map((m) => [m.sfen]),
    soundness: leveled
      ? ['mated', 'coop', 'mate', 'engine']
      : ['mated', 'coop', 'mate', 'engineKing'],
    meta: (): Ch6QuietMeta => ({ kind: spec.want }),
    instruction: (ctx) => spec.instruction(ctx),
    explanation: (ctx) => {
      const correct = answers(ctx)
      const first = byPlain(correct)[0]
      const kifu = kifuLine(ctx.sfen, [first.sfen])[0]
      const lead = spec.lead?.(ctx, correct) ?? ''
      const mate = nextMate(ctx.state, first)
      const before = escapeCount(withTurn(ctx.state, G))
      const afterEsc = escapeCount(play(ctx.state, first))
      const esc =
        afterEsc < before ? `玉の逃げ道は${before}マスから${afterEsc}マスにへるにゃ。` : ''
      const both = bothPromo(correct) ? '（成っても成らなくても同じにゃ）' : ''
      const body =
        spec.want === 'hisshi'
          ? `${lead}${kifu}で必至にゃ！${both}${esc}${hisshiLine(ctx, first)}`
          : `${lead}${kifu}で詰めろにゃ！${both}相手が受けなければ、次に${mate}で詰むにゃ。${esc}`
      const pv = pvAfter(ctx, first.sfen)
      const follow =
        spec.want === 'tsumero' && pv.length >= 3
          ? `このあとは、相手が${pv[1]}、こちらが${pv[2]}と指すのが、やねうら王の読み筋にゃ。`
          : ''
      // まぎれ: 必至の問題なら、受けのある詰めろ。そうでなければ詰まない王手
      const trap =
        spec.want === 'hisshi'
          ? ctx.legal.find((m) => quietTsumero(m, ctx) && !quietHisshi(m, ctx))
          : undefined
      const check = naturalChecks(ctx, new Set())[0]
      const trapText = trap
        ? `${kifuLine(ctx.sfen, [trap.sfen])[0]}と指すのも詰めろだけど、${tsumeroRefute(ctx, trap)}にゃ。`
        : check
          ? `${kifuLine(ctx.sfen, [check.sfen])[0]}と王手しても、${refuteCheck(ctx, check)}にゃ。`
          : ''
      return `${body}${follow}${trapText}`
    },
    hint: (ctx) => kingHint(ctx, spec.hint),
    marks: (ctx) => {
      const correct = answers(ctx)
      return {
        from: correct.flatMap((m) => (m.move.type === 'move' ? [m.move.from] : [])),
        to: correct.map((m) => m.move.to),
        targets: [],
      }
    },
  }
}

// =============================================================================
// 型（応用・実戦）
// =============================================================================

const handWith = (ctx: PatternContext, base: string, withHand: string) =>
  handOf(ctx) ? withHand : base

const MATE1_REAL = (ctx: PatternContext) =>
  handWith(
    ctx,
    '実戦の形にゃ。1手で相手の玉を詰ませるにゃ！',
    '実戦の形にゃ。1手で相手の玉を詰ませるにゃ！持ち駒も使えるにゃ。',
  )
const MATE1_HINT = '玉が逃げられるマスを全部数えて、それを全部ふさげる王手をさがすにゃ。'

/** 応用: 実戦の囲いの1手詰め（どの駒でもよい） */
export const apMate1 = mate1Of({
  id: 'ch6-ap-mate1',
  description:
    '【応用】相手の囲い（守りの駒がはがれた形）を1手で詰ます。両方の玉がある。玉のとなりへの王手で詰まないものがある',
  level: 'applied',
  sample: realSample(),
  instruction: MATE1_REAL,
  hint: MATE1_HINT,
})

/** 応用: 囲いの名前を決めた1手詰め */
export function apMate1Castle(castle: '美濃囲い' | '舟囲い' | '矢倉囲い' | '穴熊囲い'): Pattern {
  return mate1Of({
    id: `ch6-ap-mate1-${castle}`,
    description: `【応用】相手の${castle}（守りの駒がはがれた形）を1手で詰ます。両方の玉がある`,
    level: 'applied',
    sample: realSample({ castles: [castle] }),
    // 囲いの名前で呼ぶので、金か銀が1枚は残っている形だけ
    extra: (ctx) => (castleGuards(ctx) === 0 ? '囲いの金・銀が残っていない' : null),
    instruction: (ctx) =>
      handWith(
        ctx,
        `実戦の形にゃ。相手の玉は${castle}にいるにゃ。1手で詰ませるにゃ！`,
        `実戦の形にゃ。相手の玉は${castle}にいるにゃ。1手で詰ませるにゃ！持ち駒も使えるにゃ。`,
      ),
    hint: '囲いの駒が守っていないマスと、玉の逃げ道を数えるにゃ。',
  })
}

/** 相手の玉のまわり2マスにいる、相手の金・銀の数 */
function castleGuards(ctx: PatternContext): number {
  const king = goteKing(ctx)
  let n = 0
  for (let r = king.row - 2; r <= king.row + 2; r++)
    for (let c = king.col - 2; c <= king.col + 2; c++) {
      const p = inBoard(sq(r, c)) ? ctx.state.board[r][c] : null
      if (p?.owner === G && (p.type === 'kin' || p.type === 'gin')) n++
    }
  return n
}

/** 応用: 決まった駒で詰ます（レッスン名「金と銀」「大駒」「桂と香」と中身を合わせる） */
export function apMate1Piece(
  name: string,
  types: PieceType[],
  hands: CapturedPieces[],
  attackerTypes?: PieceType[],
): Pattern {
  return mate1Of({
    id: `ch6-ap-mate1-${types.join('-')}`,
    description: `【応用】実戦の囲いを、${name}で1手で詰ます。両方の玉がある`,
    level: 'applied',
    sample: realSample({ hands, ...(attackerTypes && { attackerTypes }) }),
    intended: (ctx, m) => types.includes(pieceOf(ctx.state, m)),
    instruction: MATE1_REAL,
    hint: MATE1_HINT,
  })
}

/** 応用: 駒得より速さ（相手の大駒がタダで取れるが、詰ませる手がある） */
export const apHayasa = mate1Of({
  id: 'ch6-ap-hayasa',
  description:
    '【応用】相手の飛車か角がタダで取れる。でも相手の囲いを1手で詰ませられる。両方の玉がある',
  level: 'applied',
  sample: realSample({
    extra: (rng, placements) => {
      // 取れる相手の大駒（盤の中ほど）と、それを取れるこちらの駒
      for (let tries = 0; tries < 10; tries++) {
        const p = sq(rng.int(3, 5), rng.int(0, 8))
        if (!putPiece(placements, rng.pick<PieceType>(['hi', 'kaku']), G, p)) continue
        const d = rng.pick<[number, number]>([
          [1, 0],
          [1, 1],
          [1, -1],
          [2, 1],
          [2, -1],
        ])
        const type = d[0] === 2 ? 'kei' : rng.pick<PieceType>(['gin', 'kin', 'fu'])
        putPiece(placements, type === 'fu' && d[1] !== 0 ? 'gin' : type, S, add(p, d[0], d[1]))
        return
      }
    },
  }),
  extra: (ctx, _king, correct) => {
    const grabs = ctx.legal.filter((m) => {
      const t = ctx.state.board[m.move.to.row][m.move.to.col]
      return t?.owner === G && (t.type === 'hi' || t.type === 'kaku') && !mates(ctx, m)
    })
    if (grabs.length === 0) return '大駒を取る手がない'
    if (correct.some((m) => grabs.some((g) => g.sfen === m.sfen))) return '大駒を取る手で詰む'
    return null
  },
  lead: () => '相手の大駒を取るより、詰ませるほうが速いにゃ。',
  instruction: (ctx) =>
    handWith(
      ctx,
      '実戦の形にゃ。相手の大駒がタダで取れるにゃ。いちばん速く勝てる手を指すにゃ！',
      '実戦の形にゃ。相手の大駒がタダで取れるにゃ。いちばん速く勝てる手を指すにゃ！持ち駒も使えるにゃ。',
    ),
  hint: '駒を取る手より先に、王手を全部ならべて、詰む手がないかさがすにゃ。',
})

/** 応用: 玉は下から（正解は玉と同じ段かうしろから。前からの王手は詰まない） */
export const apShita = mate1Of({
  id: 'ch6-ap-shita',
  description:
    '【応用】相手の囲いを1手で詰ます。正解は玉の横かうしろ（上の段）から。前からの王手では詰まない。両方の玉がある',
  level: 'applied',
  sample: realSample(),
  intended: (_ctx, m, king) => m.move.to.row <= king.row,
  extra: (ctx, king) =>
    checkMoves(ctx).some((m) => m.move.to.row > king.row && !mates(ctx, m))
      ? null
      : '前からの王手がない',
  note: () => '玉の横やうしろから攻めると、前の駒と挟み撃ちになるにゃ。',
  instruction: MATE1_REAL,
  hint: '玉の前からの王手だけでなく、横やうしろからの王手も考えるにゃ。',
})

/** 実戦の3手詰めの指示文 */
const MATE3_REAL = (ctx: PatternContext) =>
  handWith(
    ctx,
    '実戦の形にゃ。3手で相手の玉を詰ませるにゃ！王手 → 相手の応手 → 詰み、の順にゃ。',
    '実戦の形にゃ。3手で相手の玉を詰ませるにゃ！王手 → 相手の応手 → 詰み、の順にゃ。持ち駒も使えるにゃ。',
  )
const MATE3_HINT =
  '1手では詰まないにゃ。王手を全部ならべて、相手のどの応手にも詰ませられる王手をさがすにゃ。'

/** 実戦: 囲いの3手詰め（形はどれでも） */
export function realMate3(shapes?: Ch6Mate3Shape[], id = 'ch6-real-mate3'): Pattern {
  return mate3Of({
    id,
    description: `【実戦】相手の囲い（守りの駒がはがれた形）を3手で詰ます。両方の玉がある。1手目はちょうど1つ${shapes ? `（応手の形: ${shapes.join('・')}）` : ''}`,
    level: 'real',
    sample: realSample(),
    shapes,
    instruction: MATE3_REAL,
    hint: MATE3_HINT,
  })
}

/** 実戦: 合駒が出る3手詰め */
export const realMate3Aigoma = mate3Of({
  id: 'ch6-real-mate3-aigoma',
  description: '【実戦】遠くからの王手に相手が合駒をする。それでも詰む3手詰め。両方の玉がある',
  level: 'real',
  sample: realSample({
    hands: [
      { kin: 1 },
      { gin: 1, kin: 1 },
      { kin: 1, fu: 1 },
      { hi: 1, kin: 1 },
      { kaku: 1, gin: 1 },
    ],
    goteHands: [{ fu: 1 }, { fu: 2 }, { fu: 1, kyo: 1 }, { kei: 1 }],
    attackerTypes: ['ryu', 'ryu', 'uma', 'hi', 'kyo', 'to', 'gin', 'kin'],
  }),
  shapes: ['aigoma'],
  maxAttempts: 200_000,
  instruction: MATE3_REAL,
  hint: '遠くから王手をすると、相手は間に駒を打ってくるかもしれないにゃ。打たれたあとも詰むかを読むにゃ。',
})

/** 金はとどめに残せ: 持ち駒に金。金を先に打つ王手では詰まず、ほかの駒で王手してから、最後に金で詰ます */
export function kinTodome(level: Level): Pattern {
  const leveled = level !== 'basic'
  return mate3Of({
    id: `ch6-kin-todome${leveled ? '-real' : ''}`,
    description: `${leveled ? '【実戦】' : ''}3手詰め。持ち駒に金がある。金から打つと詰まない。ほかの駒で王手してから、最後に金を打って詰ます（金はとどめに残せ）`,
    ...(leveled && { level }),
    sample: leveled
      ? realSample({
          hands: [
            { kin: 1, gin: 1 },
            { kin: 1, kei: 1 },
            { kin: 1, hi: 1 },
            { kin: 1, kaku: 1 },
            { kin: 1, gin: 1, fu: 1 },
          ],
        })
      : smallSample({
          hands: [
            { kin: 1, gin: 1 },
            { kin: 1, kei: 1 },
            { kin: 1, hi: 1 },
            { kin: 1, kaku: 1 },
          ],
          defenders: [1, 2],
          attackers: [1, 2],
        }),
    extra: (ctx, lines) => {
      for (const line of lines) {
        if (line.first.move.type === 'drop' && line.first.move.piece === 'kin')
          return '1手目が金を打つ手'
        if (!line.pick.mates.every((m) => m.move.type === 'drop' && m.move.piece === 'kin'))
          return '最後が金を打つ手でない'
      }
      // まぎれ: 金を先に打つ王手（詰まない）
      const kinCheck = checkMoves(ctx).some((m) => m.move.type === 'drop' && m.move.piece === 'kin')
      if (!kinCheck) return '金を打つ王手がない'
      return null
    },
    skipNatural: (m) => m.move.type === 'drop' && m.move.piece === 'kin',
    note: (ctx) => {
      const kin = checkMoves(ctx).find((m) => m.move.type === 'drop' && m.move.piece === 'kin')
      return kin
        ? `先に${kifuOf(ctx.state, kin.sfen, S)}と金を打っても、${refuteCheck(ctx, kin)}にゃ。金は最後のとどめに残すにゃ（金はとどめに残せ）。`
        : '金は最後のとどめに残すにゃ（金はとどめに残せ）。'
    },
    instruction: (ctx) =>
      leveled
        ? MATE3_REAL(ctx)
        : '3手詰めにゃ。王手をして、相手が応じたあと、もう一度王手して詰ませるにゃ！持ち駒も使えるにゃ。',
    hint: '持ち駒のどれを先に使って、どれを最後に残すかを考えるにゃ。',
  })
}

// =============================================================================
// 寄せの手筋
// =============================================================================

/** 龍が、玉と同じ段か筋で、1マスあけたところにいる（一間竜） */
function isIkkenRyu(state: BoardState, m: LegalMove, king: Position): boolean {
  if (m.move.type !== 'move') return false
  const p = state.board[m.move.from.row][m.move.from.col]
  const becomesRyu = p?.type === 'ryu' || (p?.type === 'hi' && m.move.promote)
  if (!becomesRyu) return false
  const t = m.move.to
  const dr = t.row - king.row
  const dc = t.col - king.col
  const straight = (dr === 0 && Math.abs(dc) === 2) || (dc === 0 && Math.abs(dr) === 2)
  if (!straight) return false
  const mid = sq(king.row + dr / 2, king.col + dc / 2)
  return state.board[mid.row][mid.col] === null
}

const withRyu = (rng: Rng, placements: Placement[], king: Position) => {
  for (let tries = 0; tries < 12; tries++) {
    const p = sq(rng.int(Math.max(0, king.row - 1), Math.min(8, king.row + 4)), rng.int(0, 8))
    if (chebyshev(p, king) <= 1) continue
    if (putPiece(placements, 'ryu', S, p)) return
  }
}

/** 一間竜で詰ます（1手詰め。龍を、玉から1マスあけた所へ動かして詰ます） */
export function ikkenRyu(level: Level): Pattern {
  const leveled = level !== 'basic'
  return mate1Of({
    id: `ch6-ikken-ryu${leveled ? '-ap' : ''}`,
    description: `${leveled ? '【応用】' : ''}一間竜: 龍を、玉と同じ段か筋の、1マスあけた所へ動かして詰ます。となりからの王手では詰まない`,
    ...(leveled && { level }),
    sample: leveled
      ? realSample({ extra: withRyu, hands: [{ kin: 1 }, { gin: 1 }, { fu: 1 }, {}, { kei: 1 }] })
      : smallSample({
          hands: [{}, { fu: 1 }, { kei: 1 }, { gin: 1 }],
          attackerTypes: ['to', 'fu', 'gin', 'kin', 'kei'],
          attackers: [1, 2],
          extra: withRyu,
        }),
    minChecks: leveled ? 6 : 3,
    intended: (ctx, m, king) => isIkkenRyu(ctx.state, m, king),
    lead: () => '一間竜の形にゃ。',
    note: () =>
      '龍を玉から1マスあけて置くと、間のマスにも、龍のななめのマスにも玉は逃げられないにゃ。となりに寄ると、玉に取られやすいにゃ。',
    instruction: (ctx) => (leveled ? MATE1_REAL(ctx) : '一間竜の形を作って、1手で詰ませるにゃ！'),
    hint: '龍を玉のとなりに寄せるだけでなく、1マスあけた所から王手する手も考えるにゃ。',
    // 応用の形は見つかりにくい（確かめで作り直すときに 60000 回では足りないことがある）
    ...(leveled && { maxAttempts: 300_000 }),
  })
}

/** 腹銀: 銀を玉の真横に置いて、詰めろ（か必至）をかける */
export function haraGin(level: Level, want: 'tsumero' | 'hisshi' = 'tsumero'): Pattern {
  const leveled = level !== 'basic'
  return quietOf({
    id: `ch6-hara-gin-${want}${leveled ? '-ap' : ''}`,
    description: `${leveled ? '【応用】' : ''}腹銀: 銀を玉の真横に置いて、王手をせずに${want === 'hisshi' ? '必至' : '詰めろ'}をかける`,
    ...(leveled && { level }),
    want,
    sample: leveled
      ? quietSample({
          hands: [{ gin: 1 }, { gin: 1, fu: 1 }, { gin: 1, kin: 1 }, { gin: 1, kei: 1 }],
        })
      : smallSample({
          hands: [{ gin: 1 }, { gin: 1, fu: 1 }, { gin: 1, kin: 1 }],
          attackerTypes: ['to', 'gin', 'kin', 'kei', 'ryu', 'uma', 'kaku', 'hi'],
          attackers: [1, 2],
        }),
    intended: (ctx, m, king) =>
      pieceOf(ctx.state, m) === 'gin' &&
      m.move.to.row === king.row &&
      Math.abs(m.move.to.col - king.col) === 1,
    lead: () => '腹銀の形にゃ。',
    instruction: (ctx) =>
      leveled
        ? '相手の玉は、王手を続けても詰まないにゃ。次に詰ませる形を作る、いちばんよい手を指すにゃ！'
        : handOf(ctx)
          ? '腹銀で、王手をせずに詰めろをかけるにゃ！持ち駒も使えるにゃ。'
          : '腹銀で、王手をせずに詰めろをかけるにゃ！',
    hint: '銀は横に動けないにゃ。玉の真横に銀を置くと、玉の前とうしろのななめをふさげるにゃ。',
  })
}

/** 端玉には端歩: 端の筋の玉に、端の歩（突く・打つ）で詰めろをかける */
export function hashiFu(level: Level): Pattern {
  const leveled = level !== 'basic'
  return quietOf({
    id: `ch6-hashi-fu${leveled ? '-ap' : ''}`,
    description: `${leveled ? '【応用】' : ''}端玉には端歩: 端の筋の玉に、端の歩を突くか打って、王手をせずに詰めろをかける`,
    ...(leveled && { level }),
    want: 'tsumero',
    sample: leveled
      ? quietSample({
          castles: ['穴熊囲い'],
          hands: [{ fu: 1 }, { fu: 1, kin: 1 }, { fu: 1, gin: 1 }, { fu: 1, kei: 1 }],
          // 穴熊の端の玉は囲いの駒が少ないので、はなれた筋の歩で駒の数をふやす
          extra: farPawns,
        })
      : smallSample({
          kingCols: [0, 0],
          kingRows: [0, 2],
          hands: [{ fu: 1 }, { fu: 1, kin: 1 }, { fu: 1, gin: 1 }, { fu: 1, kei: 1 }],
          attackerTypes: ['to', 'gin', 'kin', 'kei', 'ryu', 'uma', 'kaku', 'hi'],
        }),
    intended: (ctx, m, king) =>
      pieceOf(ctx.state, m) === 'fu' &&
      (king.col === 0 || king.col === 8) &&
      m.move.to.col === king.col,
    extra: (_ctx, king) => (king.col === 0 || king.col === 8 ? null : '端の玉でない'),
    lead: () => '端玉には端歩にゃ。',
    instruction: (ctx) =>
      leveled
        ? '相手の玉は、王手を続けても詰まないにゃ。次に詰ませる形を作る、いちばんよい手を指すにゃ！'
        : handOf(ctx)
          ? '端にいる玉にゃ。王手をせずに、詰めろをかけるにゃ！持ち駒も使えるにゃ。'
          : '端にいる玉にゃ。王手をせずに、詰めろをかけるにゃ！',
    hint: '端の玉は、逃げ道が少ないにゃ。端の筋で、玉の上や下をふさぐ手を考えるにゃ。',
    ...(leveled && { maxAttempts: 300_000 }),
  })
}

/**
 * 王手をしない寄せの実戦の形: 自分の玉は囲いの中で安全（相手の攻めの駒・持ち駒の金銀を置かない）。
 * 寄せの速さだけで正解が決まるようにする（やねうら王で、正解の手がはっきりよい局面を見つけやすい）
 */
const quietSample = (opts: RealOpts = {}) =>
  realSample({
    attackers: [1, 3],
    goteAttackers: [0, 0],
    goteHands: [{}, { fu: 1 }],
    ...opts,
  })

/**
 * 戦いに関係しない筋の歩（実戦らしく駒の数をふやす）。相手は３段目、こちらは７段目。
 * 相手の玉・自分の玉の筋から2筋以上はなれた筋だけ（二歩にしない）
 */
function farPawns(rng: Rng, placements: Placement[], king: Position): void {
  const own = placements.find((x) => x.type === 'ou' && x.owner === S)?.pos
  for (let col = 0; col < 9; col++) {
    if (Math.abs(col - king.col) < 2 || (own && Math.abs(col - own.col) < 2)) continue
    for (const [owner, row] of [
      [G, 2],
      [S, 6],
    ] as const) {
      const hasFu = placements.some(
        (x) => x.type === 'fu' && x.owner === owner && x.pos.col === col,
      )
      const taken = placements.some((x) => x.pos.row === row && x.pos.col === col)
      if (!hasFu && !taken && rng.next() < 0.6)
        placements.push({ type: 'fu', owner, pos: { row, col } })
    }
  }
}

/** 応用: 詰めろ（どの手でもよい。両方の玉がある） */
export const apTsumero = quietOf({
  id: 'ch6-ap-tsumero',
  description:
    '【応用】王手の連続では詰まない。王手をしないで詰めろをかける。両方の玉がある。やねうら王で正解がほかのどの手より150点以上よい',
  level: 'applied',
  want: 'tsumero',
  sample: quietSample(),
  instruction: () =>
    '相手の玉は、王手を続けても詰まないにゃ。次に詰ませる形を作る、いちばんよい手を指すにゃ！',
  hint: '王手で追うと、玉は広いほうへ逃げるにゃ。玉の逃げ道を先にふさぐ手を考えるにゃ。',
})

/** 応用: 必至（両方の玉がある） */
export const apHisshi = quietOf({
  id: 'ch6-ap-hisshi',
  description:
    '【応用】王手の連続では詰まない。詰めろはいくつかあるが、必至は1つだけ。両方の玉がある。やねうら王で確かめる',
  level: 'applied',
  want: 'hisshi',
  sample: quietSample(),
  instruction: () =>
    '相手の玉は、王手を続けても詰まないにゃ。相手がどう受けても次に詰む手を指すにゃ！',
  hint: '詰めろをかける手を全部ならべて、それぞれ相手がどう受けられるかを読むにゃ。',
})
