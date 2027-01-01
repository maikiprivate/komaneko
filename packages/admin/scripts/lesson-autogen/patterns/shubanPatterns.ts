/**
 * コース「終盤の勝ち方」（入門 第6章）の指す問題の型
 *
 * 寄せの考え方（指針だけで正解が決まる局面）:
 *   - hayasa        … 駒得より速さ: 相手の大駒が取れるが、詰ませる手がある → 詰ませる
 *   - hayasaJigyoku … 相手より速ければ攻める: 自分の玉に詰めろがかかっていても、1手で詰ませられる → 詰ませる
 *   - shita         … 玉は下から攻める: 玉の前（頭）からの王手は逃げられる。横・うしろ（上の段）からの王手で詰む
 *   - tsumero       … 王手で追わずに、逃げ道をふさぐ: 王手では詰まない（3手でも詰まない）。王手をしないで詰めろをかける
 *   - hisshi        … 必至: 詰めろのうち、相手がどう受けても次に詰む手を選ぶ
 *   - uke           … 自玉の安全度: 自分の玉に詰めろがかかっていて、相手の玉は3手では詰まない → 受ける（詰めろを消す）
 * 1手詰め③（実戦の形）:
 *   - mateCastle    … 美濃囲い・舟囲いの形の玉を、弱点（端・玉の頭・囲いのすき）から1手で詰ませる
 * 3手詰め:
 *   - mate3         … 王手 → 相手の応手（アプリが自動で指す）→ 詰ます。捨て駒（取らせる）・逃げた玉を詰ます形を選べる
 *
 * 正解は yose.ts の読み（合法手を全部指して、詰み・詰めろ・必至を確かめる）で決める。手で書かない。
 * 型の意図は meta に書き、テスト（appCheck.ts の BY_META と checkMate3）が生成とは別にアプリ側のルールで確かめる。
 * 相手の持ち駒は、自分の玉に詰めろをかける型（hayasaJigyoku・uke）だけに持たせる。
 */

import { isCheck } from '../../../src/lib/shogi/rules'
import type { BoardState, CapturedPieces, PieceType, Position } from '../../../src/lib/shogi/types'
import {
  type ChoiceRead,
  choiceVerdict,
  kifuLine,
  readChoice,
} from '../../content-audit/yaneuraou/choice'
import { type Placement, inBoard, legalMoves, samePos, squareName } from '../board'
import type { LegalMove, Pattern, PatternContext, Sampled, Step } from '../generator'
import { moveGain } from '../material'
import type { Rng } from '../rng'
import { soundnessEnabled } from '../soundness'
import { reach } from './pieceMoves'
import { PIECE_LABEL, add, isDrop, rulePattern, sq } from './rule'
import { overSet } from './winningPatterns'
import {
  defends,
  escapeCount,
  givesCheck,
  hasMate1,
  hasMateWithin3,
  isHisshi,
  isTsumero,
  mate3Lines,
  mateMoves,
  matesBy,
  play,
  senteThreatened,
  withTurn,
} from './yose'

const S = 'sente' as const
const G = 'gote' as const
const label = (t: PieceType) => PIECE_LABEL[t]

// =============================================================================
// meta（テストがアプリ側のルールで確かめ直す）
// =============================================================================

/** 指すと相手の玉が詰む手が正解（mateTemplates.ts の MateMeta と同じ） */
export interface YoseMateMeta {
  kind: 'mate'
  /** 型の意図: hayasa（大駒が取れる）・jigyoku（自玉も詰めろ）・shita（横・うしろから）・castle（囲い） */
  idea: 'hayasa' | 'jigyoku' | 'shita' | 'castle'
  /** 相手の玉のマス */
  king: Position
}
/** 王手でなく、指したあと相手の玉が詰めろになる手が正解 */
export interface TsumeroMeta {
  kind: 'tsumero'
}
/** 王手でなく、指したあと相手がどう指しても次に1手で詰む手が正解 */
export interface HisshiMeta {
  kind: 'hisshi'
}
/** 王手でなく、指したあと相手に1手詰めがなくなる手が正解（自玉の詰めろを消す） */
export interface UkeMeta {
  kind: 'uke'
}
/** 3手詰め（王手 → どの応手にも → 1手で詰む） */
export interface Mate3Meta {
  kind: 'mate3'
  shape: Mate3Shape
}

// =============================================================================
// 局面を作る部品
// =============================================================================

const occupied = (placements: Placement[], p: Position) => placements.some((x) => samePos(x.pos, p))

/** 空いた盤のマスに駒を置く（盤の外・重なりなら置かない）。置けたら true */
function put(placements: Placement[], type: PieceType, owner: 'sente' | 'gote', p: Position) {
  if (!inBoard(p) || occupied(placements, p)) return false
  placements.push({ type, owner, pos: p })
  return true
}

/** 条件に合う空いたマスを1つ選ぶ（なければ null） */
function pickSquare(
  rng: Rng,
  placements: Placement[],
  ok: (p: Position) => boolean,
): Position | null {
  const all: Position[] = []
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) {
      const p = sq(row, col)
      if (!occupied(placements, p) && ok(p)) all.push(p)
    }
  return all.length > 0 ? rng.pick(all) : null
}

/** 玉のまわりに、ランダムに駒を足す（相対位置の範囲で） */
function scatter(
  rng: Rng,
  placements: Placement[],
  king: Position,
  owner: 'sente' | 'gote',
  types: PieceType[],
  count: [number, number],
  rows: [number, number],
  cols: [number, number],
) {
  const n = rng.int(count[0], count[1])
  for (let i = 0; i < n; i++) {
    const type = rng.pick(types)
    for (let tries = 0; tries < 10; tries++) {
      if (
        put(
          placements,
          type,
          owner,
          add(king, rng.int(rows[0], rows[1]), rng.int(cols[0], cols[1])),
        )
      )
        break
    }
  }
}

