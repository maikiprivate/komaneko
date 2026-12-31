/**
 * コース「序盤と作戦」のユニット「攻めと守りの考え方」で使う指す問題の型
 *
 * 棒銀などの決まった形にはしない。駒をばらばらに置いた局面で、指針だけで正解が決まるようにする。
 *   - kazuCapture  … 数の攻め: 取れる歩が2つ。攻める駒が守る駒より多いほうを取る（もう一方は1枚と1枚で、取ると損）
 *   - addAttacker  … 攻めの数を足す: 1枚と1枚でねらい合う歩に、攻めの駒を1枚足して数で勝つ
 *   - pawnBreak    … 歩で突破口を作る: 歩をぶつける。取られても取り返せる（守りより攻めが多い）歩を突く
 *   - addDefender  … 守りの駒を足す: ねらわれている駒に、ほかの駒で守りを足す（取られても取り返せる形にする）
 *   - safePromote  … 攻めのゴール: 大駒を、取られないマスに成りこむ
 *
 * 「利いている駒の数」は、そのマスに動ける（取れる）駒の数（sonPatterns.ts の coveringPieces）。
 * 正解は数の比べ方と、駒の損得の浅い読み（material.ts）で決める。手で書かない。
 * 型の意図は meta に書き、テスト（appCheck.ts の BY_META）が生成とは別にアプリ側のルールで確かめる。
 * 玉は置かない（王手が出ると、考え方の問題でなくなるため）。
 */

import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import type { BoardState, PieceType, Position } from '../../../src/lib/shogi/types'
import { type Placement, samePos } from '../board'
import type { LegalMove, PatternContext } from '../generator'
import { exchange, moveGain } from '../material'
import type { Rng } from '../rng'
import { PIECE_VALUES } from '../tactics'
import { reach } from './pieceMoves'
import { PIECE_LABEL, isCapture, isPromotion, movesFrom, rulePattern, sq } from './rule'
import { coveringPieces, exchangeOn } from './sonPatterns'

const S = 'sente' as const
const G = 'gote' as const
const label = (t: PieceType) => PIECE_LABEL[t]
const v = (t: PieceType) => PIECE_VALUES[t]

// =============================================================================
// meta（テストがアプリ側のルールで確かめ直す）
// =============================================================================

/** 取る手のうち、取るマスに利いている自分の駒が相手の駒より多く、駒の損得がいちばん大きい手 */
export interface KazuCaptureMeta {
  kind: 'kazu-capture'
}
/** 取らない手で、指したあと square に利いている自分の駒が相手の駒より多くなり、相手が取り合いで得をできない手 */
export interface AddAttackerMeta {
  kind: 'add-attacker'
  square: Position
}
/** 歩を相手の駒にぶつける手で、そのマスに利いている自分の駒が相手の駒以上あり、駒を損しない手 */
export interface PawnBreakMeta {
  kind: 'pawn-break'
}
/** square の駒を動かさず、取らずに、square に利く自分の駒を足して、相手が取り合いで得をできなくなる手 */
export interface AddDefenderMeta {
  kind: 'add-defender'
  square: Position
}
/** 飛車・角を成る手で、駒を損しない（成った駒を取られない）手 */
export interface SafePromoteMeta {
  kind: 'safe-promote'
}

// =============================================================================
// 部品
// =============================================================================

const occupied = (placements: Placement[], p: Position) => placements.some((x) => samePos(x.pos, p))

/** 先手の手を指した局面 */
const after = (ctx: PatternContext, m: LegalMove): BoardState =>
  applyMove({ ...ctx.state, turn: S }, m.move)

/** マス p に利いている owner の駒の数 */
const countOn = (state: BoardState, p: Position, owner: 'sente' | 'gote') =>
  coveringPieces(state.board, p, owner).length

/** 相手の番だったら、取り合いでいくら得できるか（相手から見て） */
const goteGain = (state: BoardState) => exchange({ ...state, turn: G }, G)

const typeAt = (state: BoardState, p: Position): PieceType => {
  const piece = state.board[p.row][p.col]
  if (!piece) throw new Error('駒がない')
  return piece.type
}

/** 動かす駒の種類 */
const moverOf = (ctx: PatternContext, m: LegalMove): PieceType =>
  m.move.type === 'drop' ? m.move.piece : typeAt(ctx.state, m.move.from)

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
  rowOk: (row: number) => boolean,
): Position {
  const at = pickSquare(
    rng,
    placements,
    (q) => rowOk(q.row) && reach(type, q, owner).some((x) => samePos(x, target)),
  )
  placements.push({ type, owner, pos: at })
  return at
}

