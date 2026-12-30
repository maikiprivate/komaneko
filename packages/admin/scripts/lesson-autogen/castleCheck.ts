/**
 * 囲いを組む問題（castleBuild.ts の型）を、アプリのレッスン画面と同じ進め方で確かめる部品（テスト用）
 *
 * castle.test.ts（囲いを覚えよう）と jobanSakusen.test.ts（入門 第4章）で使う。
 * 自分の手番ごとに、アプリの盤面で指せる手をすべて試して、正解になる手が「残りの手数で囲いが完成する手」と
 * ちょうど一致するか。「完成する手」は生成とは別に、アプリ側のルール（app/lib/shogi の合法手）で読み直して決める。
 * 相手の手はパスでなく、合法で、浅い読みで相手にいちばん良い手の1つか。自分の手で駒を損しないか。
 * 途中の局面が自然か（自分の玉が自陣にいる、成った駒がない、駒を取る手がない）
 * appSequence.ts を読むので、Vitest からだけ使う。
 */

import type { SequenceMove, SequenceProblem } from '../../../app/mocks/lessonData'
import type { BoardState, Position } from '../../src/lib/shogi/types'
import {
  allUiMoves,
  appApply,
  appLegal,
  appMoveGain,
  appReplyGain,
  asTurn,
  capturedOf,
  toAppProblem,
} from './appCheck'
import { appIsCheck, appParseSfen, movesMatch, parseSfenMove } from './appLogic'
import {
  appGetStepInstruction,
  appIsSequenceComplete,
  appMatchPlayerMove,
  appPickOpponentStep,
} from './appSequence'
import type { GeneratedProblem } from './generator'
import type { BuildMeta, CastleSquare } from './patterns/castleBuild'

const COORD = /[１２３４５６７８９][一二三四五六七八九]|[1-9][a-i]/

// =============================================================================
// 囲いを組む問題を、アプリ側のルールで確かめる
// =============================================================================

export const isBuild = (p: GeneratedProblem) =>
  (p.meta as { kind?: string })?.kind === 'castle-build'

export function senteKing(s: BoardState): Position | null {
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = s.board[row][col]
      if (p && p.owner === 'sente' && p.type === 'ou') return { row, col }
    }
  }
  return null
}

/** 完成までに少なくとも必要な手数（生成とは別に書いたもの。玉は距離、ほかは1マス1手） */
export function need(s: BoardState, formation: CastleSquare[]): number {
  let n = 0
  for (const f of formation) {
    const p = s.board[f.pos.row][f.pos.col]
    if (p && p.owner === 'sente' && p.type === f.type) continue
    if (f.type !== 'ou') {
      n++
      continue
    }
    const k = senteKing(s)
    n += k ? Math.max(Math.abs(k.row - f.pos.row), Math.abs(k.col - f.pos.col)) : 99
  }
  return n
}

export const parse = (mv: string): SequenceMove => {
  const m = parseSfenMove(mv)
  if (!m) throw new Error(`読めない手: ${mv}`)
  return m
}

/** 局面 s（自分の手番）から、自分の手 left 手（間に相手の fillers[idx..]）でちょうど完成するか */
export function canComplete(s: BoardState, meta: BuildMeta, left: number, idx: number): boolean {
  if (left === 0) return need(s, meta.formation) === 0
  for (const m of appLegal(s, 'sente')) {
    const s1 = appApply(asTurn(s, 'sente'), m)
    const n = need(s1, meta.formation)
    if (n > left - 1) continue
    if (left === 1) return true
    const filler = parse(meta.fillers[idx])
    if (!appLegal(s1, 'gote').some((r) => movesMatch(r, filler))) continue
    if (canComplete(appApply(asTurn(s1, 'gote'), filler, 'gote'), meta, left - 1, idx + 1)) {
      return true
    }
  }
  return false
}

/** 途中の局面が自然か（自分の玉が自陣＝7〜9段目、相手の玉は初期位置、成った駒がない） */
export function unnatural(s: BoardState): string | null {
  const k = senteKing(s)
  if (!k || k.row < 6) return '自分の玉が自陣にいない'
  const gk = s.board[0][4]
  if (!gk || gk.owner !== 'gote' || gk.type !== 'ou') return '相手の玉が初期位置にいない'
  for (const row of s.board) {
    for (const p of row) {
      if (p && ['to', 'narikyo', 'narikei', 'narigin', 'uma', 'ryu'].includes(p.type)) {
        return '成った駒がある'
      }
    }
  }
  if (appIsCheck(s.board, 'sente') || appIsCheck(s.board, 'gote')) return '王手がかかっている'
  return null
}

