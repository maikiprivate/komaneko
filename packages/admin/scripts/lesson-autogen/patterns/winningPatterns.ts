/**
 * 応用コース「勝ち方の基本」で新しく使う型
 *
 * 1手の型（rule.ts / mateTemplates.ts の matePattern）:
 *   - outeEscapeOne … 王手。玉が逃げられるマスは1つだけ
 *   - mateShiriKin  … 尻金（玉のおしり側＝盤の上の段に金を打つ）
 *   - mateKinDrop   … 金を打って詰ませる（頭金・腹金・尻金・肩の金のどれか。形は盤で決まる）
 *   - mateRyu / mateUma … 盤の上の龍・馬を動かして詰ませる
 *   - mateNaru      … 飛車・角を相手の陣地に入れて「成る」と詰む（成らないと詰まない）
 * 2手の型（seq.ts。自分 → 相手の応手 → 自分）:
 *   - skewer        … 串刺し（田楽刺し）。香を打って、たてに並んだ2枚をねらう。前の駒がどいたら後ろを取る
 *   - tatakiFu      … 叩きの歩。相手の駒の頭に歩を打つ。取ればこちらの利きに入り、逃げても逃げ場がない
 *   - keiNarazuFork … 桂を「成らず」で跳ねて、2つ前の左右を両取り（成ると金の動きになって届かない）
 *   - ginNarazuFork … 銀を「成らず」で進めて、斜め後ろの2枚を両取り（成ると斜め後ろに利かない）
 *
 * どの型も、盤面はランダムに置き、正解は合法手を読んで決める（手で書かない）。
 * 型の意図は meta（mate / seq）か型ID（winning.test.ts の INTENDED）に書き、
 * テストが生成とは別にアプリ側のルールで確かめる。
 */

import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { isCheck, isCheckmate } from '../../../src/lib/shogi/rules'
import type { BoardState, PieceType, Position } from '../../../src/lib/shogi/types'
import { type Placement, buildState, inBoard, legalMoves, samePos, squareName } from '../board'
import type { LegalMove, Pattern, PatternContext } from '../generator'
import type { Rng } from '../rng'
import { PIECE_VALUES } from '../tactics'
import { matePattern } from './mateTemplates'
import { cell, reach } from './pieceMoves'
import {
  DIRS,
  PIECE_LABEL,
  add,
  isCapture,
  isDrop,
  isPromotion,
  movesFrom,
  ray,
  rulePattern,
  sq,
} from './rule'
import { type ReplyInfo, type Solved, moverType, seqPattern } from './seq'

const S = 'sente' as const
const G = 'gote' as const
const label = (t: PieceType) => PIECE_LABEL[t]

const pieceOf = (ctx: PatternContext, m: LegalMove): PieceType | undefined =>
  m.move.type === 'drop' ? m.move.piece : ctx.state.board[m.move.from.row][m.move.from.col]?.type
const at = (m: LegalMove, pos: Position) => samePos(m.move.to, pos)

/** 2枚の駒の呼び方（同じ駒なら「2枚の角」） */
const pairText = (a: PieceType, b: PieceType) =>
  a === b ? `2枚の${label(a)}` : `${label(a)}と${label(b)}`

/** 盤の外のマス（サンプルを捨てさせる） */
const OUTSIDE = sq(-1, -1)

/** 空いているマスを、条件つきで1つ選ぶ（なければ盤の外） */
function freeSquare(
  rng: Rng,
  placements: Placement[],
  rows: [number, number],
  cols: [number, number],
  ok: (p: Position) => boolean = () => true,
): Position {
  const all: Position[] = []
  for (let row = Math.max(0, rows[0]); row <= Math.min(8, rows[1]); row++) {
    for (let col = Math.max(0, cols[0]); col <= Math.min(8, cols[1]); col++) {
      const p = sq(row, col)
      if (!placements.some((x) => samePos(x.pos, p)) && ok(p)) all.push(p)
    }
  }
  return all.length > 0 ? rng.pick(all) : OUTSIDE
}

/** まわりに駒を足す（玉からの相対位置の範囲。空いたマスが見つからなければ置かない） */
function scatter(
  rng: Rng,
  placements: Placement[],
  center: Position,
  owner: 'sente' | 'gote',
  types: PieceType[],
  count: [number, number],
  rows: [number, number],
  cols: [number, number],
): void {
  const n = rng.int(count[0], count[1])
  for (let i = 0; i < n; i++) {
    const p = freeSquare(
      rng,
      placements,
      [center.row + rows[0], center.row + rows[1]],
      [center.col + cols[0], center.col + cols[1]],
    )
    if (inBoard(p)) placements.push({ type: rng.pick(types), owner, pos: p })
  }
}

