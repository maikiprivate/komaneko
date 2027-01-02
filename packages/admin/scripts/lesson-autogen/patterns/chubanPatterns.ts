/**
 * コース「中盤の戦い方」（駒塾 入門 第5章）の指す問題の型
 *
 * 第4章の「攻めと守りの考え方」（kangaePatterns.ts）と同じく、決まった戦法の形は使わない。駒をばらばらに置いた局面（玉なし）で、
 * 考え方（方針）だけで正解が決まるようにする。
 *   - activateIdle … 遊び駒を働かせる: 戦いから遠い駒（遊び駒）が1枚だけある。その駒を戦いに近づける
 *   - openLine     … 大駒の筋を通す: 飛車（角）の前を自分の駒がふさいでいて、大駒が敵陣に利いていない。ふさいでいる駒をどかす
 *   - semeka       … 攻めるか守るか: 相手の駒が自分の駒をねらっていて、タダで取れそうな相手の歩もある。
 *                    mamoru: ねらいが本物（取られると損）→ 守る（逃げる）のが正解。歩を取ると、ねらわれた駒を取られて損
 *                    semeru: ねらいは見せかけ（取られても取り返せて、相手が得をしない）→ タダの駒を取るのが正解
 *
 * 「戦いの場所」は、相手の歩を自分と相手の駒が1枚ずつでねらい合っているマス。「近づける」は、そのマスとの
 * 縦の差も横の差も広がらず、どちらかが縮まること。
 * 正解は利き・距離・駒の損得の浅い読み（material.ts）で決める。手で書かない。
 * 型の意図は meta に書き、テスト（appCheck.ts の BY_META の activate・open-line・defend・best-gain）が生成とは別にアプリ側のルールで確かめる。
 */

import { applyMove, getPossibleMoves } from '../../../src/lib/shogi/moveGenerator'
import type { BoardState, PieceType, Position } from '../../../src/lib/shogi/types'
import { type Placement, samePos } from '../board'
import type { LegalMove, Pattern, PatternContext } from '../generator'
import { exchange, moveGain } from '../material'
import type { Rng } from '../rng'
import { PIECE_VALUES } from '../tactics'
import { reach } from './pieceMoves'
import { PIECE_LABEL, isCapture, movesFrom, rulePattern, sq } from './rule'
import type { BestGainMeta, DefendMeta } from './sonPatterns'
import { coveringPieces, exchangeOn, hangingPieces } from './sonPatterns'

const S = 'sente' as const
const G = 'gote' as const
const label = (t: PieceType) => PIECE_LABEL[t]
const v = (t: PieceType) => PIECE_VALUES[t]

// =============================================================================
// meta（テストがアプリ側のルールで確かめ直す）
// =============================================================================

/**
 * 遊び駒を働かせる: battle（戦いの場所）から距離 IDLE_DIST 以上の自分の駒がちょうど1枚（idle）で、ほかの自分の駒は NEAR_DIST 以内。
 * 正解は、idle を動かして battle との距離が縮まり、取らずに、相手が取り合いで得をできない手
 */
export interface ActivateMeta {
  kind: 'activate'
  battle: Position
  idle: Position
}
/**
 * 大駒の筋を通す: major（飛車・角）がいま敵陣（一〜三段目）に利いていない。
 * 正解は、major 以外の駒を取らずに動かして、major が敵陣に利くようになり、相手が取り合いで得をできない手
 */
export interface OpenLineMeta {
  kind: 'open-line'
  major: Position
}

/** 遊び駒の距離（これ以上） */
export const IDLE_DIST = 4
/** 働いている駒の距離（これ以下） */
export const NEAR_DIST = 2

// =============================================================================
// 部品
// =============================================================================

const occupied = (placements: Placement[], p: Position) => placements.some((x) => samePos(x.pos, p))

/** 縦・横の差の大きいほう（王様の歩数） */
export const distance = (a: Position, b: Position) =>
  Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col))

