/**
 * 囲いを崩す型（コース「囲いを覚えよう」の「囲いの崩し方」）
 *
 * 相手（後手）の囲い（先手の囲いを盤の反対側に置きかえた形）の一部が崩れていて、
 * 囲いの弱いところ（玉の頭・腹・端）に駒を打てば1手で詰む局面を作る。
 *
 *   1. 相手の玉と、囲いの駒（いくつかはランダムに取り除く: もう取られた駒）を置く
 *   2. こちらの攻めの駒（候補のマスから1つずつ）と持ち駒を置く
 *   3. 合法手を全部指してみて、詰む手を調べる（手で書かない）
 *   4. 詰ませ方が1つ（成る/成らないのちがいだけなら1つとみなす）で、その手が型どおり（頭金・腹銀など）なら採用
 *
 * 駒の損得: 詰ませる手は MATE 点で、ほかのどの手よりも得（material.ts の checkSingle を生成器が確かめる）。
 */

import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { isCheck, isCheckmate } from '../../../src/lib/shogi/rules'
import type { CapturedPieces, PieceType, Position } from '../../../src/lib/shogi/types'
import { type Placement, samePos, squareName } from '../board'
import type { LegalMove, Pattern, PatternContext } from '../generator'
import type { MateMeta } from './mateTemplates'
import { PIECE_LABEL, isDrop, rulePattern } from './rule'

const S = 'sente' as const
const G = 'gote' as const

/** 筋・段 → Position */
const at = (file: number, rank: number): Position => ({ row: rank - 1, col: 9 - file })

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

/** 置く駒の候補（どれか1つのマスに置く。prob の確率で置く） */
export interface PieceSlot {
  type: PieceType
  /** 置くマス（筋・段）の候補 */
  squares: [number, number][]
  /** 置く確率（既定 1） */
  prob?: number
}

export interface AttackSpec {
  id: string
  /** 相手の囲いの名前 */
  castle: string
  description: string
  /** 相手の玉のマス（筋・段） */
  king: [number, number]
  /** 相手の囲いの駒 */
  gote: PieceSlot[]
  /** こちらの攻めの駒 */
  sente: PieceSlot[]
  /** 持ち駒の候補（1つ選ぶ） */
  hand: PieceType[][]
  /** 詰む手が型どおりか */
  intended(m: LegalMove, ctx: PatternContext, king: Position): boolean
  /** 指示文のヒント（座標を使わない） */
  hint: string
  explanation(ctx: PatternContext, correct: LegalMove[], king: Position): string
}

function pieceOf(ctx: PatternContext, m: LegalMove): PieceType | undefined {
  return m.move.type === 'drop'
    ? m.move.piece
    : ctx.state.board[m.move.from.row][m.move.from.col]?.type
}

/** 詰ませた手の言い方（「２二に金を打つ」など。解説用なので座標を使う） */
export function moveText(ctx: PatternContext, m: LegalMove): string {
  const name = PIECE_LABEL[pieceOf(ctx, m) ?? 'kin']
  return isDrop(m)
    ? `${squareName(m.move.to)}に${name}を打つ`
    : `${name}を${squareName(m.move.to)}へ動かす`
}