/** 持ち駒を n 枚（種類はランダム） */
function randomHand(rng: Rng, types: PieceType[], count: [number, number]): CapturedPieces {
  const hand: CapturedPieces = {}
  const n = rng.int(count[0], count[1])
  for (let i = 0; i < n; i++) {
    const t = rng.pick(types)
    hand[t] = (hand[t] ?? 0) + 1
  }
  return hand
}

/** 相手の玉を守る駒 */
const DEFENDERS: PieceType[] = ['fu', 'kin', 'gin', 'kyo', 'kei']
/** こちらの攻め駒（盤の上） */
const ATTACKERS: PieceType[] = ['to', 'fu', 'kin', 'gin', 'kei', 'kyo', 'hi', 'kaku', 'ryu', 'uma']
/** こちらの持ち駒 */
const HAND: PieceType[] = ['kin', 'gin', 'kin', 'gin', 'kei', 'kyo', 'fu', 'hi', 'kaku']

interface YoseSample {
  placements: Placement[]
  hand: CapturedPieces
  goteHand: CapturedPieces
  king: Position
  /** 自分の玉（置いたとき） */
  senteKing?: Position
}

/**
 * 寄せの局面: 相手の玉（1〜2段目）と守りの駒、こちらの攻め駒と持ち駒
 * senteKing: none = 自分の玉を置かない / far = 相手の駒が届かない所に置く /
 *            threat = 自陣に置いて、相手に頭金などの1手詰めの形（持ち駒の金・銀と、頭をささえる駒）を作る
 */
function sampleYose(
  rng: Rng,
  opts: {
    kingRows?: [number, number]
    defenders?: [number, number]
    attackers?: [number, number]
    hand?: [number, number]
    senteKing?: 'none' | 'far' | 'threat'
  } = {},
): YoseSample {
  const kr = opts.kingRows ?? [0, 1]
  const king = sq(rng.int(kr[0], kr[1]), rng.int(0, 8))
  const placements: Placement[] = [{ type: 'ou', owner: G, pos: king }]
  scatter(rng, placements, king, G, DEFENDERS, opts.defenders ?? [1, 3], [-1, 1], [-1, 1])
  scatter(rng, placements, king, S, ATTACKERS, opts.attackers ?? [1, 3], [1, 4], [-3, 3])
  const hand = randomHand(rng, HAND, opts.hand ?? [0, 2])
  const goteHand: CapturedPieces = {}
  const mode = opts.senteKing ?? 'none'
  let senteKing: Position | undefined
  if (mode === 'far') {
    // 相手の駒が届かない、下の段の端のほう
    const p = pickSquare(rng, placements, (q) => q.row === 8 && Math.abs(q.col - king.col) >= 4)
    if (p) {
      put(placements, 'ou', S, p)
      senteKing = p
    }
  } else if (mode === 'threat') {
    // 自陣の一番下の段。頭（すぐ前のマス）に金を打たれると詰む形（頭金の詰めろ）を作る
    const p = pickSquare(rng, placements, (q) => q.row === 8 && Math.abs(q.col - king.col) >= 3)
    if (p) {
      put(placements, 'ou', S, p)
      senteKing = p
      // 頭をささえる相手の駒
      const support = rng.pick<[PieceType, number, number]>([
        ['fu', -2, 0],
        ['to', -2, 0],
        ['kei', -3, -1],
        ['kei', -3, 1],
        ['gin', -2, -1],
        ['gin', -2, 1],
        ['ryu', -3, 0],
        ['kaku', -3, 2],
        ['kaku', -3, -2],
      ])
      put(placements, support[0], G, add(p, support[1], support[2]))
      // 自分の守りの駒（頭には利かない、少し離れた所）
      scatter(rng, placements, p, S, ['kin', 'gin'], [0, 2], [-2, 0], [-2, 2])
      goteHand[rng.pick<PieceType>(['kin', 'kin', 'gin'])] = 1
      if (rng.next() < 0.3) goteHand.fu = 1
    }
  }
  return { placements, hand, goteHand, king, senteKing }
}

/** target に利く駒を1枚置く（owner の向きで）。置いたマス（置けなければ null） */
function placeCovering(
  rng: Rng,
  placements: Placement[],
  target: Position,
  owner: 'sente' | 'gote',
  type: PieceType,
): Position | null {
  const at = pickSquare(
    rng,
    placements,
    (q) =>
      (owner === G || q.row >= (type === 'kei' ? 2 : 1)) &&
      reach(type, q, owner).some((x) => samePos(x, target)),
  )
  if (at) placements.push({ type, owner, pos: at })
  return at
}

const toSampled = <P extends Record<string, unknown>>(
  y: YoseSample,
  params: P = {} as P,
): Sampled & { params: { king: Position } & P } => ({
  placements: y.placements,
  subject: y.king,
  hand: y.hand,
  goteHand: y.goteHand,
  params: { king: y.king, ...params },
})

// =============================================================================
// 判定の部品
// =============================================================================

/** 手の「考え方」（成る/成らないのちがいはまとめる） */
function idea(m: LegalMove): string {
  return m.move.type === 'drop'
    ? `drop-${m.move.piece}-${m.move.to.row},${m.move.to.col}`
    : `move-${m.move.from.row},${m.move.from.col}-${m.move.to.row},${m.move.to.col}`
}
const ideas = (ms: LegalMove[]) => new Set(ms.map(idea)).size