/** 1手動くと target に利く（いまは利かない）先手の駒を置く */
function placeHelper(
  rng: Rng,
  placements: Placement[],
  target: Position,
  type: PieceType,
): Position {
  // 行き先: target に利くマス
  const dest = pickSquare(
    rng,
    placements,
    (d) => senteRowOk(type, d.row) && reach(type, d).some((x) => samePos(x, target)),
  )
  if (dest.row < 0) return dest
  // 元のマス: dest に動けて、target には利かない
  return placeCovering(
    rng,
    placements,
    dest,
    S,
    type,
    (row) => row >= 5 && row <= 8 && senteRowOk(type, row),
  )
}

/** 関係のない自分の駒を、自陣の奥に1枚置く（間違える手を増やす） */
function placeDecoy(rng: Rng, placements: Placement[]): void {
  const type = rng.pick<PieceType>(['kin', 'gin'])
  placements.push({ type, owner: S, pos: pickSquare(rng, placements, (q) => q.row >= 7) })
}

const gainsOf = (ctx: PatternContext) => ctx.legal.map((m) => moveGain(ctx.state, m))

// =============================================================================
// 数の攻め: 攻める駒が多いほうの歩を取る
// =============================================================================

export const kazuCapture = rulePattern<{ win: Position; lose: Position; loser: Position }>({
  id: 'kangae-kazu',
  material: true,
  description:
    '取れる歩が2つ。片方は攻める駒2枚・守る駒1枚、もう片方は1枚と1枚。攻めの数が多いほうを取ると得、もう一方は取ると損',
  sample: (rng) => {
    const left = rng.next() < 0.5
    const win = sq(rng.int(3, 4), left ? rng.int(0, 3) : rng.int(5, 8))
    const lose = sq(rng.int(3, 4), left ? rng.int(5, 8) : rng.int(0, 3))
    const placements: Placement[] = [
      { type: 'fu', owner: G, pos: win },
      { type: 'fu', owner: G, pos: lose },
    ]
    for (const t of [win, lose])
      placeCovering(rng, placements, t, G, rng.pick<PieceType>(['kin', 'gin']), (r) => r <= t.row)
    // 攻める駒: 勝つほうに2枚（ちがう種類）、負けるほうに1枚（歩より高い駒）
    const [a1, a2] = rng.pick<[PieceType, PieceType]>([
      ['fu', 'gin'],
      ['fu', 'kin'],
      ['fu', 'kei'],
      ['gin', 'kei'],
      ['kin', 'kei'],
      ['gin', 'kin'],
    ])
    const first = placeCovering(rng, placements, win, S, a1, (r) => senteRowOk(a1, r))
    placeCovering(rng, placements, win, S, a2, (r) => senteRowOk(a2, r))
    const lt = rng.pick<PieceType>(['gin', 'kin'])
    const loser = placeCovering(rng, placements, lose, S, lt, (r) => senteRowOk(lt, r))
    if (rng.next() < 0.5) placeDecoy(rng, placements)
    return { placements, subject: first, params: { win, lose, loser } }
  },
  correct: (m, ctx) => isCapture(m, ctx) && moveGain(ctx.state, m) === Math.max(...gainsOf(ctx)),
  maxCorrect: 2,
  check: (ctx, p, correct) => {
    const caps = ctx.legal.filter((m) => isCapture(m, ctx))
    const targets = new Set(caps.map((m) => `${m.move.to.row},${m.move.to.col}`))
    if (targets.size !== 2) return '取れる駒が2つでない'
    const s = ctx.state
    if (countOn(s, p.win, S) !== 2 || countOn(s, p.win, G) !== 1) return '勝つほうが2枚と1枚でない'
    if (countOn(s, p.lose, S) !== 1 || countOn(s, p.lose, G) !== 1)
      return '負けるほうが1枚と1枚でない'
    const toWin = caps.filter((m) => samePos(m.move.to, p.win))
    if (correct.length !== toWin.length || !correct.every((m) => samePos(m.move.to, p.win)))
      return '勝つほうを取る手のどれもが正解、になっていない'
    if (!correct.every((m) => moveGain(s, m) === v('fu'))) return '正解の手が歩1枚の得でない'
    if (!caps.filter((m) => samePos(m.move.to, p.lose)).every((m) => moveGain(s, m) < 0))
      return '負けるほうを取る手が損にならない'
    if (goteGain(s) > 0) return '最初から相手にねらわれている駒がある'
    return null
  },
  meta: (): KazuCaptureMeta => ({ kind: 'kazu-capture' }),
  instruction: () =>
    '相手の歩が2つ取れるにゃ。数の攻めにゃ。攻める駒の数が、守る駒より多いほうの歩を取るにゃ！',
  explanation: (ctx, p) =>
    `攻める駒が2枚、守る駒が1枚の歩を取ったにゃ。取り返されても、もう1枚で取り返せるにゃ。もう一方の歩は1枚と1枚なので、取ると${label(typeAt(ctx.state, p.loser))}を取られて損をするにゃ。`,
})

