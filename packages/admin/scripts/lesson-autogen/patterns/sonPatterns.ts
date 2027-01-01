/**
 * コース「損をしない」（駒塾 入門 第3章）で新しく使う型
 *
 * 1手の型（rule.ts）。正解は、駒の損得の浅い読み（material.ts の moveGain）で決める。手で書かない。
 *   - goodTrade    … 取ると取り返される（交換）。それでも得になる取り方を選ぶ。安い駒で高い駒を取る
 *   - takeAttacker … 自分の駒をねらってきた相手の駒を、タダで取る（逃げるより得）
 *   - defend       … 相手にねらわれている駒を、取られないようにする
 *                    escape: 逃げる（逃げ先にも相手の利きがある） / himo: 逃げられないので、ひもを付けて守る /
 *                    find: 自分の駒が3枚。どれがねらわれているかを見つけて守る
 *
 * 守る型（defend）の正解は「指したあと、相手が取り合いで得をできない手」すべて（moveGain が 0 以上）。
 * どの手も駒得にならない局面（取って得をする手がない）だけを使う。
 * 型の意図は meta に書き、テスト（appCheck.ts の BY_META）が生成とは別にアプリ側のルールで確かめる。
 * 玉は置かない（王手が出ると、守りの問題でなくなるため）。
 */

import { applyMove, getPossibleMoves } from '../../../src/lib/shogi/moveGenerator'
import type { Board, BoardState, PieceType, Position } from '../../../src/lib/shogi/types'
import { type Placement, buildState, inBoard, legalMoves, samePos, squareName } from '../board'
import type { LegalMove, Pattern, PatternContext } from '../generator'
import { exchange, moveGain } from '../material'
import type { Rng } from '../rng'
import { PIECE_VALUES } from '../tactics'
import { cell, reach } from './pieceMoves'
import {
  DIRS,
  type Dir,
  PIECE_LABEL,
  isCapture,
  isPromotion,
  movesFrom,
  ray,
  rulePattern,
  sq,
} from './rule'

const S = 'sente' as const
const G = 'gote' as const
const label = (t: PieceType) => PIECE_LABEL[t]
const v = (t: PieceType) => PIECE_VALUES[t]

/** meta: 指した手の駒の損得（moveGain）が、ほかのどの手よりも大きい手が正解 */
export interface BestGainMeta {
  kind: 'best-gain'
  /** いちばん得な手と同じ駒・同じマスへの手（成る・成らない）も正解 */
  sameSquare?: boolean
}
/** meta: 指したあと、相手が取り合いで得をできない手（駒の損得が 0 以上）が正解 */
export interface DefendMeta {
  kind: 'defend'
}

// =============================================================================
// 部品
// =============================================================================

const occupied = (placements: Placement[], pos: Position) =>
  placements.some((p) => samePos(p.pos, pos))

/** 盤のどこかの空いたマスを、条件つきで1つ選ぶ（なければ盤の外を返して捨てさせる） */
function pickSquare(rng: Rng, ok: (p: Position) => boolean): Position {
  const all: Position[] = []
  for (let row = 0; row < 9; row++) for (let col = 0; col < 9; col++) all.push(sq(row, col))
  const candidates = all.filter(ok)
  return candidates.length > 0 ? rng.pick(candidates) : sq(-1, -1)
}

/** 候補から1つ選ぶ（空なら fallback。盤の外などで捨てさせる） */
function pickOr<T>(rng: Rng, items: T[], fallback: T): T {
  return items.length > 0 ? rng.pick(items) : fallback
}

/** 置いた駒の上で、from の駒が target に利いているか（target の駒の持ち主によらない） */
export function covers(board: Board, from: Position, target: Position): boolean {
  const piece = board[from.row][from.col]
  if (!piece) return false
  const b = board.map((row) => [...row])
  b[target.row][target.col] = { type: 'fu', owner: piece.owner === S ? G : S }
  return getPossibleMoves(b, from, piece).some((p) => samePos(p, target))
}

