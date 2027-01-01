/**
 * 最小コース「ルール」の型（駒を取る・成る・持ち駒を打つ・王手・反則）
 *
 * どれも1手で答える問題（今のアプリと lessonFullExport の形のまま出せるもの）。
 */

import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { isCheck, isCheckmate, isDropPawnMate } from '../../../src/lib/shogi/rules'
import type { PieceType, Position } from '../../../src/lib/shogi/types'
import { type Placement, legalMoves, samePos, squareName } from '../board'
import type { LegalMove, PatternContext } from '../generator'
import { PIECE_VALUES } from '../tactics'
import { escapeText, notFreeAfter } from './escapeText'
import { attacks, cell, reach } from './pieceMoves'
import {
  DIRS,
  ENEMY_TYPES,
  PIECE_LABEL,
  add,
  crowd,
  isCapture,
  isDrop,
  isPromotion,
  movesFrom,
  movesTo,
  ray,
  rulePattern,
  sq,
} from './rule'
import { play } from './yose'

const S = 'sente' as const
const G = 'gote' as const
const label = (t: PieceType) => PIECE_LABEL[t]

/** 手を指した後の局面 */
function after(ctx: PatternContext, m: LegalMove) {
  return applyMove(ctx.state, m.move)
}

/** 手を指した後、相手の玉が王手されているか */
function givesCheck(ctx: PatternContext, m: LegalMove): boolean {
  return isCheck(after(ctx, m).board, G)
}

/** 手を指した後、相手がそのマスの駒を取り返せるか */
function canRecapture(ctx: PatternContext, m: LegalMove): boolean {
  const next = after(ctx, m)
  return legalMoves(next, G).some((r) => samePos(r.move.to, m.move.to))
}

function typeAt(ctx: PatternContext, pos: Position): PieceType {
  const piece = ctx.state.board[pos.row][pos.col]
  if (!piece) throw new Error('駒がない')
  return piece.type
}

// =============================================================================
// 駒を取る
// =============================================================================

export const takeToHand = rulePattern({
  id: 'take-to-hand',
  material: true,
  description: '金と銀が1枚ずつ、相手の駒が1つ。相手の駒を取る手なら正解（取った駒は持ち駒になる）',
  sample: (rng) => {
    const kin = cell(rng, [4, 6], [1, 7])
    const gin = add(kin, rng.int(-1, 1), rng.pick([-2, 2]))
    return {
      placements: [
        { type: 'kin', owner: S, pos: kin },
        { type: 'gin', owner: S, pos: gin },
        { type: rng.pick(ENEMY_TYPES), owner: G, pos: rng.pick(reach('kin', kin)) },
      ],
      subject: kin,
    }
  },
  correct: (m, ctx) => isCapture(m, ctx),
  instruction: () => '相手の駒を取るにゃ！取った駒がどこへ行くか、よく見るにゃ。',
  explanation: () =>
    '取った駒は、自分の駒台に乗るにゃ。これを「持ち駒」というにゃ。持ち駒は、あとで盤に打って使えるにゃ。',
})

export const takeValue = rulePattern<{ high: PieceType; low: PieceType }>({
  id: 'take-value',
  material: true,
  description: '1枚の駒で、強さのちがう相手の駒を2つ取れる。強い方を取れば正解',
  sample: (rng) => {
    const type = rng.pick(['kin', 'gin'] as const)
    const pos = cell(rng, [4, 6], [1, 7])
    const around = reach(type, pos)
    const a = rng.pick(around)
    const b = rng.pick(around.filter((p) => !samePos(p, a)))
    const kinds: PieceType[] = ['fu', 'gin', 'kin', 'kaku', 'hi']
    const ta = rng.pick(kinds)
    const tb = rng.pick(kinds.filter((t) => t !== ta))
    const [high, low] = PIECE_VALUES[ta] > PIECE_VALUES[tb] ? [ta, tb] : [tb, ta]
    return {
      placements: [
        { type, owner: S, pos },
        { type: ta, owner: G, pos: a },
        { type: tb, owner: G, pos: b },
      ],
      subject: pos,
      params: { high, low },
    }
  },
  correct: (m, ctx, p) => isCapture(m, ctx) && typeAt(ctx, m.move.to) === p.high,
  check: (ctx) =>
    ctx.legal.filter((m) => isCapture(m, ctx)).length === 2 ? null : '取れる駒が2つでない',
  instruction: () => '取れる相手の駒が2つあるにゃ。強い方の駒を取るにゃ！',
  explanation: (_ctx, p) =>
    `${label(p.low)}より${label(p.high)}の方が強い駒にゃ。強い駒を取ると、持ち駒にしてあとで使えるにゃ。`,
})