/** 動かす（打つ）駒の種類 */
export function pieceOf(state: BoardState, m: LegalMove): PieceType {
  if (m.move.type === 'drop') return m.move.piece
  const p = state.board[m.move.from.row][m.move.from.col]
  if (!p) throw new Error('駒がない')
  return p.type
}

const how = (state: BoardState, m: LegalMove) =>
  isDrop(m) ? `持ち駒の${label(pieceOf(state, m))}を打つ` : `${label(pieceOf(state, m))}を動かす`

/** 正解の手の言い方。正解が何通りかあって言い方がちがうときは、fallback（どの正解を指しても合う言い方） */
const howAll = (state: BoardState, correct: LegalMove[], fallback: string) => {
  const ways = new Set(correct.map((m) => how(state, m)))
  return ways.size === 1 ? [...ways][0] : fallback
}

/** 自分の玉が王手されていない（先手の番として自然な局面） */
const senteSafeNow = (ctx: PatternContext) => !isCheck(ctx.state.board, S)

/**
 * 手ごとの判定を、同じ局面のあいだだけ覚えておく（rulePattern は正解の手を何回も数え直すため。
 * 必至の判定は、相手のすべての応手を読むので重い）
 */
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

const checksOf = (ctx: PatternContext) => ctx.legal.filter((m) => givesCheck(ctx.state, m))

const hasHand = (ctx: PatternContext) =>
  Object.values(ctx.state.capturedPieces.sente).some((n) => (n ?? 0) > 0)

/** 相手の大駒（取れる駒） */
const MAJOR: PieceType[] = ['hi', 'kaku']

// =============================================================================
// 駒得より速さ
// =============================================================================

/** 駒得より速さ。取れる相手の大駒は type（飛車・角）。おさらいで別の型として出せるように、駒ごとに型を分ける */
const hayasaOf = (type: 'hi' | 'kaku') =>
  rulePattern<{ king: Position; major: Position }>({
    id: `yose-hayasa-${type}`,
    description: `相手の${label(type)}がタダで取れる。でも詰ませる手がある。終盤は駒得より速さ（詰ませる手が正解）`,
    promotion: 'allow',
    maxCorrect: 2,
    sample: (rng) => {
      const y = sampleYose(rng, { senteKing: rng.next() < 0.5 ? 'none' : 'far' })
      // 取れる相手の大駒（玉から離れた所）と、それを取れるこちらの駒
      const major =
        pickSquare(
          rng,
          y.placements,
          (q) => q.row >= 3 && q.row <= 6 && Math.abs(q.col - y.king.col) >= 2,
        ) ?? sq(-1, -1)
      if (inBoard(major)) {
        y.placements.push({ type, owner: G, pos: major })
        placeCovering(rng, y.placements, major, S, rng.pick<PieceType>(['gin', 'kin', 'fu', 'kei']))
      }
      return toSampled(y, { major })
    },
    correct: (m, ctx) => matesBy(ctx.state, m),
    check: (ctx, p, correct) => {
      if (!senteSafeNow(ctx)) return '自分の玉が王手されている'
      if (ideas(correct) !== 1) return '詰ませ方が1つでない'
      const majorType = ctx.state.board[p.major.row]?.[p.major.col]?.type
      if (!majorType || !MAJOR.includes(majorType)) return '取れる大駒がない'
      const grab = ctx.legal.filter(
        (m) => samePos(m.move.to, p.major) && !matesBy(ctx.state, m) && moveGain(ctx.state, m) >= 5,
      )
      if (grab.length === 0) return '大駒をタダで取る手がない'
      if (checksOf(ctx).length <= correct.length) return '王手になる手が正解の手しかない'
      if (overSet(ctx.state)) return '駒1組より多い駒がある'
      return null
    },
    meta: (_ctx, p): YoseMateMeta => ({ kind: 'mate', idea: 'hayasa', king: p.king }),
    instruction: (ctx, p) => {
      const t = ctx.state.board[p.major.row][p.major.col]?.type ?? 'hi'
      return `相手の${label(t)}がタダで取れるにゃ。でも、終盤は駒得より速さが大事にゃ。いちばん速く勝てる手を指すにゃ！`
    },
    explanation: (ctx, p, correct) => {
      const t = ctx.state.board[p.major.row][p.major.col]?.type ?? 'hi'
      return `${how(ctx.state, correct[0])}と詰みにゃ！${label(t)}を取っても、玉を詰ませれば勝ちにゃ。詰みがあるときは、駒を取るより先に詰ませるにゃ。`
    },
  })

export const hayasaHi = hayasaOf('hi')
export const hayasaKaku = hayasaOf('kaku')