/** owner の駒のうち、target に利いている駒の位置 */
export function coveringPieces(board: Board, target: Position, owner: 'sente' | 'gote') {
  const out: Position[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = board[row][col]
      if (!p || p.owner !== owner || (row === target.row && col === target.col)) continue
      if (covers(board, { row, col }, target)) out.push({ row, col })
    }
  }
  return out
}

/** 置いた駒の上で、owner の駒が target に利いているか */
function coveredBy(placements: Placement[], target: Position, owner: 'sente' | 'gote') {
  const board = buildState(placements.filter((p) => inBoard(p.pos))).board
  return coveringPieces(board, target, owner).length > 0
}

/** 相手の番だったら、取り合いでいくら得できるか（相手から見て） */
export function threat(state: BoardState): number {
  return exchange({ ...state, turn: G }, G)
}

/**
 * pos での取り合いだけを読んだ、player のいちばん大きい得（取らずにやめれば 0）。
 * ほかのマスの駒は数えない（「この駒はタダで取られるか」を駒ごとに見る）
 */
export function exchangeOn(
  state: BoardState,
  pos: Position,
  player: 'sente' | 'gote',
  depth = 6,
): number {
  if (depth <= 0) return 0
  const target = state.board[pos.row][pos.col]
  if (!target || target.owner === player) return 0
  let best = 0
  for (const m of legalMoves({ ...state, turn: player }, player)) {
    if (!samePos(m.move.to, pos)) continue
    const next = applyMove({ ...state, turn: player }, m.move)
    best = Math.max(best, v(target.type) - exchangeOn(next, pos, player === S ? G : S, depth - 1))
  }
  return best
}

/** owner の駒のうち、相手に取られて損をする（その駒をめぐる取り合いで相手が得をする）駒の位置 */
export function hangingPieces(state: BoardState, owner: 'sente' | 'gote'): Position[] {
  const out: Position[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      if (state.board[row][col]?.owner !== owner) continue
      if (exchangeOn(state, { row, col }, owner === S ? G : S) > 0) out.push({ row, col })
    }
  }
  return out
}

/** 相手の番だったら、取られて損をする自分の駒の位置 */
const threatened = (state: BoardState) => hangingPieces(state, S)

const gains = (ctx: PatternContext) => ctx.legal.map((m) => moveGain(ctx.state, m))
const typeAt = (ctx: PatternContext, pos: Position): PieceType => {
  const piece = ctx.state.board[pos.row][pos.col]
  if (!piece) throw new Error('駒がない')
  return piece.type
}
/** 動かす駒の種類 */
const moverOf = (ctx: PatternContext, m: LegalMove): PieceType =>
  m.move.type === 'drop' ? m.move.piece : typeAt(ctx, m.move.from)

/** 走り駒の利き（駒にぶつかるまで）が通るマス */
function line(from: Position, dir: Dir, placements: Placement[]): Position[] {
  const out: Position[] = []
  for (const p of ray(from, dir)) {
    out.push(p)
    if (occupied(placements, p)) break
  }
  return out
}

/** まわりに駒を足す（空いたマスが見つからなければ置かない） */
function addAround(
  rng: Rng,
  placements: Placement[],
  center: Position,
  owner: 'sente' | 'gote',
  types: PieceType[],
  count: number,
  dist = 2,
): void {
  for (let i = 0; i < count; i++) {
    const at = pickSquare(
      rng,
      (q) =>
        !occupied(placements, q) &&
        Math.max(Math.abs(q.row - center.row), Math.abs(q.col - center.col)) <= dist &&
        q.row >= 2 &&
        q.row <= 8,
    )
    if (inBoard(at)) placements.push({ type: rng.pick(types), owner, pos: at })
  }
}

// =============================================================================
// 交換: 取って取られても得をする
// =============================================================================

/**
 * 交換で得をする: 安い駒で、守られている高い駒を取る（取り返されても得）。
 * わな: 高い自分の駒で、守られている安い駒を取ると損
 */
