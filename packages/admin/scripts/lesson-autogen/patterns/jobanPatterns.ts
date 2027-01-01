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
import { legalMoves, squareName, toSfen } from '../board'
import type { Pattern } from '../generator'
import {
  type BuildOptions,
  type CastleDef,
  type CastleSquare,
  FUNE,
  MINO,
  buildPattern,
  missingSquares,
} from './castleBuild'
import { type LineSpec, type PlanMove, oneOf, openingPattern } from './joban'
import { PIECE_LABEL } from './tesuji'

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
  instruction: '角の通り道（角道）を開けるにゃ！どの手で角が遠くまで動けるようになるか考えるにゃ。',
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
      ? '居飛車の序盤にゃ。飛車が前に出ていく道を作り始めるにゃ！'
      : '居飛車の序盤にゃ。飛車が相手の陣地へ進んでいく道を、もう少し広げるにゃ！',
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
  instruction:
    '戦いが始まる前に、玉を戦いの起きる所から遠ざけるにゃ！どちらへ動かすかは、飛車の位置で決めるにゃ。',
  explanation:
    '玉を左に寄せたにゃ。居飛車は飛車のいる右で戦うから、玉は反対の左に囲うと、戦いに巻きこまれにくいにゃ。居玉のままだと、角を交換したあとに角を打たれて、玉と飛車を一度にねらわれる（王手飛車取り）こともあるにゃ。',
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
      instruction: '飛車を左に振ったにゃ。戦いが始まる前に、玉を戦いの起きる所から遠ざけるにゃ！',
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

/** 棒銀の手順で、先手がはさんでよい手（端歩） */
const BOGIN_EXTRAS = ['9g9f']

/**
 * 銀を動かす前に組む舟囲い（▲６八玉 ▲７八玉 ▲５八金。レビュー: 居玉のまま攻めない。同じ章の「玉を囲ってから攻める」と合わせる）
 */
export const BOGIN_CASTLE: PlanMove[] = [{ move: '5i6h' }, { move: '6h7h' }, { move: '4i5h' }]

/**
 * 棒銀の問題の相手の手（ふつうの序盤の手。８五歩までは突かない。レビュー: 相手の８筋の攻めが先に進んだ局面で、
 * ２筋を破っても実戦では間に合わない）
 */
const GOTE_BOGIN: string[][] = [
  ['8c8d'],
  ['4a3b'],
  ['7a7b'],
  ['9c9d', '9d9e'],
  ['6a5b'],
  ['5a4b'],
  ['4c4d'],
  ['6c6d'],
  ['7c7d'],
  ['5c5d'],
]

const boginLine = (step: number): LineSpec => ({
  // 銀を動かす前（３手目から）に舟囲いを組んでおく
  sente:
    step >= 2
      ? [...BOGIN_LINE.slice(0, 2), ...BOGIN_CASTLE, ...BOGIN_LINE.slice(2, step)]
      : BOGIN_LINE.slice(0, step),
  extras: BOGIN_EXTRAS,
  maxExtras: 1,
  gote: GOTE_BOGIN,
  // 相手は２筋を守るために３二金を指している（棒銀で崩すのは、この形）
  goteMust: step >= 2 ? ['4a3b'] : [],
})

interface BoginStep {
  instruction: string
  explanation: string
}

/**
 * 指示文は、動かす駒・向き・マスを言わない（オーナーの決まり1）。棒銀の手順（座学で覚えた順番）の続きを指す問題にする。
 * 相手の手は「応じた」と書き、「取った」「守った」と書かない（取る・守る問題とまちがえないように）
 */