export const hayasaJigyoku = rulePattern<{ king: Position }>({
  id: 'yose-hayasa-jigyoku',
  description:
    '自分の玉に詰めろ（相手の番なら1手で詰まされる）がかかっている。でも相手の玉を1手で詰ませられる（相手より速いので受けずに詰ませる）',
  promotion: 'allow',
  maxCorrect: 2,
  sample: (rng) => toSampled(sampleYose(rng, { senteKing: 'threat' })),
  correct: (m, ctx) => matesBy(ctx.state, m),
  check: (ctx, _p, correct) => {
    if (!senteSafeNow(ctx)) return '自分の玉が王手されている'
    if (ideas(correct) !== 1) return '詰ませ方が1つでない'
    if (!senteThreatened(ctx.state)) return '自分の玉に詰めろがかかっていない'
    if (
      !ctx.legal.some(
        (m) => !matesBy(ctx.state, m) && !givesCheck(ctx.state, m) && defends(ctx.state, m),
      )
    )
      return '受ける手がない'
    if (overSet(ctx.state)) return '駒1組より多い駒がある'
    return null
  },
  meta: (_ctx, p): YoseMateMeta => ({ kind: 'mate', idea: 'jigyoku', king: p.king }),
  instruction: () => UKE_OR_ATTACK,
  hint: () => ({
    text: '相手が次に指すと詰む手をさがして、自分の王手で先に詰むかもくらべるにゃ。',
  }),
  explanation: (ctx, _p, correct) =>
    `${how(ctx.state, correct[0])}と詰みにゃ！自分の玉が詰む前に、相手の玉を詰ませたにゃ。どちらが速いかを数えて、速いほうが勝つにゃ。`,
})

// =============================================================================
// 玉は下から攻める
// =============================================================================

export const shita = rulePattern<{ king: Position }>({
  id: 'yose-shita',
  description:
    '玉の前（頭のほう）から王手をしても、玉に逃げられる。玉の横か、うしろ（上の段）から王手をすると詰む（挟み撃ち）',
  promotion: 'allow',
  maxCorrect: 2,
  sample: (rng) => toSampled(sampleYose(rng, { kingRows: [0, 1], hand: [1, 2] })),
  correct: (m, ctx, p) => matesBy(ctx.state, m) && m.move.to.row <= p.king.row,
  check: (ctx, p, correct) => {
    if (ideas(correct) !== 1) return '詰ませ方が1つでない'
    if (mateMoves(ctx.state).length !== correct.length) return '前からの王手でも詰む'
    // わな: 玉の前からの王手（詰まない）
    const front = checksOf(ctx).filter((m) => m.move.to.row > p.king.row)
    if (front.length === 0) return '前からの王手がない'
    if (overSet(ctx.state)) return '駒1組より多い駒がある'
    return null
  },
  meta: (_ctx, p): YoseMateMeta => ({ kind: 'mate', idea: 'shita', king: p.king }),
  instruction: () =>
    '玉の前から王手をすると、逃げられてしまうにゃ。玉の横か、うしろから攻めて詰ませるにゃ！',
  explanation: (ctx, p, correct) => {
    const side = correct[0].move.to.row === p.king.row ? '横' : 'うしろ'
    return `${how(ctx.state, correct[0])}と詰みにゃ！玉の${side}から攻めると、前にいる駒と挟み撃ちになって、玉は逃げられないにゃ。`
  },
})

// =============================================================================
// 王手で追わずに、逃げ道をふさぐ（詰めろ）
// =============================================================================

/** 王手でない、詰めろになる手 */
const tsumeroOf = memo((m, ctx) => !givesCheck(ctx.state, m) && isTsumero(ctx.state, m))
const tsumeroMove = (ctx: PatternContext, m: LegalMove) => tsumeroOf(m, ctx)
const hisshiMove = memo((m, ctx) => !givesCheck(ctx.state, m) && isHisshi(ctx.state, m))
/** 局面ごとに1回だけ数える判定 */
function perCtx(f: (ctx: PatternContext) => boolean) {
  const cache = new WeakMap<PatternContext, boolean>()
  return (ctx: PatternContext): boolean => {
    const hit = cache.get(ctx)
    if (hit !== undefined) return hit
    const v = f(ctx)
    cache.set(ctx, v)
    return v
  }
}
const threatened = perCtx((ctx) => !isCheck(ctx.state.board, S) && senteThreatened(ctx.state))
/** 自玉に詰めろがかかっている局面で、王手をせずに詰めろを消す手（詰めろがかかっていなければ、どの手も正解にしない） */
/**
 * 王手をしても、自玉の詰めろは消えない: 相手には、王手をかわしたあとも自分の玉が詰めろのままになる応手がある
 */
function checkKeepsThreat(ctx: PatternContext, m: LegalMove): boolean {
  const s1 = play(ctx.state, m)
  return legalMoves(s1, G).some((r) => senteThreatened(play(s1, r, G)))
}

/**
 * 受けの問題にできる局面か（軽い判定から順に）: 自玉に詰めろがかかっていて、相手の玉は王手の連続では詰まず、
 * どの王手も受けにならない（王手をかわされると、自玉は詰めろのまま）
 */
const ukeGate = perCtx(
  (ctx) =>
    threatened(ctx) &&
    !hasMateWithin3(ctx.state) &&
    checksOf(ctx).every((m) => checkKeepsThreat(ctx, m)),
)
const ukeMove = memo((m, ctx) => ukeGate(ctx) && !givesCheck(ctx.state, m) && defends(ctx.state, m))

