/**
 * 盤の問題1問の点検（audit-board.ts と、レッスンの生成の「問題の確かめ」で使う）
 *
 * 判定（flags）の意味は audit-board.ts の先頭に書いた。
 */

import * as solverNs from '../../../app/lib/tsumeshogi/mateSolver'
import { unwrap } from '../lesson-autogen/appLogic'
import {
  MATE_BOUND,
  encodeUsi,
  moveKey,
  parseSfen,
  scoreAll,
  toJapanese,
  toPosition,
  toUsi,
} from './engine'
import {
  MAT_MATE_BOUND,
  NodeLimit,
  best,
  countPromotions,
  fromState,
  principalVariation,
  rootScores,
  senteMaterial,
} from './matSearch'
import { type Step, stepMove } from './sources'

const solver = unwrap(solverNs, 'MateSolver')

/** 根で読む手数（根の手を含む）。その先は取る手だけ */
let DEPTH = 5
/** 相手の手が、相手のいちばん良い手よりこれだけ（駒の価値で）悪ければ「手加減」 */
const COOP = 2
/** CPU 対局の探索の深さと、「正解より良い」とみなす差（歩 ≒ 90） */
const ENGINE_DEPTH = 5
const ENGINE_BETTER = 150

/** 指示文から、問題のねらいの種類を読む（観点2の判定を、ルールを教えるだけの問題では弱くするため） */
export function goalOf(instruction: string): 'mate' | 'gain' | 'defend' | 'other' {
  if (/詰ま|詰み|詰め|詰む/.test(instruction) && !/詰めろ|必至/.test(instruction)) return 'mate'
  if (/守|受け|逃げ|逃が|防|助|取られない/.test(instruction)) return 'defend'
  if (/取|得|両取り|ねら|狙|串刺し|王手飛車/.test(instruction)) return 'gain'
  return 'other'
}

type Mv = { usi: string; ja: string; gain: number }

export interface BoardResult {
  where: string
  chapter: string
  unit: string
  lesson: string
  step: number
  sfen: string
  instruction: string
  explanation: string
  goal: ReturnType<typeof goalOf>
  kings: string
  plies: number
  correct: Mv[]
  lines: { path: string; gain: number; coop: number[]; senteMatedIn: number | null; pv: string }[]
  wrongBetter: Mv[]
  wrongEqual: Mv[]
  /** 馬・龍に成る得を数えると、正解より良い手 */
  wrongBetterPromo: Mv[]
  /** CPU 対局の探索（玉が両方ある局面だけ）: 正解の手の点と、正解でないいちばん良い手（点は歩 ≒ 90） */
  engine: { correct: number; bestWrong: Mv | null } | null
  /** 自分の玉を置いて読んだ CPU の点（AuditOptions.addKing のときだけ） */
  engineKing?: { correct: number; bestWrong: Mv | null }
  correctMate: number | null
  /** はじめの局面で、先手に何手の詰みがあるか（7手まで。王手の連続） */
  rootMate: number | null
  /** 正解の手のどれかで詰む */
  someCorrectMates: boolean
  wrongMates: { usi: string; ja: string; mateIn: number }[]
  flags: string[]
  error?: string
}

/** 自分の玉を置くマス（行, 列。下の隅から） */
const KING_SPOTS: [number, number][] = [
  [8, 0],
  [8, 8],
  [8, 4],
  [7, 0],
  [7, 8],
]

const mateDist = (s: number) => (s >= MAT_MATE_BOUND ? 1000 - s : null)

/** 手番の側が depth 手以内に詰ませる手（手 → 手数）。読み切れなければ空 */
function mateMoves(state: ReturnType<typeof parseSfen>, maxDepth: number): Map<string, number> {
  const out = new Map<string, number>()
  try {
    const sv = new solver.MateSolver(state, { nodeLimit: 400_000 })
    for (let d = 1; d <= maxDepth; d += 2) {
      for (const m of sv.matingMoves(d)) {
        const k = moveKey(m)
        if (!out.has(k)) out.set(k, d)
      }
    }
  } catch {
    // 読み切れない
  }
  return out
}

function shortestMate(state: ReturnType<typeof parseSfen>, maxDepth: number): number | null {
  try {
    return new solver.MateSolver(state, { nodeLimit: 400_000 }).shortestMate(maxDepth)
  } catch {
    return null
  }
}