export function attackPattern(spec: AttackSpec): Pattern {
  const king = at(spec.king[0], spec.king[1])
  return rulePattern<{ king: Position }>({
    id: spec.id,
    description: spec.description,
    promotion: 'allow',
    material: true,
    maxCorrect: 2,
    sample: (rng) => {
      const placements: Placement[] = [{ type: 'ou', owner: G, pos: king }]
      const put = (slots: PieceSlot[], owner: 'sente' | 'gote') => {
        for (const slot of slots) {
          if (rng.next() >= (slot.prob ?? 1)) continue
          const [f, r] = rng.pick(slot.squares)
          const pos = at(f, r)
          if (placements.some((p) => samePos(p.pos, pos))) continue
          placements.push({ type: slot.type, owner, pos })
        }
      }
      put(spec.gote, G)
      put(spec.sente, S)
      const hand: CapturedPieces = {}
      for (const t of rng.pick(spec.hand)) hand[t] = (hand[t] ?? 0) + 1
      return { placements, subject: king, hand, params: { king } }
    },
    correct: (m, ctx) => mates(ctx, m),
    check: (ctx, p, correct) => {
      // 囲いの形が分かるように、歩以外の囲いの駒が2枚以上残っている
      const left = spec.gote.filter(
        (slot) =>
          slot.type !== 'fu' &&
          slot.squares.some(([f, r]) => {
            const q = ctx.state.board[r - 1][9 - f]
            return q?.owner === G && q.type === slot.type
          }),
      ).length
      if (left < 2) return '囲いの駒が残っていない（囲いの形が分からない）'
      if (new Set(correct.map(idea)).size > 1) return '詰ませ方が2つ以上ある'
      if (!correct.every((m) => spec.intended(m, ctx, p.king))) return '詰ませ方が型どおりでない'
      // 王手になる手がほかにもある（王手をかけるだけでは正解にならない）
      const checks = ctx.legal.filter((m) => isCheck(applyMove(ctx.state, m.move).board, G))
      if (checks.length <= correct.length) return '王手になる手が正解の手しかない'
      return null
    },
    meta: (): MateMeta => ({ kind: 'mate' }),
    instruction: () =>
      `相手の${spec.castle}を崩して、1手で玉を詰ませるにゃ！${spec.hint}持ち駒も使えるにゃ。`,
    explanation: (ctx, p, correct) => spec.explanation(ctx, correct, p.king),
  })
}

const dropAt = (m: LegalMove, piece: PieceType, pos: Position) =>
  m.move.type === 'drop' && m.move.piece === piece && samePos(m.move.to, pos)
const toward = (k: Position, dr: number, dc: number): Position => ({
  row: k.row + dr,
  col: k.col + dc,
})

// =============================================================================
// 舟囲い: 玉の頭（上）が弱い → 頭金
// =============================================================================

/** 相手の舟囲い（玉３二・金４一・金５二・銀３一）。玉の頭の３三に金を打つ */
export const attackFuneAtamaKin = attackPattern({
  id: 'castle-attack-fune-atama-kin',
  castle: '舟囲い',
  description:
    '相手の舟囲い（玉３二）。玉の頭（３三）に、歩や銀にささえられた金を打てば詰み（頭金）',
  king: [3, 2],
  gote: [
    { type: 'kin', squares: [[4, 1]] },
    { type: 'kin', squares: [[5, 2]], prob: 0.7 },
    { type: 'gin', squares: [[3, 1]], prob: 0.8 },
    { type: 'kyo', squares: [[1, 1]] },
    { type: 'fu', squares: [[1, 3]] },
    { type: 'fu', squares: [[2, 3]], prob: 0.8 },
    { type: 'fu', squares: [[4, 3]], prob: 0.8 },
    { type: 'kei', squares: [[2, 1]], prob: 0.3 },
  ],
  sente: [
    { type: 'fu', squares: [[3, 4]], prob: 0.6 },
    {
      type: 'gin',
      squares: [
        [2, 4],
        [4, 4],
      ],
      prob: 0.5,
    },
    {
      type: 'kaku',
      squares: [
        [1, 5],
        [6, 5],
        [7, 6],
      ],
      prob: 0.4,
    },
    {
      type: 'hi',
      squares: [
        [2, 8],
        [2, 9],
      ],
      prob: 0.4,
    },
  ],
  hand: [['kin'], ['kin', 'fu']],
  intended: (m, _ctx, k) => dropAt(m, 'kin', toward(k, 1, 0)),
  hint: '舟囲いは玉の上が弱いにゃ。',
  explanation: (ctx, correct) =>
    `${moveText(ctx, correct[0])}「頭金」で詰みにゃ！舟囲いは金が玉の横と下にいて、玉の頭（上）を守る駒が少ないにゃ。金を下からささえておけば、玉は金を取れないにゃ。`,
})

// =============================================================================
// 美濃囲い: 玉の腹（横）と端が弱い → 腹銀・端の攻め
// =============================================================================