export const tsumero = rulePattern<{ king: Position }>({
  id: 'yose-tsumero',
  description:
    '王手は何通りもあるが、どれも詰まない（王手の連続で3手でも詰まない）。王手をしないで、玉の逃げ道をふさいで詰めろをかける',
  promotion: 'allow',
  maxCorrect: 3,
  sample: (rng) => toSampled(sampleYose(rng, { hand: [1, 2] })),
  correct: (m, ctx) => tsumeroMove(ctx, m),
  check: (ctx, _p, correct) => {
    if (checksOf(ctx).length === 0) return '王手になる手がない'
    if (hasMateWithin3(ctx.state)) return '王手の連続で詰む'
    const before = escapeCount(withTurn(ctx.state, G))
    if (!correct.every((m) => escapeCount(play(ctx.state, m)) < before))
      return '逃げ道をふさがない詰めろがある'
    if (overSet(ctx.state)) return '駒1組より多い駒がある'
    return null
  },
  // 自分の玉がない局面なので、駒の損得ではなく、玉を置いた CPU の読みで確かめる（王手の連続で詰まないことも）
  soundness: ['mated', 'coop', 'mate', 'engineKing'],
  meta: (): TsumeroMeta => ({ kind: 'tsumero' }),
  instruction: () =>
    '王手をしても、玉に逃げられてしまうにゃ。王手をしないで、玉の逃げ道をふさいで、詰めろをかけるにゃ！',
  explanation: (ctx, _p, correct) =>
    `${howAll(ctx.state, correct, 'その手を指す')}と、玉の逃げ道がふさがって詰めろになったにゃ。相手が受けなければ、次に詰ませられるにゃ。王手で追いかけるより、逃げ道をふさぐほうが強いにゃ。`,
})

/**
 * 「必至をかける」レッスンに入れる詰めろの問題: 正解の詰めろがどれも必至にもなっている局面だけを使う
 * （詰めろの問題でも、レッスンの名前どおり、受けのない形にする。問題の確かめのときだけ確かめる）
 */
export const tsumeroHisshi: Pattern = {
  ...tsumero,
  soundCheck: (ctx, params, moveTree) => {
    const base = tsumero.soundCheck?.(ctx, params, moveTree) ?? null
    if (base) return base
    const correct = ctx.legal.filter((m) => moveTree.some((seq) => seq[0] === m.sfen))
    return correct.every((m) => isHisshi(ctx.state, m)) ? null : '正解の詰めろが必至になっていない'
  },
  explanation: (ctx, params, moveTree) =>
    `${tsumero.explanation(ctx, params, moveTree)}しかもこの形は、相手がどう受けても次に詰む「必至」にゃ。`,
}

// =============================================================================
// 必至
// =============================================================================

export const hisshi = rulePattern<{ king: Position }>({
  id: 'yose-hisshi',
  description:
    '王手の連続では詰まない。詰めろになる手はいくつかあるが、相手がどう受けても次に詰む（必至）のは1つだけ',
  promotion: 'allow',
  maxCorrect: 2,
  sample: (rng) => toSampled(sampleYose(rng, { hand: [1, 2] })),
  correct: (m, ctx) => hisshiMove(m, ctx),
  check: (ctx, _p, correct) => {
    if (ideas(correct) !== 1) return '必至の手が1つでない'
    if (hasMateWithin3(ctx.state)) return '王手の連続で詰む'
    // わな: 詰めろだが、受けがある手
    const traps = ctx.legal.filter(
      (m) => tsumeroMove(ctx, m) && !correct.some((c) => c.sfen === m.sfen),
    )
    if (traps.length === 0) return '受けのある詰めろがない'
    if (overSet(ctx.state)) return '駒1組より多い駒がある'
    return null
  },
  meta: (): HisshiMeta => ({ kind: 'hisshi' }),
  instruction: () =>
    '詰めろになる手はいくつかあるにゃ。その中で、相手がどう受けても次に詰む「必至」をかけるにゃ！',
  explanation: (ctx, _p, correct) =>
    `${how(ctx.state, correct[0])}と必至にゃ！相手がどこへ逃げても、どの駒で守っても、次に詰ませられるにゃ。ただの詰めろは、受けられると詰まないにゃ。`,
})

// =============================================================================
// 自玉の安全度: 遅ければ受ける
// =============================================================================

/** 受けるか、先に詰ませるか（uke と hayasaJigyoku で同じ指示文。どちらの問題かを指示文で言わない） */
const UKE_OR_ATTACK =
  '自分の玉に詰めろがかかっているにゃ。受けるか、先に詰ませるか。いちばんよい手を指すにゃ！'

/**
 * 受けの問題で、やねうら王で確かめる基準: 正解で負けていない（0点以上）・ほかのどの手より300点以上よい。
 * 厳しい点検（strict.ts）の150点より広く取る（読む局面の数がちがうと、点数が100点ほどずれることがある）
 */
const UKE_MIN_SCORE = 0
const UKE_MARGIN = 300
/** 正解に残す受けは、いちばんよい受けから100点以内（いつもの点検の「150点以内は問題なし」より狭く） */
const UKE_KEEP = 100

/**
 * 受けの正解（王手でなく、自玉の詰めろを消す手）を、やねうら王の点数でしぼる（局面ごとに1回）。
 * 問題の確かめが有効なとき（入門の生成）だけ読む。受けても負け・受けの中で差が大きい・受けない手でも同じくらい、
 * の局面は正解なし（その局面は使わない）
 */
const ukeAnswers = (() => {
  const cache = new WeakMap<PatternContext, { keep: Set<string>; read: ChoiceRead | null }>()
  return (ctx: PatternContext) => {
    const hit = cache.get(ctx)
    if (hit) return hit
    const base = ctx.legal.filter((m) => ukeMove(m, ctx))
    let out = { keep: new Set(base.map((m) => m.sfen)), read: null as ChoiceRead | null }
    const cheap =
      base.length > 0 &&
      base.length <= 6 &&
      ctx.legal.some((m) => tsumeroMove(ctx, m) && !defends(ctx.state, m)) &&
      !overSet(ctx.state)
    if (soundnessEnabled() && cheap) {
      const read = readChoice(
        ctx.sfen,
        base.map((m) => m.sfen),
      )
      const v = read
        ? choiceVerdict(read, { margin: UKE_MARGIN, minScore: UKE_MIN_SCORE, keepWithin: UKE_KEEP })
        : null
      out = v?.ok
        ? { keep: new Set(v.answers.map((a) => a.move)), read }
        : { keep: new Set(), read }
    }
    cache.set(ctx, out)
    return out
  }
})()

