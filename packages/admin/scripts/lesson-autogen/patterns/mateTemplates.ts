/**
 * 1手詰めの型（型から直接作る）
 *
 * 玉の位置と、詰ませ方の「形」（頭金・腹金・桂・香・飛車・角…）ごとに、
 *   1. 相手の玉と、形に必要な駒（持ち駒か盤上の駒）を置く
 *   2. まわりに、こちらの駒・相手の駒を少しランダムに足す
 *   3. 合法手を全部指してみて、詰む手（指した後に相手が王手で、逃げる手がない）を調べる
 *   4. 詰ませ方が1つ（成る/成らないのちがいだけなら1つとみなす）で、その手が形どおりなら採用
 * 正解は詰む手すべて（手で書かない）。
 */

import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { isCheck, isCheckmate } from '../../../src/lib/shogi/rules'
import type { CapturedPieces, PieceType, Position } from '../../../src/lib/shogi/types'
import { type Placement, inBoard } from '../board'
import type { LegalMove, Pattern, PatternContext } from '../generator'
import type { Rng } from '../rng'
import { MATE3_SOURCES, deriveMate1 } from './mate'
import { PIECE_LABEL, add, isDrop, rulePattern, sq } from './rule'

const S = 'sente' as const
const G = 'gote' as const

/** meta: 指した後に相手の玉が詰んでいる手が正解 */
export interface MateMeta {
  kind: 'mate'
}

export function mates(ctx: PatternContext, m: LegalMove): boolean {
  const next = applyMove(ctx.state, m.move)
  return isCheck(next.board, G) && isCheckmate(next, G)
}

/** 手の「考え方」（成る/成らないのちがいはまとめる） */
function idea(m: LegalMove): string {
  return m.move.type === 'drop'
    ? `drop-${m.move.piece}-${m.move.to.row},${m.move.to.col}`
    : `move-${m.move.from.row},${m.move.from.col}-${m.move.to.row},${m.move.to.col}`
}

/** 動かす駒・打つ駒の種類 */
function pieceOf(ctx: PatternContext, m: LegalMove): PieceType | undefined {
  return m.move.type === 'drop'
    ? m.move.piece
    : ctx.state.board[m.move.from.row][m.move.from.col]?.type
}

interface Extra {
  types: PieceType[]
  /** 玉からの相対位置の範囲 [行の最小, 行の最大], [列の最小, 列の最大] */
  rows: [number, number]
  cols: [number, number]
  count: [number, number]
}

interface MateSpec {
  id: string
  description: string
  /** 玉の段 */
  kingRows: [number, number]
  /** 玉の筋（0 = ９筋 … 8 = １筋） */
  kingCols?: [number, number]
  /** 形に必要な駒（玉からの相対位置）と持ち駒 */
  core(rng: Rng, king: Position): { placements: Placement[]; hand?: CapturedPieces }
  /** まわりに足すこちらの駒 */
  own?: Extra
  /** まわりに足す相手の駒 */
  defenders?: Extra
  /** 詰む手が形どおりか */
  intended(m: LegalMove, ctx: PatternContext, king: Position): boolean
  /** 同じ考え方の詰ませ方がいくつまでならよいか（香・飛車を遠くから打つなど。既定 1） */
  maxIdeas?: number
  explanation(ctx: PatternContext, correct: LegalMove[]): string
}

function addExtras(
  rng: Rng,
  king: Position,
  extra: Extra | undefined,
  owner: 'sente' | 'gote',
  placements: Placement[],
) {
  if (!extra) return
  const n = rng.int(extra.count[0], extra.count[1])
  for (let i = 0; i < n; i++) {
    const type = rng.pick(extra.types)
    // 盤の中の空いたマスが見つかるまで選び直す（見つからなければ置かない）
    for (let tries = 0; tries < 10; tries++) {
      const pos = add(
        king,
        rng.int(extra.rows[0], extra.rows[1]),
        rng.int(extra.cols[0], extra.cols[1]),
      )
      if (!inBoard(pos) || placements.some((p) => p.pos.row === pos.row && p.pos.col === pos.col)) {
        continue
      }
      placements.push({ type, owner, pos })
      break
    }
  }
}

