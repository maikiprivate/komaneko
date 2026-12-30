/**
 * 第5章「中盤の戦い方」の座学の「事実」を、アプリ側のルール（app/lib/shogi）で確かめる部品（テスト用）
 *
 * lectureFactCheck.ts の checkFact と同じ考え方で、生成とは別に書いたもの。第5章で足した事実
 * （king-safety・guards・idle・idle-choice・activate・line-open）だけを扱い、ほかは checkFact に任せる。
 * アプリのコードを読むので Vitest からだけ使う。
 */

import type { BoardDiagram } from '@komaneko/shared'
import type { BoardState, Position } from '../../src/lib/shogi/types'
import { appApply, appExchange, appReachesCamp } from './appCheck'
import { appParseSfen } from './appLogic'
import { LABEL, checkFact, isLegalFor, key, name, parseMove, pos } from './lectureFactCheck'
import type { FactStep, LectureFact } from './patterns/komaRulesDiagram'

/** 第5章で足した事実の種類 */
export const CHUBAN_FACTS = [
  'king-safety',
  'guards',
  'idle',
  'idle-choice',
  'activate',
  'line-open',
] as const

/** 遊び駒の距離（これ以上）・働いている駒の距離（これ以下） */
const IDLE = 4
const NEAR = 2

const dist = (a: Position, b: Position) =>
  Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col))

function own(state: BoardState): Position[] {
  const out: Position[] = []
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++)
      if (state.board[row][col]?.owner === 'sente') out.push({ row, col })
  return out
}

/** 戦いの場所から遠い自分の駒（遊び駒）がちょうど1枚で、ほかはそばにいるなら、その駒のマス。そうでなければ null */
export function idleOf(state: BoardState, battle: string): string | null {
  const b = pos(battle)
  const mine = own(state)
  const far = mine.filter((p) => dist(p, b) >= IDLE)
  if (far.length !== 1) return null
  if (!mine.every((p) => p === far[0] || dist(p, b) <= NEAR)) return null
  return key(far[0])
}

/** owner の玉のすぐまわり（8マス）にいる、同じ持ち主の金・銀の数 */
export function guardsOf(state: BoardState, owner: 'sente' | 'gote'): number {
  let king: Position | null = null
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) {
      const p = state.board[row][col]
      if (p?.type === 'ou' && p.owner === owner) king = { row, col }
    }
  if (!king) throw new Error(`${owner} の玉がない`)
  let n = 0
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue
      const p = state.board[king.row + dr]?.[king.col + dc]
      if (p && p.owner === owner && (p.type === 'kin' || p.type === 'gin')) n++
    }
  return n
}

const arrowOf = (d: BoardDiagram, move: string) =>
  (d.arrows ?? []).some((a) => a.from === move.slice(0, 2) && a.to === move.slice(2, 4))
const strongOf = (d: BoardDiagram) =>
  (d.highlights ?? []).filter((h) => h.tone === 'strong').map((h) => h.square)

/** 「９九の銀」→ マスと駒の名前 */
function parseChoice(choice: string): { square: string; label: string } | null {
  const m = /^([１-９][一二三四五六七八九])の(.+)$/.exec(choice)
  if (!m) return null
  const file = '１２３４５６７８９'.indexOf(m[1][0]) + 1
  const rank = '一二三四五六七八九'.indexOf(m[1][1])
  return { square: `${file}${String.fromCharCode(97 + rank)}`, label: m[2] }
}