/** 点検する1問（盤の問題） */
export interface AuditProblem {
  sfen: string
  instruction: string
  explanation?: string
  moveTree: Step[][]
}

/** 場所の情報 */
export interface AuditWhere {
  where: string
  chapter: string
  unit: string
  lesson: string
  step: number
}

const NO_WHERE: AuditWhere = { where: '', chapter: '', unit: '', lesson: '', step: 0 }

export interface AuditOptions {
  /**
   * 自分の玉がない局面（終盤の寄せの問題）でも、盤の下の隅に自分の玉を置いて CPU の探索で読む（flag P2-engine-king）。
   * 駒の損得だけの読みでは、攻めのために駒を渡す手が「損」に見えるため
   */
  addKing?: boolean
}

/**
 * 1問を点検する。depth は根から全部の手を読む手数。持ち駒が多くて読み切れなければ深さ3で読み直し、flag depth3 を付ける
 */
export function auditProblem(
  p: AuditProblem,
  at: AuditWhere = NO_WHERE,
  depth = 5,
  opts: AuditOptions = {},
): BoardResult {
  DEPTH = depth
  try {
    return auditOne(p, at, opts)
  } catch (e) {
    if (!(e instanceof NodeLimit)) throw e
    DEPTH = 3
    const res = auditOne(p, at, opts)
    res.flags.push('depth3')
    return res
  }
}