export const takeSafe = rulePattern<{ guarded: Position; guard: Position; target: PieceType }>({
  id: 'take-safe',
  material: true,
  description:
    '金で同じ種類の相手の駒を2つ取れる。片方は別の相手の駒に守られている。取り返されない方を取れば正解',
  sample: (rng) => {
    const pos = cell(rng, [4, 6], [1, 7])
    const around = reach('kin', pos)
    const safe = rng.pick(around)
    const guarded = rng.pick(around.filter((p) => !samePos(p, safe)))
    const target = rng.pick(['gin', 'kin'] as const)
    const guard = add(guarded, rng.pick([-2, -1, 1, 2]), rng.pick([-2, -1, 0, 1, 2]))
    return {
      placements: [
        { type: 'kin', owner: S, pos },
        { type: target, owner: G, pos: safe },
        { type: target, owner: G, pos: guarded },
        { type: rng.pick(ENEMY_TYPES), owner: G, pos: guard },
      ],
      subject: pos,
      params: { guarded, guard, target },
    }
  },
  correct: (m, ctx, p) =>
    isCapture(m, ctx) && typeAt(ctx, m.move.to) === p.target && !canRecapture(ctx, m),
  check: (ctx, p, correct) => {
    const captures = ctx.legal.filter((m) => isCapture(m, ctx))
    if (captures.length !== 2 || correct.length !== 1)
      return '取れる駒が2つで、片方だけ安全、でない'
    if (!captures.some((m) => movesTo(m, p.guarded))) return '守られている方を取れない'
    if (!attacks(ctx, p.guard, p.guarded)) return '守っている駒が届いていない'
    return null
  },
  instruction: (_ctx, p) =>
    `相手の${label(p.target)}が2つあるにゃ。取り返されない方の${label(p.target)}を、金で取るにゃ！`,
  explanation: (ctx, p) => {
    const v = PIECE_VALUES[p.target]
    const net = v - PIECE_VALUES.kin
    const res = net > 0 ? `${net}点の得` : net < 0 ? `${-net}点の損` : '損も得もなし'
    return `${squareName(p.guarded)}の${label(p.target)}（${v}点）を取ると、相手の${label(typeAt(ctx, p.guard))}に金（6点）を取り返されて、差し引き${res}にゃ。もう1つの${label(p.target)}はタダで、${v}点まるまる得にゃ。取ったあとに取り返されるかも数えるにゃ。`
  },
})

// =============================================================================
// 成る
// =============================================================================

