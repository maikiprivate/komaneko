/**
 * コース「囲いを覚えよう」の自動生成のテスト
 *
 * 最小コース・勝ち方の基本と同じ方針で確かめる:
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - アプリの判定（囲いを組む問題）: レッスン画面と同じ関数で問題を進め、自分の手番ごとに、アプリの盤面で
 *   指せる手をすべて試して、正解になる手が「残りの手数で囲いが完成する手」とちょうど一致するか。
 *   「完成する手」は生成とは別に、アプリ側のルール（app/lib/shogi の合法手）で読み直して決める。
 *   相手の手はパスでなく、合法で、浅い読みで相手にいちばん良い手の1つか。自分の手で駒を損しないか。
 *   途中の局面が自然か（自分の玉が自陣にいる、成った駒がない、駒を取る手がない）
 * - アプリの判定（囲いを崩す問題）: appCheck の checkProblem（詰ませる手だけが正解・駒の損得）に加えて、
 *   相手の囲いの形が残っているか、詰ませる手が玉のすぐそばの手か
 * - 多数のシードで壊れた問題が出ないか
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  isSquareInRange,
  lessonUsesHearts,
  parseDiagramSquare,
  toDiagramSquare,
  validateLessonStepContent,
} from '@komaneko/shared'
import { describe, expect, it } from 'vitest'
import type { SequenceMove, SequenceProblem } from '../../../app/mocks/lessonData'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import type { BoardState, Position } from '../../src/lib/shogi/types'
import {
  allUiMoves,
  appApply,
  appLegal,
  appMoveGain,
  appReplyGain,
  asTurn,
  capturedOf,
  checkProblem,
  toAppProblem,
} from './appCheck'
import { appIsCheck, appParseSfen, movesMatch, parseSfenMove } from './appLogic'
import {
  appGetStepInstruction,
  appIsSequenceComplete,
  appMatchPlayerMove,
  appPickOpponentStep,
} from './appSequence'
import {
  type GeneratedLesson,
  type GeneratedProblem,
  type LessonFullExport,
  generateCourse,
  stepMove,
} from './generator'
import type { BuildMeta, CastleSquare } from './patterns/castleBuild'
import { castleCourse } from './patterns/castleCourse'
import { createRng } from './rng'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(castleCourse, createRng(seed), EXPORTED_AT)

const cache = new Map<number, ReturnType<typeof generate>>()
const generated = (seed: number) => {
  const hit = cache.get(seed)
  if (hit) return hit
  const g = generate(seed)
  cache.set(seed, g)
  return g
}

/** [レッスン名, 説明, クイズ, 指す問題] */
const LESSONS: [string, number, number, number][] = [
  ['囲いって何？', 5, 2, 0],
  ['いろいろな囲い', 4, 2, 0],
  ['美濃囲いの形と特徴', 3, 2, 0],
  ['美濃囲いを組む', 0, 0, 5],
  ['舟囲いの形と特徴', 3, 2, 0],
  ['舟囲いを組む', 0, 0, 4],
  ['矢倉の形と特徴', 3, 2, 0],
  ['金矢倉を組む', 0, 0, 5],
  ['穴熊の形と特徴', 3, 2, 0],
  ['居飛車穴熊を組む', 0, 0, 5],
  ['囲いをくらべよう', 4, 2, 0],
  ['囲いの崩し方', 0, 0, 5],
  ['まとめ', 0, 3, 5],
]
/** 指す問題の数 */
const TOTAL = LESSONS.reduce((n, [, , , k]) => n + k, 0)

const COORD = /[１２３４５６７８９][一二三四五六七八九]|[1-9][a-i]/
const SEEDS = [42, 1, 2, 3, 4, 5]

// =============================================================================
// 囲いを組む問題を、アプリ側のルールで確かめる
// =============================================================================

const isBuild = (p: GeneratedProblem) => (p.meta as { kind?: string })?.kind === 'castle-build'

