/**
 * 第4章「序盤と作戦」の「攻めと守りの考え方」の基本の問題（kangaePatterns.ts の型を、第4章の文にしたもの）
 *
 * 局面と正解は kangaePatterns.ts の型のまま（第5章も同じ型を使うので、型のファイルは変えない）。
 * 第4章では、オーナーの決まりとレビューに合わせて、文だけを変える:
 *   - 指示文で答え（動かす駒・向き・マス）を言わない（決まり1）。「歩を1つ前に突く」「攻めの駒を1枚足して」をやめる
 *   - 解説に理由を書く（決まり5）。取り返す相手の駒を棋譜（△同○）で書き、まぎれの手は何をされるかを書く
 *   - 数の攻め: 正解が2つ（どちらの駒で取っても得）のときも合う文にし、「安い駒から取る」を教える（レビュー 3-2[8]〜[10]）
 *   - 歩で突破口: 「取られても取り返せる」ではなく「数で負けない」で選ぶ（レビュー 3-5[8][10]・5-5[3]）。
 *     歩どうしの交換は損をしないことも書く（レビュー 3-2[5] と 3-5[7]）
 */

import type { BoardState, PieceType, Position } from '../../../src/lib/shogi/types'
import { samePos, squareName } from '../board'
import {
  type LegalMove,
  type Pattern,
  type PatternContext,
  type Step,
  stepMove,
} from '../generator'
import { moveGain } from '../material'
import { addAttacker, addDefender, kazuCapture, pawnBreak, safePromote } from './kangaePatterns'
import { PIECE_LABEL } from './rule'
import { coveringPieces } from './sonPatterns'

const label = (t: PieceType) => PIECE_LABEL[t]
const typeAt = (s: BoardState, p: Position): PieceType => {
  const x = s.board[p.row][p.col]
  if (!x) throw new Error('駒がない')
  return x.type
}
/** 正解の手（moveTree の1手目） */
const correctOf = (ctx: PatternContext, tree: Step[][]): LegalMove[] =>
  tree
    .map((seq) => ctx.legal.find((m) => m.sfen === stepMove(seq[0])))
    .filter((m): m is LegalMove => !!m)
const moverOf = (ctx: PatternContext, m: LegalMove): PieceType =>
  m.move.type === 'drop' ? m.move.piece : typeAt(ctx.state, m.move.from)
const at = (p: Position) => squareName(p)
/** 駒の名前（マスつき） */
const named = (s: BoardState, p: Position) => `${at(p)}の${label(typeAt(s, p))}`

function uniqLabels(ctx: PatternContext, ms: LegalMove[]): string[] {
  return [
    ...new Set(
      ms.map((m) =>
        m.move.type === 'move' ? named(ctx.state, m.move.from) : label(moverOf(ctx, m)),
      ),
    ),
  ]
}

/** 数の攻め（安い駒から取る） */
export const kazuCapture4: Pattern = {
  ...kazuCapture,
  instruction: () =>
    '相手の歩が2つ取れそうにゃ。それぞれのマスに利いている駒の数をくらべて、得をするほうを取るにゃ！',
  explanation: (ctx, raw, tree) => {
    const p = raw as { win: Position; lose: Position; loser: Position }
    const correct = correctOf(ctx, tree)
    const defender = coveringPieces(ctx.state.board, p.win, 'gote')[0]
    const d = defender ? label(typeAt(ctx.state, defender)) : '駒'
    const takers = uniqLabels(ctx, correct)
    const loseDef = coveringPieces(ctx.state.board, p.lose, 'gote')[0]
    const ld = loseDef ? label(typeAt(ctx.state, loseDef)) : '駒'
    const who = `${takers.join('か')}で取れば`
    return `${at(p.win)}の歩は、攻める駒が2枚、守る駒が1枚にゃ。${who}、△同${d}と取り返されても、もう1枚で取り返せて、歩1枚の得にゃ。取り合いでは、安い駒から先に取ると損をしにくいにゃ。${at(p.lose)}の歩は1枚と1枚なので、取ると△同${ld}と${named(ctx.state, p.loser)}を取られて損をするにゃ。`
  },
}

/** 攻めの駒を足す */
export const addAttacker4: Pattern = {
  ...addAttacker,
  instruction: () => 'ねらっている相手の歩は、いま取ると損にゃ。取る前に、数で勝つ形を作るにゃ！',
  explanation: (ctx, raw, tree) => {
    const p = raw as { target: Position }
    const correct = correctOf(ctx, tree)
    const mover = label(moverOf(ctx, correct[0]))
    const def = coveringPieces(ctx.state.board, p.target, 'gote')[0]
    const d = def ? label(typeAt(ctx.state, def)) : '駒'
    const now = coveringPieces(ctx.state.board, p.target, 'sente')[0]
    const nowText = now ? `いま${named(ctx.state, now)}で取ると、△同${d}と取り返されて損にゃ。` : ''
    return `${nowText}${mover}を動かして、${at(p.target)}の歩に利く駒を足すと、攻める駒が2枚、守る駒が1枚になるにゃ。次に歩を取れば、△同${d}と取り返されても、もう1枚で取り返せるにゃ。`
  },
}

