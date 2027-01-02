/**
 * コース「序盤と作戦」（駒塾 入門 第4章）の指す問題の型
 *
 * - 序盤の基本（新20）: 角道を開ける・飛車先の歩を突く・玉を飛車から遠ざける（居飛車・振り飛車）
 * - 囲い（新21）: 美濃囲い・舟囲いを組む（castleBuild.ts の型。相手の陣形を変えて局面を増やす）
 * - 棒銀（新23）: 棒銀の手順の次の一手（▲２六歩 ▲２五歩 ▲３八銀 ▲２七銀 ▲２六銀 ▲１五銀 ▲２四歩 △同歩 ▲同銀 △２三歩 ▲同銀成 △同金 ▲同飛成）
 *
 * 局面はどれも、初期配置から合法手を指して作る（joban.ts）。指示文に座標は書かない。
 */

import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { parseSfen } from '../../../src/lib/shogi/sfen'
import type { BoardState, Player } from '../../../src/lib/shogi/types'
import { legalMoves, toSfen } from '../board'
import type { Pattern } from '../generator'
import { type BuildOptions, type CastleDef, FUNE, MINO, buildPattern } from './castleBuild'
import { type LineSpec, type PlanMove, oneOf, openingPattern } from './joban'

// =============================================================================
// 相手の手
// =============================================================================

/** 相手（居飛車）のふつうの序盤の手。角道は開けない（計画の中は順に指す） */
export const GOTE_QUIET: string[][] = [
  ['8c8d', '8d8e'], // ８四歩 → ８五歩（飛車先の歩）
  ['4a3b'], // ３二金
  ['7a7b'], // ７二銀
  ['9c9d'], // ９四歩
  ['6a5b'], // ５二金
  ['5a4b'], // ４二玉
  ['4c4d'], // ４四歩
  ['6c6d'], // ６四歩
  ['7c7d'], // ７四歩
]
/** 角道も開ける相手（序盤の基本で使う） */
const GOTE_OPEN: string[][] = [...GOTE_QUIET, ['3c3d']]

/** 先手の、関係のない自然な手（端歩） */
const EDGE = ['9g9f', '1g1f']

// =============================================================================
// 序盤の基本（新20）
// =============================================================================

/** 角道を開ける（▲７六歩） */
export const kakumichi: Pattern = openingPattern({
  id: 'joban-kakumichi',
  description: '序盤の局面で、角の通り道を開ける歩の手（角の動ける先がいちばん増える歩の手）',
  line: {
    sente: [],
    extras: ['2g2f', '6i7h', '9g9f', '1g1f', '4i5h'],
    maxExtras: 3,
    gote: GOTE_OPEN,
  },
  rule: 'kakumichi',
  next: '7g7f',
  instruction: '角の通り道（角道）を開けるにゃ！歩を1つ突くにゃ。',
  explanation:
    '７六歩で角道が開いたにゃ。角が斜めに遠くまで動けるようになって、序盤から働く駒になるにゃ。',
})

/** 飛車先の歩を突く（first: ▲２六歩、second: ▲２五歩） */
export function hishasaki(which: 'first' | 'second'): Pattern {
  const first = which === 'first'
  return openingPattern({
    id: `joban-hishasaki-${first ? 1 : 2}`,
    description: `居飛車の序盤で、飛車の前の歩をまっすぐ進める手（${first ? '２七の歩' : '２六の歩'}）`,
    line: {
      sente: first ? [] : [{ move: '2g2f' }],
      extras: ['7g7f', '6i7h', '9g9f', '1g1f', '4i5h'],
      maxExtras: 2,
      gote: GOTE_OPEN,
    },
    rule: 'hishasaki',
    next: first ? '2g2f' : '2f2e',
    instruction: first
      ? '飛車の前の歩（飛車先の歩）を、1つ前に進めるにゃ！'
      : '飛車先の歩を、もう1つ前に進めるにゃ！',
    explanation: first
      ? '２六歩で、飛車先の歩を伸ばしたにゃ。この歩が進むと、飛車が前へ進む道が開いていくにゃ。'
      : '２五歩で、飛車先の歩が相手の陣地に近づいたにゃ。飛車で相手の陣地をねらう準備が進んだにゃ。',
  })
}