// =============================================================================
// 駒の数
// =============================================================================

/** 将棋の駒1組の数（成った駒は元の駒として数える） */
const SET_COUNT: Partial<Record<PieceType, number>> = {
  fu: 18,
  kyo: 4,
  kei: 4,
  gin: 4,
  kin: 4,
  kaku: 2,
  hi: 2,
  ou: 2,
}
const BASE_OF: Partial<Record<PieceType, PieceType>> = {
  to: 'fu',
  narikyo: 'kyo',
  narikei: 'kei',
  narigin: 'gin',
  uma: 'kaku',
  ryu: 'hi',
}

/** 盤の上と両方の持ち駒で、駒1組より多い駒があれば、その駒 */
export function overSet(state: BoardState): PieceType | null {
  const count = new Map<PieceType, number>()
  const addCount = (t: PieceType, n: number) => {
    const base = BASE_OF[t] ?? t
    count.set(base, (count.get(base) ?? 0) + n)
  }
  for (const row of state.board) for (const p of row) if (p) addCount(p.type, 1)
  for (const side of ['sente', 'gote'] as const) {
    for (const [t, n] of Object.entries(state.capturedPieces[side]))
      addCount(t as PieceType, n ?? 0)
  }
  for (const [t, n] of count) if (n > (SET_COUNT[t] ?? 0)) return t
  return null
}

/** 駒1組より多い駒が出る局面を使わない型にする（飛車が3枚ある、など） */
export function withinSet(pattern: Pattern): Pattern {
  return {
    ...pattern,
    reject: (ctx, params) => {
      const over = overSet(ctx.state)
      return over ? `${label(over)}が駒1組より多い` : pattern.reject(ctx, params)
    },
  }
}

// =============================================================================
// 王手のかわし方
// =============================================================================