function auditOne(p: AuditProblem, at: AuditWhere, opts: AuditOptions): BoardResult {
  const { where } = at
  const r: BoardResult = {
    where,
    chapter: at.chapter,
    unit: at.unit,
    lesson: at.lesson,
    step: at.step,
    sfen: p.sfen,
    instruction: p.instruction,
    explanation: p.explanation ?? '',
    goal: goalOf(p.instruction),
    kings: '',
    plies: Math.max(...p.moveTree.map((x) => x.length)),
    correct: [],
    lines: [],
    wrongBetter: [],
    wrongEqual: [],
    wrongBetterPromo: [],
    engine: null,
    correctMate: null,
    rootMate: null,
    someCorrectMates: false,
    wrongMates: [],
    flags: [],
  }
  const state = { ...parseSfen(p.sfen), turn: 'sente' as const }
  const pos = fromState(state)
  const senteKing = pos.kingSq[0] >= 0
  const goteKing = pos.kingSq[1] >= 0
  r.kings = `${senteKing ? '先玉' : '-'}${goteKing ? '後玉' : '-'}`
  const start = senteMaterial(pos)

  // 根のすべての手（駒の損得。成る・成らないは同じ手として、良いほうの点）
  const scores = rootScores(pos, DEPTH)
  const byKey = new Map<string, { move: number; score: number }>()
  for (const [move, score] of scores) {
    const k = moveKey(move)
    const cur = byKey.get(k)
    if (!cur || score > cur.score) byKey.set(k, { move, score })
  }
  const mv = (x: { move: number; score: number }): Mv => ({
    usi: toUsi(x.move),
    ja: toJapanese(pos, x.move),
    gain: mateDist(x.score) !== null ? 1000 : x.score - start,
  })
  const correctKeys = new Set(p.moveTree.map((path) => moveKey(encodeUsi(stepMove(path[0])))))
  for (const k of correctKeys) {
    const x = byKey.get(k)
    if (!x) {
      r.error = `正解の手 ${k} が合法手にない`
      r.flags.push('ERROR')
      continue
    }
    r.correct.push(mv(x))
  }
  const wrong = [...byKey.entries()].filter(([k]) => !correctKeys.has(k)).map(([, x]) => x)
  const cMax = Math.max(...r.correct.map((c) => c.gain))
  r.wrongBetter = wrong
    .map(mv)
    .filter((w) => w.gain > cMax && w.gain < 1000)
    .sort((a, b) => b.gain - a.gain)
  r.wrongEqual = wrong.map(mv).filter((w) => w.gain === cMax && w.gain < 1000)

  // 馬・龍に成る得も数えたとき
  countPromotions(true)
  {
    const sp = senteMaterial(pos)
    const promo = new Map<string, { move: number; score: number }>()
    for (const [move, score] of rootScores(pos, DEPTH)) {
      const k = moveKey(move)
      const cur = promo.get(k)
      if (!cur || score > cur.score) promo.set(k, { move, score })
    }
    const pc = Math.max(...[...correctKeys].map((k) => promo.get(k)?.score ?? -1e9))
    r.wrongBetterPromo = [...promo.entries()]
      .filter(([k, x]) => !correctKeys.has(k) && x.score > pc && x.score < MAT_MATE_BOUND)
      .map(([, x]) => ({ usi: toUsi(x.move), ja: toJapanese(pos, x.move), gain: x.score - sp }))
      .sort((a, b) => b.gain - a.gain)
  }
  countPromotions(false)

  // CPU 対局の探索（玉が両方ある局面）。駒の損得だけでは見えない差（形・玉の守り・駒の働き）を見る
  if (senteKing && goteKing) {
    const ep = toPosition(state)
    const es = scoreAll(ep, ENGINE_DEPTH, 1_500_000)
    const ek = new Map<string, number>()
    for (const x of es) {
      const k = moveKey(x.move)
      ek.set(k, Math.max(ek.get(k) ?? -1e9, x.score))
    }
    const ec = Math.max(...[...correctKeys].map((k) => ek.get(k) ?? -1e9))
    const ew = es.filter((x) => !correctKeys.has(moveKey(x.move)))[0]
    r.engine = {
      correct: ec,
      bestWrong: ew ? { usi: toUsi(ew.move), ja: toJapanese(ep, ew.move), gain: ew.score } : null,
    }
  }

  // 自分の玉がない寄せの局面: 下の隅に玉を置いて CPU で読む
  let engineKing: { correct: number; bestWrong: Mv | null } | null = null
  if (opts.addKing && !senteKing && goteKing) {
    const withKing = structuredClone(state)
    const spot = KING_SPOTS.find(([row, col]) => !withKing.board[row][col])
    if (spot) {
      withKing.board[spot[0]][spot[1]] = { type: 'ou', owner: 'sente' }
      const ep = toPosition(withKing)
      const es = scoreAll(ep, ENGINE_DEPTH, 1_500_000)
      const ek = new Map<string, number>()
      for (const x of es) {
        const k = moveKey(x.move)
        ek.set(k, Math.max(ek.get(k) ?? -1e9, x.score))
      }
      const ew = es.filter((x) => !correctKeys.has(moveKey(x.move)))[0]
      engineKing = {
        correct: Math.max(...[...correctKeys].map((k) => ek.get(k) ?? -1e9)),
        bestWrong: ew ? { usi: toUsi(ew.move), ja: toJapanese(ep, ew.move), gain: ew.score } : null,
      }
      r.engineKing = engineKing
    }
  }

  // 正解の手順を最後まで指す
  for (const path of p.moveTree) {
    const lp = fromState(state)
    const coop: number[] = []
    for (const [i, s] of path.entries()) {
      const m = encodeUsi(stepMove(s))
      if (i % 2 === 1) {
        const replies = rootScores(lp, Math.max(2, DEPTH - 1))
        const bestReply = Math.max(...replies.values())
        const same = [...replies].filter(([rm]) => moveKey(rm) === moveKey(m)).map(([, sc]) => sc)
        const mine = same.length > 0 ? Math.max(...same) : bestReply
        coop.push(bestReply - mine)
      }
      lp.doMove(m)
    }
    let gain: number
    let senteMatedIn: number | null = null
    if (path.length % 2 === 1) {
      const v = -best(lp, Math.max(2, DEPTH - 1))
      gain = v <= -MAT_MATE_BOUND ? -1000 : v >= MAT_MATE_BOUND ? 1000 : v - start
      if (senteKing && gain < 1000) {
        // 正解のあと、相手に詰まされるか
        const after = toBoardStateGote(lp)
        if (after) senteMatedIn = shortestMate(after, 3)
      }
    } else {
      gain = best(lp, DEPTH) - start
    }
    // 正解の手順のあとの読み筋（相手の最善の応手から）
    const pvMoves = principalVariation(lp, Math.max(2, DEPTH - 1))
    const pvText: string[] = []
    for (const m of pvMoves) {
      pvText.push(`${lp.side === 0 ? '▲' : '△'}${toJapanese(lp, m)}`)
      lp.doMove(m)
    }
    r.lines.push({
      path: path.map(stepMove).join(' '),
      gain,
      coop,
      senteMatedIn,
      pv: pvText.join(' '),
    })
  }

  // 詰み（後手玉があるとき）
  if (goteKing) {
    const mates = mateMoves(state, 3)
    const correctMates = [...correctKeys].map((k) => mates.get(k) ?? null)
    const cm = correctMates.every((x) => x !== null)
      ? Math.min(...(correctMates as number[]))
      : null
    r.correctMate = cm
    r.someCorrectMates = correctMates.some((x) => x !== null)
    for (const [k, d] of mates) {
      if (correctKeys.has(k)) continue
      if (cm === null || d <= cm) {
        const x = byKey.get(k)
        if (x) r.wrongMates.push({ usi: toUsi(x.move), ja: toJapanese(pos, x.move), mateIn: d })
      }
    }
  }

  if (goteKing) r.rootMate = shortestMate(state, 7)

  // ---- 判定 ----
  const f = r.flags
  const lineMin = Math.min(...r.lines.map((l) => l.gain))
  if (lineMin < 0 && lineMin > -1000) f.push('P1-loss')
  if (lineMin <= -1000) f.push('P1-mated')
  if (r.lines.some((l) => l.senteMatedIn !== null)) f.push('P1-mated')
  if (r.lines.some((l) => l.coop.some((c) => c >= COOP))) f.push('P1-coop')
  if (r.goal === 'gain' && lineMin < 1) f.push('P1-nogain')
  if (r.wrongMates.length > 0) {
    const faster = r.wrongMates.some((w) => r.correctMate === null || w.mateIn < r.correctMate)
    f.push(faster ? 'P2-mate' : 'P2-mate-alt')
  }
  // 「王手しても逃げられる」「すぐには詰まない」と書いてあるのに、王手の連続で詰む
  if (r.rootMate !== null && /王手をしても|すぐには詰まない/.test(r.instruction))
    f.push('P4-mate-exists')
  // 詰ませる問題でないのに、5手以内の詰みがある（経験者は詰ましにいく）
  else if (
    r.rootMate !== null &&
    r.rootMate <= 5 &&
    !r.someCorrectMates &&
    r.wrongMates.length === 0
  ) {
    f.push('P2-mate-long')
  }
  if (r.correctMate === null && r.wrongBetter.length > 0) f.push('P2-better')
  // 同じくらいの手は、駒の損得がねらいの問題（取る・守る）だけ数える（序盤の手などは駒の損得が同じ手が多い）
  if (r.correctMate === null && r.wrongEqual.length > 0 && r.goal !== 'other') f.push('P2-equal')
  if (
    r.engine?.bestWrong &&
    r.correctMate === null &&
    r.engine.correct < MATE_BOUND &&
    r.engine.bestWrong.gain >= r.engine.correct + ENGINE_BETTER
  ) {
    f.push('P2-engine')
  }
  if (
    engineKing?.bestWrong &&
    r.correctMate === null &&
    engineKing.correct < MATE_BOUND &&
    engineKing.bestWrong.gain >= engineKing.correct + ENGINE_BETTER
  ) {
    f.push('P2-engine-king')
  }
  if (r.correctMate === null && r.wrongBetter.length === 0 && r.wrongBetterPromo.length > 0) {
    f.push('P2-better-promo')
  }
  return r
}

/** 探索の局面を、後手番の BoardState に戻す（相手の詰みを読むため） */
function toBoardStateGote(lp: ReturnType<typeof fromState>) {
  const TYPES = [
    '',
    'fu',
    'kyo',
    'kei',
    'gin',
    'kin',
    'kaku',
    'hi',
    'ou',
    'to',
    'narikyo',
    'narikei',
    'narigin',
    'uma',
    'ryu',
  ] as const
  const HANDS = ['', 'fu', 'kyo', 'kei', 'gin', 'kin', 'kaku', 'hi'] as const
  const board = Array.from({ length: 9 }, (_, row) =>
    Array.from({ length: 9 }, (_, col) => {
      const c = lp.board[row * 9 + col]
      return c ? { type: TYPES[c & 15], owner: c & 16 ? 'gote' : 'sente' } : null
    }),
  )
  const hand = (side: number) =>
    Object.fromEntries(
      HANDS.slice(1)
        .map((t, i) => [t, lp.hands[side * 8 + i + 1]])
        .filter(([, n]) => n),
    )
  return {
    board,
    capturedPieces: { sente: hand(0), gote: hand(1) },
    turn: 'gote',
  } as unknown as ReturnType<typeof parseSfen>
}