export const goodTrade = rulePattern<{ high: Position; cheap: Position }>({
  id: 'good-trade',
  material: true,
  promotion: 'allow',
  description:
    '取れる駒が2つ。どちらも守られていて、取ると取り返される。安い駒で高い駒を取る方が、取り返されても得',
  sample: (rng) => {
    // 自分の安い駒 W で相手の高い駒 H を取る（H は守られている）
    const wType = rng.pick<PieceType>(['fu', 'gin', 'kei', 'kin'])
    const hType = rng.pick<PieceType>(
      (['kin', 'kaku', 'hi'] as PieceType[]).filter((t) => v(t) > v(wType)),
    )
    const w = cell(rng, wType === 'kei' ? [4, 7] : [3, 7], [0, 8])
    const placements: Placement[] = [{ type: wType, owner: S, pos: w }]
    const hAt = pickOr(
      rng,
      reach(wType, w).filter((p) => p.row >= 2),
      sq(-1, -1),
    )
    placements.push({ type: hType, owner: G, pos: hAt })
    // H を守る相手の駒
    const guardType = rng.pick<PieceType>(['kin', 'gin', 'fu'])
    const guard = pickSquare(
      rng,
      (g) =>
        !occupied(placements, g) &&
        g.row <= 6 &&
        reach(guardType, g, G).some((q) => samePos(q, hAt)),
    )
    placements.push({ type: guardType, owner: G, pos: guard })
    // わな: 自分の高い駒 B で、守られている安い駒 L を取れる
    const bType = rng.pick<PieceType>(['kaku', 'hi', 'kin'])
    const b = pickSquare(rng, (q) => !occupied(placements, q) && q.row >= 3 && q.row <= 7)
    placements.push({ type: bType, owner: S, pos: b })
    const lType = rng.pick(
      (['fu', 'kyo', 'kei', 'gin'] as PieceType[]).filter((t) => v(t) < v(bType)),
    )
    const lAt = pickSquare(
      rng,
      (q) =>
        !occupied(placements, q) &&
        q.row >= 2 &&
        q.row <= 6 &&
        inBoard(b) &&
        reach(bType, b).some((x) => samePos(x, q)),
    )
    placements.push({ type: lType, owner: G, pos: lAt })
    const lGuardType = rng.pick<PieceType>(['kin', 'gin', 'fu'])
    const lGuard = pickSquare(
      rng,
      (g) =>
        !occupied(placements, g) &&
        g.row <= 6 &&
        inBoard(lAt) &&
        reach(lGuardType, g, G).some((q) => samePos(q, lAt)),
    )
    placements.push({ type: lGuardType, owner: G, pos: lGuard })
    return { placements, subject: w, params: { high: hAt, cheap: w } }
  },
  // 成っても成らなくても同じ駒を取る手は、どちらも正解（成った駒は取り返されると点数の数え方が変わるだけ）
  correct: (m, ctx) => {
    const best = Math.max(...gains(ctx))
    return ctx.legal.some(
      (x) =>
        moveGain(ctx.state, x) === best &&
        x.move.type === 'move' &&
        m.move.type === 'move' &&
        samePos(x.move.from, m.move.from) &&
        samePos(x.move.to, m.move.to),
    )
  },
  maxCorrect: 2,
  check: (ctx, p, correct) => {
    const caps = ctx.legal.filter((m) => isCapture(m, ctx))
    if (new Set(caps.map((m) => `${m.move.to.row},${m.move.to.col}`)).size !== 2)
      return '取れる駒が2つでない'
    if (!correct.every((m) => movesFrom(m, p.cheap) && samePos(m.move.to, p.high)))
      return '安い駒で高い駒を取る手だけが正解の形でない'
    // 正解の手は取り返される（交換になる）
    if (!correct.every((m) => moveGain(ctx.state, m) < v(typeAt(ctx, p.high))))
      return '正解の手が取り返されない（交換にならない）'
    // もう1つの取る手は、取り返されて損
    const trap = caps.filter((m) => !samePos(m.move.to, p.high))
    if (!trap.every((m) => moveGain(ctx.state, m) < 0)) return 'わなの取る手が損にならない'
    // 1枚と1枚の交換（解説の「◯点の得」と同じになる）
    const w = typeAt(ctx, p.cheap)
    const h = typeAt(ctx, p.high)
    if (!correct.some((m) => moveGain(ctx.state, m) === v(h) - v(w))) return '1枚と1枚の交換でない'
    if (threat(ctx.state) > 0) return '最初から相手にねらわれている駒がある'
    return null
  },
  meta: (): BestGainMeta => ({ kind: 'best-gain', sameSquare: true }),
  instruction: () =>
    '取れる駒が2つあるけど、どちらも取り返されそうにゃ。取って、取り返されても得をする方を選ぶにゃ！',
  explanation: (ctx, p) => {
    const w = typeAt(ctx, p.cheap)
    const h = typeAt(ctx, p.high)
    // わな（高い駒で安い駒を取る手）の差し引きも、駒と点数で言う
    const trap = ctx.legal.find((m) => isCapture(m, ctx) && !samePos(m.move.to, p.high))
    let trapText = '取り返されるときに、高い駒で安い駒を取ると、損をするにゃ。'
    if (trap && trap.move.type === 'move') {
      const tb = typeAt(ctx, trap.move.from)
      const tl = typeAt(ctx, trap.move.to)
      trapText = `${label(tb)}で${label(tl)}を取ると、${label(tb)}を取り返されて、${v(tl)}点取って${v(tb)}点取られる、${v(tb) - v(tl)}点の損にゃ。`
    }
    return `${label(w)}で${label(h)}を取ると、${label(w)}は取り返されるにゃ。でも${label(h)}は${v(h)}点、${label(w)}は${v(w)}点だから、${v(h) - v(w)}点の得にゃ。${trapText}`
  },
})