export const outeEscapeOne = rulePattern<{ checker: PieceType }>({
  id: 'oute-escape-one',
  description:
    '玉が遠くの飛車・角・香に王手されている。ほかの相手の駒の利きもあって、玉が逃げられるマスは1つだけ（取る手・合い駒はない）',
  // 合法手は玉の1手だけ。間違いは「アプリで押せるが王手のままになるマス」（3つ以上あることを check で確かめる）
  allCorrect: true,
  maxCorrect: 1,
  sample: (rng) => {
    // 玉は下の端の近く（逃げられるマスが少ない所）
    const king = cell(rng, [7, 8], [1, 7])
    const checker = rng.pick(['hi', 'kaku', 'kyo'] as const)
    const dirs =
      checker === 'hi'
        ? [DIRS.front, DIRS.left, DIRS.right]
        : checker === 'kaku'
          ? [DIRS.frontLeft, DIRS.frontRight]
          : [DIRS.front]
    const line = ray(king, rng.pick(dirs))
    const placements: Placement[] = [
      { type: 'ou', owner: S, pos: king },
      { type: checker, owner: G, pos: line[rng.int(2, Math.max(2, line.length - 1))] ?? OUTSIDE },
    ]
    // 逃げられるマスを1つだけ残し、ほかは相手の駒（玉から2マス以上離れた所）の利きでふさぐ
    const escapes = legalMoves(buildState(placements.filter((x) => inBoard(x.pos))), S)
      .filter((m) => movesFrom(m, king))
      .map((m) => m.move.to)
    const keep = escapes.length > 0 ? rng.pick(escapes) : OUTSIDE
    for (const q of escapes) {
      if (samePos(q, keep)) continue
      const candidates: Placement[] = []
      for (const type of ['kin', 'gin', 'kei', 'kaku', 'hi', 'kyo'] as PieceType[]) {
        for (let row = 0; row < 9; row++) {
          for (let col = 0; col < 9; col++) {
            const pos = sq(row, col)
            const far = Math.max(Math.abs(row - king.row), Math.abs(col - king.col)) >= 2
            if (!far || placements.some((x) => samePos(x.pos, pos))) continue
            const r = reach(type, pos, G)
            if (r.some((x) => samePos(x, q)) && !r.some((x) => samePos(x, keep))) {
              candidates.push({ type, owner: G, pos })
            }
          }
        }
      }
      if (candidates.length > 0) placements.push(rng.pick(candidates))
    }
    return { placements, subject: king, params: { checker } }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  check: (ctx, _p, correct) => {
    if (!isCheck(ctx.state.board, S)) return '王手されていない'
    if (correct.some((m) => isCapture(m, ctx))) return '相手の駒を取って逃げる手が正解になる'
    // 玉のまわりで押せるマスのうち、間違いのマスが3つ以上
    const squares = reach('ou', ctx.subject).filter(
      (p) => ctx.state.board[p.row][p.col]?.owner !== S,
    )
    if (squares.length - correct.length < 3) return '間違えるマスが少ない'
    // 玉のすぐ隣で王手していない（取る手で防げる形にしない）
    if (squares.some((p) => ctx.state.board[p.row][p.col]?.owner === G))
      return '玉のすぐ隣に相手の駒がある'
    return null
  },
  instruction: () =>
    '王手されているにゃ！玉が逃げられる安全なマスは、1つだけにゃ。相手の駒の利きをよく見て逃げるにゃ。',
  explanation: (_ctx, p) =>
    `${label(p.checker)}の利きの先へ逃げても王手のままだし、ほかの相手の駒が利いているマスに行くと取られてしまうにゃ。逃げる前に、相手の駒がどこに利いているか1つずつ確かめるにゃ！`,
})

// =============================================================================
// 1手詰め（金）
// =============================================================================

/** 相手の玉のまわりに足す、守りの駒（玉の逃げ道をふさぐ） */
const DEFENDERS = {
  types: ['fu', 'kyo', 'kei', 'gin', 'kin'] as PieceType[],
  rows: [0, 1] as [number, number],
  cols: [-1, 1] as [number, number],
  count: [2, 4] as [number, number],
}

const isKinDrop = (ctx: PatternContext, m: LegalMove) => pieceOf(ctx, m) === 'kin' && isDrop(m)

/** 金を打った所が、玉から見てどこか（頭金・腹金・尻金・肩） */
function kinShape(m: LegalMove, king: Position): string {
  const dr = m.move.to.row - king.row
  const dc = m.move.to.col - king.col
  if (dr === 1 && dc === 0) return '玉のすぐ前に金を打つ「頭金」'
  if (dr === 0) return '玉の横に金を打つ「腹金」'
  if (dr === -1 && dc === 0) return '玉のおしり側（上の段）に金を打つ「尻金」'
  return '玉のななめ前（肩）に金を打つ形'
}

function kingOf(ctx: PatternContext): Position {
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = ctx.state.board[row][col]
      if (p?.type === 'ou' && p.owner === G) return sq(row, col)
    }
  }
  return OUTSIDE
}

export const mateShiriKin = matePattern({
  id: 'mate-shiri-kin',
  description:
    '2段目の玉。玉のおしり側（1段目）に、ささえのある金を打てば詰み（尻金）。金は真後ろにも利く',
  kingRows: [1, 1],
  core: (rng, k) => {
    const m = rng.pick([-1, 1])
    // 金を打つマス（玉の真上）をささえる駒: 桂（2つ下の横から）か、斜めの角
    const support: Placement =
      rng.next() < 0.5
        ? { type: 'kei', owner: S, pos: add(k, 1, m) }
        : (() => {
            const d = rng.int(2, 4)
            return { type: 'kaku' as const, owner: S, pos: add(k, d - 1, m * d) }
          })()
    // 玉の前（3段目）は相手の駒でふさがっている
    return {
      placements: [
        { type: rng.pick(['fu', 'gin', 'kin'] as const), owner: G, pos: add(k, 1, 0) },
        support,
      ],
      hand: { kin: 1 },
    }
  },
  own: { types: ['fu', 'gin', 'kin'], rows: [2, 3], cols: [-2, 2], count: [0, 2] },
  defenders: { ...DEFENDERS, rows: [0, 1], count: [1, 3] },
  intended: (m, ctx, k) => isKinDrop(ctx, m) && at(m, add(k, -1, 0)),
  explanation: () =>
    '玉のおしり側（上の段）に金を打つ「尻金」で詰みにゃ！金は真後ろにも動けるから、玉に利いているにゃ。金はささえられているから玉は取れないし、横の逃げ道も金が押さえているにゃ。',
})