// =============================================================================
// 攻めの数を足す
// =============================================================================

/** 取らずに指して、target に利く自分の駒が相手の駒より多くなり、相手が取り合いで得をできない */
function addsAttacker(ctx: PatternContext, m: LegalMove, target: Position): boolean {
  if (isCapture(m, ctx)) return false
  const next = after(ctx, m)
  return countOn(next, target, S) > countOn(next, target, G) && goteGain(next) === 0
}

export const addAttacker = rulePattern<{ target: Position }>({
  id: 'kangae-tasu',
  description:
    '相手の歩を、攻める駒1枚と守る駒1枚でねらい合っている。いま取ると損。攻めの駒をもう1枚足して、数で勝つ（足した駒は取られない）',
  sample: (rng) => {
    const target = sq(rng.int(3, 4), rng.int(1, 7))
    const placements: Placement[] = [{ type: 'fu', owner: G, pos: target }]
    placeCovering(
      rng,
      placements,
      target,
      G,
      rng.pick<PieceType>(['kin', 'gin']),
      (r) => r <= target.row,
    )
    const at = rng.pick<PieceType>(['gin', 'kin'])
    placeCovering(rng, placements, target, S, at, (r) => senteRowOk(at, r))
    const helper = placeHelper(rng, placements, target, rng.pick<PieceType>(['gin', 'kin', 'kei']))
    placeDecoy(rng, placements)
    return { placements, subject: helper, params: { target } }
  },
  correct: (m, ctx, p) => addsAttacker(ctx, m, p.target),
  maxCorrect: 3,
  check: (ctx, p, correct) => {
    const s = ctx.state
    if (countOn(s, p.target, S) !== 1 || countOn(s, p.target, G) !== 1)
      return 'はじめが1枚と1枚でない'
    if (Math.max(...gainsOf(ctx)) > 0) return 'はじめから得をする手がある'
    if (goteGain(s) > 0) return '最初から相手にねらわれている駒がある'
    // 足したあとは、取り合いで得をする（数で勝つ）
    if (!correct.every((m) => exchangeOn(after(ctx, m), p.target, S) > 0))
      return '足したあとに取っても得をしない'
    if (new Set(correct.map((m) => moverOf(ctx, m))).size !== 1) return '足す駒が1種類でない'
    return null
  },
  meta: (_ctx, p): AddAttackerMeta => ({ kind: 'add-attacker', square: p.target }),
  instruction: () =>
    'ねらっている相手の歩は、攻める駒1枚と守る駒1枚にゃ。いま取ると損にゃ。攻めの駒を1枚足して、数で勝つにゃ！',
  explanation: (ctx, _p, correct) =>
    `${label(moverOf(ctx, correct[0]))}を足して、攻める駒が2枚、守る駒が1枚になったにゃ。次に歩を取れば、取り返されても、もう1枚で取り返せるにゃ。`,
})

// =============================================================================
// 歩で突破口を作る
// =============================================================================

/** 歩を前に進めて、すぐ前の相手の駒にぶつける手か */
function pawnContact(ctx: PatternContext, m: LegalMove): boolean {
  if (m.move.type !== 'move' || moverOf(ctx, m) !== 'fu') return false
  const front = m.move.to.row - 1
  return front >= 0 && ctx.state.board[front][m.move.to.col]?.owner === G
}

/** 歩をぶつけて、そのマスに利く自分の駒が相手の駒以上あり、駒を損しない */
function goodBreak(ctx: PatternContext, m: LegalMove): boolean {
  if (!pawnContact(ctx, m) || moveGain(ctx.state, m) < 0) return false
  const next = after(ctx, m)
  return countOn(next, m.move.to, S) >= countOn(next, m.move.to, G)
}