/** 相手が次に詰ませる手（先手が手を指さなかったら）。なければ null */
function threatMove(state: BoardState): LegalMove | null {
  return mateMoves(withTurn(state, G), G)[0] ?? null
}

/** 自分の手 m のあと、相手が詰ませる手（なければ null） */
function threatAfter(state: BoardState, m: LegalMove): LegalMove | null {
  return mateMoves(play(state, m), G)[0] ?? null
}

/** 正解の受けで、相手の詰ませる手がなぜ消えたか（盤から決める） */
function ukeReason(ctx: PatternContext, m: LegalMove, threat: LegalMove): string {
  const moving = m.move.type === 'move' ? ctx.state.board[m.move.from.row][m.move.from.col] : null
  const taken = ctx.state.board[m.move.to.row][m.move.to.col]
  const t = threat.move.to
  if (moving?.type === 'ou')
    return `玉が${squareName(m.move.to)}へ逃げるので、${squareName(t)}に駒を打たれても詰まないにゃ`
  if (taken?.owner === G && reach(taken.type, m.move.to, G).some((x) => samePos(x, t)))
    return `${squareName(t)}をささえていた${label(taken.type)}を取ったので、${squareName(t)}に打たれても玉で取れるにゃ`
  const after = play(ctx.state, m)
  const covered = legalMoves(withTurn(after, S), S).some(
    (x) => samePos(x.move.to, t) && x.move.type === 'move',
  )
  if (covered) return `${squareName(t)}に自分の駒が利くので、${squareName(t)}に打たれても取れるにゃ`
  return `${squareName(t)}に打たれても詰まない形になったにゃ`
}

export const uke = rulePattern<{ king: Position }>({
  id: 'yose-uke',
  description:
    '自分の玉に詰めろがかかっている。相手の玉には詰めろはかけられるが、王手の連続では詰まない（相手のほうが速い）。王手をせずに、自玉の詰めろを消す。やねうら王で、正しく受ければ負けでなく、ほかのどの手より150点以上よい局面だけを使う（choice.json）',
  promotion: 'allow',
  maxCorrect: 6,
  maxAttempts: 200_000,
  sample: (rng) =>
    toSampled(sampleYose(rng, { senteKing: 'threat', hand: [0, 0], attackers: [2, 3] })),
  correct: (m, ctx) => ukeMove(m, ctx) && ukeAnswers(ctx).keep.has(m.sfen),
  check: (ctx) => {
    // 自玉の詰めろ・相手の玉が詰まないこと・王手が受けにならないことは ukeGate で確かめた（そうでなければ正解の手がない）
    if (!ukeGate(ctx)) return '受けの問題にならない'
    // わな: 相手の玉に詰めろをかけるが、受けになっていない手
    const traps = ctx.legal.filter((m) => tsumeroMove(ctx, m) && !defends(ctx.state, m))
    if (traps.length === 0) return '受けない詰めろがない'
    if (overSet(ctx.state)) return '駒1組より多い駒がある'
    if (!threatMove(ctx.state)) return '相手の詰ませる手がない'
    if (soundnessEnabled() && !ukeAnswers(ctx).read) return 'やねうら王で読めない'
    return null
  },
  soundness: ['mated', 'coop', 'mate', 'engine'],
  meta: (): UkeMeta => ({ kind: 'uke' }),
  instruction: () => UKE_OR_ATTACK,
  hint: () => ({
    text: '相手が次に指すと詰む手をさがして、自分の王手で先に詰むかもくらべるにゃ。',
  }),
  explanation: (ctx, _p, correct) => {
    const threat = threatMove(ctx.state)
    const goteTurn = ctx.sfen.replace(' b ', ' w ')
    const threatText = threat ? kifuLine(goteTurn, [threat.sfen])[0] : ''
    const head = `相手は次に${threatText}で詰ませる形にゃ（詰めろ）。相手の玉は王手を続けても詰まないから、先に受けるにゃ。`
    // 正解が2つ以上なら、どの正解を指した人にも合うように全部の受けを書く（アプリは解説を1つしか持てない）
    const labels = correct.map((c) => kifuLine(ctx.sfen, [c.sfen])[0])
    const reasons = correct.map((c) => (threat ? ukeReason(ctx, c, threat) : '詰めろが消えるにゃ'))
    const kingOnly =
      threat &&
      correct.every(
        (c) =>
          c.move.type === 'move' &&
          ctx.state.board[c.move.from.row][c.move.from.col]?.type === 'ou',
      )
    const answer =
      correct.length === 1
        ? `${labels[0]}と受けると、${reasons[0]}。`
        : kingOnly
          ? `${labels.join('か')}と受けるにゃ。玉が${correct.map((c) => squareName(c.move.to)).join('か')}へ逃げるので、${squareName(threat.move.to)}に駒を打たれても詰まないにゃ。`
          : `${labels.join('か')}と受けるにゃ。${correct.map((_, i) => `${labels[i]}なら、${reasons[i]}。`).join('')}`
    // やねうら王の読み筋から、相手の次の手（正解ごと）
    const read = ukeAnswers(ctx).read
    const nexts = correct.map((c) => {
      const pv = read?.answers.find((a) => a.move === c.sfen)?.pv ?? []
      return pv.length >= 2 ? kifuLine(ctx.sfen, pv.slice(0, 2))[1] : ''
    })
    const after =
      correct.length === 1
        ? nexts[0]
          ? `相手が${nexts[0]}と指してきても、自分の玉は詰まないにゃ。`
          : ''
        : nexts.every((x) => x && x === nexts[0])
          ? `どちらのあとに相手が${nexts[0]}と指してきても、自分の玉は詰まないにゃ。`
          : nexts.every(Boolean)
            ? `${correct.map((_, i) => `${labels[i]}には${nexts[i]}`).join('、')}と指してきても、自分の玉は詰まないにゃ。`
            : ''
    const trap = ctx.legal.find((m) => tsumeroMove(ctx, m) && !defends(ctx.state, m))
    const trapThreat = trap ? threatAfter(ctx.state, trap) : null
    const trapText =
      trap && trapThreat
        ? (() => {
            const [t1, t2] = kifuLine(ctx.sfen, [trap.sfen, trapThreat.sfen])
            return `${t1}と詰めろをかけ返しても、${t2}で先に詰まされてしまうにゃ。`
          })()
        : ''
    return `${head}${answer}${after}${trapText}`
  },
})