export const mateKinDrop = matePattern({
  id: 'mate-kin-drop',
  description:
    '持ち駒の金を打って詰ませる。頭金・腹金・尻金・肩のどこに打つかは、盤の形で決まる（詰ませ方は1つ）',
  kingRows: [0, 1],
  core: () => ({ placements: [], hand: { kin: 1 } }),
  own: {
    types: ['fu', 'gin', 'kin', 'kei', 'hi', 'kaku'],
    rows: [1, 3],
    cols: [-2, 2],
    count: [1, 3],
  },
  defenders: DEFENDERS,
  intended: (m, ctx) => isKinDrop(ctx, m),
  explanation: (ctx, correct) =>
    `${kinShape(correct[0], kingOf(ctx))}で詰みにゃ！金を打てる所はたくさんあるけど、玉の逃げ道が全部なくなって、金も取られない所は1つだけにゃ。`,
})

// =============================================================================
// 1手詰め（龍・馬）
// =============================================================================

function boardMate(type: 'ryu' | 'uma'): Pattern {
  const name = label(type)
  return matePattern({
    id: `mate-${type}`,
    description: `盤の上の${name}を動かして詰ませる（${type === 'ryu' ? '飛車の動き＋斜め1マス' : '角の動き＋たて横1マス'}）`,
    kingRows: [0, 1],
    core: (rng, k) => ({
      placements: [{ type, owner: S, pos: add(k, rng.int(2, 4), rng.int(-3, 3)) }],
    }),
    own: { types: ['fu', 'gin', 'kin', 'kei'], rows: [1, 3], cols: [-2, 2], count: [1, 2] },
    defenders: DEFENDERS,
    maxIdeas: 2,
    intended: (m, ctx) => pieceOf(ctx, m) === type && !isDrop(m),
    explanation: () =>
      type === 'ryu'
        ? '龍を動かして詰みにゃ！龍は飛車の動きに、斜め1マスが加わった、とても強い駒にゃ。遠くからも近くからも玉をしばれるにゃ。'
        : '馬を動かして詰みにゃ！馬は角の動きに、たて横1マスが加わった駒にゃ。斜めの長い利きで、玉の逃げ道をふさげるにゃ。',
  })
}

export const mateRyu = boardMate('ryu')
export const mateUma = boardMate('uma')

// =============================================================================
// 成って詰ます
// =============================================================================

/** meta: 指した後に相手の玉が詰んでいる手が正解（mateTemplates.ts の MateMeta と同じ） */
interface MateMeta {
  kind: 'mate'
}

const mates = (ctx: PatternContext, m: LegalMove) => {
  const next = applyMove(ctx.state, m.move)
  return isCheck(next.board, G) && isCheckmate(next, G)
}

export const mateNaru = rulePattern<{ piece: 'hi' | 'kaku' }>({
  id: 'mate-naru',
  description:
    '盤の上の飛車か角を相手の陣地に入れて「成る」と詰む。成らないと詰まない（龍は斜め1マス、馬はたて横1マスの利きが増える）',
  promotion: 'allow',
  maxCorrect: 2,
  sample: (rng) => {
    const king = cell(rng, [0, 0], [1, 7])
    const piece = rng.pick(['hi', 'kaku'] as const)
    const placements: Placement[] = [{ type: 'ou', owner: G, pos: king }]
    placements.push({
      type: piece,
      owner: S,
      pos: freeSquare(rng, placements, [3, 5], [king.col - 3, king.col + 3]),
    })
    scatter(rng, placements, king, S, ['fu', 'gin', 'kin', 'kei'], [1, 2], [1, 3], [-2, 2])
    scatter(rng, placements, king, G, DEFENDERS.types, [2, 4], [0, 1], [-1, 1])
    return { placements, subject: king, params: { piece } }
  },
  correct: (m, ctx) => mates(ctx, m),
  check: (ctx, p, correct) => {
    if (!correct.every((m) => isPromotion(m) && pieceOf(ctx, m) === p.piece)) {
      return '成らない手や、ほかの駒で詰む'
    }
    const checks = ctx.legal.filter((m) => isCheck(applyMove(ctx.state, m.move).board, G))
    if (checks.length <= correct.length) return '王手になる手が正解の手しかない'
    return null
  },
  meta: (): MateMeta => ({ kind: 'mate' }),
  instruction: (_ctx, p) =>
    `1手で相手の玉を詰ませるにゃ！${label(p.piece)}を相手の陣地に入れるとき、成るか成らないか、よく考えるにゃ。`,
  explanation: (ctx, p, correct) => {
    const head =
      p.piece === 'hi'
        ? '飛車が成ると「龍」になって、斜め1マスにも利くようになるにゃ。'
        : '角が成ると「馬」になって、たて横1マスにも利くようになるにゃ。'
    // 成らずのときに何が起きるかを、盤のとおりに言う（王手にならない／玉がどこへ逃げる）
    const m = correct[0]
    const plain =
      m && m.move.type === 'move'
        ? ctx.legal.find(
            (x) =>
              x.move.type === 'move' &&
              m.move.type === 'move' &&
              !isPromotion(x) &&
              samePos(x.move.from, m.move.from) &&
              samePos(x.move.to, m.move.to),
          )
        : undefined
    let tail = '成らずのままだと、詰まないにゃ。'
    if (plain) {
      const after = applyMove(ctx.state, plain.move)
      if (!isCheck(after.board, G)) {
        tail = '成らずのままだと、玉に届かなくて王手にもならないにゃ。'
      } else {
        const runs = legalMoves(after, G).filter(
          (r) => r.move.type === 'move' && samePos(r.move.from, ctx.subject),
        )
        const to = [...new Set(runs.map((r) => squareName(r.move.to)))]
        if (to.length > 0)
          tail = `成らずのままだと、玉が${to.join('・')}へ逃げられて、詰まないにゃ。`
      }
    }
    return `${head}${tail}成るかどうかで勝ち負けが決まることもあるにゃ！`
  },
})