/** 歩で突破口を作る（数で負けない所でぶつける） */
export const pawnBreak4: Pattern = {
  ...pawnBreak,
  instruction: () =>
    '突破口を作るにゃ！相手の駒とぶつかる所で、利いている駒の数をくらべて、数で負けない所を選ぶにゃ。',
  explanation: (ctx, _raw, tree) => {
    const [good] = correctOf(ctx, tree)
    const to = good.move.to
    const next = { ...ctx.state, board: ctx.state.board.map((r) => [...r]) }
    if (good.move.type === 'move') {
      next.board[to.row][to.col] = next.board[good.move.from.row][good.move.from.col]
      next.board[good.move.from.row][good.move.from.col] = null
    }
    const [back] = coveringPieces(next.board, to, 'sente')
    const backText = back ? `${named(next, back)}で取り返せるにゃ` : '取り返せるにゃ'
    // ほかにぶつけられる歩（数で負ける所）
    const others = ctx.legal.filter(
      (m) =>
        m.move.type === 'move' &&
        m.sfen !== good.sfen &&
        typeAt(ctx.state, m.move.from) === 'fu' &&
        m.move.to.row > 0 &&
        ctx.state.board[m.move.to.row - 1][m.move.to.col]?.owner === 'gote',
    )
    let otherText = ''
    const o = others.find((m) => moveGain(ctx.state, m) < 0)
    if (o && o.move.type === 'move') {
      const b = { ...ctx.state, board: ctx.state.board.map((r) => [...r]) }
      b.board[o.move.to.row][o.move.to.col] = b.board[o.move.from.row][o.move.from.col]
      b.board[o.move.from.row][o.move.from.col] = null
      const mine = coveringPieces(b.board, o.move.to, 'sente').length
      const theirs = coveringPieces(b.board, o.move.to, 'gote').length
      otherText = `${at(o.move.from)}の歩をぶつけると、${at(o.move.to)}に利いている駒が自分${mine}枚・相手${theirs}枚で数で負けるので、取り合うと最後に相手に取られて損をするにゃ。`
    }
    if (good.move.type !== 'move') return ''
    return `${at(good.move.from)}の歩を突くと、相手に取られても${backText}。歩どうしの交換なら損はしないで、攻めの道が開くにゃ。${otherText}`
  },
}

/** 守りの駒を足す */
export const addDefender4: Pattern = {
  ...addDefender,
  instruction: (ctx, raw) => {
    const p = raw as { target: Position }
    return `自分の${label(typeAt(ctx.state, p.target))}が、相手にねらわれているにゃ。その駒は動かさずに守って、取られても取り返せる形にするにゃ！`
  },
  explanation: (ctx, raw, tree) => {
    const p = raw as { target: Position }
    const correct = correctOf(ctx, tree)
    const movers = [...new Set(correct.map((m) => label(moverOf(ctx, m))))]
    const att = coveringPieces(ctx.state.board, p.target, 'gote')[0]
    const a = att ? label(typeAt(ctx.state, att)) : '駒'
    const t = label(typeAt(ctx.state, p.target))
    return `${movers.join('か')}を動かして、${at(p.target)}の${t}に守りの駒を足すにゃ。相手が△${at(p.target)}${a}と取ってきても、取り返せば${a}を取れるので、相手は取りにくくなるにゃ。何もしないと、${t}をただで取られてしまうにゃ。`
  },
}

/** 攻めのゴール: 大駒を、取られないマスに成りこむ */
export const safePromote4: Pattern = {
  ...safePromote,
  instruction: () => '大駒を相手の陣地に入れるチャンスにゃ。相手に取られないマスを選んで成るにゃ！',
  explanation: (ctx, raw, tree) => {
    const p = raw as { major: Position }
    const t = typeAt(ctx.state, p.major)
    const made = t === 'hi' ? '龍' : '馬'
    const correct = correctOf(ctx, tree)
    const squares = [...new Set(correct.map((m) => at(m.move.to)))]
    // 取られるマスに成る手（まぎれ）
    const bad = ctx.legal.find(
      (m) =>
        m.move.type === 'move' &&
        samePos(m.move.from, p.major) &&
        m.sfen.endsWith('+') &&
        moveGain(ctx.state, m) < 0,
    )
    let badText = ''
    if (bad) {
      const by = coveringPieces(ctx.state.board, bad.move.to, 'gote')[0]
      if (by)
        badText = `${at(bad.move.to)}に成ると、△同${label(typeAt(ctx.state, by))}と取られて大損にゃ。`
    }
    return `${squares.join('か')}に成ると、相手の駒が利いていないので取られないにゃ。${label(t)}が${made}になって、攻めのゴールにとどいたにゃ。${badText}成りこむ前に、そのマスの利きを見るにゃ。`
  },
}