const BOGIN_TEXT: BoginStep[] = [
  {
    instruction: '棒銀の始まりにゃ。２筋から攻める準備の、最初の1手を指すにゃ！',
    explanation: '２六歩で、飛車先の歩を伸ばしたにゃ。棒銀は、飛車のいる２筋から攻める作戦にゃ。',
  },
  {
    instruction: '棒銀の続きにゃ。２筋から攻める準備を、もう1手進めるにゃ！',
    explanation:
      '２五歩で、歩が相手の陣地に近づいたにゃ。次は玉を囲ってから、この歩のうしろに銀を進めていくにゃ。',
  },
  {
    instruction: '玉を囲い終わったにゃ。棒銀の主役の駒を、攻めに向けて動かし始めるにゃ！',
    explanation:
      '３八銀で、銀が動き出したにゃ。玉を舟囲いにしまってから攻めるのが大事にゃ。ここから２七、２六と、飛車の前へ進めていくにゃ。',
  },
  {
    instruction: '棒銀の続きにゃ。攻めの駒の通り道を思い出して、次の1手を指すにゃ！',
    explanation: '２七銀で、銀が飛車のすぐ前に来たにゃ。飛車と銀が、たてに並んだにゃ。',
  },
  {
    instruction: '棒銀の続きにゃ。攻めの駒を相手の陣地に近づける、次の1手を指すにゃ！',
    explanation: '２六銀で、銀が歩のうしろまで来たにゃ。次は端のほうから、攻めの数を足すにゃ。',
  },
  {
    instruction: '棒銀の続きにゃ。飛車先の歩の前のマスに利く駒を、棒銀の手順どおりに増やすにゃ！',
    explanation:
      '１五銀で、銀が２四のマスにも利くようになったにゃ。２四には、歩と銀の2枚で攻めかかれるにゃ。数の攻めにゃ。',
  },
  {
    instruction: 'いよいよ攻めにゃ。攻めの数がそろったので、棒銀の手順どおりに突破口を作るにゃ！',
    explanation:
      '２四歩で、歩をぶつけて突破口を作ったにゃ。相手が歩で取っても、銀で取り返せるにゃ。攻めの数が多いほうが勝つにゃ。',
  },
  {
    instruction: '相手は「△同歩」と応じたにゃ。棒銀の手順どおりに、攻めを続けるにゃ！',
    explanation:
      '同銀で、銀が２四まで進んだにゃ。飛車で取ると、２三に歩を打たれて飛車を追い返されるにゃ。銀で取れば、うしろの飛車も銀を支えていて、次は２三に銀を成りこめるにゃ。',
  },
  {
    instruction:
      '相手は歩を打って、攻めの駒の前をふさいだにゃ。棒銀の手順どおりに、攻めを続けるにゃ！',
    explanation:
      '同銀成で、銀を捨てて突っこんだにゃ（成らずに同銀不成と取っても、同じくらいよい手にゃ）。相手が△同金と取ったら、▲同飛成と飛車で取り返して龍を作れるにゃ。',
  },
  {
    instruction: '相手は金で応じたにゃ。棒銀の手順どおりに、攻めのゴールまで指すにゃ！',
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

const CASTLE_GOOD: Record<string, string> = {
  mino: '振り飛車でいちばんよく使う囲いで、横からの攻めに強く、少ない手数で組めるにゃ。弱いのは端と、玉の頭（２七のあたり）にゃ。',
  fune: '居飛車で、相手が振り飛車のときによく使う囲いにゃ。少ない手数で組めるから、早く攻めたいときに向いているにゃ。ただし玉の上（７七や８七のあたり）があいていて、上からの攻めには弱いにゃ。',
}
const CASTLE_SHAPE: Record<string, string> = {
  mino: '玉２八・銀３八・金４九・金５八',
  fune: '玉７八・金６九・金５八',
}

/** 囲いの駒の名前（マスつき。「５八の金」） */
function castleSquareText(f: CastleSquare): string {
  return `${squareName(f.pos)}の${PIECE_LABEL[f.type] ?? f.type}`
}

/**
 * 第4章の囲いを組む問題: 指示文で動かす駒を言わない（オーナーの決まり1）。解説は盤ごとに、
 * はじめにそろっていなかった駒を書く（レビュー: 美濃14問・舟11問の解説が全部同じ文だった）
 */
function goalOnlyBuild(p: Pattern, key: 'mino' | 'fune', distance: number): Pattern {
  const name = key === 'mino' ? '美濃囲い' : '舟囲い'
  const formation = (key === 'mino' ? MINO : FUNE).formation
  const strip = (text: string) => text.replace(/完成にゃ！.*を動かすにゃ。$/, '完成にゃ！')
  return {
    ...p,
    solve: (ctx, raw) =>
      p
        .solve(ctx, raw)
        .map((seq) =>
          seq.map((step) =>
            typeof step === 'string'
              ? step
              : { ...step, instruction: strip(step.instruction ?? '') },
          ),
        ),
    instruction: () =>
      distance >= 2
        ? `${name}を完成させるにゃ！あと${distance}手で完成する形にゃ。どの駒が足りないかを見て指すにゃ。相手も1手ずつ指してくるにゃ。`
        : `あと1手で${name}が完成する形にゃ。どの駒が足りないかを見て、完成させるにゃ！`,
    explanation: (ctx) => {
      const missing = missingSquares(ctx.state, formation).map(castleSquareText)
      return `${name}の完成にゃ！はじめは${missing.join('・')}がそろっていなかったにゃ。${name}は${CASTLE_SHAPE[key]}の形にゃ。${CASTLE_GOOD[key]}`
    },
  }
}

/** 囲いを組む問題（相手の陣形を変えた局面から） */
export function buildCastle(
  castle: 'mino' | 'fune',
  distance: number,
  opts: Omit<BuildOptions, 'castle' | 'distance'> = {},
): Pattern {
  const variants = castle === 'mino' ? MINO_VARIANTS : FUNE_VARIANTS
  return goalOnlyBuild(
    oneOf(variants.map((v) => buildPattern({ ...opts, castle: v, distance }))),
    castle,
    distance,
  )
}