/** 相手の美濃囲い（玉８二・銀７二・金６一・金５二） */
const MINO_GOTE: PieceSlot[] = [
  { type: 'gin', squares: [[7, 2]], prob: 0.3 },
  { type: 'kin', squares: [[6, 1]] },
  { type: 'kin', squares: [[5, 2]], prob: 0.8 },
  { type: 'kei', squares: [[8, 1]], prob: 0.7 },
  { type: 'kyo', squares: [[9, 1]] },
  { type: 'fu', squares: [[9, 3]], prob: 0.6 },
  { type: 'fu', squares: [[8, 3]], prob: 0.8 },
  { type: 'fu', squares: [[7, 3]], prob: 0.3 },
]

/** 相手の美濃囲いの、玉の頭（８三）か腹（７二・９二）に金・銀を打って詰ます */
export const attackMinoDrop = attackPattern({
  id: 'castle-attack-mino-drop',
  castle: '美濃囲い',
  description:
    '相手の美濃囲い（玉８二）の銀や歩がはがれた形。玉のまわり（頭・横）に金か銀を打てば詰み',
  king: [8, 2],
  gote: MINO_GOTE,
  sente: [
    {
      type: 'fu',
      squares: [
        [8, 4],
        [8, 4],
        [7, 4],
        [9, 4],
      ],
      prob: 0.8,
    },
    {
      type: 'to',
      squares: [
        [7, 3],
        [9, 3],
      ],
      prob: 0.3,
    },
    {
      type: 'kei',
      squares: [
        [7, 5],
        [9, 5],
      ],
      prob: 0.3,
    },
    {
      type: 'uma',
      squares: [
        [5, 5],
        [4, 6],
        [6, 4],
      ],
      prob: 0.3,
    },
    {
      type: 'ryu',
      squares: [
        [7, 8],
        [7, 9],
        [7, 7],
        [2, 2],
        [3, 1],
      ],
      prob: 0.8,
    },
  ],
  hand: [['kin'], ['gin'], ['kin', 'gin']],
  intended: (m, _ctx, k) =>
    m.move.type === 'drop' &&
    (m.move.piece === 'kin' || m.move.piece === 'gin') &&
    Math.max(Math.abs(m.move.to.row - k.row), Math.abs(m.move.to.col - k.col)) === 1,
  hint: '美濃囲いは、銀や歩がはがれると玉のまわりが弱くなるにゃ。',
  explanation: (ctx, correct) =>
    `${moveText(ctx, correct[0])}手で詰みにゃ！美濃囲いは横からの攻めには強いけれど、玉の頭や端の歩・銀がはがれると、玉のすぐそばに駒を打たれて詰んでしまうにゃ。`,
})

// =============================================================================
// 矢倉囲い: 金銀3枚で固いが、端と上からの攻め → 頭金・端の香
// =============================================================================

/** 相手の金矢倉（玉２二・金３二・銀３三・金４三） */
const YAGURA_GOTE: PieceSlot[] = [
  { type: 'kin', squares: [[3, 2]], prob: 0.5 },
  { type: 'gin', squares: [[3, 3]], prob: 0.6 },
  { type: 'kin', squares: [[4, 3]], prob: 0.8 },
  { type: 'kyo', squares: [[1, 1]] },
  { type: 'kei', squares: [[2, 1]], prob: 0.6 },
  { type: 'fu', squares: [[1, 3]], prob: 0.6 },
  { type: 'fu', squares: [[2, 3]], prob: 0.5 },
]