/** 近づく: 縦の差も横の差も広がらず、どちらかが縮まる（９八→９七のように縦だけ縮むのも近づく） */
export const approaches = (from: Position, to: Position, b: Position) => {
  const dr0 = Math.abs(from.row - b.row)
  const dc0 = Math.abs(from.col - b.col)
  const dr1 = Math.abs(to.row - b.row)
  const dc1 = Math.abs(to.col - b.col)
  return dr1 <= dr0 && dc1 <= dc0 && (dr1 < dr0 || dc1 < dc0)
}

/** 先手の手を指した局面 */
const after = (ctx: PatternContext, m: LegalMove): BoardState =>
  applyMove({ ...ctx.state, turn: S }, m.move)

/** 相手の番だったら、取り合いでいくら得できるか（相手から見て） */
const goteGain = (state: BoardState) => exchange({ ...state, turn: G }, G)

const typeAt = (state: BoardState, p: Position): PieceType => {
  const piece = state.board[p.row][p.col]
  if (!piece) throw new Error('駒がない')
  return piece.type
}

/** 先手の駒が置ける段（成りが出ないように、敵陣のすぐ前より下。桂はもう1段下） */
const senteRowOk = (type: PieceType, row: number) => row >= (type === 'kei' ? 5 : 4) && row <= 8

/** 条件に合う空いたマスを1つ選ぶ（なければ盤の外。生成側で捨てる） */
function pickSquare(rng: Rng, placements: Placement[], ok: (p: Position) => boolean): Position {
  const all: Position[] = []
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) {
      const p = sq(row, col)
      if (!occupied(placements, p) && ok(p)) all.push(p)
    }
  return all.length > 0 ? rng.pick(all) : sq(-1, -1)
}

/** target に利く駒を1枚置く（owner の向きで）。置いたマスを返す */
function placeCovering(
  rng: Rng,
  placements: Placement[],
  target: Position,
  owner: 'sente' | 'gote',
  type: PieceType,
  ok: (p: Position) => boolean,
): Position {
  const at = pickSquare(
    rng,
    placements,
    (q) => ok(q) && reach(type, q, owner).some((x) => samePos(x, target)),
  )
  placements.push({ type, owner, pos: at })
  return at
}

/** 先手の駒（盤上）の位置 */
function sentePieces(state: BoardState): Position[] {
  const out: Position[] = []
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) if (state.board[row][col]?.owner === S) out.push({ row, col })
  return out
}

const gainsOf = (ctx: PatternContext) => ctx.legal.map((m) => moveGain(ctx.state, m))

/**
 * 戦いの場所: 相手の歩 battle を、相手の金・銀1枚が守り、自分の駒1枚がねらう（1枚と1枚。取ると損）
 * 置いた自分の駒のマスを返す
 */
function placeBattle(rng: Rng, placements: Placement[], battle: Position): Position {
  placements.push({ type: 'fu', owner: G, pos: battle })
  placeCovering(
    rng,
    placements,
    battle,
    G,
    rng.pick<PieceType>(['kin', 'gin']),
    (q) => q.row <= battle.row && q.row >= 1,
  )
  const at = rng.pick<PieceType>(['gin', 'kin'])
  return placeCovering(rng, placements, battle, S, at, (q) => senteRowOk(at, q.row))
}

// =============================================================================
// 遊び駒を働かせる
// =============================================================================

/** 遊び駒を動かして、戦いの場所に近づき、取らずに、相手が取り合いで得をできない */
function activates(ctx: PatternContext, m: LegalMove, battle: Position, idle: Position): boolean {
  if (!movesFrom(m, idle) || isCapture(m, ctx)) return false
  return approaches(idle, m.move.to, battle) && goteGain(after(ctx, m)) === 0
}