// =============================================================================
// 2手の型の部品
// =============================================================================

/** 相手の応手が「ねらった2枚のどちらかを、こちらの駒を取らずに動かす手」で、2手目はもう1枚を取る手だけか */
function twoTargetShape(ctx: PatternContext, solved: Solved, targets: Position[]): string | null {
  for (const [i, r] of solved.replies.entries()) {
    if (r.move.type !== 'move') return '相手の応手が、ねらった駒を動かす手でない'
    const from = r.move.from
    if (!targets.some((p) => samePos(p, from))) return '相手の応手が、ねらった駒を動かす手でない'
    const before = applyMove(ctx.state, solved.firsts[i].move)
    if (before.board[r.move.to.row][r.move.to.col]) return '相手の応手が、こちらの駒を取る手'
    const rest = targets.find((p) => !samePos(p, from))
    const first = solved.firsts[i].sfen
    const seconds = solved.paths
      .filter((path) => path[0] === first)
      .map((path) => (typeof path[2] === 'string' ? path[2] : path[2].move))
    const ok = legalMoves(solved.seconds[i], S)
      .filter((m) => seconds.includes(m.sfen))
      .every((m) => rest && samePos(m.move.to, rest))
    if (!ok) return '2手目に、残った駒以外を取る正解がある'
  }
  return null
}

/** 応手で動いた駒と、残った駒の名前（2手目の指示文） */
function restSentence(info: ReplyInfo, targets: Position[], restWord: string): string {
  const r = info.reply
  const moved = label(moverType(info.before, r) ?? 'fu')
  const rest = targets.find((p) => !(r.move.type === 'move' && samePos(p, r.move.from)))
  const restType = rest ? info.after.board[rest.row][rest.col]?.type : undefined
  const verb = moved === '玉' ? '逃げた' : 'どいた'
  return restType
    ? `${moved}が${verb}にゃ。${restWord}${label(restType)}を取るにゃ！`
    : `${moved}が${verb}にゃ。${restWord}駒を取るにゃ！`
}

// =============================================================================
// 串刺し（田楽刺し）
// =============================================================================

/** 串刺しの前の駒（やさしい問題: すぐ前に打った香を取れない角。斜めにどく） */
const SKEWER_FRONTS: PieceType[] = ['kaku']
/** すぐ前に打った香を取れる、前の駒（「離して打つ」問題で使う） */
const SKEWER_TRAP_FRONTS: PieceType[] = ['hi', 'kin', 'gin']
/** 串刺しのうしろの駒 */
const SKEWER_BACKS: PieceType[] = ['hi', 'kaku', 'kin', 'gin']

/**
 * 串刺しで、打つマスのちがいを盤から言う（「離して打てば取られない」とは言わない。飛車は遠くからでも取れる）
 * - 間違いのマス: 前の駒にタダで取られる
 * - 正解のマス: 前の駒が届かない、または取られても取り返せる（ひも）
 */
