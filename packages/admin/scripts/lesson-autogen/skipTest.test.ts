/**
 * 飛び級テストの問題（第1〜3章）の自動生成のテスト
 *
 * - 形: 1章 30問以上（SKIP_TEST_POOL_SIZE）。取り込みのスキーマと、問題ごとの検証（合法手・アプリが読めるか）に通る
 * - 中身: 練習ユニットの型だけで、★（やさしい型）とルールを教えるだけの型は使わない。練習のどのユニットからも出る
 * - 相手の応手まで読む（アプリのルール）: 正解の手のあと、相手のいちばん良い応手を読んでも得をする（受けは損をしない）
 * - 難しさ: まぎらわしい手がある。詰みは正解でない王手が3つ以上、駒の損得の問題は「取れそうに見えて損をする手」が1つ以上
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
import {
  allUiMoves,
  appApply,
  appGivesCheck,
  appLegal,
  appMatesBy,
  appMoveGain,
  appSeqGain,
  checkProblem,
  movesPiece,
} from './appCheck'
import { appGetPossibleMoves, appParseSfen, movesMatch, parseSfenMove } from './appLogic'
import { generateCourse, isLectureStep, isLeveled, lessonSteps, stepMove } from './generator'
import { createRng } from './rng'
import {
  SKIP_TEST_MIN_DECOYS,
  SKIP_TEST_POOL_SIZE,
  SKIP_TEST_SPECS,
  type SkipTestProblem,
  buildSkipTestPools,
  skipTestKindOf,
  skipTestSources,
  toSkipTestExport,
} from './skipTest'
import { withSoundness } from './soundness'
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

type UiMove = ReturnType<typeof allUiMoves>[number]

/** 成る・成らないだけがちがう手 */
const sameSquares = (a: UiMove, b: UiMove) =>
  a.type === b.type &&
  a.to.row === b.to.row &&
  a.to.col === b.to.col &&
  (a.type === 'drop'
    ? a.piece === b.piece
    : a.from?.row === b.from?.row && a.from?.col === b.from?.col)

/**
 * アプリのルールで、1問の正解の手・まぎらわしい手・わなを数える
 * （生成の qualifySkipTestProblem と同じ決まりを、別の実装で確かめる）
 */