export const pawnBreak = rulePattern<{ good: Position; files: number[] }>({
  id: 'kangae-tsuki',
  description:
    '歩が2〜3本、相手の歩の2つ前にいる。どれも突くとぶつかる。取られても取り返せる（守りより攻めが多い）歩は1本だけ',
  // 歩をぶつけて交換する問題なので、駒得は求めない（損をしないこと・ほかに駒得の手がないことは見る）
  soundness: ['loss', 'mated', 'coop', 'better', 'mate', 'engine'],
  sample: (rng) => {
    const n = rng.int(2, 3)
    const files: number[] = []
    while (files.length < n) {
      const c = rng.int(0, 8)
      if (files.every((f) => Math.abs(f - c) >= 2)) files.push(c)
    }
    const placements: Placement[] = []
    for (const c of files) {
      placements.push({ type: 'fu', owner: G, pos: sq(3, c) })
      placements.push({ type: 'fu', owner: S, pos: sq(5, c) })
    }
    const goodFile = rng.pick(files)
    const good = sq(5, goodFile)
    // 突破できる歩: ぶつけたマスに、うしろから利く自分の駒を1枚
    const bt = rng.pick<PieceType>(['gin', 'kin', 'kei'])
    placeCovering(rng, placements, sq(4, goodFile), S, bt, (r) => senteRowOk(bt, r))
    // ほかの歩: 相手の守りが多い（相手の駒をもう1枚足す。自分の駒を足すこともある）
    for (const c of files.filter((f) => f !== goodFile)) {
      placeCovering(
        rng,
        placements,
        sq(4, c),
        G,
        rng.pick<PieceType>(['kin', 'gin']),
        (r) => r <= 3,
      )
      if (rng.next() < 0.5) {
        const t = rng.pick<PieceType>(['gin', 'kin'])
        placeCovering(rng, placements, sq(4, c), S, t, (r) => senteRowOk(t, r))
      }
    }
    if (rng.next() < 0.5) placeDecoy(rng, placements)
    return { placements, subject: good, params: { good, files } }
  },
  correct: (m, ctx) => goodBreak(ctx, m),
  maxCorrect: 1,
  check: (ctx, p, correct) => {
    if (!movesFrom(correct[0], p.good)) return '正解が、突破できる歩でない'
    const contacts = ctx.legal.filter((m) => pawnContact(ctx, m))
    if (contacts.length !== p.files.length) return 'ぶつけられる歩の数が合わない'
    if (!contacts.filter((m) => !goodBreak(ctx, m)).every((m) => moveGain(ctx.state, m) < 0))
      return 'ほかの歩をぶつけても損をしない'
    if (Math.max(...gainsOf(ctx)) > 0) return 'はじめから得をする手がある'
    if (goteGain(ctx.state) > 0) return '最初から相手にねらわれている駒がある'
    return null
  },
  meta: (): PawnBreakMeta => ({ kind: 'pawn-break' }),
  instruction: () =>
    '歩をぶつけて、突破口を作るにゃ！取られても取り返せる歩を選んで、1つ前に突くにゃ。',
  explanation: (ctx, _p, correct) => {
    const next = after(ctx, correct[0])
    const [b] = coveringPieces(next.board, correct[0].move.to, S)
    return `この歩は、取られても${label(typeAt(next, b))}で取り返せるにゃ。歩を取り替えると、攻めの道が開くにゃ。ほかの歩は、相手の守りのほうが多くて、取られて損をするにゃ。`
  },
})

// =============================================================================
// 守りの駒を足す
// =============================================================================

/** square の駒を動かさず、取らずに、square に利く自分の駒を足して、相手が取り合いで得をできなくなる */
function addsDefender(ctx: PatternContext, m: LegalMove, square: Position): boolean {
  if (movesFrom(m, square) || isCapture(m, ctx)) return false
  const next = after(ctx, m)
  return (
    countOn(next, square, S) > countOn(ctx.state, square, S) &&
    countOn(next, square, S) >= countOn(next, square, G) &&
    goteGain(next) === 0
  )
}