function skewerSquareText(ctx: PatternContext, front: Position, firsts: LegalMove[]): string {
  const f = ctx.state.board[front.row][front.col]
  if (!f) return ''
  const fl = label(f.type)
  const wrong = ctx.legal.filter(
    (m) =>
      isDrop(m, 'kyo') &&
      m.move.to.col === front.col &&
      m.move.to.row > front.row &&
      !firsts.some((x) => x.sfen === m.sfen) &&
      (() => {
        for (let r = front.row + 1; r < m.move.to.row; r++)
          if (ctx.state.board[r][front.col]) return false
        return true
      })(),
  )
  const parts: string[] = []
  if (wrong.length > 0)
    parts.push(
      `${wrong.map((m) => squareName(m.move.to)).join('・')}に打つと、${fl}にタダで取られてしまうにゃ。`,
    )
  for (const m of firsts) {
    const after = applyMove(ctx.state, m.move)
    const takers = legalMoves({ ...after, turn: G }, G).filter((r) => samePos(r.move.to, m.move.to))
    if (takers.length === 0) {
      parts.push(`${squareName(m.move.to)}なら、${fl}の利きがないから取られないにゃ。`)
      continue
    }
    const t = takers[0]
    const after2 = applyMove({ ...after, turn: G }, t.move)
    const back = legalMoves({ ...after2, turn: S }, S).find((r) => samePos(r.move.to, m.move.to))
    const bt =
      back && back.move.type === 'move'
        ? after2.board[back.move.from.row][back.move.from.col]?.type
        : undefined
    parts.push(
      bt
        ? `${squareName(m.move.to)}なら、${fl}に取られても${label(bt)}で取り返せる（ひもが付いている）から、相手は取れないにゃ。`
        : `${squareName(m.move.to)}に打つにゃ。`,
    )
  }
  return parts.join('')
}

/**
 * 串刺し（田楽刺し）: 持ち駒の香を打って、たてに並んだ2枚をねらう。前の駒がどいたら後ろを取る。
 * trap: 前の駒のすぐ前に打つと取られる形（香を打てる線の上に、間違いのマスがある）
 */
export function skewer(trap: boolean): Pattern {
  return seqPattern<{ front: Position; back: Position; tf: PieceType; tb: PieceType }>({
    id: `skewer-kyo${trap ? '-trap' : ''}`,
    description: `持ち駒の香を打って、たてに並んだ相手の駒2枚を串刺しにする。前の駒がどいたら、うしろの駒を取る${trap ? '。前の駒のすぐ前に打つと取られるので、離して打つ' : ''}`,
    promotion: 'allow',
    maxFirst: 3,
    maxPaths: 12,
    sample: (rng) => {
      const back = cell(rng, [0, 2], [0, 8])
      const front = add(back, rng.int(1, 2), 0)
      const tf = rng.pick(trap ? SKEWER_TRAP_FRONTS : SKEWER_FRONTS)
      const tb = rng.pick(SKEWER_BACKS)
      const placements: Placement[] = [
        { type: tb, owner: G, pos: back },
        { type: tf, owner: G, pos: front },
      ]
      // 打てるマスを少なくするため、たての線の先に味方の歩を置く（そこより遠くからは打てない）
      placements.push({ type: 'fu', owner: S, pos: add(front, rng.int(3, 4), 0) })
      placements.push({
        type: 'ou',
        owner: G,
        pos: freeSquare(rng, placements, [0, 1], [0, 8], (p) => Math.abs(p.col - front.col) >= 3),
      })
      // 相手の歩を少し（難しい問題は多めに）
      scatter(rng, placements, front, G, ['fu'], trap ? [1, 3] : [0, 2], [-2, 1], [-3, 3])
      return { placements, subject: front, hand: { kyo: 1 }, params: { front, back, tf, tb } }
    },
    goal: (_ctx, p) => ({
      kind: 'capture-value',
      min: Math.min(PIECE_VALUES[p.tf], PIECE_VALUES[p.tb]),
    }),
    first: () => ({ drop: 'kyo' }),
    check: (ctx, p, solved) => {
      // 正解はどれも、前の駒と同じ筋の、前の駒より下に打つ手（間に駒がない）
      const onLine = (m: LegalMove) => {
        const { row, col } = m.move.to
        if (col !== p.front.col || row <= p.front.row) return false
        for (let r = p.front.row + 1; r < row; r++) if (ctx.state.board[r][col]) return false
        return true
      }
      if (!solved.firsts.every(onLine)) return '串刺しでない手が正解になる'
      const shape = twoTargetShape(ctx, solved, [p.front, p.back])
      if (shape) return shape
      // 前の駒がどいて、うしろの駒を取る形（うしろの駒が逃げる応手は使わない）
      if (!solved.replies.every((r) => r.move.type === 'move' && samePos(r.move.from, p.front))) {
        return '前の駒がどく形でない'
      }
      const lineDrops = ctx.legal.filter((m) => isDrop(m, 'kyo') && onLine(m))
      const wrongOnLine = lineDrops.some((m) => !solved.firsts.some((f) => f.sfen === m.sfen))
      if (trap && !wrongOnLine) return '線の上に、間違いのマスがない'
      if (!trap && wrongOnLine) return '線の上に、間違いのマスがある（やさしい問題にしない）'
      return null
    },
    instruction: (_ctx, p) =>
      `持ち駒の香を打って、たてに並んだ${pairText(p.tf, p.tb)}を串刺しにするにゃ！${trap ? '取られても損をしない所（取られない所）に打つにゃ。' : ''}`,
    second: (_ctx, p, info) => restSentence(info, [p.front, p.back], 'うしろの'),
    explanation: (ctx, p, solved) =>
      `香はまっすぐ前に遠くまで利くから、たてに並んだ2枚を一度にねらえるにゃ。前の${label(p.tf)}がどくと、うしろの${label(p.tb)}が取れるにゃ。これを「串刺し」（田楽刺し）というにゃ！${trap ? skewerSquareText(ctx, p.front, solved.firsts) : '香は離れた所から打っても利いているにゃ。'}`,
  })
}