// =============================================================================
// ねらってきた駒を取る
// =============================================================================

/** 自分の駒をねらってきた相手の駒が、タダで取れる。逃げるより、取る方が得 */
export const takeAttacker = rulePattern<{ target: Position; attacker: Position }>({
  id: 'take-attacker',
  material: true,
  promotion: 'allow',
  description:
    '自分の駒が相手の駒にねらわれている。ねらってきた駒はどこにも守られていないので、取れば得（逃げるだけより得）',
  sample: (rng) => {
    const tType = rng.pick<PieceType>(['gin', 'kin', 'kaku', 'hi'])
    const t = cell(rng, [3, 7], [0, 8])
    const placements: Placement[] = [{ type: tType, owner: S, pos: t }]
    const aType = rng.pick<PieceType>(['fu', 'kei', 'gin', 'kin', 'kyo'])
    const a = pickSquare(
      rng,
      (q) =>
        !occupied(placements, q) && q.row >= 1 && reach(aType, q, G).some((x) => samePos(x, t)),
    )
    placements.push({ type: aType, owner: G, pos: a })
    // ねらってきた駒を取れる、自分の別の駒（主役の駒でも取れることがある）
    const kType = rng.pick<PieceType>(['gin', 'kin', 'kaku', 'hi', 'kei'])
    const k = pickSquare(
      rng,
      (q) =>
        !occupied(placements, q) &&
        q.row >= 3 &&
        inBoard(a) &&
        reach(kType, q).some((x) => samePos(x, a)),
    )
    placements.push({ type: kType, owner: S, pos: k })
    addAround(rng, placements, t, G, ['fu', 'gin', 'kin'], rng.int(0, 1), 3)
    return { placements, subject: t, params: { target: t, attacker: a } }
  },
  correct: (m, ctx) => moveGain(ctx.state, m) === Math.max(...gains(ctx)),
  maxCorrect: 2,
  check: (ctx, p, correct) => {
    if (!correct.every((m) => samePos(m.move.to, p.attacker)))
      return 'ねらってきた駒を取る手だけが正解の形でない'
    if (!threatened(ctx.state).some((x) => samePos(x, p.target)))
      return '主役の駒がねらわれていない'
    if (threatened(ctx.state).length !== 1) return 'ねらわれている駒が1つでない'
    const free = hangingPieces(ctx.state, G)
    if (free.length !== 1 || !samePos(free[0], p.attacker))
      return 'タダで取れる駒が、ねらってきた駒だけでない'
    if (ctx.legal.filter((m) => isCapture(m, ctx)).length > 3) return '取れる手が多すぎる'
    // タダで取れる（解説の「◯点の得」と同じになる）
    const a = typeAt(ctx, p.attacker)
    if (!correct.every((m) => moveGain(ctx.state, m) === v(a)))
      return 'ねらってきた駒をタダで取れない'
    // 取らずに、タダで成りこめる手（角成・飛成）があると、そちらもよい手になる
    if (ctx.legal.some((m) => isPromotion(m) && !isCapture(m, ctx) && moveGain(ctx.state, m) >= 0))
      return 'タダで成りこめる手がある'
    return null
  },
  meta: (): BestGainMeta => ({ kind: 'best-gain' }),
  instruction: (ctx, p) =>
    `相手の${label(typeAt(ctx, p.attacker))}が、${label(typeAt(ctx, p.target))}をねらっているにゃ。逃げるより得な手があるにゃ。いちばん得な手を指すにゃ！`,
  explanation: (ctx, p) => {
    const a = typeAt(ctx, p.attacker)
    return `ねらってきた${label(a)}は、どの駒にも守られていない「浮き駒」にゃ。タダで取れば、守りながら${v(a)}点の得にゃ。ねらわれたら、逃げる前に「取れないか」も見るにゃ。`
  },
})