export const attackYagura = attackPattern({
  id: 'castle-attack-yagura',
  castle: '矢倉囲い',
  description: '相手の金矢倉（玉２二）の銀や歩がはがれた形。玉の頭（２三）か横に金を打てば詰み',
  king: [2, 2],
  gote: YAGURA_GOTE,
  sente: [
    {
      type: 'fu',
      squares: [
        [2, 4],
        [1, 4],
      ],
      prob: 0.6,
    },
    {
      type: 'to',
      squares: [
        [2, 3],
        [1, 3],
        [3, 3],
      ],
      prob: 0.3,
    },
    {
      type: 'kei',
      squares: [
        [1, 5],
        [3, 5],
      ],
      prob: 0.4,
    },
    {
      type: 'uma',
      squares: [
        [5, 5],
        [4, 4],
        [6, 6],
      ],
      prob: 0.4,
    },
    {
      type: 'ryu',
      squares: [
        [2, 8],
        [9, 2],
        [8, 1],
      ],
      prob: 0.4,
    },
  ],
  hand: [['kin'], ['kin', 'gin']],
  intended: (m, _ctx, k) =>
    m.move.type === 'drop' &&
    m.move.piece === 'kin' &&
    Math.max(Math.abs(m.move.to.row - k.row), Math.abs(m.move.to.col - k.col)) === 1,
  hint: '矢倉囲いは上からの攻めに強いけれど、守りの駒がはがれたら玉のすぐそばをねらうにゃ。',
  explanation: (ctx, correct) =>
    `${moveText(ctx, correct[0])}手で詰みにゃ！矢倉囲いは金銀3枚で固いけれど、銀や歩がはがれると玉のそばにすき間ができるにゃ。金を玉のすぐそばに打つのが、詰ませるときの基本にゃ。`,
})

// =============================================================================
// 穴熊囲い: 玉が隅にいて王手がかかりにくい → 金銀をはがしてから、と金・金で詰ます
// =============================================================================

/** 相手の居飛車穴熊（玉１一・香１二・銀２二・金３一） */
const ANAGUMA_GOTE: PieceSlot[] = [
  { type: 'kyo', squares: [[1, 2]] },
  { type: 'gin', squares: [[2, 2]], prob: 0.2 },
  { type: 'kin', squares: [[3, 1]], prob: 0.8 },
  { type: 'kei', squares: [[2, 1]] },
  { type: 'fu', squares: [[1, 3]], prob: 0.8 },
  { type: 'fu', squares: [[2, 3]], prob: 0.4 },
  { type: 'kin', squares: [[3, 2]], prob: 0.4 },
]

export const attackAnaguma = attackPattern({
  id: 'castle-attack-anaguma',
  castle: '穴熊囲い',
  description:
    '相手の穴熊（玉１一）の銀や金がはがれた形。玉のすぐそば（２一・２二など）に金か銀を打つ・動かせば詰み',
  king: [1, 1],
  gote: ANAGUMA_GOTE,
  sente: [
    {
      type: 'to',
      squares: [
        [2, 3],
        [3, 3],
        [3, 2],
      ],
      prob: 0.6,
    },
    {
      type: 'fu',
      squares: [
        [2, 4],
        [3, 4],
      ],
      prob: 0.4,
    },
    {
      type: 'kei',
      squares: [
        [3, 5],
        [1, 5],
      ],
      prob: 0.3,
    },
    {
      type: 'uma',
      squares: [
        [4, 4],
        [5, 5],
        [6, 6],
      ],
      prob: 0.5,
    },
    {
      type: 'ryu',
      squares: [
        [3, 8],
        [5, 1],
        [6, 1],
      ],
      prob: 0.4,
    },
  ],
  hand: [['kin'], ['gin'], ['kin', 'gin']],
  intended: (m, ctx, k) => {
    const t = pieceOf(ctx, m)
    return (
      (t === 'kin' || t === 'gin' || t === 'to') &&
      Math.max(Math.abs(m.move.to.row - k.row), Math.abs(m.move.to.col - k.col)) === 1
    )
  },
  hint: '穴熊囲いは固いけれど、守りの金銀がはがれたら玉のすぐそばに駒をくっつけるにゃ。',
  explanation: (ctx, correct) =>
    `${moveText(ctx, correct[0])}手で詰みにゃ！穴熊は玉が隅にいて、遠くからの王手がかかりにくい固い囲いにゃ。でも守りの金銀がはがれると、玉は隅から逃げられないにゃ。玉のすぐそばに駒をくっつけて詰ますにゃ。`,
})