// =============================================================================
// 1手詰め③（実戦の形）: 美濃囲い・舟囲いの弱点
// =============================================================================

/** 相手（後手）の囲いの駒（筋, 段）。先手の囲いを上下・左右に入れかえた形 */
const GOTE_CASTLE: Record<'mino' | 'fune', [PieceType, number, number][]> = {
  // 先手の美濃（玉２八・銀３八・金４九・金５八）→ 後手は 玉８二・銀７二・金６一・金５二。歩は９三・８三・７三・６四
  mino: [
    ['ou', 8, 2],
    ['gin', 7, 2],
    ['kin', 6, 1],
    ['kin', 5, 2],
    ['fu', 9, 3],
    ['fu', 8, 3],
    ['fu', 7, 3],
    ['fu', 6, 4],
    ['kyo', 9, 1],
    ['kei', 8, 1],
  ],
  // 先手の舟囲い（玉７八・金６九・金５八）→ 後手は 玉３二・金４一・金５二。銀は３一、歩は１三・２三・３三・４三
  fune: [
    ['ou', 3, 2],
    ['kin', 4, 1],
    ['kin', 5, 2],
    ['gin', 3, 1],
    ['fu', 1, 3],
    ['fu', 2, 3],
    ['fu', 3, 3],
    ['fu', 4, 3],
    ['kyo', 1, 1],
    ['kei', 2, 1],
  ],
}

const at = (file: number, rank: number): Position => sq(rank - 1, 9 - file)

export function mateCastle(castle: 'mino' | 'fune'): Pattern {
  const name = castle === 'mino' ? '美濃囲い' : '舟囲い'
  return rulePattern<{ king: Position }>({
    id: `mate-castle-${castle}`,
    description: `相手の${name}を、弱点（端・玉の頭・囲いのすき）から1手で詰ませる。囲いの駒はいくつか取られたり、ずれたりしている（実戦の形）`,
    promotion: 'allow',
    maxCorrect: 2,
    sample: (rng) => {
      const shape = GOTE_CASTLE[castle]
      const king = at(shape[0][1], shape[0][2])
      const placements: Placement[] = []
      for (const [i, [type, f, r]] of shape.entries()) {
        // 玉のほかは、ときどき取られている（実戦で攻められた形）
        if (i > 0 && rng.next() < 0.3) continue
        put(placements, type, G, at(f, r))
      }
      // こちらの攻め駒（玉のまわりの2〜4段下）と持ち駒
      scatter(rng, placements, king, S, ATTACKERS, [2, 4], [1, 4], [-3, 3])
      // 自分の玉は遠く（下の段）
      const own = pickSquare(rng, placements, (q) => q.row === 8 && Math.abs(q.col - king.col) >= 4)
      if (own) put(placements, 'ou', S, own)
      return {
        placements,
        subject: king,
        hand: randomHand(rng, HAND, [1, 2]),
        params: { king },
      }
    },
    correct: (m, ctx) => matesBy(ctx.state, m),
    check: (ctx, _p, correct) => {
      if (!senteSafeNow(ctx)) return '自分の玉が王手されている'
      if (ideas(correct) !== 1) return '詰ませ方が1つでない'
      if (checksOf(ctx).length <= correct.length + 1) return '王手になる手が少ない'
      if (overSet(ctx.state)) return '駒1組より多い駒がある'
      return null
    },
    meta: (_ctx, p): YoseMateMeta => ({ kind: 'mate', idea: 'castle', king: p.king }),
    instruction: (ctx) =>
      hasHand(ctx)
        ? `実戦の形にゃ。相手の玉は${name}にいるにゃ。1手で詰ませるにゃ！持ち駒も使えるにゃ。`
        : `実戦の形にゃ。相手の玉は${name}にいるにゃ。1手で詰ませるにゃ！`,
    explanation: (ctx, _p, correct) => {
      const weak =
        castle === 'mino'
          ? '美濃囲いは、端と玉の頭が弱点にゃ。'
          : '舟囲いは早く組めるけど、上（玉の頭）が薄いにゃ。'
      return `${how(ctx.state, correct[0])}と詰みにゃ！${weak}囲いの駒がいない所や、守りの駒が届かない所をねらうにゃ。`
    },
  })
}

// =============================================================================
// 3手詰め
// =============================================================================