// =============================================================================
// 守る: 取られないようにする
// =============================================================================

export type DefendKind = 'escape' | 'himo' | 'find'

const DEFEND_TEXT: Record<DefendKind, { id: string; description: string }> = {
  escape: {
    id: 'defend-escape',
    description:
      '自分の駒が、相手の安い駒にねらわれている。取られない所へ逃げれば正解（逃げ先にも相手の利きがあるマスがある）',
  },
  himo: {
    id: 'defend-himo',
    description:
      '自分の駒が、相手の大駒にねらわれていて、逃げられない。ほかの駒を動かして、ひもを付ければ正解（取られても取り返せる）',
  },
  find: {
    id: 'defend-find',
    description:
      '自分の駒が3枚。そのうち1枚が相手にねらわれている。それを見つけて、取られないようにすれば正解',
  },
}

/** 指したあと、相手が取り合いで得をできない（駒の損得が 0 以上） */
const safe = (ctx: PatternContext, m: LegalMove) => moveGain(ctx.state, m) >= 0

/**
 * ひもで守る問題で、ねらわれた駒を逃がすとなぜだめかを、逃げ先ごとに盤から言う
 * （「逃げても助からない」と決めつけない。逃げ先が相手に利いている・逃げると別の駒が取られる）
 */
function himoEscapeText(ctx: PatternContext, target: Position): string | null {
  const t = label(typeAt(ctx, target))
  const direct: string[] = []
  const exposed = new Map<string, string[]>()
  for (const m of ctx.legal) {
    if (!(m.move.type === 'move' && samePos(m.move.from, target))) continue
    const after = { ...applyMove(ctx.state, m.move), turn: G }
    const hang = hangingPieces(after, S)
    if (hang.some((x) => samePos(x, m.move.to))) direct.push(squareName(m.move.to))
    else if (hang.length > 0) {
      const other = label(after.board[hang[0].row][hang[0].col]?.type ?? 'fu')
      exposed.set(other, [...(exposed.get(other) ?? []), squareName(m.move.to)])
    } else return null
  }
  const parts: string[] = []
  if (direct.length > 0)
    parts.push(`${t}は${[...new Set(direct)].join('・')}へ逃げても、相手の駒に取られるにゃ。`)
  for (const [other, sqs] of exposed)
    parts.push(`${[...new Set(sqs)].join('・')}へ逃げると、こんどは${other}が取られてしまうにゃ。`)
  return parts.join('')
}