export function checkBuild(label: string, p: GeneratedProblem): string[] {
  const errors: string[] = []
  const meta = p.meta as BuildMeta
  const problem: SequenceProblem = toAppProblem(p)
  const start = appParseSfen(p.sfen)
  if (canComplete(start, meta, meta.distance - 1, 0)) {
    errors.push(`${label}: ${meta.distance - 1}手で完成してしまう`)
  }

  const walk = (s: BoardState, active: number[], j: number) => {
    const ply = j * 2
    const where = `${label} ${ply + 1}手目`
    const bad = unnatural(s)
    if (bad) errors.push(`${where}: ${bad}`)
    const left = meta.distance - j
    const legal = appLegal(s, 'sente')
    const ui = allUiMoves(s)
    const matched = (m: SequenceMove) => appMatchPlayerMove(problem, active, ply, m)
    const expected = (m: SequenceMove) => {
      if (!legal.some((l) => movesMatch(l, m))) return false
      const s1 = appApply(s, m)
      if (left === 1) return need(s1, meta.formation) === 0
      const filler = parse(meta.fillers[j])
      if (!appLegal(s1, 'gote').some((r) => movesMatch(r, filler))) return false
      return canComplete(appApply(asTurn(s1, 'gote'), filler, 'gote'), meta, left - 1, j + 1)
    }
    const good = ui.filter((m) => matched(m).length > 0)
    for (const m of ui) {
      const judged = matched(m).length > 0
      if (judged !== expected(m)) {
        errors.push(`${where}: ${JSON.stringify(m)} の判定が ${judged}（期待 ${!judged}）`)
      }
    }
    if (good.length === 0) errors.push(`${where}: 正解の手がない`)
    if (good.length === ui.length) errors.push(`${where}: 間違える手がない`)

    for (const m of good) {
      if (capturedOf(s, m)) errors.push(`${where}: 正解の手が駒を取る手`)
      if (appMoveGain(s, m) < 0) errors.push(`${where}: 正解の手を指すと駒を取られる`)
      const s1 = appApply(s, m)
      const now = matched(m)
      if (appIsSequenceComplete(problem, now, ply + 1)) {
        if (left !== 1) errors.push(`${where}: ${meta.distance}手より早く終わる`)
        if (need(s1, meta.formation) !== 0)
          errors.push(`${where}: 終わったのに囲いが完成していない`)
        const end = unnatural(s1)
        if (end) errors.push(`${where} の後: ${end}`)
        continue
      }
      const picked = appPickOpponentStep(problem, now, ply + 1)
      if (!picked) {
        errors.push(`${where}: 相手の手がない`)
        continue
      }
      const step = picked.step
      if (step.type === 'pass') {
        errors.push(`${where}: 相手がパスする（自分が続けて指す問題になる）`)
        continue
      }
      const replies = appLegal(s1, 'gote')
      if (!replies.some((r) => movesMatch(r, step))) {
        errors.push(`${where}: 相手の手が合法手でない`)
        continue
      }
      const best = Math.max(...replies.map((r) => appReplyGain(s1, r)))
      if (appReplyGain(s1, step) !== best) {
        errors.push(`${where}: 相手の手が相手にいちばん良い手でない`)
      }
      if (capturedOf(asTurn(s1, 'gote'), step)) errors.push(`${where}: 相手の手が駒を取る手`)
      const s2 = appApply(asTurn(s1, 'gote'), step, 'gote')
      // 次の自分の手番の前に、手ごとの指示文が出る
      const text = appGetStepInstruction(problem, picked.activePathIndices, ply + 2)
      if (text === p.instruction || !/にゃ/.test(text) || COORD.test(text)) {
        errors.push(`${where}: 次の手の前の指示文がおかしい（${text}）`)
      }
      walk(s2, picked.activePathIndices, j + 1)
    }
  }
  walk(
    start,
    problem.correctSequences.map((_, i) => i),
    0,
  )
  return errors
}