/**
 * 3手詰めの形
 *   any  … 王手の連続で3手で詰む（形は問わない）
 *   sute … 1手目は捨て駒（相手はその駒を取る）。取らせてから詰ます
 *   nige … 1手目の王手で、玉が逃げる（取る手ではない）。逃げた先で詰ます
 */
export type Mate3Shape = 'any' | 'sute' | 'nige'

const SECOND: Record<'capture' | 'escape', string> = {
  capture: '駒を取られたにゃ。でも、これで詰ませられるにゃ！もう一度王手して詰ませるにゃ。',
  escape: '玉が逃げたにゃ。逃げた先で、詰ませるにゃ！',
}

interface Mate3Solved {
  paths: Step[][]
  lines: ReturnType<typeof mate3Lines>
}

function solveMate3(ctx: PatternContext): Mate3Solved {
  const lines = mate3Lines(ctx.state)
  const paths: Step[][] = []
  for (const line of lines) {
    const s1 = play(ctx.state, line.first)
    const captured = s1.board[line.pick.reply.move.to.row][line.pick.reply.move.to.col] !== null
    const text = SECOND[captured ? 'capture' : 'escape']
    for (const m3 of line.pick.mates.sort((a, b) => a.sfen.localeCompare(b.sfen))) {
      paths.push([line.first.sfen, line.pick.reply.sfen, { move: m3.sfen, instruction: text }])
    }
  }
  return { paths, lines }
}

/** アプリが指す応手が、1手目の駒を取る手か */
function captureFirst(line: ReturnType<typeof mate3Lines>[number]): boolean {
  return samePos(line.pick.reply.move.to, line.first.move.to)
}

/** アプリが指す応手が、玉が逃げる手（取らない）か */
function kingEscapes(ctx: PatternContext, line: ReturnType<typeof mate3Lines>[number]): boolean {
  const s1 = play(ctx.state, line.first)
  const r = line.pick.reply.move
  if (r.type !== 'move') return false
  const piece = s1.board[r.from.row][r.from.col]
  return piece?.type === 'ou' && s1.board[r.to.row][r.to.col] === null
}

export function mate3(
  shape: Mate3Shape,
  opts: {
    defenders?: [number, number]
    attackers?: [number, number]
    hand?: [number, number]
  } = {},
): Pattern {
  return {
    id: `mate3-${shape}`,
    description:
      shape === 'sute'
        ? '3手詰め。1手目に駒を捨てて（取らせて）、2手目で詰ます'
        : shape === 'nige'
          ? '3手詰め。1手目の王手で玉が逃げる。逃げた先で詰ます'
          : '3手詰め。王手 → 相手の応手 → 詰み',
    sample: (rng) =>
      toSampled(
        sampleYose(rng, {
          kingRows: [0, 1],
          // 捨て駒の形は、守りの駒を多めにして持ち駒を2枚にすると見つかりやすい
          defenders: opts.defenders ?? (shape === 'sute' ? [2, 3] : [1, 2]),
          attackers: opts.attackers ?? [1, 2],
          hand: opts.hand ?? (shape === 'sute' ? [2, 2] : [1, 2]),
        }),
      ),
    reject: (ctx) => {
      if (overSet(ctx.state)) return '駒1組より多い駒がある'
      if (hasMate1(ctx.state)) return '1手で詰む'
      const { paths, lines } = solveMate3(ctx)
      if (lines.length === 0) return '3手で詰まない'
      if (ideas(lines.map((l) => l.first)) !== 1) return '1手目が1つに決まらない'
      if (paths.length > 4) return '詰ませ方が多すぎる'
      for (const line of lines) {
        if (line.pick.mates.length > 2) return '3手目の詰ませ方が多すぎる'
        if (shape === 'sute' && !captureFirst(line)) return '1手目の駒を取らない'
        if (shape === 'nige' && !kingEscapes(ctx, line)) return '玉が逃げる形でない'
        if (shape === 'any' && captureFirst(line) === false && !kingEscapes(ctx, line)) {
          // 合駒などの形は入門では出さない
          return '取るか逃げるかの形でない'
        }
      }
      // 王手になる手がほかにもある（王手をかけるだけでは正解にならない）
      const checks = ctx.legal.filter((m) => givesCheck(ctx.state, m))
      if (checks.length <= lines.length) return '王手が正解の手しかない'
      return null
    },
    solve: (ctx) => solveMate3(ctx).paths,
    instruction: (ctx) =>
      hasHand(ctx)
        ? '3手詰めにゃ。王手をして、相手が応じたあと、もう一度王手して詰ませるにゃ！持ち駒も使えるにゃ。'
        : '3手詰めにゃ。王手をして、相手が応じたあと、もう一度王手して詰ませるにゃ！',
    explanation: (ctx) => {
      const { lines } = solveMate3(ctx)
      const line = lines[0]
      const first = `最初に${how(ctx.state, line.first)}王手がポイントにゃ。`
      if (captureFirst(line))
        return `${first}駒を捨てて取らせると、玉の逃げ道がなくなるにゃ。取らせてから詰ませるのが3手詰めのコツにゃ。`
      return `${first}玉を逃げ道の少ない所へ追いこんでから、詰ませたにゃ。王手を全部考えて、相手の応手も読むにゃ。`
    },
    meta: (): Mate3Meta => ({ kind: 'mate3', shape }),
    marks: (ctx) => {
      const { lines } = solveMate3(ctx)
      return {
        from: lines.flatMap((l) => (l.first.move.type === 'move' ? [l.first.move.from] : [])),
        to: lines.map((l) => l.first.move.to),
        targets: [],
      }
    },
  }
}