export function matePattern(spec: MateSpec): Pattern {
  return rulePattern<{ king: Position }>({
    id: spec.id,
    description: spec.description,
    promotion: 'allow',
    maxCorrect: 2 * (spec.maxIdeas ?? 1),
    sample: (rng) => {
      const kc = spec.kingCols ?? [0, 8]
      const king = sq(rng.int(spec.kingRows[0], spec.kingRows[1]), rng.int(kc[0], kc[1]))
      const { placements: core, hand = {} } = spec.core(rng, king)
      const placements: Placement[] = [{ type: 'ou', owner: G, pos: king }, ...core]
      addExtras(rng, king, spec.own, S, placements)
      addExtras(rng, king, spec.defenders, G, placements)
      return { placements, subject: king, hand, params: { king } }
    },
    correct: (m, ctx) => mates(ctx, m),
    check: (ctx, p, correct) => {
      const ideas = new Set(correct.map(idea))
      if (ideas.size > (spec.maxIdeas ?? 1)) return '詰ませ方が多すぎる'
      if (new Set(correct.map((m) => pieceOf(ctx, m))).size !== 1) return '詰ませる駒が1種類でない'
      if (!correct.every((m) => spec.intended(m, ctx, p.king))) return '詰ませ方が形どおりでない'
      // 王手になる手がほかにもある（王手をかけるだけでは正解にならない）
      const checks = ctx.legal.filter((m) => isCheck(applyMove(ctx.state, m.move).board, G))
      if (checks.length <= correct.length) return '王手になる手が正解の手しかない'
      return null
    },
    meta: (): MateMeta => ({ kind: 'mate' }),
    instruction: (ctx) =>
      Object.values(ctx.state.capturedPieces.sente).some((n) => (n ?? 0) > 0)
        ? '1手で相手の玉を詰ませるにゃ！持ち駒も使えるにゃ。'
        : '1手で相手の玉を詰ませるにゃ！',
    explanation: (ctx, _p, correct) => spec.explanation(ctx, correct),
  })
}

/**
 * 詰ませる駒を、持ち駒にするか（確率 pHand）、玉の近く（2〜4段下、左右3マス以内）に置く。
 * 盤上の駒は、行き場のない駒にならない段に置く
 */
function heldOrPlaced(
  rng: Rng,
  king: Position,
  hand: PieceType,
  onBoard: PieceType[],
  pHand: number,
): { placements: Placement[]; hand?: CapturedPieces } {
  if (rng.next() < pHand) return { placements: [], hand: { [hand]: 1 } }
  const type = rng.pick(onBoard)
  for (let tries = 0; tries < 10; tries++) {
    const pos = add(king, rng.int(2, 4), rng.int(-3, 3))
    if (inBoard(pos) && (type !== 'kei' || pos.row >= 2)) {
      return { placements: [{ type, owner: S, pos }] }
    }
  }
  return { placements: [], hand: { [hand]: 1 } }
}

const isKin = (ctx: PatternContext, m: LegalMove) => pieceOf(ctx, m) === 'kin'
const at = (m: LegalMove, pos: Position) => m.move.to.row === pos.row && m.move.to.col === pos.col
const name = (ctx: PatternContext, m: LegalMove) => PIECE_LABEL[pieceOf(ctx, m) ?? 'kin']
const how = (ctx: PatternContext, m: LegalMove) =>
  isDrop(m) ? `持ち駒の${name(ctx, m)}を打つ` : `${name(ctx, m)}を動かす`

/** 相手の玉のまわりに足す、守りの駒（玉の逃げ道をふさぐ） */
const DEFENDERS: Extra = {
  types: ['fu', 'kyo', 'kei', 'gin', 'kin'],
  rows: [0, 1],
  cols: [-1, 1],
  count: [2, 4],
}

// =============================================================================
// 1手詰め（易）
// =============================================================================

export const mateAtamaKinDrop = matePattern({
  id: 'mate-atama-kin-drop',
  description: '1段目の玉。玉の頭（すぐ前）に、歩にささえられた金を打てば詰み（頭金）',
  kingRows: [0, 0],
  core: (_rng, k) => ({
    placements: [{ type: 'fu', owner: S, pos: add(k, 2, 0) }],
    hand: { kin: 1 },
  }),
  defenders: { types: ['kyo', 'kei'], rows: [0, 0], cols: [-1, 1], count: [0, 1] },
  intended: (m, ctx, k) => isKin(ctx, m) && isDrop(m) && at(m, add(k, 1, 0)),
  explanation: () =>
    '玉のすぐ前に金を打つ「頭金」で詰みにゃ！金は歩にささえられているから、玉は取れないにゃ。玉の逃げる所も、金が全部ふさいでいるにゃ。',
})

export const mateAtamaKinMove = matePattern({
  id: 'mate-atama-kin-move',
  description: '1段目の玉。盤上の金2枚のどちらかを玉の頭へ動かせば詰み（もう1枚の金がささえる）',
  kingRows: [0, 0],
  core: (rng, k) => ({
    placements: [
      { type: 'kin', owner: S, pos: add(k, 2, 0) },
      { type: 'kin', owner: S, pos: add(k, 2, rng.pick([-1, 1])) },
    ],
  }),
  own: { types: ['gin', 'fu'], rows: [3, 4], cols: [-3, 3], count: [0, 1] },
  maxIdeas: 2,
  intended: (m, ctx, k) => isKin(ctx, m) && !isDrop(m) && at(m, add(k, 1, 0)),
  explanation: () =>
    '金を玉のすぐ前へ動かせば詰みにゃ！もう1枚の金がささえているから、玉は取れないにゃ。持ち駒がなくても、盤の上の駒を動かして詰ませられるにゃ。',
})