export const naruFu = rulePattern({
  id: 'naru-fu',
  description: '4段目の歩。1マス進めて成れば正解（成らないと不正解）',
  promotion: 'allow',
  sample: (rng) => {
    const pos = cell(rng, [3, 3], [1, 7])
    return {
      placements: [
        { type: 'fu', owner: S, pos },
        { type: 'kin', owner: S, pos: cell(rng, [6, 7], [1, 7]) },
      ],
      subject: pos,
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isPromotion(m),
  instruction: () =>
    '歩を1マス進めて、「成る」にゃ！相手の陣地（上の3段）に入ると、駒を成らせることができるにゃ。',
  explanation: () =>
    '成ると駒が裏返って強くなるにゃ。歩は成ると「と金」になって、金と同じ動きができるにゃ。',
})

export const naruHi = rulePattern<{ e: PieceType }>({
  id: 'naru-hi',
  material: true,
  description: '飛車のまっすぐ前の、相手の陣地に相手の駒。取って成れば正解（成らないと不正解）',
  promotion: 'allow',
  sample: (rng) => {
    const pos = cell(rng, [4, 6], [1, 7])
    const e = rng.pick(ENEMY_TYPES)
    return {
      placements: [
        { type: 'hi', owner: S, pos },
        { type: e, owner: G, pos: sq(rng.int(0, 2), pos.col) },
      ],
      subject: pos,
      params: { e },
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx) && isPromotion(m),
  maxCorrect: 1,
  instruction: (_ctx, p) => `飛車で相手の${label(p.e)}を取って、成るにゃ！`,
  explanation: () =>
    '飛車は成ると「龍」になるにゃ。飛車の動きに加えて、斜めにも1マス動けるようになる、とても強い駒にゃ。',
})

export const naruGinNarazu = rulePattern({
  id: 'naru-gin-narazu',
  description: '4段目の銀。相手の陣地へ進めて「成らず」を選べば正解（成ると不正解）',
  promotion: 'allow',
  sample: (rng) => {
    const pos = cell(rng, [3, 3], [1, 7])
    return { placements: [{ type: 'gin', owner: S, pos }], subject: pos }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && m.move.to.row <= 2 && !isPromotion(m),
  instruction: () => '銀を相手の陣地に進めるにゃ。今回は「成らず」を選ぶにゃ！',
  explanation: () =>
    '成るかどうかは自分で決められるにゃ。銀は成ると金と同じ動きになって、斜め後ろに下がれなくなるにゃ。だから成らない方がいいこともあるにゃ。',
})

export const naruTo = rulePattern({
  id: 'naru-to',
  description: 'と金1枚だけ。真後ろに下げれば正解（歩のときは下がれなかった）',
  promotion: 'allow',
  sample: (rng) => {
    const pos = cell(rng, [3, 6], [1, 7])
    return { placements: [{ type: 'to', owner: S, pos }], subject: pos }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && movesTo(m, add(ctx.subject, 1, 0)),
  instruction: () => 'と金を真後ろに1マス下げるにゃ！',
  explanation: () =>
    'と金は金と同じ動きにゃ。歩のときは後ろに下がれなかったけど、成ると真後ろにも下がれるにゃ。',
})

/** 打った駒がタダで取られる局面は使わない（打つ練習で、打った駒を取られると損を教えてしまう） */
function dropIssue(ctx: PatternContext, m: LegalMove | undefined): string | null {
  if (!m) return null
  return notFreeAfter(ctx.state, m) ? null : '打った駒がタダで取られる'
}

/**
 * 打ったあと、ねらった駒が逃げられるかどうかを盤から言う（決まり文句の「逃げようとしても次に取れる」は使わない）。
 * 逃げられないなら理由（escapeText）、逃げられるなら「打った駒は取られない所にある」
 */
function dropNote(
  ctx: PatternContext,
  m: LegalMove | undefined,
  target: Position,
  piece: string,
): string {
  if (!m) return ''
  const after = play(ctx.state, m)
  const name = label(typeAt(ctx, target))
  return (
    escapeText(after, target) ??
    `${name}に逃げられることもあるけど、打った${piece}は取られない所にあるから損はしないにゃ。`
  )
}

// =============================================================================
// 持ち駒を打つ
// =============================================================================

export const utsuFree = rulePattern({
  id: 'utsu-free',
  description: '持ち駒の金。盤の空いているマスならどこに打っても正解（相手の駒の上には打てない）',
  allCorrect: true,
  sample: (rng) => {
    const placements: Placement[] = []
    const n = rng.int(2, 3)
    for (let i = 0; i < n; i++) {
      placements.push({ type: rng.pick(ENEMY_TYPES), owner: G, pos: cell(rng, [0, 5], [0, 8]) })
    }
    return { placements, subject: sq(0, 0), hand: { kin: 1 } }
  },
  correct: (m) => isDrop(m, 'kin'),
  instruction: () => '持ち駒の金を、盤の空いているマスに打ってみるにゃ！',
  explanation: () =>
    '持ち駒は、空いているマスならどこにでも打てるにゃ。打つのも1手に数えるにゃ。相手の駒の上には打てないにゃ。',
})

export const utsuFu = rulePattern<{ e: PieceType }>({
  id: 'utsu-fu',
  description: '持ち駒の歩と相手の駒1つ。歩で相手の駒をねらえるマス（駒のすぐ下）に打てば正解',
  sample: (rng) => {
    const pos = cell(rng, [2, 6], [1, 7])
    const e = rng.pick(ENEMY_TYPES)
    return {
      placements: [{ type: e, owner: G, pos }],
      subject: pos,
      hand: { fu: 1 },
      params: { e },
    }
  },
  // 作り直すとき: まわりに相手の駒を置いて逃げにくくし、打つ歩にひもを付ける
  soundSample: (rng) => {
    const pos = cell(rng, [2, 6], [1, 7])
    const e = rng.pick(ENEMY_TYPES)
    const base = {
      placements: [{ type: e, owner: G, pos }],
      subject: pos,
      hand: { fu: 1 },
      params: { e },
    }
    return crowd(rng, base, pos, { blockers: [2, 5], support: add(pos, 1, 0) })
  },
  correct: (m, ctx) => isDrop(m, 'fu') && movesTo(m, add(ctx.subject, 1, 0)),
  maxCorrect: 1,
  check: (ctx, _p, correct) => dropIssue(ctx, correct[0]),
  instruction: (_ctx, p) => `持ち駒の歩を打って、相手の${label(p.e)}を取れるようにするにゃ！`,
  explanation: (ctx, p, correct) =>
    `歩は前に1マス進めるから、${label(p.e)}のすぐ下に打てば、次に${label(p.e)}を取れるにゃ。${dropNote(ctx, correct[0], ctx.subject, '歩')}`,
})

export const utsuKei = rulePattern<{ e: PieceType }>({
  id: 'utsu-kei',
  description: '持ち駒の桂と相手の駒1つ。桂で相手の駒をねらえるマス（2つ下の右か左）に打てば正解',
  sample: (rng) => {
    const pos = cell(rng, [0, 5], [1, 7])
    const e = rng.pick(ENEMY_TYPES)
    return {
      placements: [{ type: e, owner: G, pos }],
      subject: pos,
      hand: { kei: 1 },
      params: { e },
    }
  },
  soundSample: (rng) => {
    const pos = cell(rng, [0, 5], [1, 7])
    const e = rng.pick(ENEMY_TYPES)
    const base = {
      placements: [{ type: e, owner: G, pos }],
      subject: pos,
      hand: { kei: 1 },
      params: { e },
    }
    return crowd(rng, base, pos, { blockers: [2, 5], support: add(pos, 2, rng.pick([-1, 1])) })
  },
  correct: (m, ctx) =>
    isDrop(m, 'kei') &&
    m.move.to.row === ctx.subject.row + 2 &&
    Math.abs(m.move.to.col - ctx.subject.col) === 1,
  check: (ctx, _p, correct) => correct.map((m) => dropIssue(ctx, m)).find((x) => x) ?? null,
  instruction: (_ctx, p) => `持ち駒の桂を打って、相手の${label(p.e)}を取れるようにするにゃ！`,
  explanation: (ctx, p, correct) =>
    `桂は2つ前の右か左にとぶから、${label(p.e)}の2つ下の、右か左に打てばいいにゃ。${dropNote(ctx, correct[0], ctx.subject, '桂')}`,
})

// =============================================================================
// 王手
// =============================================================================

export const outeGive = rulePattern({
  id: 'oute-give',
  description: '相手の玉と、こちらの駒2枚。相手の玉に王手をかける手なら正解',
  promotion: 'allow',
  maxCorrect: 8,
  sample: (rng) => {
    const king = cell(rng, [0, 2], [1, 7])
    const types = ['kin', 'gin', 'hi', 'kaku'] as const
    return {
      placements: [
        { type: 'ou', owner: G, pos: king },
        { type: rng.pick(types), owner: S, pos: add(king, rng.int(2, 4), rng.int(-2, 2)) },
        { type: rng.pick(types), owner: S, pos: add(king, rng.int(2, 4), rng.int(-3, 3)) },
      ],
      subject: king,
    }
  },
  // 王手をかけるだけの問題なので、駒得は見ない。王手した駒をただで取られる局面は使わない
  soundness: ['loss', 'mated', 'coop', 'mate'],
  // 作り直すとき: 大駒1枚と金か銀を離して置き、玉のまわりに相手の駒を置く（玉で取り返しにくくする）
  soundSample: (rng) => {
    const king = cell(rng, [0, 2], [1, 7])
    const base = {
      placements: [
        { type: 'ou' as const, owner: G, pos: king },
        {
          type: rng.pick(['hi', 'kaku'] as const),
          owner: S,
          pos: add(king, rng.int(3, 6), rng.int(-3, 3)),
        },
        {
          type: rng.pick(['kin', 'gin'] as const),
          owner: S,
          pos: add(king, rng.int(2, 4), rng.int(-2, 2)),
        },
      ],
      subject: king,
    }
    return crowd(rng, base, king, { blockers: [2, 4], blockerTypes: ['fu', 'kin', 'gin'] })
  },
  correct: (m, ctx) => givesCheck(ctx, m),
  instruction: () =>
    '相手の玉に「王手」をかけるにゃ！王手は、次に玉を取るぞ、とねらう手のことにゃ。',
  explanation: () =>
    '王手をかけられたら、相手は玉を守らないといけないにゃ。王手をどうやっても防げなくなったら「詰み」で、こちらの勝ちにゃ！',
})

/** 玉のまわりで、アプリで押せるマス（味方の駒がいない所）の数 */
function kingTargets(ctx: PatternContext, king: Position): number {
  return reach('ou', king).filter((p) => ctx.state.board[p.row][p.col]?.owner !== S).length
}

export const outeEscape = rulePattern<{ checker: PieceType }>({
  id: 'oute-escape',
  description:
    '玉が遠くの相手の駒に王手されている。玉が逃げられるマスならどこでも正解（相手の駒が動ける所は不正解）',
  allCorrect: true,
  minCorrect: 2,
  sample: (rng) => {
    const king = cell(rng, [4, 6], [2, 6])
    const checker = rng.pick(['hi', 'kaku'] as const)
    const dirs =
      checker === 'hi'
        ? [DIRS.front, DIRS.left, DIRS.right]
        : [DIRS.frontLeft, DIRS.frontRight, DIRS.backLeft, DIRS.backRight]
    const line = ray(king, rng.pick(dirs))
    return {
      placements: [
        { type: 'ou', owner: S, pos: king },
        { type: checker, owner: G, pos: line[rng.int(1, Math.max(1, line.length - 1))] ?? king },
        {
          type: rng.pick(ENEMY_TYPES),
          owner: G,
          pos: add(king, rng.pick([-2, 2]), rng.int(-2, 2)),
        },
      ],
      subject: king,
      params: { checker },
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  check: (ctx, _p, correct) => {
    if (!isCheck(ctx.state.board, S)) return '王手されていない'
    if (kingTargets(ctx, ctx.subject) - correct.length < 2) return '逃げられないマスが2つより少ない'
    return null
  },
  instruction: () => '王手されているにゃ！玉を、取られないマスへ逃がすにゃ！',
  explanation: (_ctx, p) =>
    `${label(p.checker)}が${p.checker === 'kaku' ? 'ななめに' : 'まっすぐ'}ねらっている線の上へ逃げても、まだ王手のままにゃ。相手の駒が利いていないマスへ逃げるにゃ。`,
})

export const outeCapture = rulePattern<{ checker: PieceType }>({
  id: 'oute-capture',
  material: true,
  description:
    '玉が王手されていて、こちらの駒で王手している駒を取れる。取れば正解（玉が逃げるのは不正解）',
  sample: (rng) => {
    const king = cell(rng, [5, 7], [2, 6])
    const checker = rng.pick(['hi', 'kaku', 'kin', 'gin'] as const)
    const at =
      checker === 'hi'
        ? add(king, -rng.int(2, 4), 0)
        : checker === 'kaku'
          ? (() => {
              const k = rng.int(2, 4)
              return add(king, -k, rng.pick([-k, k]))
            })()
          : add(king, -1, rng.int(-1, 1))
    const helper = rng.pick(['kin', 'gin', 'hi', 'kaku'] as const)
    return {
      placements: [
        { type: 'ou', owner: S, pos: king },
        { type: checker, owner: G, pos: at },
        { type: helper, owner: S, pos: add(at, rng.int(-3, 3), rng.int(-3, 3)) },
      ],
      subject: king,
      params: { checker },
    }
  },
  correct: (m, ctx) => isCapture(m, ctx),
  check: (ctx, _p, correct) => {
    if (!isCheck(ctx.state.board, S)) return '王手されていない'
    if (!correct.some((m) => !movesFrom(m, ctx.subject))) return '玉以外の駒で取れない'
    return null
  },
  instruction: () => '王手されているにゃ！王手をしている相手の駒を取るにゃ！',
  explanation: (_ctx, p) =>
    `王手をしている${label(p.checker)}を取ってしまえば、王手はなくなるにゃ。逃げるだけが守り方じゃないにゃ。`,
})

export const outeAigoma = rulePattern<{ checker: PieceType }>({
  id: 'oute-aigoma',
  description:
    '玉が遠くの飛車か香に王手されていて、持ち駒の金がある。間に金を打てば正解（玉が逃げるのは不正解）',
  sample: (rng) => {
    const king = cell(rng, [6, 8], [1, 7])
    const checker = rng.pick(['hi', 'kyo'] as const)
    return {
      placements: [
        { type: 'ou', owner: S, pos: king },
        { type: checker, owner: G, pos: sq(rng.int(1, king.row - 3), king.col) },
      ],
      subject: king,
      hand: { kin: 1 },
      params: { checker },
    }
  },
  // 作り直すとき: 飛車を玉の2つ前に置き（間は1マス）、玉のまわりに自分の駒を置いて逃げ道を減らす。
  // 打った金には玉のひもが付く（飛車で取ると玉で取り返せる）
  soundSample: (rng) => {
    const king = cell(rng, [6, 8], [1, 7])
    const base = {
      placements: [
        { type: 'ou' as const, owner: S, pos: king },
        { type: 'hi' as const, owner: G, pos: add(king, -2, 0) },
      ],
      subject: king,
      hand: { kin: 1 },
      params: { checker: 'hi' as PieceType },
    }
    return crowd(rng, base, king, {
      blockers: [3, 6],
      blockerOwner: 'sente',
      blockerTypes: ['fu', 'kin', 'gin'],
    })
  },
  correct: (m) => isDrop(m),
  check: (ctx) => (isCheck(ctx.state.board, S) ? null : '王手されていない'),
  instruction: (_ctx, p) =>
    `相手の${label(p.checker)}に王手されているにゃ！持ち駒の金を、玉と${label(p.checker)}の間に打って防ぐにゃ！`,
  explanation: () =>
    '間に駒を打って王手を防ぐことを「合い駒」というにゃ。玉が逃げなくても、王手は防げるにゃ。',
})

// =============================================================================
// 反則（禁じ手）
// =============================================================================

export const nifuAll = rulePattern({
  id: 'nifu-all',
  description: '持ち駒の歩と、盤上の味方の歩3〜4枚。二歩にならないマスならどこに打っても正解',
  sample: (rng) => {
    const placements: Placement[] = []
    const n = rng.int(3, 4)
    for (let i = 0; i < n; i++) {
      placements.push({ type: 'fu', owner: S, pos: cell(rng, [5, 6], [0, 8]) })
    }
    return { placements, subject: sq(0, 0), hand: { fu: 1 } }
  },
  correct: (m) => isDrop(m, 'fu'),
  instruction: () => '持ち駒の歩を打つにゃ！でも、歩を打てない「たての列」があるにゃ。',
  explanation: () =>
    '自分の歩がいるたての列には、もう1枚歩を打てないにゃ。これを「二歩」といって、反則負けになるにゃ！',
})

export const nifuTarget = rulePattern<{ blocked: Position }>({
  id: 'nifu-target',
  description:
    '相手の駒が2つ。片方の下は自分の歩がいる列なので二歩で打てない。打てる方の駒の下に歩を打てば正解',
  sample: (rng) => {
    const a = cell(rng, [2, 4], [0, 8])
    const b = cell(rng, [2, 5], [0, 8])
    return {
      placements: [
        { type: rng.pick(ENEMY_TYPES), owner: G, pos: a },
        { type: rng.pick(ENEMY_TYPES), owner: G, pos: b },
        { type: 'fu', owner: S, pos: sq(rng.int(a.row + 2, 7), a.col) },
      ],
      subject: b,
      hand: { fu: 1 },
      params: { blocked: a },
    }
  },
  soundSample: (rng) => {
    const a = cell(rng, [2, 4], [0, 8])
    const b = cell(rng, [2, 5], [0, 8])
    const base = {
      placements: [
        { type: rng.pick(ENEMY_TYPES), owner: G, pos: a },
        { type: rng.pick(ENEMY_TYPES), owner: G, pos: b },
        { type: 'fu' as const, owner: S, pos: sq(rng.int(a.row + 2, 7), a.col) },
      ],
      subject: b,
      hand: { fu: 1 },
      params: { blocked: a },
    }
    return crowd(rng, base, b, { blockers: [2, 5], support: add(b, 1, 0) })
  },
  correct: (m, ctx) => isDrop(m, 'fu') && movesTo(m, add(ctx.subject, 1, 0)),
  maxCorrect: 1,
  check: (ctx, p, correct) => {
    if (ctx.state.board[p.blocked.row + 1][p.blocked.col]) return '二歩になるマスがふさがっている'
    if (ctx.subject.col === p.blocked.col) return '2つの駒が同じ列'
    return dropIssue(ctx, correct[0])
  },
  instruction: () => '持ち駒の歩を打って、相手の駒を取れるようにするにゃ！二歩に気をつけるにゃ。',
  explanation: (ctx, p, correct) => {
    // 2つの駒が同じ種類のときは、マスの名前で言い分ける
    const t = typeAt(ctx, p.blocked)
    const name = t === typeAt(ctx, ctx.subject) ? `${squareName(p.blocked)}の${label(t)}` : label(t)
    return `${name}の下の列には、もう自分の歩がいるにゃ。そこに打つと二歩の反則になるにゃ。${dropNote(ctx, correct[0], ctx.subject, '歩')}`
  },
})

export const uchifuzume = rulePattern<{ front: Position }>({
  id: 'uchifuzume',
  description:
    '相手の玉は1段目で、逃げ道は相手の駒でふさがっている。玉の前に歩を打つと打ち歩詰め（反則）。香を打って王手すれば正解',
  promotion: 'allow',
  sample: (rng) => {
    const c = rng.int(2, 6)
    const m = rng.pick([-1, 1])
    const king = sq(0, c)
    return {
      placements: [
        { type: 'ou', owner: G, pos: king },
        { type: 'fu', owner: G, pos: sq(1, c - 1) },
        { type: 'fu', owner: G, pos: sq(1, c + 1) },
        { type: 'kyo', owner: G, pos: sq(0, c + m) },
        { type: 'kei', owner: G, pos: sq(0, c - m) },
        { type: rng.pick(['gin', 'kin'] as const), owner: S, pos: sq(2, c + m) },
      ],
      subject: king,
      hand: { fu: 1, kyo: 1 },
      params: { front: sq(1, c) },
    }
  },
  correct: (m, ctx) => isDrop(m) && givesCheck(ctx, m),
  check: (ctx, p) => {
    if (ctx.state.board[p.front.row][p.front.col]) return '玉の前がふさがっている'
    if (!isDropPawnMate(ctx.state, p.front, S)) return '玉の前に歩を打っても詰みにならない'
    if (ctx.legal.some((m) => isDrop(m, 'fu') && movesTo(m, p.front))) {
      return '打ち歩詰めのマスが合法手に入っている'
    }
    return null
  },
  instruction: () => '持ち駒を打って、相手の玉に王手をかけるにゃ！でも、反則には気をつけるにゃ。',
  explanation: () =>
    '歩を打って玉を詰ませるのは「打ち歩詰め」という反則にゃ。香なら、打って王手しても大丈夫にゃ。',
})

export const ikidokoro = rulePattern({
  id: 'ikidokoro',
  description: '4段目の桂。前にとぶと2段目に入り、行き所がなくなるので必ず成る。桂を動かせば正解',
  promotion: 'allow',
  sample: (rng) => {
    const pos = cell(rng, [3, 3], [1, 7])
    return {
      placements: [
        { type: 'kei', owner: S, pos },
        { type: 'kin', owner: S, pos: cell(rng, [6, 7], [1, 7]) },
      ],
      subject: pos,
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  check: (_ctx, _p, correct) =>
    correct.every((m) => isPromotion(m)) ? null : '成らずに進める手がある',
  instruction: () => '桂を前にとばすにゃ！どうなるかな？',
  explanation: () =>
    '桂は上の2段に入ると、もう前に動けなくなるにゃ。だからそこでは必ず成るにゃ。動けなくなる所へ成らずに進んだり、打ったりするのは反則にゃ。',
})

export const ikidokoroKyo = rulePattern<{ target: Position }>({
  id: 'ikidokoro-kyo',
  description:
    '香のまっすぐ前の1段目に相手の駒。取ると1段目に入り、行き所がなくなるので必ず成る。取れば正解',
  promotion: 'allow',
  sample: (rng) => {
    const pos = cell(rng, [3, 6], [1, 7])
    const target = sq(0, pos.col)
    return {
      placements: [
        { type: 'kyo', owner: S, pos },
        { type: rng.pick(ENEMY_TYPES), owner: G, pos: target },
        {
          type: rng.pick(ENEMY_TYPES),
          owner: G,
          pos: add(pos, rng.int(-3, -1), rng.pick([-1, 1])),
        },
      ],
      subject: pos,
      params: { target },
    }
  },
  correct: (m, ctx, p) => movesFrom(m, ctx.subject) && movesTo(m, p.target),
  check: (_ctx, _p, correct) =>
    correct.length === 1 && isPromotion(correct[0]) ? null : '成らずに取れる手がある',
  instruction: (ctx, p) =>
    `香で、いちばん奥の${label(typeAt(ctx, p.target))}を取るにゃ！取ったあと、香はどうなるかな？`,
  explanation: () =>
    '香はいちばん奥の段に行くと、もう前に動けないにゃ。だからそこでは必ず成るにゃ。成らずに進むのは反則にゃ。',
})

export const uchifuzumeMate = rulePattern<{ front: Position }>({
  id: 'uchifuzume-mate',
  description:
    '玉の前に歩を打つと詰むが、打ち歩詰めで反則。持ち駒の金を同じ所に打てば詰み（正解は詰む手）',
  promotion: 'allow',
  sample: (rng) => {
    const c = rng.int(1, 7)
    const m = rng.pick([-1, 1])
    const king = sq(0, c)
    return {
      placements: [
        { type: 'ou', owner: G, pos: king },
        { type: 'fu', owner: G, pos: sq(1, c - 1) },
        { type: 'fu', owner: G, pos: sq(1, c + 1) },
        { type: rng.pick(['kyo', 'kei'] as const), owner: G, pos: sq(0, c + m) },
        { type: rng.pick(['kyo', 'kei'] as const), owner: G, pos: sq(0, c - m) },
        {
          type: rng.pick(['gin', 'kin'] as const),
          owner: S,
          pos: rng.pick([sq(2, c + m), sq(2, c)]),
        },
      ],
      subject: king,
      hand: { fu: 1, kin: 1 },
      params: { front: sq(1, c) },
    }
  },
  correct: (m, ctx) => {
    const next = after(ctx, m)
    return isCheck(next.board, G) && isCheckmate(next, G)
  },
  maxCorrect: 1,
  check: (ctx, p) => {
    if (ctx.state.board[p.front.row][p.front.col]) return '玉の前がふさがっている'
    if (!isDropPawnMate(ctx.state, p.front, S)) return '玉の前に歩を打っても詰みにならない'
    return null
  },
  meta: () => ({ kind: 'mate' }),
  instruction: () => '1手で相手の玉を詰ませるにゃ！でも、反則には気をつけるにゃ。',
  explanation: () =>
    '歩を打って詰ませるのは「打ち歩詰め」の反則にゃ。金を打てば、反則にならずに詰みにゃ！',
})
