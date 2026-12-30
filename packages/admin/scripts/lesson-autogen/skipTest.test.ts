/**
 * 飛び級テストの問題（第1〜3章）の自動生成のテスト
 *
 * - 形: 1章 30問以上（SKIP_TEST_POOL_SIZE）。取り込みのスキーマと、問題ごとの検証（合法手・アプリが読めるか）に通る
 * - 中身: 練習ユニットの型だけで、★（やさしい型）は使わない。練習のどのレッスンの型も入る
 * - 新しい局面: コースのどのレッスンの局面とも、章のほかの問題とも重ならない
 * - アプリの判定（appCheck の checkProblem）: レッスン画面と同じ関数で問題を進め、指示文どおりの手だけが正解になる
 *   （2手以上の問題は3手目も）。1問目ではないものとして確かめる（「どこでも正解」の問題は出さない）
 * - サーバーの判定（@komaneko/shared の judgeSkipTestMoves）: 正解の手順を送ると正解、ほかの合法手は不正解
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  SKIP_TEST_QUESTION_COUNT,
  judgeSkipTestMoves,
  pickSkipTestProblems,
} from '@komaneko/shared'
import { describe, expect, it } from 'vitest'
import { allUiMoves, checkProblem, movesPiece } from './appCheck'
import { appParseSfen, movesMatch, parseSfenMove } from './appLogic'
import { generateCourse, stepMove } from './generator'
import { createRng } from './rng'
import {
  SKIP_TEST_POOL_SIZE,
  SKIP_TEST_SPECS,
  type SkipTestProblem,
  buildSkipTestPools,
  skipTestSources,
  toSkipTestExport,
} from './skipTest'
import { validateSkipTestExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'

const cache = new Map<number, ReturnType<typeof buildSkipTestPools>>()
const pools = (seed: number) => {
  const hit = cache.get(seed)
  if (hit) return hit
  const built = buildSkipTestPools(seed)
  cache.set(seed, built)
  return built
}

/** 第2章のテストと同じ追加の確かめ方（王手をかわす型） */
const OPTIONS = { intended: { 'oute-escape-one': movesPiece('ou') } }

const checkPool = (seed: number, chapter: string, problems: SkipTestProblem[]) =>
  problems.flatMap((p, i) =>
    checkProblem(`seed=${seed} 飛び級 ${chapter} 問${i + 1} [${p.patternId}]`, p, 1, OPTIONS),
  )

/** 送る手（自分の手だけ） */
const playerMoves = (path: (string | { move: string })[]) =>
  path.filter((_, i) => i % 2 === 0).map(stepMove)