/** 事実を確かめる。第5章で足した事実でなければ checkFact に任せる */
export function checkChubanFact(step: FactStep, fact: LectureFact): string[] {
  if (!(CHUBAN_FACTS as readonly string[]).includes(fact.kind)) return checkFact(step, fact)
  const errors: string[] = []
  const need = (cond: boolean, msg: string) => {
    if (!cond) errors.push(msg)
  }
  const d = step.content.diagram
  if (!d) return ['図がない']
  const s = appParseSfen(d.sfen)
  const isQuiz = step.type === 'quiz'
  const choices = step.type === 'quiz' ? step.content.choices : []
  const answer = step.type === 'quiz' ? step.content.answerIndex : -1

  switch (fact.kind) {
    case 'king-safety': {
      const mine = guardsOf(s, 'sente')
      const theirs = guardsOf(s, 'gote')
      need(mine !== theirs, '玉のまわりの金銀の数が同じ')
      need(
        choices.length === 2 && choices.includes('自分の玉') && choices.includes('相手の玉'),
        '選択肢が「自分の玉・相手の玉」でない',
      )
      const want = mine > theirs ? '自分の玉' : '相手の玉'
      need(choices[answer] === want, `答えが ${want} でない（自分${mine}枚・相手${theirs}枚）`)
      break
    }
    case 'guards': {
      const n = guardsOf(s, fact.side)
      need(choices[answer] === `${n}枚`, `答えが ${n}枚 でない`)
      choices.forEach((c, i) => {
        need(/^\d+枚$/.test(c), `選択肢${i + 1}が「◯枚」でない`)
        if (i !== answer) need(c !== `${n}枚`, `選択肢${i + 1}も正しい`)
      })
      break
    }
    case 'idle': {
      need(!isQuiz, 'クイズでは idle-choice を使う')
      const idle = idleOf(s, fact.battle)
      need(idle === fact.square, `遊び駒が ${fact.square} の1枚だけでない（${idle}）`)
      need(strongOf(d).includes(fact.battle), '戦いの場所が濃く光っていない')
      need(
        s.board[pos(fact.battle).row][pos(fact.battle).col]?.owner === 'gote',
        '戦いの場所に相手の駒がない',
      )
      break
    }
    case 'idle-choice': {
      const idle = idleOf(s, fact.battle)
      need(idle !== null, '遊び駒が1枚だけでない')
      need(strongOf(d).includes(fact.battle), '戦いの場所が濃く光っていない')
      need(
        step.type === 'quiz' && step.content.question.includes(name(fact.battle)),
        '問いに戦いの場所の名前がない',
      )
      choices.forEach((c, i) => {
        const parsed = parseChoice(c)
        if (!parsed) return need(false, `選択肢${i + 1}が「９九の銀」の形でない`)
        const p = s.board[pos(parsed.square).row][pos(parsed.square).col]
        need(p?.owner === 'sente', `選択肢${i + 1}のマスに自分の駒がない`)
        if (p) need(LABEL[p.type] === parsed.label, `選択肢${i + 1}の駒の名前がちがう`)
        need(
          (parsed.square === idle) === (i === answer),
          `選択肢${i + 1}: 遊び駒かどうかが答えと合わない`,
        )
      })
      break
    }
    case 'activate': {
      const m = parseMove(fact.move)
      need(isLegalFor(s, m), `${fact.move} が指せない`)
      const idle = idleOf(s, fact.battle)
      need(idle === fact.move.slice(0, 2), '動かす駒が遊び駒でない')
      const b = pos(fact.battle)
      need(dist(m.to, b) < dist(pos(fact.move.slice(0, 2)), b), 'その手で戦いに近づかない')
      need(appExchange(appApply(s, m), 'gote') === 0, 'その手で駒を取られる')
      need(arrowOf(d, fact.move), '手の矢印がない')
      break
    }
    case 'line-open': {
      const major = pos(fact.major)
      const t = s.board[major.row][major.col]?.type
      need(t === 'hi' || t === 'kaku', `${fact.major} に大駒がない`)
      need(!appReachesCamp(s, major), 'はじめから大駒が敵陣に利いている')
      const m = parseMove(fact.move)
      need(isLegalFor(s, m), `${fact.move} が指せない`)
      need(fact.move.slice(0, 2) !== fact.major, '大駒そのものを動かしている')
      need(arrowOf(d, fact.move), '手の矢印がない')
      const opens = isLegalFor(s, m) && appReachesCamp(appApply(s, m), major)
      if (isQuiz) {
        need(
          choices.length === 2 && choices.includes('通る') && choices.includes('通らない'),
          '選択肢が「通る・通らない」でない',
        )
        need(choices[answer] === (opens ? '通る' : '通らない'), '筋が通るかが答えと合わない')
      } else need(opens, 'その手で大駒の筋が通らない')
      break
    }
  }
  return errors
}