/** 相手にねらわれている自分の駒を、取られないようにする */
export function defend(kind: DefendKind): Pattern {
  return rulePattern<{ target: Position; attacker: Position }>({
    id: DEFEND_TEXT[kind].id,
    description: DEFEND_TEXT[kind].description,
    promotion: 'allow',
    sample: (rng) => {
      const placements: Placement[] = []
      let tType: PieceType
      let t: Position
      let a: Position
      if (kind === 'himo') {
        // ねらわれる駒（安め）と、遠くからねらう相手の大駒
        tType = rng.pick<PieceType>(['gin', 'kin', 'kei', 'kyo'])
        t = cell(rng, [4, 7], [0, 8])
        placements.push({ type: tType, owner: S, pos: t })
        const aType = rng.pick<PieceType>(['hi', 'kaku'])
        const dirs =
          aType === 'hi'
            ? [DIRS.front, DIRS.left, DIRS.right]
            : [DIRS.frontLeft, DIRS.frontRight, DIRS.backLeft, DIRS.backRight]
        const ray0 = line(t, rng.pick(dirs), placements).filter((q) => !occupied(placements, q))
        const far = ray0.filter(
          (q) => Math.max(Math.abs(q.row - t.row), Math.abs(q.col - t.col)) >= 2,
        )
        a = pickOr(rng, far, sq(-1, -1))
        placements.push({ type: aType, owner: G, pos: a })
        // まわりの味方（逃げ道をふさぐ・ひもを付けられる駒）
        addAround(rng, placements, t, S, ['fu', 'gin', 'kin', 'kei'], rng.int(2, 3), 2)
        addAround(rng, placements, t, G, ['fu', 'gin', 'kin'], rng.int(0, 1), 3)
      } else {
        // ねらわれる駒（高め）と、すぐ近くからねらう相手の安い駒
        const own: PieceType[] = ['gin', 'kin', 'kaku', 'hi']
        tType = rng.pick(own)
        t = cell(rng, [3, 7], [0, 8])
        placements.push({ type: tType, owner: S, pos: t })
        const aType = rng.pick<PieceType>(
          (['fu', 'kei', 'gin', 'kin', 'kyo'] as PieceType[]).filter((x) => v(x) < v(tType)),
        )
        a = pickSquare(
          rng,
          (q) =>
            !occupied(placements, q) && q.row >= 1 && reach(aType, q, G).some((x) => samePos(x, t)),
        )
        placements.push({ type: aType, owner: G, pos: a })
        // ねらってきた駒を守る相手の駒（取ると取り返される）
        if (inBoard(a) && rng.next() < 0.7) {
          const gType = rng.pick<PieceType>(['kin', 'gin', 'fu'])
          const g = pickSquare(
            rng,
            (q) =>
              !occupied(placements, q) &&
              q.row <= 6 &&
              reach(gType, q, G).some((x) => samePos(x, a)),
          )
          placements.push({ type: gType, owner: G, pos: g })
        }
        // 逃げ先をねらう相手の駒
        addAround(rng, placements, t, G, ['fu', 'gin', 'kin', 'kei'], rng.int(1, 2), 2)
        if (kind === 'find') {
          // ねらわれていない自分の駒を2枚
          for (let i = 0; i < 2; i++) {
            const type = rng.pick<PieceType>(['gin', 'kin', 'kaku', 'hi', 'kei'])
            const at = pickSquare(
              rng,
              (q) =>
                !occupied(placements, q) &&
                q.row >= 4 &&
                q.row <= 8 &&
                Math.max(Math.abs(q.row - t.row), Math.abs(q.col - t.col)) >= 2,
            )
            placements.push({ type, owner: S, pos: at })
          }
        } else {
          addAround(rng, placements, t, S, ['fu', 'gin', 'kin'], rng.int(0, 1), 3)
        }
      }
      return { placements, subject: t, params: { target: t, attacker: a } }
    },
    correct: (m, ctx) => safe(ctx, m),
    check: (ctx, p, correct) => {
      const hit = threatened(ctx.state)
      if (hit.length !== 1 || !samePos(hit[0], p.target)) return 'ねらわれている駒が主役の1枚でない'
      if (!coveredBy(ctx.placements, p.target, G)) return '主役の駒がねらわれていない'
      if (!coveringPieces(ctx.state.board, p.target, G).some((x) => samePos(x, p.attacker)))
        return 'ねらっている駒が決めた駒でない'
      if (threat(ctx.state) < 2) return 'ねらわれても損が小さい'
      if (exchangeOn(ctx.state, p.target, G) < 2) return 'ねらわれた駒を取られても損が小さい'
      if (hangingPieces(ctx.state, G).length > 0) return 'タダで取れる相手の駒がある'
      // 取って得をする手がない（守る問題にする）
      if (Math.max(...gains(ctx)) > 0) return '取って得をする手がある'
      const own = (m: LegalMove) => movesFrom(m, p.target)
      const wrongOwn = ctx.legal.filter((m) => own(m) && !safe(ctx, m))
      if (kind === 'escape') {
        if (!correct.every(own)) return '逃げる手のほかにも正解がある'
        if (wrongOwn.length === 0) return '逃げ先に、相手の利きがあるマスがない'
        if (correct.length > 4) return '正解の手が多すぎる'
      }
      if (kind === 'himo') {
        if (correct.some(own)) return '逃げても助かる'
        if (himoEscapeText(ctx, p.target) === null) return '逃げるとなぜだめかを、盤で言えない'
        // 正解はどれも、ねらわれた駒にひもを付ける手（間に駒を入れる手は使わない）
        const himo = correct.every((m) => {
          const after = { ...ctx.state, board: ctx.state.board.map((r) => [...r]) }
          const from = m.move.type === 'move' ? m.move.from : null
          const piece = from ? ctx.state.board[from.row][from.col] : null
          if (!from || !piece) return false
          after.board[from.row][from.col] = null
          after.board[m.move.to.row][m.move.to.col] = piece
          return coveringPieces(after.board, p.target, S).length > 0
        })
        if (!himo) return 'ひもを付ける手のほかにも正解がある'
        if (coveringPieces(ctx.state.board, p.target, S).length > 0)
          return '最初からひもが付いている'
        if (correct.length > 4) return '正解の手が多すぎる'
      }
      if (kind === 'find') {
        if (ctx.placements.filter((x) => x.owner === S).length !== 3) return '自分の駒が3枚でない'
        if (correct.length > 6) return '正解の手が多すぎる'
      }
      if (correct.length * 2 > ctx.legal.length) return '正解の手が多すぎる（半分より多い）'
      return null
    },
    meta: (): DefendMeta => ({ kind: 'defend' }),
    instruction: (ctx, p) => {
      const t = label(typeAt(ctx, p.target))
      const a = label(typeAt(ctx, p.attacker))
      if (kind === 'escape')
        return `相手の${a}が、${t}をねらっているにゃ。${t}を、取られない所へ逃がすにゃ！`
      if (kind === 'himo')
        return `相手の${a}が、${t}をねらっているにゃ。${t}を逃がすより、ほかの駒でひもを付けて守るほうがいいにゃ。どう守るかな？`
      return '相手の駒が、こちらのどれかの駒をねらっているにゃ。ねらわれている駒を見つけて、取られないようにするにゃ！'
    },
    explanation: (ctx, p, correct) => {
      const t = label(typeAt(ctx, p.target))
      const a = label(typeAt(ctx, p.attacker))
      if (kind === 'escape')
        return `${a}に取られる前に、${t}を逃がしたにゃ。逃げる先が、ほかの相手の駒にねらわれていないかも見るにゃ。`
      if (kind === 'himo')
        return `${himoEscapeText(ctx, p.target) ?? ''}ひもが付いていれば、${a}で${t}を取られても取り返せるにゃ。${a}の方が高い駒だから、相手は取れなくなるにゃ。`
      const movers = new Set(correct.map((m) => moverOf(ctx, m)))
      return `ねらわれていたのは${t}にゃ。${[...movers].map(label).join('や')}を動かせば、取られないにゃ。相手の番だったら何を取るか、いつも考えるにゃ。`
    },
  })
}