describe('飛び級テストの問題（第1〜3章）', () => {
  it('対象は第1〜3章（駒とルール・王手と詰み・損をしない）', () => {
    expect(SKIP_TEST_SPECS.map((s) => [s.chapter, s.courseTitle])).toEqual([
      [1, '駒とルール'],
      [2, '王手と詰み'],
      [3, '損をしない'],
    ])
    for (const spec of SKIP_TEST_SPECS) expect(spec.course.courseTitle).toBe(spec.courseTitle)
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', () => {
    const file = readFileSync(join(__dirname, 'output', 'skip-test.json'), 'utf8')
    expect(JSON.parse(file)).toEqual(toSkipTestExport(pools(42), EXPORTED_AT))
  })

  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    const sfens = (seed: number) => pools(seed).flatMap((x) => x.problems.map((p) => p.sfen))
    expect(buildSkipTestPools(42).flatMap((x) => x.problems.map((p) => p.sfen))).toEqual(sfens(42))
    expect(sfens(1)).not.toEqual(sfens(42))
  })

  it('1章 36問（30問以上）。取り込みのスキーマと問題ごとの検証に通る', () => {
    expect(SKIP_TEST_POOL_SIZE).toBeGreaterThanOrEqual(30)
    for (const { problems } of pools(42)) expect(problems).toHaveLength(SKIP_TEST_POOL_SIZE)
    expect(validateSkipTestExport(toSkipTestExport(pools(42), EXPORTED_AT))).toEqual([])
  })

  it('型は練習ユニットのものだけ。★（やさしい型）は使わず、練習のどのレッスンの型も入る', () => {
    for (const { spec, problems } of pools(42)) {
      const sources = skipTestSources(spec)
      const practiceSections = spec.course.sections
        .filter((_, u) => spec.units[u] === 'P')
        .map((s) => s.title)
      expect(sources.every((s) => practiceSections.includes(s.sectionTitle))).toBe(true)
      expect(sources.every((s) => s.pattern.difficulty !== 1)).toBe(true)
      for (const p of problems) {
        expect(practiceSections).toContain(p.source.sectionTitle)
        expect(p.difficulty).not.toBe(1)
      }
      const lessons = new Set(sources.map((s) => `${s.sectionTitle}/${s.lessonTitle}`))
      const used = new Set(problems.map((p) => `${p.source.sectionTitle}/${p.source.lessonTitle}`))
      expect(used).toEqual(lessons)
    }
  })

  it('新しい局面: コースのどのレッスンの局面とも、章のほかの問題とも重ならない', () => {
    for (const { spec, problems } of pools(42)) {
      const course = generateCourse(spec.course, createRng(42), EXPORTED_AT)
      const courseSfens = new Set(course.lessons.flatMap((l) => l.problems.map((p) => p.sfen)))
      expect(problems.filter((p) => courseSfens.has(p.sfen))).toEqual([])
      expect(new Set(problems.map((p) => p.sfen)).size).toBe(problems.length)
      expect(new Set(problems.map((p) => p.signature)).size).toBe(problems.length)
    }
  })

  it('指示文は駒猫の口調で、座標を使わない。解説は書き出さない', () => {
    for (const item of toSkipTestExport(pools(42), EXPORTED_AT).items) {
      for (const p of item.problems) {
        expect(p.instruction).toMatch(/にゃ/)
        expect(p.instruction).not.toMatch(/[１-９1-9][一二三四五六七八九]/)
        expect(p).not.toHaveProperty('explanation')
      }
    }
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる（2手以上の問題は3手目も）', () => {
    for (const { spec, problems } of pools(42)) {
      expect(checkPool(42, spec.courseTitle, problems)).toEqual([])
    }
  })

  it('seed 1〜5: 検証とアプリの判定で壊れた問題が0件', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const built = pools(seed)
      expect(validateSkipTestExport(toSkipTestExport(built, EXPORTED_AT))).toEqual([])
      for (const { spec, problems } of built) {
        expect(problems).toHaveLength(SKIP_TEST_POOL_SIZE)
        expect(checkPool(seed, spec.courseTitle, problems)).toEqual([])
      }
    }
  }, 120_000)

  it('サーバーの判定: 正解の手順を送ると正解、1手目にほかのアプリで指せる手を送ると不正解', () => {
    for (const { problems } of pools(42)) {
      for (const p of problems) {
        for (const path of p.moveTree) {
          // 1手目から順に送る。最後の自分の手の前までは continue、最後で correct
          const moves = playerMoves(path)
          for (let k = 1; k < moves.length; k++) {
            expect(judgeSkipTestMoves(p.moveTree, moves.slice(0, k)).result).toBe('continue')
          }
          // 相手の応手は最初の手順の手にそろえるので、2手以上の問題は最初の手順で確かめる
          if (path === p.moveTree[0] || moves.length === 1) {
            expect(judgeSkipTestMoves(p.moveTree, moves).result).toBe('correct')
          }
        }
        const answers = p.moveTree.map((path) => parseSfenMove(stepMove(path[0] as string)))
        const wrong = allUiMoves(appParseSfen(p.sfen)).filter(
          (m) => !answers.some((a) => a && movesMatch(m, a)),
        )
        expect(wrong.length).toBeGreaterThan(0)
        for (const m of wrong.slice(0, 5)) {
          const usi =
            m.type === 'drop'
              ? `${'PLNSGBR'['fu kyo kei gin kin kaku hi'.split(' ').indexOf(m.piece ?? '')]}*${9 - m.to.col}${'abcdefghi'[m.to.row]}`
              : `${9 - (m.from?.col ?? 0)}${'abcdefghi'[m.from?.row ?? 0]}${9 - m.to.col}${'abcdefghi'[m.to.row]}${m.promote ? '+' : ''}`
          expect(judgeSkipTestMoves(p.moveTree, [usi]).result).toBe('wrong')
        }
      }
    }
  })

  it('サーバーが選ぶ10問: 章の蓄えから重ならずに選び、型がかたよらない', () => {
    for (const { problems } of pools(42)) {
      const pool = problems.map((p, i) => ({
        id: String(i),
        patternId: p.patternId,
        difficulty: p.difficulty ?? 2,
      }))
      let x = 7
      const picked = pickSkipTestProblems(pool, SKIP_TEST_QUESTION_COUNT, () => {
        x = (x * 9301 + 49297) % 233280
        return x / 233280
      })
      expect(picked).toHaveLength(SKIP_TEST_QUESTION_COUNT)
      expect(new Set(picked.map((p) => p.id)).size).toBe(SKIP_TEST_QUESTION_COUNT)
      const kinds = new Set(pool.map((p) => p.patternId)).size
      const perPattern = Math.max(
        ...[...new Set(picked.map((p) => p.patternId))].map(
          (id) => picked.filter((p) => p.patternId === id).length,
        ),
      )
      expect(perPattern).toBeLessThanOrEqual(
        Math.ceil(SKIP_TEST_QUESTION_COUNT / Math.min(kinds, 10)),
      )
    }
  })
})
