/**
 * 応用コース「勝ち方の基本」の自動生成のテスト
 *
 * 最小コース（minimum.test.ts）と同じ方針で確かめる（確かめ方の部品は appCheck.ts）:
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - アプリの判定: レッスン画面と同じ関数で問題を進め、アプリの盤面で指せる手をすべて試して、
 *   正解になる手が「指示文どおりの手」とちょうど一致するか。2手の問題は、相手の応手が相手に
 *   いちばん良い手かと、応手の後の局面でも同じことを確かめる
 * - 型ごとの性質（成らずの両取り・成って詰む・串刺し・叩きの歩）
 * - 多数のシードで壊れた問題が出ないか
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { SequenceMove } from '../../../app/mocks/lessonData'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import { parseSfen } from '../../src/lib/shogi/sfen'
import { allUiMoves, appApply, checkProblem, movesPiece, toAppProblem } from './appCheck'
import { appParseSfen, movesMatch, parseSfenMove } from './appLogic'
import { appMatchPlayerMove } from './appSequence'
import {
  type GeneratedLesson,
  type GeneratedProblem,
  type LessonFullExport,
  generateCourse,
  stepMove,
} from './generator'
import { winningCourse } from './patterns/winning'
import { overSet } from './patterns/winningPatterns'
import { createRng } from './rng'
import { withStableKeys } from './stableKeys'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(winningCourse, createRng(seed), EXPORTED_AT)

const cache = new Map<number, ReturnType<typeof generate>>()
const generated = (seed: number) => {
  const hit = cache.get(seed)
  if (hit) return hit
  const g = generate(seed)
  cache.set(seed, g)
  return g
}

/** このコースで新しく足した、meta の無い1手の型の「指示文どおりの手」 */
const OPTIONS = { intended: { 'oute-escape-one': movesPiece('ou') } }

const LESSONS: [string, number][] = [
  ['王手のかわし方', 5],
  ['金で詰ます（頭金・腹金・尻金）', 5],
  ['龍・馬・桂で詰ます', 5],
  ['串刺しと王手飛車', 5],
  ['叩きの歩', 4],
  ['成る・成らず', 6],
]
const TOTAL = LESSONS.reduce((n, [, k]) => n + k, 0)

const COORD = /[１２３４５６７８９][一二三四五六七八九]|[1-9][a-i]/

const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) =>
      checkProblem(`seed=${seed} ${l.lessonTitle} 問${i + 1}`, p, i, OPTIONS),
    ),
  )

const problemsOf = (seed: number, id: string): GeneratedProblem[] =>
  generated(seed).lessons.flatMap((l) => l.problems.filter((p) => p.patternId === id))

const SEEDS = [42, 1, 2, 3, 4, 5]

/** 手 m の成る・成らないを入れかえた手（同じマスへの移動） */
const flipPromote = (m: SequenceMove): SequenceMove => ({ ...m, promote: !m.promote })