function appAnalyze(p: SkipTestProblem) {
  const state = appParseSfen(p.sfen)
  // 指せる手（王手を放っておく手などは除く）
  const ui = appLegal(state, 'sente')
  const answers = p.moveTree.map((path) => parseSfenMove(stepMove(path[0])))
  const isAnswer = (m: UiMove) => answers.some((a) => a && movesMatch(m, a))
  const correct = ui.filter(isAnswer)
  const wrong = ui.filter((m) => !correct.some((c) => sameSquares(c, m)))
  const captures = (m: UiMove) =>
    m.type === 'move' && state.board[m.to.row][m.to.col]?.owner === 'gote'
  const aims = (m: UiMove) => {
    const after = appApply(state, m)
    const piece = after.board[m.to.row][m.to.col]
    return (
      !!piece &&
      appGetPossibleMoves(after.board, m.to, piece).some(
        (t: { row: number; col: number }) => after.board[t.row][t.col]?.owner === 'gote',
      )
    )
  }
  const kind = p.source.kind
  const active =
    kind === 'mate'
      ? wrong.filter((m) => appGivesCheck(state, m))
      : wrong.filter((m) => captures(m) || appGivesCheck(state, m) || aims(m))
  const traps = kind === 'mate' ? [] : active.filter((m) => appMoveGain(state, m) < 0)
  return { state, kind, correct, decoys: active.length, traps: traps.length }
}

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

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', { timeout: 600_000 }, () => {
    const file = readFileSync(join(__dirname, 'output', 'skip-test.json'), 'utf8')
    // 出力は問題の確かめ（soundness.ts）つきで作る（generate-lesson.ts と同じ）
    const sound = withSoundness(() => buildSkipTestPools(42))
    expect(JSON.parse(file)).toEqual(toSkipTestExport(sound, EXPORTED_AT))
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

  it('型は練習ユニットのものだけ。★（やさしい型）とルールを教えるだけの型は使わず、練習のどのユニットからも出る', () => {
    for (const { spec, problems } of pools(42)) {
      const sources = skipTestSources(spec)
      const practiceSections = spec.course.sections
        .filter((_, u) => spec.units[u] === 'P')
        .map((s) => s.title)
      expect(sources.every((s) => practiceSections.includes(s.sectionTitle))).toBe(true)
      expect(sources.every((s) => s.pattern.difficulty !== 1)).toBe(true)
      expect(sources.every((s) => skipTestKindOf(s.pattern) !== null)).toBe(true)
      for (const p of problems) {
        expect(practiceSections).toContain(p.source.sectionTitle)
        expect(p.difficulty).not.toBe(1)
      }
      // 練習のどのユニットからも出る（応用・実戦の型だけのユニット、例: 第2章「応用練習とまとめテスト」は除く）。
      // 練習のレッスンの8割以上から出る
      const basicSections = practiceSections.filter((title) =>
        spec.course.sections
          .find((s) => s.title === title)
          ?.lessons.some((l) => lessonSteps(l).some((st) => !isLectureStep(st) && !isLeveled(st))),
      )
      expect(new Set(problems.map((p) => p.source.sectionTitle))).toEqual(new Set(basicSections))
      const lessons = new Set(sources.map((s) => `${s.sectionTitle}/${s.lessonTitle}`))
      const used = new Set(problems.map((p) => `${p.source.sectionTitle}/${p.source.lessonTitle}`))
      expect(used.size).toBeGreaterThanOrEqual(Math.ceil(lessons.size * 0.8))
    }
  })

  it('ルールを教えるだけの型（歩を打つ・成る・二歩・行き所など）は使わない', () => {
    const ruleOnly =
      /^(utsu-|drop-aim-|nifu-|ikidokoro|naru-fu|naru-to|naru-gin|oute-give|oute-escape|ou-safe|kin-target)/
    for (const { problems } of pools(42)) {
      expect(problems.filter((p) => ruleOnly.test(p.patternId)).map((p) => p.patternId)).toEqual([])
    }
  })

  it('相手の応手まで読む（アプリのルール）: 正解の手は、相手のいちばん良い応手のあとでも得をする（受けは損をしない。詰みは詰む）', () => {
    for (const seed of [42, 1, 2]) {
      for (const { spec, problems } of pools(seed)) {
        for (const [i, p] of problems.entries()) {
          const { state, kind, correct } = appAnalyze(p)
          const label = `seed=${seed} ${spec.courseTitle} 問${i + 1} [${p.patternId}]`
          expect(correct.length, label).toBeGreaterThan(0)
          for (const m of correct) {
            if (kind === 'mate') {
              expect(appMatesBy(state, m), label).toBe(true)
            } else {
              expect(appSeqGain(state, m), label).toBeGreaterThanOrEqual(kind === 'defend' ? 0 : 1)
            }
          }
        }
      }
    }
  }, 300_000)

  it('難しさ（アプリのルール）: まぎらわしい手がある。駒の損得の問題は、取れそう・ねらえそうに見えて損をする手が1つ以上', () => {
    for (const seed of [42, 1, 2]) {
      for (const { spec, problems } of pools(seed)) {
        for (const [i, p] of problems.entries()) {
          const a = appAnalyze(p)
          const label = `seed=${seed} ${spec.courseTitle} 問${i + 1} [${p.patternId}]`
          expect(a.decoys, label).toBeGreaterThanOrEqual(SKIP_TEST_MIN_DECOYS[a.kind])
          if (a.kind === 'single' || a.kind === 'seq') expect(a.traps, label).toBeGreaterThan(0)
          // 生成の側の数と一致する
          expect([a.decoys, a.traps], label).toEqual([p.decoys, p.traps])
        }
      }
    }
  }, 300_000)

  it('オーナーが見つけた問題（歩を打って金をねらうが、金に歩を取られるだけ）が入っていない', () => {
    const reported = '9/9/9/5g3/8g/9/9/8P/9 b P 1'
    for (const seed of [42, 1, 2]) {
      for (const { problems } of pools(seed)) {
        expect(problems.map((p) => p.sfen)).not.toContain(reported)
      }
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

  it('seed 1〜3: 検証とアプリの判定で壊れた問題が0件', () => {
    for (const seed of [1, 2, 3]) {
      const built = pools(seed)
      expect(validateSkipTestExport(toSkipTestExport(built, EXPORTED_AT))).toEqual([])
      for (const { spec, problems } of built) {
        expect(problems).toHaveLength(SKIP_TEST_POOL_SIZE)
        expect(checkPool(seed, spec.courseTitle, problems)).toEqual([])
      }
    }
  }, 300_000)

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