export const addDefender = rulePattern<{ target: Position }>({
  id: 'kangae-mamoru',
  description:
    '自分の銀（歩）が、横かうしろから相手の金にねらわれていて、守りの駒が0枚（取られて損）。ほかの駒を動かして守りを足し、取られても取り返せる形にする',
  sample: (rng) => {
    // ねらわれる駒は銀か歩。ねらう相手の金は、横かうしろ（その駒では取り返せない所）から利かせる。
    // 金は銀・歩より高いので、守りを足せば取ってこない
    const tt = rng.pick<PieceType>(['gin', 'fu'])
    const target = sq(rng.int(4, 6), rng.int(1, 7))
    const placements: Placement[] = [{ type: tt, owner: S, pos: target }]
    const side = rng.pick([
      sq(target.row, target.col - 1),
      sq(target.row, target.col + 1),
      sq(target.row + 1, target.col),
    ])
    placements.push({ type: 'kin', owner: G, pos: side })
    const helper = placeHelper(rng, placements, target, rng.pick<PieceType>(['gin', 'kin']))
    placeDecoy(rng, placements)
    return { placements, subject: helper, params: { target } }
  },
  correct: (m, ctx, p) => addsDefender(ctx, m, p.target),
  maxCorrect: 3,
  check: (ctx, p, correct) => {
    const s = ctx.state
    if (countOn(s, p.target, S) !== 0 || countOn(s, p.target, G) !== 1)
      return 'はじめが守り0枚・攻め1枚でない'
    if (goteGain(s) <= 0) return 'はじめから取られない'
    if (ctx.legal.some((m) => isCapture(m, ctx))) return '相手の駒を取れる'
    if (new Set(correct.map((m) => moverOf(ctx, m))).size !== 1) return '足す駒が1種類でない'
    return null
  },
  meta: (_ctx, p): AddDefenderMeta => ({ kind: 'add-defender', square: p.target }),
  instruction: (ctx, p) =>
    `自分の${label(typeAt(ctx.state, p.target))}が、相手にねらわれているにゃ。逃げずに、ほかの駒で守りの駒を足すにゃ！`,
  explanation: (ctx, p, correct) =>
    `${label(moverOf(ctx, correct[0]))}を動かして、ねらわれた${label(typeAt(ctx.state, p.target))}に守りの駒を足したにゃ。取られても取り返せるので、相手は取りにくいにゃ。`,
})

// =============================================================================
// 攻めのゴール: 大駒を、取られないマスに成りこむ
// =============================================================================

const isMajor = (t: PieceType) => t === 'hi' || t === 'kaku'

/** 飛車・角を成る手で、駒を損しない */
function safePromotion(ctx: PatternContext, m: LegalMove): boolean {
  return (
    isPromotion(m) &&
    m.move.type === 'move' &&
    isMajor(moverOf(ctx, m)) &&
    moveGain(ctx.state, m) >= 0
  )
}

export const safePromote = rulePattern<{ major: Position }>({
  id: 'kangae-nari',
  promotion: 'allow',
  description:
    '飛車（角）が敵陣に入れる。成れるマスのうち、相手の駒が利いていて取られるマスと、取られないマスがある。取られないマスに成る',
  sample: (rng) => {
    const type = rng.pick<PieceType>(['hi', 'kaku'])
    const major = sq(rng.int(4, 6), rng.int(1, 7))
    const placements: Placement[] = [{ type, owner: S, pos: major }]
    // 敵陣を守る相手の駒を2〜3枚
    const n = rng.int(2, 3)
    for (let i = 0; i < n; i++) {
      const t = rng.pick<PieceType>(['kin', 'gin', 'fu'])
      placements.push({
        type: t,
        owner: G,
        pos: pickSquare(rng, placements, (q) => q.row <= 2 && (t !== 'fu' || q.row >= 1)),
      })
    }
    placeDecoy(rng, placements)
    return { placements, subject: major, params: { major } }
  },
  correct: (m, ctx) => safePromotion(ctx, m),
  maxCorrect: 3,
  check: (ctx, _p, correct) => {
    const promos = ctx.legal.filter((m) => isPromotion(m) && isMajor(moverOf(ctx, m)))
    if (promos.length < correct.length + 2) return '取られる成りが少ない'
    if (ctx.legal.some((m) => !isPromotion(m) && moveGain(ctx.state, m) > 0))
      return '成らずに得をする手がある'
    if (goteGain(ctx.state) > 0) return '最初から相手にねらわれている駒がある'
    if (ctx.legal.some((m) => isPromotion(m) && !isMajor(moverOf(ctx, m))))
      return '大駒でない駒が成れる'
    return null
  },
  meta: (): SafePromoteMeta => ({ kind: 'safe-promote' }),
  instruction: (ctx, p) => {
    const t = typeAt(ctx.state, p.major)
    return `${label(t)}を、相手に取られないマスに成りこむにゃ！${t === 'hi' ? '龍' : '馬'}を作るのが、攻めのゴールにゃ。`
  },
  explanation: (ctx, p) => {
    const t = typeAt(ctx.state, p.major)
    return `${label(t)}が成って、${t === 'hi' ? '龍' : '馬'}になったにゃ。相手の駒が利いているマスに成ると、取られて大損にゃ。成りこむ前に、そのマスの利きを見るにゃ。`
  },
})