describe('応用コース「勝ち方の基本」の自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generated(42).data))
    expect(JSON.stringify(generated(42).data)).not.toBe(JSON.stringify(generated(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'winning-course.json'), 'utf-8'),
    ) as LessonFullExport
    expect(withStableKeys(generated(42).data)).toEqual(committed)
  })

  it(`コースの構成: order 2、6レッスン・${TOTAL}問`, () => {
    const course = generated(42).data.items[0]
    expect(course.title).toBe('勝ち方の基本')
    expect(course.order).toBe(2)
    expect(course.status).toBe('draft')
    const lessons = course.sections.flatMap((s) => s.lessons)
    expect(lessons.map((l) => [l.title, l.problems.length])).toEqual(LESSONS)
  })

  it('難しさ: 各レッスンの中は 易→難 の順で、最後の問題は ★★★', () => {
    for (const l of generated(42).lessons) {
      const ds = l.problems.map((p) => p.difficulty ?? 0)
      expect(
        ds.every((d) => d >= 1 && d <= 3),
        l.lessonTitle,
      ).toBe(true)
      expect([...ds].sort(), l.lessonTitle).toEqual(ds)
      expect(ds.slice(-1)[0], l.lessonTitle).toBe(3)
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

  it('駒1組より多い駒を使わない（飛車・角は2枚まで、金・銀・桂・香は4枚まで）', () => {
    const errors: string[] = []
    for (const seed of [42, ...Array.from({ length: 30 }, (_, k) => k + 1)]) {
      for (const l of generated(seed).lessons) {
        for (const [i, p] of l.problems.entries()) {
          const over = overSet(parseSfen(p.sfen))
          if (over) errors.push(`seed=${seed} ${l.lessonTitle} 問${i + 1}: ${over}`)
        }
      }
    }
    expect(errors).toEqual([])
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる（2手の問題は3手目も）', () => {
    expect(checkLessons(42, generated(42).lessons)).toEqual([])
  })

  it('seed 1〜30: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件', () => {
    const errors: string[] = []
    let problems = 0
    for (let seed = 1; seed <= 30; seed++) {
      const { data, lessons } = generated(seed)
      errors.push(...validateExport(data, winningCourse).map((e) => `seed=${seed}: ${e}`))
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
    expect(problems).toBe(30 * TOTAL)
    expect(errors).toEqual([])
  }, 900_000)

  it('成らずの両取り: 正解は成らずの手だけで、同じマスへ成る手はアプリで押せるが不正解', () => {
    for (const seed of SEEDS) {
      for (const id of ['narazu-fork-kei', 'narazu-fork-gin']) {
        for (const p of problemsOf(seed, id)) {
          const problem = toAppProblem(p)
          const all = problem.correctSequences.map((_, i) => i)
          const ui = allUiMoves(appParseSfen(p.sfen))
          for (const seq of p.moveTree) {
            const first = parseSfenMove(stepMove(seq[0]))
            if (!first) throw new Error(stepMove(seq[0]))
            expect(first.promote ?? false, `${id} ${p.sfen}`).toBe(false)
            const promoted = flipPromote(first)
            expect(ui.some((m) => movesMatch(m, promoted))).toBe(true)
            expect(appMatchPlayerMove(problem, all, 0, promoted)).toEqual([])
          }
        }
      }
    }
  })

  it('成って詰ます: 正解は成る手だけで、成らない同じ手はアプリで押せるが不正解', () => {
    let n = 0
    for (const seed of SEEDS) {
      for (const p of problemsOf(seed, 'mate-naru')) {
        const problem = toAppProblem(p)
        const ui = allUiMoves(appParseSfen(p.sfen))
        for (const seq of p.moveTree) {
          const first = parseSfenMove(stepMove(seq[0]))
          if (!first) throw new Error(stepMove(seq[0]))
          expect(first.promote, p.sfen).toBe(true)
          const unpromoted = flipPromote(first)
          expect(ui.some((m) => movesMatch(m, unpromoted))).toBe(true)
          expect(appMatchPlayerMove(problem, [0], 0, unpromoted)).toEqual([])
          n++
        }
      }
    }
    expect(n).toBeGreaterThan(0)
  })

  it('串刺し: 1手目は持ち駒を打つ手、相手は前の駒をどかし、3手目でうしろの駒を取る', () => {
    for (const seed of SEEDS) {
      for (const id of ['skewer-kyo', 'skewer-kyo-trap']) {
        for (const p of problemsOf(seed, id)) {
          const state = appParseSfen(p.sfen)
          for (const path of p.moveTree) {
            expect(path).toHaveLength(3)
            const [m1, r, m2] = path.map((s) => parseSfenMove(stepMove(s)))
            if (!m1 || !r || !m2) throw new Error(p.sfen)
            expect(m1.type).toBe('drop')
            expect(r.type).toBe('move')
            // 3手目で取る駒は、1手目の局面で相手の応手が動かした駒の「うしろ」にいた駒
            const s1 = appApply(state, m1)
            const taken = s1.board[m2.to.row][m2.to.col]
            expect(taken?.owner, `${id} ${p.sfen}`).toBe('gote')
            const from = r.from
            if (!from) throw new Error('応手の from がない')
            const between = (a: number, b: number, c: number) => (a - b) * (c - b) < 0
            expect(
              between(m1.to.row, from.row, m2.to.row) || between(m1.to.col, from.col, m2.to.col),
              `${id} ${p.sfen}: 前の駒が、打った駒と取る駒の間にいない`,
            ).toBe(true)
          }
        }
      }
    }
  })

  it('叩きの歩: 1手目は、ねらう駒のすぐ前（下）に歩を打つ手だけ', () => {
    for (const seed of SEEDS) {
      for (const p of generated(seed).lessons.find((l) => l.lessonTitle === '叩きの歩')?.problems ??
        []) {
        const state = appParseSfen(p.sfen)
        const firsts = new Set(p.moveTree.map((path) => stepMove(path[0])))
        expect(firsts.size, p.sfen).toBe(1)
        const m1 = parseSfenMove([...firsts][0])
        if (!m1) throw new Error(p.sfen)
        expect(m1.type).toBe('drop')
        expect(m1.piece).toBe('fu')
        const above = state.board[m1.to.row - 1][m1.to.col]
        expect(above?.owner, p.sfen).toBe('gote')
      }
    }
  })
})