export const activateIdle = rulePattern<{ battle: Position; idle: Position }>({
  id: 'chuban-asobi',
  description:
    '相手の歩をめぐって戦いが起きている（1枚と1枚）。戦いから遠くて働いていない自分の駒（遊び駒）が1枚だけある。その駒を戦いに近づける',
  sample: (rng) => {
    const left = rng.next() < 0.5
    const battle = sq(rng.int(3, 4), left ? rng.int(0, 3) : rng.int(5, 8))
    const placements: Placement[] = []
    const attacker = placeBattle(rng, placements, battle)
    // 戦いのそばの、自分のもう1枚（働いている駒。動かしても戦いには近づかない）
    const near = rng.pick<PieceType>(['gin', 'kin', 'fu'])
    placements.push({
      type: near,
      owner: S,
      pos: pickSquare(
        rng,
        placements,
        (q) =>
          senteRowOk(near, q.row) &&
          distance(q, battle) <= NEAR_DIST &&
          distance(q, attacker) <= 2 &&
          q.row > battle.row,
      ),
    })
    // 遊び駒: 戦いと反対側の自陣
    const it = rng.pick<PieceType>(['gin', 'kin', 'kei'])
    const idle = pickSquare(
      rng,
      placements,
      (q) => q.row >= 6 && senteRowOk(it, q.row) && distance(q, battle) >= IDLE_DIST + 1,
    )
    placements.push({ type: it, owner: S, pos: idle })
    return { placements, subject: idle, params: { battle, idle } }
  },
  correct: (m, ctx, p) => activates(ctx, m, p.battle, p.idle),
  maxCorrect: 3,
  check: (ctx, p, correct) => {
    const s = ctx.state
    if (coveringPieces(s.board, p.battle, S).length !== 1)
      return '戦いの場所をねらう自分の駒が1枚でない'
    if (coveringPieces(s.board, p.battle, G).length !== 1)
      return '戦いの場所を守る相手の駒が1枚でない'
    const mine = sentePieces(s)
    const far = mine.filter((q) => distance(q, p.battle) >= IDLE_DIST)
    if (far.length !== 1 || !samePos(far[0], p.idle)) return '遊び駒が1枚だけでない'
    if (!mine.every((q) => samePos(q, p.idle) || distance(q, p.battle) <= NEAR_DIST))
      return '働いている駒が戦いのそばにない'
    if (Math.max(...gainsOf(ctx)) > 0) return 'はじめから得をする手がある'
    if (goteGain(s) > 0) return '最初から相手にねらわれている駒がある'
    if (correct.some((m) => samePos(m.move.to, p.battle))) return '遊び駒が戦いの場所まで届く'
    // 戦いのそばの駒で攻めを足せる局面は使わない（足すほうがよい手になり、遊び駒の問題でなくなる）
    if (
      ctx.legal.some(
        (m) => !movesFrom(m, p.idle) && coveringPieces(after(ctx, m).board, p.battle, S).length > 1,
      )
    )
      return '戦いのそばの駒で攻めを足せる'
    return null
  },
  meta: (_ctx, p): ActivateMeta => ({ kind: 'activate', battle: p.battle, idle: p.idle }),
  instruction: () =>
    '戦いから遠くて、何もしていない駒（遊び駒）があるにゃ。その駒を、戦いに近づけて働かせるにゃ！',
  explanation: (ctx, p) =>
    `遠くにいた${label(typeAt(ctx.state, p.idle))}が遊び駒だったにゃ。戦いに近づけると、次は攻めにも守りにも使えるにゃ。戦いのそばの駒を動かすと、戦いが手うすになるにゃ。`,
})

// =============================================================================
// 大駒の筋を通す
// =============================================================================

/** major の駒が、敵陣（一〜三段目）のどこかに利いているか */
function reachesCamp(state: BoardState, major: Position): boolean {
  const piece = state.board[major.row][major.col]
  if (!piece) return false
  return getPossibleMoves(state.board, major, piece).some((q) => q.row <= 2)
}

/** 大駒以外を取らずに動かして、大駒が敵陣に利くようになり、相手が取り合いで得をできない */
function opensLine(ctx: PatternContext, m: LegalMove, major: Position): boolean {
  if (movesFrom(m, major) || isCapture(m, ctx)) return false
  const next = after(ctx, m)
  return reachesCamp(next, major) && goteGain(next) === 0
}