/** 居飛車: 玉を飛車から遠ざける（▲６八玉） */
export const ouAwayIbisha: Pattern = openingPattern({
  id: 'joban-ou-away-ibisha',
  description: '居飛車（飛車が２八）で、玉を飛車から遠ざける手（飛車からいちばん遠くなる玉の手）',
  line: {
    sente: [{ move: '7g7f' }, { move: '2g2f' }],
    extras: ['9g9f', '1g1f', '3i4h', '2f2e', '6i7h'],
    maxExtras: 2,
    gote: GOTE_OPEN,
  },
  rule: 'ou-away',
  next: '5i6h',
  maxAnswers: 2,
  instruction: '玉を動かして、飛車から遠ざけるにゃ！',
  explanation:
    '玉を左に寄せたにゃ。飛車は右で戦うから、玉は反対の左に囲うと、戦いに巻きこまれにくいにゃ。',
})

/** 振り飛車（四間飛車・三間飛車）: 玉を飛車から遠ざける（▲４八玉） */
export const ouAwayFuribisha: Pattern = oneOf(
  [
    [{ move: '7g7f' }, { move: '6g6f' }, { move: '2h6h' }], // 四間飛車
    [{ move: '7g7f' }, { move: '6g6f' }, { move: '2h7h' }], // 三間飛車
  ].map((sente: PlanMove[]) =>
    openingPattern({
      id: 'joban-ou-away-furibisha',
      description: '振り飛車（飛車を左に振った形）で、玉を飛車から遠ざける手',
      line: { sente, extras: [...EDGE, '4i5h'], maxExtras: 2, gote: GOTE_OPEN },
      rule: 'ou-away',
      next: '5i4h',
      maxAnswers: 2,
      instruction: '飛車を左に振ったにゃ。玉を動かして、飛車から遠ざけるにゃ！',
      explanation:
        '玉を右に寄せたにゃ。振り飛車は飛車が左で戦うから、玉は右に囲うにゃ。玉と飛車は離すのが基本にゃ。',
    }),
  ),
)

// =============================================================================
// 棒銀（新23）
// =============================================================================

/** 棒銀の手順（先手の手と、相手の決まった応手） */
export const BOGIN_LINE: PlanMove[] = [
  { move: '2g2f' }, // ▲２六歩
  { move: '2f2e' }, // ▲２五歩
  { move: '3i3h' }, // ▲３八銀
  { move: '3h2g' }, // ▲２七銀
  { move: '2g2f' }, // ▲２六銀
  { move: '2f1e' }, // ▲１五銀
  { move: '2e2d', reply: '2c2d' }, // ▲２四歩 △同歩
  { move: '1e2d', reply: 'P*2c' }, // ▲同銀 △２三歩
  { move: '2d2c+', reply: '3b2c' }, // ▲同銀成 △同金
  { move: '2h2c+' }, // ▲同飛成
]

/** 棒銀の手順で、先手がはさんでよい手（７八金・６八玉・端歩） */
const BOGIN_EXTRAS = ['6i7h', '5i6h', '9g9f']

const boginLine = (step: number): LineSpec => ({
  sente: BOGIN_LINE.slice(0, step),
  extras: BOGIN_EXTRAS,
  maxExtras: 2,
  gote: GOTE_QUIET,
  // 相手は２筋を守るために３二金を指している（棒銀で崩すのは、この形）
  goteMust: step >= 2 ? ['4a3b'] : [],
})

interface BoginStep {
  instruction: string
  explanation: string
}

const BOGIN_TEXT: BoginStep[] = [
  {
    instruction: '棒銀の始まりにゃ。飛車先の歩を、1つ前に進めるにゃ！',
    explanation: '２六歩で、飛車先の歩を伸ばしたにゃ。棒銀は、飛車のいる２筋から攻める作戦にゃ。',
  },
  {
    instruction: '飛車先の歩を、もう1つ前に進めるにゃ！',
    explanation:
      '２五歩で、歩が相手の陣地に近づいたにゃ。次は、この歩のうしろに銀を進めていくにゃ。',
  },
  {
    instruction: '右の銀を、まっすぐ前に上がるにゃ！棒銀の銀が動き出すにゃ。',
    explanation: '３八銀で、銀が動き出したにゃ。ここから２七、２六と、飛車の前へ進めていくにゃ。',
  },
  {
    instruction: '銀を、右斜め前に上がるにゃ！飛車の前に出ていくにゃ。',
    explanation: '２七銀で、銀が飛車のすぐ前に来たにゃ。飛車と銀が、たてに並んだにゃ。',
  },
  {
    instruction: '銀を、まっすぐ前に進めるにゃ！歩のすぐうしろまで行くにゃ。',
    explanation: '２六銀で、銀が歩のうしろまで来たにゃ。次は端のほうから、攻めの数を足すにゃ。',
  },
  {
    instruction: '銀を、端のほうへ右斜め前に出るにゃ！',
    explanation:
      '１五銀で、銀が２四のマスにも利くようになったにゃ。２四には、歩と銀の2枚で攻めかかれるにゃ。数の攻めにゃ。',
  },
  {
    instruction: 'いよいよ攻めにゃ。飛車先の歩を突いて、ぶつけるにゃ！',
    explanation:
      '２四歩で、歩をぶつけて突破口を作ったにゃ。相手が歩で取っても、銀で取り返せるにゃ。攻めの数が多いほうが勝つにゃ。',
  },
  {
    instruction: '相手が歩で取ったにゃ。銀で取り返すにゃ！',
    explanation:
      '同銀で、銀が２四まで進んだにゃ。うしろの飛車も銀を支えていて、次は２三に銀を成りこめるにゃ。',
  },
  {
    instruction: '相手は歩を打って守ったにゃ。銀でその歩を取るにゃ！',
    explanation:
      '同銀成で、銀を捨てて突っこんだにゃ（成らずに同銀不成と取っても、同じくらいよい手にゃ）。相手が△同金と取ったら、▲同飛成と飛車で取り返して龍を作れるにゃ。',
  },
  {
    instruction: '相手が金で取ったにゃ。飛車で金を取って、成るにゃ！',
    explanation:
      '同飛成で、龍ができたにゃ！銀を1枚わたしたけれど、金と歩を取って、龍も作れたにゃ。攻めのゴールにとどいたにゃ。',
  },
]