// =============================================================================
// 叩きの歩
// =============================================================================

/** 叩きの歩でねらう駒と、その頭の歩を取ったら取り返す、こちらの駒 */
const TATAKI_HELPERS: PieceType[] = ['gin', 'kin', 'kei', 'hi', 'kaku']

export function tatakiFu(targets: PieceType[]): Pattern {
  return seqPattern<{ target: Position; tt: PieceType; helper: PieceType }>({
    id: `tataki-fu-${targets.join('-')}`,
    description: `相手の${targets.map(label).join('・')}の頭（すぐ下）に持ち駒の歩を打つ。取ればこちらの駒の利きに入って取り返され、逃げても逃げ場がない`,
    promotion: 'allow',
    maxFirst: 1,
    maxPaths: 4,
    sample: (rng) => {
      const target = cell(rng, [2, 4], [1, 7])
      const tt = rng.pick(targets)
      const drop = add(target, 1, 0)
      const placements: Placement[] = [{ type: tt, owner: G, pos: target }]
      // 歩を打つマスに利いていて、今はねらう駒に利いていない、こちらの駒
      const helper = rng.pick(TATAKI_HELPERS)
      const pos = freeSquare(
        rng,
        placements,
        [drop.row, drop.row + 3],
        [drop.col - 3, drop.col + 3],
        (q) => {
          if (samePos(q, drop)) return false
          const r = reach(helper, q)
          return r.some((x) => samePos(x, drop)) && !r.some((x) => samePos(x, target))
        },
      )
      placements.push({ type: helper, owner: S, pos })
      // 相手の逃げ道（すぐ隣のマス）を、たいてい相手の駒でふさぐ（ねらう駒より安い駒）
      const blockers = (['fu', 'kyo', 'kei', 'gin', 'kin'] as PieceType[]).filter(
        (b) => PIECE_VALUES[b] < PIECE_VALUES[tt],
      )
      for (const q of reach(tt, target, G)) {
        if (Math.max(Math.abs(q.row - target.row), Math.abs(q.col - target.col)) !== 1) continue
        if (samePos(q, drop) || placements.some((x) => samePos(x.pos, q))) continue
        if (rng.next() < 0.7) placements.push({ type: rng.pick(blockers), owner: G, pos: q })
      }
      placements.push({
        type: 'ou',
        owner: G,
        pos: freeSquare(rng, placements, [0, 1], [0, 8], (p) => Math.abs(p.col - target.col) >= 3),
      })
      return { placements, subject: drop, hand: { fu: 1 }, params: { target, tt, helper } }
    },
    goal: (_ctx, p) => ({ kind: 'capture-value', min: PIECE_VALUES[p.tt] }),
    first: () => ({ drop: 'fu' }),
    check: (ctx, p, solved) => {
      if (!solved.firsts.every((m) => samePos(m.move.to, ctx.subject))) return '頭に打つ手でない'
      // 相手は歩を取るか、ねらわれた駒を逃がす
      if (!solved.replies.every((r) => r.move.type === 'move' && samePos(r.move.from, p.target))) {
        return 'ねらった駒が動く応手でない'
      }
      return null
    },
    instruction: (_ctx, p) =>
      `持ち駒の歩を打って、相手の${label(p.tt)}をねらうにゃ！${label(p.tt)}が歩を取ったら、どうなるかな？`,
    second: (_ctx, p, info) => {
      const r = info.reply
      const took = info.before.board[r.move.to.row][r.move.to.col]?.owner === S
      return took
        ? `${label(p.tt)}が歩を取ったにゃ。その${label(p.tt)}を取るにゃ！`
        : `${label(p.tt)}が逃げたにゃ。追いかけて取るにゃ！`
    },
    explanation: (_ctx, p) =>
      `相手の駒の頭に歩を打つ手を「叩きの歩」というにゃ。${label(p.tt)}が歩を取ると、こちらの${label(p.helper)}の利きに入ってしまうにゃ。取らずに逃げても、逃げ場がないにゃ。歩1枚で${label(p.tt)}が取れれば大もうけにゃ！`,
  })
}