/** 大駒の行ける先（major を動かした手のあとの局面で、敵陣に利くか） */
function majorMoveReachesCamp(ctx: PatternContext, m: LegalMove): boolean {
  return reachesCamp(after(ctx, m), m.move.to)
}

export const openLine = rulePattern<{ major: Position; blocker: Position }>({
  id: 'chuban-michi',
  description:
    '自陣の飛車（角）の前を自分の駒がふさいでいて、大駒が敵陣に利いていない。ふさいでいる駒をどかして筋を通す（どかした駒は取られない）',
  sample: (rng) => {
    const type = rng.pick<PieceType>(['hi', 'kaku'])
    const col = type === 'hi' ? rng.int(0, 8) : rng.int(0, 2) + (rng.next() < 0.5 ? 0 : 6)
    const major = sq(8, col)
    const placements: Placement[] = [{ type, owner: S, pos: major }]
    // ふさぐ駒（金・銀）。飛車なら真上、角なら敵陣に向いた斜め上
    const dc = type === 'hi' ? 0 : col <= 2 ? 1 : -1
    const blocker = sq(7, col + dc)
    placements.push({ type: rng.pick<PieceType>(['gin', 'kin']), owner: S, pos: blocker })
    // 大駒の横（飛車）・もう一方の斜め（角）も自分の駒でふさぐ（大駒が自分で動いても敵陣に利かないように）
    for (const w of type === 'hi'
      ? [sq(8, col - 1), sq(8, col + 1)]
      : [sq(7, col - dc), sq(8, col - 1), sq(8, col + 1)]) {
      if (w.col < 0 || w.col > 8 || occupied(placements, w)) continue
      placements.push({ type: rng.pick<PieceType>(['kin', 'gin', 'kei', 'kyo']), owner: S, pos: w })
    }
    // 敵陣の相手の駒（守り）を2枚
    for (let i = 0; i < 2; i++) {
      const t = rng.pick<PieceType>(['kin', 'gin', 'fu'])
      placements.push({
        type: t,
        owner: G,
        pos: pickSquare(rng, placements, (q) => q.row <= 2 && (t !== 'fu' || q.row >= 1)),
      })
    }
    return { placements, subject: blocker, params: { major, blocker } }
  },
  correct: (m, ctx, p) => opensLine(ctx, m, p.major),
  maxCorrect: 4,
  check: (ctx, p, correct) => {
    const s = ctx.state
    if (reachesCamp(s, p.major)) return 'はじめから大駒が敵陣に利いている'
    if (!correct.some((m) => movesFrom(m, p.blocker)))
      return 'ふさいでいる駒をどかしても筋が通らない'
    if (ctx.legal.some((m) => movesFrom(m, p.major) && majorMoveReachesCamp(ctx, m)))
      return '大駒が自分で動いても敵陣に利く'
    if (ctx.legal.some((m) => isCapture(m, ctx))) return '相手の駒を取れる'
    if (goteGain(s) > 0) return '最初から相手にねらわれている駒がある'
    // どかしても筋が通らない手（まっすぐ前に出る・ほかの駒を動かす）がある
    if (ctx.legal.filter((m) => !correct.includes(m)).length < 3) return 'まちがえる手が少ない'
    return null
  },
  meta: (_ctx, p): OpenLineMeta => ({ kind: 'open-line', major: p.major }),
  instruction: (ctx, p) =>
    `${label(typeAt(ctx.state, p.major))}の道を、自分の駒がふさいでいるにゃ。ふさいでいる駒をどかして、${label(typeAt(ctx.state, p.major))}の筋を通すにゃ！`,
  explanation: (ctx, p) => {
    const t = typeAt(ctx.state, p.major)
    return `ふさいでいた${label(typeAt(ctx.state, p.blocker))}がどいて、${label(t)}が敵陣まで利くようになったにゃ。大駒は、筋が通ってはじめて働くにゃ。${t === 'kaku' || t === 'uma' ? `${label(t)}の斜めの線の上を動くだけでは、道はふさがったままにゃ。` : `${label(t)}のたての線の上を動くだけでは、道はふさがったままにゃ。`}`
  },
})

