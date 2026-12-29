/**
 * 座学の盤の図・クイズの「事実」を、アプリ側のルール（app/lib/shogi）で確かめる部品（テスト用）
 *
 * komaRules.test.ts（第1章）と outeTsumi.test.ts（第2章）で使う。生成とは別に書いたもの。
 * appCheck.ts と同じく、アプリのコードを読むので Vitest からだけ使う。
 */

import type { BoardDiagram } from '@komaneko/shared'
import type { SequenceMove } from '../../../app/mocks/lessonData'
import type { BoardState, PieceType, Position } from '../../src/lib/shogi/types'
import { appApply, appLegal, asTurn } from './appCheck'
import {
  appGetDropPositions,
  appGetPossibleMoves,
  appIsCheck,
  appIsCheckmate,
  appIsDropPawnMate,
  appParseSfen,
  movesMatch,
  parseSfenMove,
} from './appLogic'
import type { Evasion, FactStep, LectureFact } from './patterns/komaRulesDiagram'

export const ZEN = ['', '１', '２', '３', '４', '５', '６', '７', '８', '９']
export const KANJI = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九']
export const LABEL: Record<string, string> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛車',
  ou: '玉',
  to: 'と金',
  narikyo: '成香',
  narikei: '成桂',
  narigin: '成銀',
  uma: '馬',
  ryu: '龍',
}
/** 棋譜の駒の名前 */
export const KIFU: Record<string, string> = { ...LABEL, hi: '飛' }

/** "5e" → 盤の位置（9筋が col 0、一段目が row 0） */
export const pos = (square: string): Position => ({
  row: square.charCodeAt(1) - 'a'.charCodeAt(0),
  col: 9 - Number(square[0]),
})
export const name = (square: string) => `${ZEN[Number(square[0])]}${KANJI[pos(square).row + 1]}`
export const key = (p: Position) => `${9 - p.col}${String.fromCharCode(97 + p.row)}`
export const sorted = (xs: string[]) => [...xs].sort()
const same = (a: string[], b: string[]) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))

export function appReach(state: BoardState, square: string): string[] {
  const p = pos(square)
  const piece = state.board[p.row][p.col]
  if (!piece) throw new Error(`${square} に駒がない`)
  return appGetPossibleMoves(state.board, p, piece).map(key)
}

/** 何もない盤に先手の駒を1つ置いたときの動ける先 */
export function appReachAlone(type: PieceType, square: string): string[] {
  const state = appParseSfen('9/9/9/9/9/9/9/9/9 b - 1')
  const p = pos(square)
  state.board[p.row][p.col] = { type, owner: 'sente' }
  return appReach(state, square)
}

export function parseMove(move: string): SequenceMove {
  const m = parseSfenMove(move)
  if (!m) throw new Error(`手が読めない: ${move}`)
  return m
}

export const isLegalFor = (state: BoardState, m: SequenceMove) =>
  appLegal(state, 'sente').some((l) => movesMatch(m, l))

/** 指すと相手（後手）の玉が詰むか */
export function matesApp(state: BoardState, m: SequenceMove): boolean {
  const next = asTurn(appApply(state, m), 'gote')
  return appIsCheck(next.board, 'gote') && appIsCheckmate(next, 'gote')
}

function ownKing(state: BoardState): Position {
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = state.board[row][col]
      if (p?.type === 'ou' && p.owner === 'sente') return { row, col }
    }
  }
  throw new Error('自分の玉がない')
}

/** 王手のかわし方の種類 */
export function evasionOf(state: BoardState, m: SequenceMove): Evasion {
  const king = ownKing(state)
  const target = state.board[m.to.row][m.to.col]
  if (target && target.owner === 'gote') {
    const attacks = appGetPossibleMoves(state.board, m.to, target).some(
      (p: Position) => p.row === king.row && p.col === king.col,
    )
    if (attacks) return 'toru'
  }
  const fromKing = m.type === 'move' && m.from && m.from.row === king.row && m.from.col === king.col
  return fromKing ? 'nige' : 'aigoma'
}

export function evasionKinds(state: BoardState): Set<Evasion> {
  return new Set(appLegal(state, 'sente').map((m) => evasionOf(state, m)))
}

const tone = (d: BoardDiagram, t: 'strong' | 'soft') =>
  (d.highlights ?? []).filter((h) => h.tone === t).map((h) => h.square)