export const mateHaraKin = matePattern({
  id: 'mate-hara-kin',
  description:
    '1段目の玉。玉の頭は相手の駒でふさがっている。玉の横（腹）に、ささえのある金を打てば詰み（腹金）',
  kingRows: [0, 0],
  core: (rng, k) => {
    const m = rng.pick([-1, 1])
    // 金を打つマス (0, c+m) をささえる駒: 桂（2つ下の横から）か銀（斜め下から）
    const support: Placement =
      rng.next() < 0.5
        ? { type: 'kei', owner: S, pos: add(k, 2, 2 * m) }
        : { type: 'gin', owner: S, pos: add(k, 1, 2 * m) }
    return {
      placements: [
        { type: rng.pick(['fu', 'kin'] as const), owner: G, pos: add(k, 1, 0) },
        support,
      ],
      hand: { kin: 1 },
    }
  },
  defenders: { types: ['fu', 'kyo', 'kei', 'kin'], rows: [0, 1], cols: [-1, 1], count: [1, 3] },
  intended: (m, ctx, k) =>
    isKin(ctx, m) && isDrop(m) && m.move.to.row === k.row && Math.abs(m.move.to.col - k.col) === 1,
  explanation: () =>
    '玉の横に金を打つ「腹金」で詰みにゃ！金はささえられているから玉は取れないし、玉の逃げる所も全部ふさがっているにゃ。',
})

export const mateKyoDrop = matePattern({
  id: 'mate-kyo-drop',
  description:
    '1段目の玉。まわりは相手の駒でふさがっている。玉の正面に香を打てば詰み。すぐ前に打つとささえがなく玉に取られるので、離して打つ',
  kingRows: [0, 0],
  core: (rng, k) => {
    const placements: Placement[] = []
    for (const dc of [-1, 1]) {
      placements.push({ type: 'kyo', owner: G, pos: add(k, 0, dc) })
      placements.push({ type: 'fu', owner: G, pos: add(k, 1, dc) })
    }
    // 香の筋を途中で止める味方の歩（香を打てるマスが少なくなる）
    placements.push({ type: 'fu', owner: S, pos: add(k, rng.int(3, 4), 0) })
    return { placements: placements.filter((p) => inBoard(p.pos)), hand: { kyo: 1 } }
  },
  own: { types: ['gin', 'kin'], rows: [3, 5], cols: [-3, 3], count: [0, 1] },
  maxIdeas: 2,
  intended: (m, ctx, k) =>
    pieceOf(ctx, m) === 'kyo' && isDrop(m) && m.move.to.col === k.col && m.move.to.row >= 2,
  explanation: (_ctx, correct) =>
    `香は離れた所から打っても、まっすぐ前の玉に利いているにゃ。すぐ前に打つと、ささえる駒がないから玉に取られてしまうにゃ。${correct.length > 1 ? '1マス以上離して打てば、どこでも詰みにゃ。' : '1マス離して打てば詰みにゃ。'}`,
})

export const mateHi = matePattern({
  id: 'mate-hi',
  description: '飛車（打つか動かす）で、玉の逃げ道をまとめてふさいで詰み',
  kingRows: [0, 1],
  core: (rng, k) => heldOrPlaced(rng, k, 'hi', ['hi', 'ryu'], 0.5),
  own: { types: ['hi', 'fu', 'gin', 'kin', 'kei'], rows: [1, 4], cols: [-3, 3], count: [1, 3] },
  defenders: DEFENDERS,
  maxIdeas: 4,
  intended: (m, ctx) => pieceOf(ctx, m) === 'hi',
  explanation: (ctx, correct) =>
    `${how(ctx, correct[0])}と詰みにゃ！飛車はたてと横に遠くまで利いているから、玉の逃げ道を一度にふさげるにゃ。`,
})

// =============================================================================
// 1手詰め（難）
// =============================================================================