// =============================================================================
// 攻めるか守るか（相手の狙いを見てから決める）
// =============================================================================

export type SemekaKind = 'mamoru' | 'semeru'

const SEMEKA_INSTRUCTION =
  '相手の駒が、自分の駒をねらっているにゃ。タダで取れそうな相手の駒もあるにゃ。相手の狙いを読んで、守るか攻めるかを決めるにゃ！'

/**
 * 攻めるか守るか。どちらの型も、同じ指示文で出す（どちらなのかを読むのが問題）
 *   - mamoru: ねらわれた駒 X は取られると損（守りがない・安い駒でねらわれている）。歩を取ると X を取られて損。X を逃がす手が正解
 *   - semeru: ねらわれた駒 X には守りがあり、相手は取っても得をしない。タダの駒（歩・桂・銀）を取る手が正解
 */
export function semeka(kind: SemekaKind): Pattern {
  return rulePattern<{ target: Position; aimer: Position; bait: Position }>({
    id: `chuban-semeka-${kind}`,
    description:
      kind === 'mamoru'
        ? '自分の駒が、相手の安い駒にねらわれている（取られると損）。タダの歩も取れるが、取るとねらわれた駒を取られて損。逃げる手が正解'
        : '自分の駒が相手の駒にねらわれているが、守りがあり、相手は取っても得をしない（見せかけ）。タダの駒を取る手が正解',
    promotion: 'allow',
    ...(kind === 'semeru' && { material: true }),
    sample: (rng) => {
      const placements: Placement[] = []
      const xType = rng.pick<PieceType>(kind === 'mamoru' ? ['gin', 'kin', 'kaku'] : ['gin', 'kin'])
      const target = sq(rng.int(4, 6), rng.int(1, 7))
      placements.push({ type: xType, owner: S, pos: target })
      // ねらう相手の駒: mamoru は X より安い駒、semeru は X 以上の駒。
      // X が取り返せない所から（取れると、ねらってきた駒がタダの駒になる）
      const aimerOk = (t: PieceType, q: Position) =>
        q.row >= 1 &&
        q.row <= target.row + 1 &&
        !occupied(placements, q) &&
        reach(t, q, G).some((x) => samePos(x, target)) &&
        !reach(xType, target).some((x) => samePos(x, q))
      const aimers: { t: PieceType; q: Position }[] = []
      for (const t of (['fu', 'kei', 'gin', 'kin'] as PieceType[]).filter((t) =>
        kind === 'mamoru' ? v(t) < v(xType) : v(t) >= v(xType),
      ))
        for (let row = 0; row < 9; row++)
          for (let col = 0; col < 9; col++)
            if (aimerOk(t, sq(row, col))) aimers.push({ t, q: sq(row, col) })
      const picked = aimers.length > 0 ? rng.pick(aimers) : { t: 'kin' as PieceType, q: sq(-1, -1) }
      const aimer = picked.q
      placements.push({ type: picked.t, owner: G, pos: aimer })
      // semeru: X を守る自分の駒
      if (kind === 'semeru') {
        const dt = rng.pick<PieceType>(['kin', 'gin'])
        placeCovering(rng, placements, target, S, dt, (q) => senteRowOk(dt, q.row))
      }
      // タダで取れそうな相手の駒と、それを取れる自分の駒
      const bType = kind === 'mamoru' ? 'fu' : rng.pick<PieceType>(['fu', 'kei', 'gin'])
      const bait = pickSquare(
        rng,
        placements,
        (q) => q.row >= 2 && q.row <= 5 && Math.abs(q.col - target.col) >= 3,
      )
      placements.push({ type: bType, owner: G, pos: bait })
      // 取る駒は、取れそうな駒の真下に置かない（真下だと、相手の歩にねらわれる）
      const yType = rng.pick<PieceType>(['gin', 'kin'])
      placeCovering(
        rng,
        placements,
        bait,
        S,
        yType,
        (q) => senteRowOk(yType, q.row) && q.col !== bait.col,
      )
      return { placements, subject: target, params: { target, aimer, bait } }
    },
    correct: (m, ctx) =>
      kind === 'mamoru'
        ? moveGain(ctx.state, m) >= 0
        : moveGain(ctx.state, m) === Math.max(...gainsOf(ctx)),
    maxCorrect: kind === 'mamoru' ? 6 : 2,
    check: (ctx, p, correct) => {
      const s = ctx.state
      if (!coveringPieces(s.board, p.target, G).some((q) => samePos(q, p.aimer)))
        return 'ねらう駒が利いていない'
      if (coveringPieces(s.board, p.target, G).length !== 1) return 'ねらう相手の駒が1枚でない'
      const hangingMine = hangingPieces(s, S)
      const hangingTheirs = hangingPieces(s, G)
      if (hangingTheirs.length !== 1 || !samePos(hangingTheirs[0], p.bait))
        return 'タダで取れそうな駒が1つでない'
      const caps = ctx.legal.filter((m) => isCapture(m, ctx))
      if (!caps.every((m) => samePos(m.move.to, p.bait))) return 'ほかの駒も取れる'
      if (kind === 'mamoru') {
        if (hangingMine.length !== 1 || !samePos(hangingMine[0], p.target))
          return 'ねらわれて損をする駒が1つでない'
        if (!correct.every((m) => movesFrom(m, p.target) && !isCapture(m, ctx)))
          return '逃げる手だけが正解の形でない'
        if (!caps.every((m) => moveGain(s, m) < 0)) return '歩を取っても損をしない'
        // 正解かどうかは、逃げた駒が逃げ先で取られるかだけで決まる（ほかの駒のひもが外れて損をする、などの読みを入れない）
        const escapes = ctx.legal.filter((m) => movesFrom(m, p.target) && !isCapture(m, ctx))
        if (
          !escapes.every(
            (m) => moveGain(s, m) >= 0 === (exchangeOn(after(ctx, m), m.move.to, G) === 0),
          )
        )
          return '逃げ先で取られるかどうかと、正解かどうかが合わない'
      } else {
        if (hangingMine.length !== 0) return '取られて損をする駒がある（見せかけでない）'
        // 駒ごとには取られなくても、守りの駒が2つを守っている（取り合いで守りがはがれる）と、ねらいは本物になる
        if (goteGain(s) > 0) return '取り合いを読むと、相手が得をする（見せかけでない）'
        if (coveringPieces(s.board, p.target, S).length < 1) return 'ねらわれた駒に守りがない'
        if (!correct.every((m) => samePos(m.move.to, p.bait)))
          return 'タダの駒を取る手だけが正解の形でない'
        if (!correct.every((m) => moveGain(s, m) === v(typeAt(s, p.bait))))
          return 'タダの駒をタダで取れない'
      }
      return null
    },
    meta: (): DefendMeta | BestGainMeta =>
      kind === 'mamoru' ? { kind: 'defend' } : { kind: 'best-gain' },
    instruction: () => SEMEKA_INSTRUCTION,
    explanation: (ctx, p) => {
      const x = label(typeAt(ctx.state, p.target))
      const a = label(typeAt(ctx.state, p.aimer))
      if (kind === 'mamoru')
        return `相手の${a}のねらいは本物にゃ。歩を取ると、${x}を取られて損をするにゃ。だから${x}を逃がして守るのが正解にゃ。攻める前に、相手の狙いを見るにゃ。`
      const b = typeAt(ctx.state, p.bait)
      return `${x}には守りがあるので、相手の${a}が取っても、取り返せば相手は得をしないにゃ。ねらいは見せかけにゃ。だからタダの${label(b)}を取って、${v(b)}点の得にゃ。`
    },
  })
}