const EMPTY = '9/9/9/9/9/9/9/9/9 b - 1'
const EVASION_LABEL: Record<Evasion, string> = { nige: '逃げる', toru: '取る', aigoma: '合駒' }

/** 事実が正しければ空の配列、まちがいがあれば理由 */
export function checkFact(step: FactStep, fact: LectureFact): string[] {
  const errors: string[] = []
  const d = step.content.diagram
  const isQuiz = step.type === 'quiz'
  const choices = step.type === 'quiz' ? step.content.choices : []
  const answer = step.type === 'quiz' ? step.content.answerIndex : -1
  const need = (cond: boolean, msg: string) => {
    if (!cond) errors.push(msg)
  }
  // 図のいらない事実
  if (fact.kind === 'drop-ranks') {
    const empty = appParseSfen(EMPTY)
    const ranks = new Set(
      appGetDropPositions(empty.board, fact.piece, 'sente').map((p: Position) => p.row + 1),
    )
    fact.ranks.forEach((r, i) => {
      need(choices[i] === `${KANJI[r]}段目`, `選択肢${i + 1}が ${KANJI[r]}段目 でない`)
      need(!ranks.has(r) === (i === answer), `${KANJI[r]}段目: 打てないかどうかが答えと合わない`)
    })
    return errors
  }
  if (!d) return ['図がない']
  const s = appParseSfen(d.sfen)
  const pieceAt = (square: string) => s.board[pos(square).row][pos(square).col]

  switch (fact.kind) {
    case 'reach': {
      need(same(tone(d, 'strong'), fact.from), '濃く光ったマスが、動かす駒のマスでない')
      const want = [...new Set(fact.from.flatMap((sq) => appReach(s, sq)))]
      need(
        same(tone(d, 'soft'), want),
        `淡く光ったマスが、駒の動ける先（${sorted(want)}）と同じでない`,
      )
      break
    }
    case 'which-piece': {
      need(isQuiz, 'クイズでない')
      need(d.sfen === EMPTY, '何もない盤でない')
      need(same(tone(d, 'strong'), [fact.at]), '濃いマスが at でない')
      fact.pieces.forEach((t, i) => {
        need(choices[i] === LABEL[t], `選択肢${i + 1}が ${LABEL[t]} でない`)
        const ok = same(appReachAlone(t, fact.at), tone(d, 'soft'))
        need(ok === (i === answer), `${LABEL[t]}: 光ったマスとの一致が答えと合わない`)
      })
      break
    }
    case 'square-name': {
      const strong = tone(d, 'strong')
      need(strong.length === 1, '濃く光ったマスが1つでない')
      const n = name(strong[0])
      if (step.type === 'quiz') {
        need(choices[answer] === n, `答えが ${n} でない`)
        need(choices.filter((c) => c === n).length === 1, `${n} の選択肢が1つでない`)
      } else {
        need(step.content.body.includes(`「${n}」`), `本文に「${n}」がない`)
      }
      break
    }
    case 'file':
    case 'rank': {
      const squares =
        fact.kind === 'file'
          ? Array.from({ length: 9 }, (_, i) => `${fact.file}${String.fromCharCode(97 + i)}`)
          : Array.from({ length: 9 }, (_, i) => `${i + 1}${String.fromCharCode(96 + fact.rank)}`)
      need(same(tone(d, 'soft'), squares), '淡く光ったマスが、その筋・段のマスでない')
      const label = fact.kind === 'file' ? `${ZEN[fact.file]}筋` : `${KANJI[fact.rank]}段目`
      if (isQuiz) {
        need(choices[answer] === label, `答えが ${label} でない`)
        need(choices.filter((c) => c === label).length === 1, `${label} の選択肢が1つでない`)
      }
      break
    }
    case 'reach-count': {
      const n = appReach(s, fact.from).length
      need(fact.counts[answer] === n, `答えが ${n}マス でない`)
      fact.counts.forEach((c, i) => {
        need(choices[i] === `${c}マス`, `選択肢${i + 1}が ${c}マス でない`)
        if (i !== answer) need(c !== n, `選択肢${i + 1}も正しい`)
      })
      break
    }
    case 'drop-files': {
      need((s.capturedPieces.sente[fact.piece] ?? 0) > 0, '持ち駒にない')
      const files = new Set(
        appGetDropPositions(s.board, fact.piece, 'sente').map((p: Position) => 9 - p.col),
      )
      fact.files.forEach((f, i) => {
        need(choices[i] === `${ZEN[f]}筋`, `選択肢${i + 1}が ${ZEN[f]}筋 でない`)
        need(files.has(f) === (i === answer), `${ZEN[f]}筋: 打てるかどうかが答えと合わない`)
      })
      break
    }
    case 'can-drop': {
      need((s.capturedPieces.sente[fact.piece] ?? 0) > 0, '持ち駒にない')
      const can = appGetDropPositions(s.board, fact.piece, 'sente').some(
        (p: Position) => 9 - p.col === fact.file,
      )
      need(choices[answer].startsWith('打てる') === can, '打てるかどうかが答えと合わない')
      break
    }
    case 'check': {
      need(appIsCheck(s.board, fact.side) === fact.inCheck, '王手かどうかが図と合わない')
      if (isQuiz) {
        need(
          (choices[answer] === 'されている') === fact.inCheck,
          '「王手されているか」の答えが図と合わない',
        )
      }
      break
    }
    case 'piece-at': {
      fact.squares.forEach((sq, i) => {
        need(choices[i] === name(sq), `選択肢${i + 1}が ${name(sq)} でない`)
        const p = pieceAt(sq)
        const has = p?.owner === 'sente' && p.type === fact.piece
        need(
          has === (i === answer),
          `${name(sq)}: 自分の${LABEL[fact.piece]}があるかが答えと合わない`,
        )
      })
      break
    }
    case 'mate': {
      const mated = appIsCheck(s.board, 'gote') && appIsCheckmate(asTurn(s, 'gote'), 'gote')
      need(mated === fact.mated, '詰んでいるかどうかが図と合わない')
      if (isQuiz) {
        need(
          (choices[answer] === '詰んでいる') === fact.mated,
          '「詰んでいるか」の答えが図と合わない',
        )
      }
      break
    }
    case 'mate-move': {
      const m = parseMove(fact.move)
      need(isLegalFor(s, m), `${fact.move} が指せない`)
      need(matesApp(s, m), `${fact.move} で詰まない`)
      if (m.type === 'drop') need(m.piece !== 'fu', '持ち駒の歩を打って詰ませている（打ち歩詰め）')
      need(tone(d, 'strong').includes(key(m.to)), '行き先が光っていない')
      break
    }
    case 'mate-choice': {
      need(fact.moves.length === choices.length, '選択肢の数と手の数が合わない')
      fact.moves.forEach((mv, i) => {
        const m = parseMove(mv)
        need(isLegalFor(s, m), `選択肢${i + 1}（${mv}）が指せない`)
        need(matesApp(s, m) === (i === answer), `選択肢${i + 1}: 詰むかどうかが答えと合わない`)
        need(choices[i].includes(name(key(m.to))), `選択肢${i + 1}に ${name(key(m.to))} がない`)
      })
      break
    }
    case 'evasion': {
      need(appIsCheck(s.board, 'sente'), '自分の玉が王手されていない')
      const m = parseMove(fact.move)
      need(isLegalFor(s, m), `${fact.move} が指せない`)
      need(evasionOf(s, m) === fact.how, `${fact.move} のかわし方が ${fact.how} でない`)
      need(
        (d.arrows ?? []).some((a) => a.from === fact.move.slice(0, 2) && a.to === key(m.to)),
        '手の矢印がない',
      )
      break
    }
    case 'evasion-set': {
      need(appIsCheck(s.board, 'sente'), '自分の玉が王手されていない')
      need(same([...evasionKinds(s)], fact.available), 'できるかわし方が図と合わない')
      break
    }
    case 'evasion-kinds': {
      need(appIsCheck(s.board, 'sente'), '自分の玉が王手されていない')
      const kinds = evasionKinds(s)
      fact.kinds.forEach((k, i) => {
        need(choices[i] === EVASION_LABEL[k], `選択肢${i + 1}が ${EVASION_LABEL[k]} でない`)
        need(kinds.has(k) === (i === answer), `${EVASION_LABEL[k]}: できるかどうかが答えと合わない`)
      })
      break
    }
    case 'escapes': {
      need(appIsCheck(s.board, 'sente'), '自分の玉が王手されていない')
      const from = pos(fact.from)
      need(pieceAt(fact.from)?.type === 'ou', 'from に玉がない')
      const dests = appLegal(s, 'sente')
        .filter((m) => m.type === 'move' && m.from?.row === from.row && m.from?.col === from.col)
        .map((m) => key(m.to))
      need(same(tone(d, 'strong'), [fact.from]), '濃く光ったマスが玉でない')
      need(same(tone(d, 'soft'), dests), `淡く光ったマスが逃げられるマス（${sorted(dests)}）でない`)
      break
    }
    case 'escape-choice': {
      need(appIsCheck(s.board, 'sente'), '自分の玉が王手されていない')
      const reach = appGetPossibleMoves(s.board, pos(fact.from), {
        type: 'ou',
        owner: 'sente',
      }).map(key)
      fact.squares.forEach((sq, i) => {
        need(choices[i] === name(sq), `選択肢${i + 1}が ${name(sq)} でない`)
        need(reach.includes(sq), `${name(sq)} は玉の動ける先でない`)
        const m: SequenceMove = { type: 'move', from: pos(fact.from), to: pos(sq) }
        need(
          (isLegalFor(s, m) === fact.legal) === (i === answer),
          `${name(sq)}: 逃げられるかどうかが答えと合わない`,
        )
      })
      break
    }
    case 'block-drops': {
      need(appIsCheck(s.board, 'sente'), '自分の玉が王手されていない')
      const drops = appLegal(s, 'sente')
        .filter((m) => m.type === 'drop' && m.piece === fact.piece)
        .map((m) => key(m.to))
      need(drops.length > 0, '打てるマスがない')
      need(same(tone(d, 'soft'), drops), `淡く光ったマスが打てるマス（${sorted(drops)}）でない`)
      break
    }
    case 'legal-choice': {
      need(fact.moves.length === choices.length, '選択肢の数と手の数が合わない')
      fact.moves.forEach((mv, i) => {
        const m = parseMove(mv)
        need(
          isLegalFor(s, m) === (i === answer),
          `選択肢${i + 1}（${mv}）: 指せるかどうかが答えと合わない`,
        )
        const type =
          m.type === 'drop' ? m.piece : m.from ? s.board[m.from.row][m.from.col]?.type : undefined
        need(type !== undefined && choices[i].includes(LABEL[type]), `選択肢${i + 1}の駒が合わない`)
      })
      break
    }
    case 'uchifuzume': {
      const to = pos(fact.to)
      need((s.capturedPieces.sente.fu ?? 0) > 0, '持ち駒に歩がない')
      need(!s.board[to.row][to.col], '打つマスがふさがっている')
      need(appIsDropPawnMate(s, to, 'sente'), '歩を打っても詰まない（打ち歩詰めでない）')
      need(!isLegalFor(s, { type: 'drop', piece: 'fu', to }), '打ち歩詰めの手が合法手に入っている')
      if (isQuiz) need(choices[answer].startsWith('打てない'), '答えが「打てない」でない')
      break
    }
    case 'drop-check': {
      const to = pos(fact.to)
      const drop: SequenceMove = { type: 'drop', piece: 'fu', to }
      need(isLegalFor(s, drop), '歩を打てない')
      if (isLegalFor(s, drop)) {
        need(appIsCheck(appApply(s, drop).board, 'gote'), '歩を打っても王手にならない')
        need(!matesApp(s, drop), '歩を打つと詰む（打ち歩詰め）')
      }
      if (isQuiz) need(choices[answer].startsWith('打てる'), '答えが「打てる」でない')
      break
    }
    case 'kifu': {
      const piece = pieceAt(fact.from)
      if (!piece) return ['from に駒がない']
      const label = `${name(fact.to)}${KIFU[piece.type]}`
      need(
        (d.arrows ?? []).some((a) => a.from === fact.from && a.to === fact.to),
        '手の矢印がない',
      )
      need(
        isLegalFor(s, { type: 'move', from: pos(fact.from), to: pos(fact.to) }),
        '矢印の手が指せない',
      )
      if (isQuiz) {
        need(choices[answer] === label, `答えが ${label} でない`)
        need(choices.filter((c) => c === label).length === 1, `${label} の選択肢が1つでない`)
      } else {
        need(step.content.body.includes(`「${label}」`), `本文に「${label}」がない`)
      }
      break
    }
    default:
      return [`確かめ方がない事実: ${(fact as LectureFact).kind}`]
  }
  return errors
}