function senteKing(s: BoardState): Position | null {
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = s.board[row][col]
      if (p && p.owner === 'sente' && p.type === 'ou') return { row, col }
    }
  }
  return null
}

/** 完成までに少なくとも必要な手数（生成とは別に書いたもの。玉は距離、ほかは1マス1手） */
function need(s: BoardState, formation: CastleSquare[]): number {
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

const parse = (mv: string): SequenceMove => {
  const m = parseSfenMove(mv)
  if (!m) throw new Error(`読めない手: ${mv}`)
  return m
}

/** 局面 s（自分の手番）から、自分の手 left 手（間に相手の fillers[idx..]）でちょうど完成するか */
function canComplete(s: BoardState, meta: BuildMeta, left: number, idx: number): boolean {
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
function unnatural(s: BoardState): string | null {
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

function checkBuild(label: string, p: GeneratedProblem): string[] {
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

// =============================================================================
// 囲いを崩す問題（1手詰め）
// =============================================================================

/** 相手の囲いの名前 → 相手の玉のマスと、残っているはずの囲いの駒（どれか2枚以上） */
const ATTACK_SHAPES: Record<
  string,
  { king: [number, number]; pieces: [string, number, number][] }
> = {
  'castle-attack-fune-atama-kin': {
    king: [3, 2],
    pieces: [
      ['kin', 4, 1],
      ['kin', 5, 2],
      ['gin', 3, 1],
    ],
  },
  'castle-attack-mino-drop': {
    king: [8, 2],
    pieces: [
      ['kin', 6, 1],
      ['kin', 5, 2],
      ['gin', 7, 2],
      ['kei', 8, 1],
      ['kyo', 9, 1],
    ],
  },
  'castle-attack-yagura': {
    king: [2, 2],
    pieces: [
      ['kin', 3, 2],
      ['gin', 3, 3],
      ['kin', 4, 3],
      ['kei', 2, 1],
      ['kyo', 1, 1],
    ],
  },
  'castle-attack-anaguma': {
    king: [1, 1],
    pieces: [
      ['kyo', 1, 2],
      ['kei', 2, 1],
      ['gin', 2, 2],
      ['kin', 3, 1],
    ],
  },
}

const at = (file: number, rank: number): Position => ({ row: rank - 1, col: 9 - file })

function checkAttack(label: string, p: GeneratedProblem, index: number): string[] {
  const errors = checkProblem(label, p, index)
  const shape = ATTACK_SHAPES[p.patternId]
  if (!shape) return [...errors, `${label}: 型 ${p.patternId} の形がない`]
  const s = appParseSfen(p.sfen)
  const k = at(...shape.king)
  const king = s.board[k.row][k.col]
  if (!king || king.owner !== 'gote' || king.type !== 'ou') {
    errors.push(`${label}: 相手の玉が囲いの位置にいない`)
  }
  const left = shape.pieces.filter(([t, f, r]) => {
    const q = s.board[r - 1][9 - f]
    return q && q.owner === 'gote' && q.type === t
  }).length
  if (left < 2) errors.push(`${label}: 相手の囲いの駒が${left}枚しか残っていない`)
  for (const path of p.moveTree) {
    expect(path).toHaveLength(1)
    const m = parse(stepMove(path[0]))
    const d = Math.max(Math.abs(m.to.row - k.row), Math.abs(m.to.col - k.col))
    if (d !== 1) errors.push(`${label}: 詰ませる手が玉のすぐそばの手でない`)
  }
  return errors
}

const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) => {
      const label = `seed=${seed} ${l.lessonTitle} 問${i + 1}`
      return isBuild(p) ? checkBuild(label, p) : checkAttack(label, p, i)
    }),
  )

describe('コース「囲いを覚えよう」の自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generated(42).data))
    expect(JSON.stringify(generated(42).data)).not.toBe(JSON.stringify(generated(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'castle-course.json'), 'utf-8'),
    ) as LessonFullExport
    expect(generated(42).data).toEqual(committed)
  })

  it(`コースの構成: order 3、6セクション・13レッスン・指す問題${TOTAL}問、status draft`, () => {
    const course = generated(42).data.items[0]
    expect(course.title).toBe('囲いを覚えよう')
    expect(course.order).toBe(3)
    expect(course.status).toBe('draft')
    expect(course.sections.map((s) => s.title)).toEqual([
      '囲いを知る',
      '美濃囲い',
      '舟囲い',
      '矢倉',
      '穴熊',
      'くらべて選ぶ',
    ])
    const lessons = course.sections.flatMap((s) => s.lessons)
    const count = (l: (typeof lessons)[number], t: string) =>
      l.problems.filter((p) => (p.type ?? 'move') === t).length
    expect(
      lessons.map((l) => [l.title, count(l, 'slide'), count(l, 'quiz'), count(l, 'move')]),
    ).toEqual(LESSONS)
    for (const l of lessons) {
      // order は 1 から連番。座学は指す問題より前
      expect(l.problems.map((p) => p.order)).toEqual(l.problems.map((_, i) => i + 1))
      const types = l.problems.map((p) => p.type ?? 'move')
      expect(
        types.indexOf('move') === -1 ||
          !types.slice(types.indexOf('move')).some((t) => t !== 'move'),
      ).toBe(true)
      // 指す問題がないレッスンはハートを使わない
      expect(lessonUsesHearts(l.problems), l.title).toBe(count(l, 'move') > 0)
    }
  })

  it('座学のステップ: 中身の検査に通り、選択肢は2〜4個で重ならず、answerIndex は範囲内、文は駒猫の口調で短い', () => {
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        const label = `${l.lessonTitle} ${step.type === 'slide' ? step.content.title : step.content.question}`
        expect(validateLessonStepContent(step.type, step.content), label).toEqual([])
        const texts =
          step.type === 'slide'
            ? [step.content.body]
            : [step.content.question, step.content.explanation]
        for (const t of texts) {
          expect(t, label).toMatch(/にゃ/)
          expect(t, label).not.toMatch(/ねこ|ネコ|猫/)
        }
        if (step.type === 'slide') {
          expect(step.content.body.length, label).toBeLessThanOrEqual(90)
          continue
        }
        const { choices, answerIndex } = step.content
        expect(choices.length, label).toBeGreaterThanOrEqual(2)
        expect(choices.length, label).toBeLessThanOrEqual(4)
        expect(new Set(choices).size, label).toBe(choices.length)
        expect(Number.isInteger(answerIndex) && answerIndex >= 0, label).toBe(true)
        expect(answerIndex, label).toBeLessThan(choices.length)
        expect(step.content.explanation.length, label).toBeLessThanOrEqual(90)
      }
    }
  })

  it('図のない説明は、見せ方（駒猫が主役・ポイントカード・図解つき）を選び、3つとも使う', () => {
    const used = new Set<string>()
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        if (step.type !== 'slide' || step.content.diagram) continue
        const { layout, points, chart, title } = step.content
        expect(layout, title).toBeDefined()
        used.add(layout as string)
        if (layout === 'points') {
          expect(points?.items.length, title).toBeGreaterThanOrEqual(2)
          for (const t of [points?.headline ?? '', ...(points?.items ?? []).map((i) => i.text)]) {
            expect(t, title).not.toMatch(/ねこ|ネコ|猫/)
          }
        }
        if (layout === 'chart') {
          // 棒はすべて同じ単位の目安。名前は重ならない
          const labels = chart?.bars.map((b) => b.label) ?? []
          expect(new Set(labels).size, title).toBe(labels.length)
        }
      }
    }
    expect([...used].sort()).toEqual(['character', 'chart', 'points'])
  })

  it('座学の盤の図: sfen が正しい局面で、強調・矢印は範囲の中、玉（strong）と守りの金銀（soft）のマスに駒がある', () => {
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        const d = step.content.diagram
        if (!d) continue
        const label = `${l.lessonTitle} ${step.type === 'slide' ? step.content.title : step.content.question}`
        const s = appParseSfen(d.sfen)
        // 駒は40枚（盤と持ち駒）、両方の玉が1枚ずつ、王手がかかっていない
        let pieces = 0
        const kings = { sente: 0, gote: 0 }
        for (const row of s.board) {
          for (const p of row) {
            if (!p) continue
            pieces++
            if (p.type === 'ou') kings[p.owner]++
          }
        }
        for (const owner of ['sente', 'gote'] as const) {
          for (const n of Object.values(s.capturedPieces[owner])) pieces += n ?? 0
        }
        expect(pieces, label).toBe(40)
        expect(kings, label).toEqual({ sente: 1, gote: 1 })
        expect(appIsCheck(s.board, 'sente') || appIsCheck(s.board, 'gote'), label).toBe(false)
        // 囲いが見える範囲（5筋×4段 程度）
        if (d.range) {
          expect(d.range.fileMax - d.range.fileMin + 1, label).toBeLessThanOrEqual(9)
          expect(d.range.rankMax - d.range.rankMin + 1, label).toBeGreaterThanOrEqual(3)
        }
        for (const h of d.highlights ?? []) {
          expect(isSquareInRange(h.square, d.range), `${label} ${h.square}`).toBe(true)
          const pos = parseDiagramSquare(h.square)
          const piece = pos ? s.board[pos.rank - 1][9 - pos.file] : null
          expect(piece?.owner, `${label} ${h.square}`).toBe('sente')
          if (h.tone === 'strong') expect(piece?.type, `${label} ${h.square}`).toBe('ou')
          else expect(['kin', 'gin'], `${label} ${h.square}`).toContain(piece?.type)
        }
        // 矢印: 動く駒のいるマス（または前の矢印の行き先）から、空いているマスへ、まっすぐ引く。途中に駒がない
        const pieceAt = (sq: string) => {
          const p = parseDiagramSquare(sq)
          return p ? s.board[p.rank - 1][9 - p.file] : null
        }
        const arrows = d.arrows ?? []
        for (const a of arrows) {
          const where = `${label} ${a.from}→${a.to}`
          expect(isSquareInRange(a.from, d.range), where).toBe(true)
          expect(isSquareInRange(a.to, d.range), where).toBe(true)
          const chained = arrows.some((b) => b.to === a.from)
          expect(
            chained || pieceAt(a.from)?.owner === 'sente',
            `${where}: 始まりに動く駒がない`,
          ).toBe(true)
          expect(pieceAt(a.to), `${where}: 行き先に駒がある`).toBeNull()
          const f = parseDiagramSquare(a.from)
          const t = parseDiagramSquare(a.to)
          if (!f || !t) throw new Error(where)
          const df = Math.sign(t.file - f.file)
          const dr = Math.sign(t.rank - f.rank)
          const straight =
            f.file === t.file ||
            f.rank === t.rank ||
            Math.abs(t.file - f.file) === Math.abs(t.rank - f.rank)
          expect(straight, `${where}: まっすぐでない`).toBe(true)
          for (let file = f.file + df, rank = f.rank + dr; file !== t.file || rank !== t.rank; ) {
            expect(pieceAt(toDiagramSquare(file, rank)), `${where}: 途中に駒がある`).toBeNull()
            file += df
            rank += dr
          }
        }
      }
    }
  })

  it('クイズの答えが1つに決まる: 囲いの名前を当てるクイズは、図の囲いの名前が正解', () => {
    const shapes: [RegExp, string][] = [
      [/2h/, '美濃囲い'],
      [/7h/, '舟囲い'],
      [/8h/, '矢倉囲い'],
      [/9i/, '穴熊囲い'],
    ]
    let checked = 0
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        if (step.type !== 'quiz') continue
        const king = step.content.diagram?.highlights?.find((h) => h.tone === 'strong')?.square
        if (!king || !step.content.choices.every((c) => c.endsWith('囲い'))) continue
        const name = shapes.find(([re]) => re.test(king))?.[1]
        expect(step.content.choices[step.content.answerIndex], step.content.question).toBe(name)
        checked++
      }
    }
    expect(checked).toBeGreaterThanOrEqual(5)
  })

  it('難しさ: 各レッスンの中は 易→難 の順で、最後の問題は ★★★', () => {
    for (const l of generated(42).lessons.filter((x) => x.problems.length > 0)) {
      const ds = l.problems.map((p) => p.difficulty ?? 0)
      expect(
        ds.every((d) => d >= 1 && d <= 3),
        l.lessonTitle,
      ).toBe(true)
      expect([...ds].sort(), l.lessonTitle).toEqual(ds)
      expect(ds.slice(-1)[0], l.lessonTitle).toBe(3)
    }
  })

  it('組む問題は、自分 → 相手 → 自分 … の交互で、相手のパスがなく、組む手数が★とともに増える', () => {
    for (const seed of SEEDS) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter(isBuild)) {
          const meta = p.meta as BuildMeta
          for (const path of p.moveTree) {
            expect(path).toHaveLength(meta.distance * 2 - 1)
            for (const [k, step] of path.entries()) {
              if (k % 2 === 1) expect(stepMove(step)).not.toBe('pass')
            }
          }
        }
        const builds = l.problems.filter(isBuild)
        const ds = builds.map((p) => (p.meta as BuildMeta).distance)
        expect([...ds].sort(), `${seed} ${l.lessonTitle}`).toEqual(ds)
      }
    }
  })

  it('指示文・解説は駒猫の口調で、「ねこ」と書かず、指示文に座標を使わない（手ごとの指示文も）', () => {
    for (const seed of SEEDS) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems) {
          for (const text of [p.instruction, p.explanation]) {
            expect(text).toMatch(/にゃ/)
            expect(text).not.toMatch(/ねこ|ネコ|猫/)
          }
          expect(p.instruction).not.toMatch(COORD)
          expect(p.playerTurn).toBe('black')
          for (const path of p.moveTree) {
            for (const step of path) {
              if (typeof step === 'string' || !step.instruction) continue
              expect(step.instruction).toMatch(/にゃ/)
              expect(step.instruction).not.toMatch(COORD)
            }
          }
        }
      }
    }
  })

  it('まとめの組む問題は、指示文に囲いの名前を出さず、解説で名前を明かす', () => {
    const names = ['美濃', '舟', '矢倉', '穴熊']
    for (const seed of SEEDS) {
      const l = generated(seed).lessons.find((x) => x.lessonTitle === 'まとめ')
      for (const p of (l?.problems ?? []).filter(isBuild)) {
        expect(
          names.some((n) => p.instruction.includes(n)),
          p.instruction,
        ).toBe(false)
        expect(
          names.some((n) => p.explanation.includes(n)),
          p.explanation,
        ).toBe(true)
      }
    }
  })

  it('seed=42: アプリの判定で、正解になる手が「囲いが完成する手」「詰ませる手」とちょうど一致する', () => {
    expect(checkLessons(42, generated(42).lessons)).toEqual([])
  })

  it('seed 1〜20: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件', () => {
    const errors: string[] = []
    let problems = 0
    for (let seed = 1; seed <= 20; seed++) {
      const { data, lessons } = generated(seed)
      errors.push(...validateExport(data, castleCourse).map((e) => `seed=${seed}: ${e}`))
      errors.push(...checkLessons(seed, lessons))
      for (const l of lessons) {
        for (const [i, p] of l.problems.entries()) {
          problems++
          const back = serializeMoveTree(deserializeMoveTree(p.moveTree, p.sfen))
          const key = (t: unknown[]) => JSON.stringify(t.map((x) => JSON.stringify(x)).sort())
          if (key(back) !== key(p.moveTree)) {
            errors.push(
              `seed=${seed} ${l.lessonTitle} 問${i + 1}: 管理画面の手順ツリーに読み込むと moveTree が変わる`,
            )
          }
        }
      }
    }
    expect(problems).toBe(20 * TOTAL)
    expect(errors).toEqual([])
  }, 900_000)
})