export const mateGin = matePattern({
  id: 'mate-gin',
  description: '銀（打つか動かす）で詰み',
  kingRows: [0, 1],
  core: (rng, k) => heldOrPlaced(rng, k, 'gin', ['gin'], 0.6),
  own: {
    types: ['fu', 'gin', 'kin', 'kei', 'hi', 'kaku'],
    rows: [1, 3],
    cols: [-2, 2],
    count: [1, 3],
  },
  defenders: DEFENDERS,
  intended: (m, ctx) => pieceOf(ctx, m) === 'gin',
  explanation: (ctx, correct) => {
    const m = correct[0]
    // 成らないと詰まない（成った銀は金と同じ動き）なら、そう書く
    const mustPromote =
      m.move.type === 'move' && correct.every((c) => c.move.type === 'move' && c.move.promote)
    return mustPromote
      ? `${how(ctx, m)}と、成って詰みにゃ！銀が成ると金と同じ動きになって、横やまっすぐうしろにも利くにゃ。成らないと、その利きがなくて詰まないにゃ。ささえる駒があるから、玉は成銀を取れないにゃ。`
      : `${how(ctx, m)}と詰みにゃ！銀は前と斜めに利いて、玉の逃げ道をふさいでいるにゃ。ささえる駒があるから、玉は銀を取れないにゃ。`
  },
})

export const mateKei = matePattern({
  id: 'mate-kei',
  description: '桂（打つか動かす）で詰み。桂の王手は、間に駒を置いて防げない',
  kingRows: [0, 1],
  core: (rng, k) => heldOrPlaced(rng, k, 'kei', ['kei'], 0.6),
  own: { types: ['kei', 'fu', 'gin', 'kin', 'hi'], rows: [1, 4], cols: [-2, 2], count: [1, 3] },
  defenders: { ...DEFENDERS, count: [3, 5] },
  intended: (m, ctx) => pieceOf(ctx, m) === 'kei',
  explanation: (ctx, correct) =>
    `${how(ctx, correct[0])}と詰みにゃ！桂は駒をとびこえて王手できるにゃ。玉のまわりが味方の駒でふさがっていると、逃げられないにゃ。`,
})

export const mateKaku = matePattern({
  id: 'mate-kaku',
  description: '角・馬（打つか動かす）で詰み',
  kingRows: [0, 1],
  core: (rng, k) => heldOrPlaced(rng, k, 'kaku', ['kaku', 'uma'], 0.5),
  own: {
    types: ['kaku', 'uma', 'fu', 'gin', 'kin', 'kei'],
    rows: [1, 4],
    cols: [-3, 3],
    count: [1, 3],
  },
  defenders: DEFENDERS,
  maxIdeas: 3,
  intended: (m, ctx) => {
    const t = pieceOf(ctx, m)
    return t === 'kaku' || t === 'uma'
  },
  explanation: (ctx, correct) =>
    pieceOf(ctx, correct[0]) === 'uma'
      ? `${how(ctx, correct[0])}と詰みにゃ！馬は角の斜めの利きに、たて横1マスが加わった駒にゃ。玉の逃げ道が全部ふさがっているか、馬が取られないかを確かめるにゃ。`
      : `${how(ctx, correct[0])}と詰みにゃ！角は斜めに利く駒にゃ。玉の逃げ道が全部ふさがっているか、角が取られないかを確かめるにゃ。`,
})

/** 3手詰めの問題から作った1手詰めのうち、詰ませ方が1つだけのもの */
const UNIQUE_SOURCES = MATE3_SOURCES.map((_, i) => i).filter(
  (i) => (deriveMate1(i)?.mates.length ?? 0) === 1,
)

export const mateFromMate3 = rulePattern<{ source: number }>({
  id: 'mate1-from-mate3',
  description:
    '3手詰めの問題から2手進めた実戦の形（詰ませ方が変わらない範囲で駒を減らす）。詰ませ方が1つだけのもの',
  promotion: 'allow',
  maxCorrect: 1,
  sample: (rng) => {
    const source = rng.pick(UNIQUE_SOURCES)
    const derived = deriveMate1(source)
    if (!derived) return { placements: [], subject: sq(0, 0), params: { source } }
    const placements: Placement[] = []
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        const piece = derived.state.board[row][col]
        if (piece) placements.push({ type: piece.type, owner: piece.owner, pos: sq(row, col) })
      }
    }
    return {
      placements,
      subject: sq(0, 0),
      hand: derived.state.capturedPieces.sente,
      goteHand: derived.state.capturedPieces.gote,
      params: { source },
    }
  },
  correct: (m, ctx) => mates(ctx, m),
  signature: (_ctx, p) => `mate3-${p.source}`,
  meta: (): MateMeta => ({ kind: 'mate' }),
  instruction: (ctx) =>
    Object.values(ctx.state.capturedPieces.sente).some((n) => (n ?? 0) > 0)
      ? '実戦の形にゃ。1手で相手の玉を詰ませるにゃ！持ち駒も使えるにゃ。'
      : '実戦の形にゃ。1手で相手の玉を詰ませるにゃ！',
  explanation: (ctx, _p, correct) =>
    `${how(ctx, correct[0])}と詰みにゃ！駒がたくさんあっても、玉の逃げ道を1つずつ確かめれば見つかるにゃ。`,
})