// =============================================================================
// 成らずの両取り
// =============================================================================

/** 成らずで両取り（桂は2つ前の左右、銀は斜め後ろの2枚） */
export function narazuFork(t: 'kei' | 'gin'): Pattern {
  return seqPattern<{ a: Position; b: Position; ta: PieceType; tb: PieceType }>({
    id: `narazu-fork-${t}`,
    description:
      t === 'kei'
        ? '5段目の桂。3段目へ「成らず」で跳ねると、2つ前の左右（1段目）を両取りできる。成ると金の動きになって届かない'
        : '4段目の銀。3段目へ「成らず」で進めると、斜め後ろの2枚を両取りできる。成ると斜め後ろに利かない',
    promotion: 'allow',
    maxFirst: 1,
    maxPaths: 4,
    sample: (rng) => {
      const pos = t === 'kei' ? cell(rng, [4, 4], [1, 7]) : cell(rng, [3, 3], [1, 7])
      const to = t === 'kei' ? add(pos, -2, rng.pick([-1, 1])) : add(pos, -1, 0)
      const [a, b] =
        t === 'kei' ? [add(to, -2, -1), add(to, -2, 1)] : [add(to, 1, -1), add(to, 1, 1)]
      // 銀の両取りでは、銀を取り返せない駒（金・飛車）をねらう
      const pool: PieceType[] = t === 'kei' ? ['kin', 'gin', 'hi', 'kaku'] : ['kin', 'hi']
      const ta = rng.pick(pool)
      const tb = rng.pick(pool)
      const placements: Placement[] = [
        { type: t, owner: S, pos },
        { type: ta, owner: G, pos: a },
        { type: tb, owner: G, pos: b },
      ]
      placements.push({
        type: 'ou',
        owner: G,
        pos: freeSquare(rng, placements, [0, 1], [0, 8], (p) => Math.abs(p.col - to.col) >= 3),
      })
      scatter(rng, placements, to, G, ['fu'], [0, 2], [-1, 0], [-3, 3])
      return { placements, subject: pos, params: { a, b, ta, tb } }
    },
    goal: (_ctx, p) => ({
      kind: 'capture-value',
      min: Math.min(PIECE_VALUES[p.ta], PIECE_VALUES[p.tb]),
    }),
    first: (ctx) => ({ from: ctx.subject }),
    check: (ctx, p, solved) => {
      if (!solved.firsts.every((m) => !isPromotion(m))) return '成らずだけが正解の形でない'
      // 成った手は正解でない（同じマスへ成る手は、両取りにならない）
      return twoTargetShape(ctx, solved, [p.a, p.b])
    },
    instruction: () =>
      t === 'kei'
        ? '桂を相手の陣地にはねて、相手の駒2つを一度にねらうにゃ！成るか成らないか、よく考えるにゃ。'
        : '銀を相手の陣地に進めて、相手の駒2つを一度にねらうにゃ！成るか成らないか、よく考えるにゃ。',
    second: (_ctx, p, info) => restSentence(info, [p.a, p.b], '残った'),
    explanation: (_ctx, p) =>
      t === 'kei'
        ? `桂は成ると金と同じ動きになって、2つ前へ跳べなくなるにゃ。「成らず」のままなら、2つ前の右と左の${pairText(p.ta, p.tb)}を両方ねらえるにゃ。成らない方が強いこともあるにゃ！`
        : `銀は成ると金と同じ動きになって、斜め後ろに利かなくなるにゃ。「成らず」のままなら、斜め後ろの${pairText(p.ta, p.tb)}を両方ねらえるにゃ。成らない方が強いこともあるにゃ！`,
  })
}