/** 棒銀の手順の step 手目（0 始まり）を指す問題 */
export function bogin(step: number): Pattern {
  const text = BOGIN_TEXT[step]
  const next = BOGIN_LINE[step].move
  // ▲２三銀成と ▲２三銀不成は、どちらも △同金 ▲同飛成 で同じになるので、両方を正解にする
  const both = next === '2d2c+'
  return openingPattern({
    id: `joban-bogin-${step + 1}`,
    description: `棒銀の手順の${step + 1}手目（先手の手で数える）`,
    line: boginLine(step),
    rule: step <= 1 ? 'hishasaki' : 'plan',
    next: both ? [next, '2d2c'] : next,
    ...(both && { maxAnswers: 2 }),
    instruction: text.instruction,
    explanation: text.explanation,
    step,
  })
}

// =============================================================================
// 囲い（新21）
// =============================================================================

/** 相手が先に指しておく手（囲いの局面を増やすため。玉は動かさない） */
const GOTE_PRE = ['9c9d', '1c1d', '8c8d', '7a7b', '6a5b', '4a3b']
/** 囲いを組む間に相手が指す手（歩を突く手だけ。castleBuild.ts の指示文「相手は歩を突いたにゃ」と合わせる） */
const FILLER_POOL = ['9c9d', '1c1d', '8c8d', '7c7d', '6c6d', '4c4d']

function applyAs(sfen: string, moves: [Player, string][]): string | null {
  let s: BoardState = parseSfen(sfen)
  for (const [player, mv] of moves) {
    const m = legalMoves({ ...s, turn: player }, player).find((x) => x.sfen === mv)
    if (!m) return null
    s = applyMove({ ...s, turn: player }, m.move)
  }
  return toSfen({ ...s, turn: 'sente' })
}

/** 囲いの定義の、相手の陣形と先手の端歩を変えたもの（形と組み方は同じ） */
export function castleVariants(castle: CastleDef): CastleDef[] {
  const goteSets: string[][] = [[]]
  for (const [i, a] of GOTE_PRE.entries()) {
    goteSets.push([a])
    for (const b of GOTE_PRE.slice(i + 1)) goteSets.push([a, b])
  }
  const senteSets: string[][] = [[], ...EDGE.map((e) => [e])]
  const result: CastleDef[] = []
  for (const g of goteSets) {
    for (const s of senteSets) {
      const sfen = applyAs(castle.completedSfen, [
        ...s.map((m): [Player, string] => ['sente', m]),
        ...g.map((m): [Player, string] => ['gote', m]),
      ])
      if (!sfen) continue
      const fillers = FILLER_POOL.filter((f) => !g.includes(f)).slice(0, 3)
      result.push({ ...castle, completedSfen: sfen, fillers })
    }
  }
  return result
}

const MINO_VARIANTS = castleVariants(MINO)
const FUNE_VARIANTS = castleVariants(FUNE)

/** 囲いを組む問題（相手の陣形を変えた局面から） */
export function buildCastle(
  castle: 'mino' | 'fune',
  distance: number,
  opts: Omit<BuildOptions, 'castle' | 'distance'> = {},
): Pattern {
  const variants = castle === 'mino' ? MINO_VARIANTS : FUNE_VARIANTS
  return oneOf(variants.map((v) => buildPattern({ ...opts, castle: v, distance })))
}
