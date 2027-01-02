/**
 * コース「中盤の戦い方」（駒塾 入門 第5章）の自動生成のテスト
 *
 * 第4章（jobanSakusen.test.ts）と同じ方針で確かめる:
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - 指す問題: アプリの判定（appCheck の checkProblem）で、レッスン画面と同じ関数で問題を進め、アプリの盤面で指せる手をすべて試して、
 *   正解になる手が、生成とは別にアプリ側のルールで決めた手（BY_META の activate・open-line・defend・best-gain・第4章の型）とちょうど一致するか。
 *   駒得の型（semeru など）は、正解がほかのどの手より歩1枚分以上得か（material）。正解の手で駒を損しないか
 * - 座学: 中身の検査、駒猫の口調、盤の図の「事実」（遊び駒・玉のまわりの金銀・大駒の筋・駒の損得・利き）を、
 *   生成とは別にアプリ側のルールで確かめ直す（lectureFactCheck.ts・chubanFactCheck.ts）
 * - コースの形: 5ユニット（解説・練習・解説・解説・練習）、1ユニット4〜6レッスン、1レッスン5〜10ステップ、
 *   練習ユニットは指す問題だけ（応用練習は要点スライド1枚＋指す問題）、指す問題のないレッスンはハートを使わない
 * - おさらい（復習）レッスン: 解説ユニットの3レッスン目のあと、ハートを使わない、要点スライド＋問題8問、
 *   指す問題は元と同じ型で局面はちがう
 * - 応用・実戦（やねうら王で選んだ局面。chubanBank.json）: アプリの判定で、正解はやねうら王の手だけ・相手の応手は合法手・
 *   3手目も正解はやねうら王の手だけ、3手目の前に相手の手を見せる指示文が出る。難しさの確かめ（候補12以上・まぎれあり・
 *   取れば正解でない・指示文が手を言わない）に通る。足す前からある問題（基本）は変わらない
 *   （やねうら王での確かめは audit:yaneuraou・audit:strict がする）
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isSquareInRange, lessonUsesHearts, validateLessonStepContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'
import { lessonFullExportSchema } from '../../../api/src/modules/admin/backup/backup.schema'
import type { SequenceMove } from '../../../app/mocks/lessonData'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import type { BoardState, Position } from '../../src/lib/shogi/types'
import {
  allUiMoves,
  appApply,
  appAttackers,
  appCovers,
  appExchange,
  appLegal,
  appMoveGain,
  appReachesCamp,
  asTurn,
  checkProblem,
  toAppProblem,
  usiOf,
} from './appCheck'
import { appGetPossibleMoves, appParseSfen } from './appLogic'
import { appGetStepInstruction, appMatchPlayerMove, appPickOpponentStep } from './appSequence'
import type { Placement } from './board'
import { CHUBAN_FACTS, checkChubanFact, guardsOf, idleOf } from './chubanFactCheck'
import { difficultyIssues, measure } from './difficulty'
import {
  type GeneratedLesson,
  type GeneratedProblem,
  type LessonFullExport,
  type Pattern,
  buildContext,
  generateCourse,
  isLectureStep,
  isLeveled,
  lessonSteps,
  stepMove,
} from './generator'
import { key, parseMove, pos } from './lectureFactCheck'
import { MAX_STEPS, MIN_STEPS, checkAnswerBalance, checkLessonSteps } from './lectureRules'
import { withMatches } from './matches'
import { chubanBaseCourse, chubanCourse } from './patterns/chuban'
import { type Concept, bankEntries } from './patterns/chubanBank'
import type { ActivateMeta, OpenLineMeta } from './patterns/chubanPatterns'
import type { FactStep } from './patterns/komaRulesDiagram'
import { createRng } from './rng'
import { withSoundness } from './soundness'
import { withStableKeys } from './stableKeys'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(chubanCourse, createRng(seed), EXPORTED_AT)

const cache = new Map<number, ReturnType<typeof generate>>()
const generated = (seed: number) => {
  const hit = cache.get(seed)
  if (hit) return hit
  const g = generate(seed)
  cache.set(seed, g)
  return g
}

const COORD = /[１２３４５６７８９][一二三四五六七八九]|[1-9][a-i]/
/** 「ねこ」と書かない（「駒猫」はよい） */
const NOT_KOMANEKO = /ねこ|ネコ|(?<!駒)猫/

/** ユニット（セクション）の名前と種類（L = 解説、P = 練習） */
const UNITS: [string, 'L' | 'P'][] = [
  ['中盤の考え方', 'L'],
  ['練習: 中盤の次の一手', 'P'],
  ['駒得の技', 'L'],
  ['歩の使い方', 'L'],
  ['応用練習とまとめテスト', 'P'],
]
/** 応用練習とまとめテストのユニット（要点スライド1枚＋応用・実戦の問題） */
const NEW_PRACTICE = '応用練習とまとめテスト'
const unitIndex = (l: GeneratedLesson) => UNITS.findIndex(([t]) => t === l.sectionTitle)

const metaOf = (p: GeneratedProblem) => (p.meta ?? {}) as { kind?: string }
const lectureOf = (l: GeneratedLesson) => l.lecture as FactStep[]
/** この章で作った型 */
const isChuban = (p: GeneratedProblem) => p.patternId.startsWith('chuban-')

const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) => {
      const label = `seed=${seed} ${l.lessonTitle} 問${i + 1}`
      if (isLeveled(p)) return checkBankProblem(label, p)
      const tesuji = TESUJI.find(([re]) => re.test(p.patternId))
      return tesuji ? checkTesujiProblem(label, p, tesuji[1]) : checkProblem(label, p, i)
    }),
  )

/** 打った駒が利く相手の駒（歩を除く。玉は数える）の数 */
const dropTargets = (s: BoardState, m: SequenceMove) => {
  const next = appApply(s, m)
  let n = 0
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) {
      const q = next.board[row][col]
      if (q?.owner === 'gote' && q.type !== 'fu' && appCovers(next, m.to, { row, col })) n++
    }
  return n
}
/** 打ったマスを取られても、取り返せる（相手の利きが自分の利きより多くない） */
const safeDrop = (s: BoardState, m: SequenceMove) =>
  appAttackers(s, m.to, 'gote') <= appAttackers(s, m.to, 'sente')
/**
 * 中級の手筋の型（持ち駒の両取り・叩きの歩。3手）の、生成とは別にアプリのルールで決めた正解の1手目:
 * 両取り = 持ち駒の桂・銀を、取られても取り返せるマスに打って、相手の駒（歩を除く）2つ以上に利く。
 * 叩きの歩 = 歩を打ったすぐ前が相手の金・銀で、打ったマスに自分の駒が利いている（取られたら取り返せる）
 */
const TESUJI: [RegExp, (s: BoardState, m: SequenceMove) => boolean][] = [
  [
    /^tesuji-kei-fork$/,
    (s, m) => m.type === 'drop' && m.piece === 'kei' && safeDrop(s, m) && dropTargets(s, m) >= 2,
  ],
  [
    /^tesuji-gin-wariuchi$/,
    (s, m) => m.type === 'drop' && m.piece === 'gin' && safeDrop(s, m) && dropTargets(s, m) >= 2,
  ],
  [
    /^tataki-fu-/,
    (s, m) => {
      const front = m.to.row > 0 ? s.board[m.to.row - 1][m.to.col] : null
      return (
        m.type === 'drop' &&
        m.piece === 'fu' &&
        front?.owner === 'gote' &&
        ['kin', 'gin'].includes(front.type) &&
        appAttackers(s, m.to, 'sente') > 0
      )
    },
  ],
]

/**
 * 中級の手筋の型を、レッスン画面と同じ進め方で確かめる（3手の問題。checkProblem は2手目以降を seq・mate3 しか見ないため）。
 * 1手目は、アプリのルールで決めた手だけがちょうど正解。相手の応手はアプリで指せる手。3手目は相手の駒を取る手で、3手で終わる
 */
function checkTesujiProblem(
  label: string,
  p: GeneratedProblem,
  intended: (s: BoardState, m: SequenceMove) => boolean,
): string[] {
  const errors: string[] = []
  const problem = toAppProblem(p)
  const state = appParseSfen(p.sfen)
  const all = problem.correctSequences.map((_, i) => i)
  const legal = appLegal(state, 'sente')
  const ui = allUiMoves(state)
  const matched = (m: SequenceMove) => appMatchPlayerMove(problem, all, 0, m)
  for (const m of ui) {
    const ok = legal.some((l) => usiOf(l) === usiOf(m)) && intended(state, m)
    if (ok !== matched(m).length > 0)
      errors.push(
        `${label}: ${usiOf(m)} は${ok ? '正解のはずが正解にならない' : '正解でないのに正解になる'}`,
      )
  }
  for (const m1 of ui.filter((m) => matched(m).length > 0)) {
    const s1 = appApply(state, m1)
    const picked = appPickOpponentStep(problem, matched(m1), 1)
    const step = picked?.step
    if (!picked || !step || step.type === 'pass') {
      errors.push(`${label}: 相手の手がない`)
      continue
    }
    const reply = appLegal(asTurn(s1, 'gote'), 'gote').find((r) => usiOf(r) === usiOf(step))
    if (!reply) {
      errors.push(`${label}: 相手の手 ${usiOf(step)} が合法手でない`)
      continue
    }
    const s2 = appApply(asTurn(s1, 'gote'), reply, 'gote')
    const third = allUiMoves(s2).filter(
      (m) => appMatchPlayerMove(problem, picked.activePathIndices, 2, m).length > 0,
    )
    if (third.length === 0) errors.push(`${label}: 3手目の正解がない`)
    for (const m3 of third)
      if (!s2.board[m3.to.row][m3.to.col])
        errors.push(`${label}: 3手目 ${usiOf(m3)} が駒を取らない`)
  }
  return errors
}

/** 応用・実戦の問題の考え方（patternId の chuban-<考え方>-<段> から） */
const conceptOf = (p: GeneratedProblem) => p.patternId.split('-')[1] as Concept

/**
 * 応用・実戦（やねうら王で選んだ局面）を、レッスン画面と同じ進め方で確かめる。
 * 正解の手はやねうら王の手順（chubanBank.json）の手だけ。相手の応手はアプリで指せる手。3手で終わり、3手目の前に相手の手を見せる
 */
function checkBankProblem(label: string, p: GeneratedProblem): string[] {
  const errors: string[] = []
  const entry = bankEntries(conceptOf(p)).find((e) => e.sfen === p.sfen)
  if (!entry) return [`${label}: chubanBank.json にない局面`]
  if (p.moveTree.length !== 1 || p.moveTree[0].length !== 3)
    return [`${label}: 手順が1本・3手でない`]
  const problem = toAppProblem(p)
  const state = appParseSfen(p.sfen)
  const first = allUiMoves(state).filter((m) => appMatchPlayerMove(problem, [0], 0, m).length > 0)
  if (first.length !== 1 || usiOf(first[0]) !== entry.line[0])
    errors.push(`${label}: 1手目の正解が ${entry.line[0]} だけでない（${first.map(usiOf)}）`)
  if (!appLegal(state, 'sente').some((m) => usiOf(m) === entry.line[0]))
    errors.push(`${label}: 正解の手 ${entry.line[0]} が合法手でない`)
  if (first.length !== 1) return errors
  const s1 = appApply(state, first[0])
  const picked = appPickOpponentStep(problem, [0], 1)
  if (!picked || picked.step.type === 'pass') return [...errors, `${label}: 相手の手がない`]
  const replies = appLegal(asTurn(s1, 'gote'), 'gote')
  const reply = replies.find((r) => usiOf(r) === entry.line[1])
  if (!reply || usiOf(picked.step) !== entry.line[1])
    return [...errors, `${label}: 相手の手 ${entry.line[1]} が合法手でない`]
  const s2 = appApply(asTurn(s1, 'gote'), reply, 'gote')
  const third = allUiMoves(s2).filter(
    (m) => appMatchPlayerMove(problem, picked.activePathIndices, 2, m).length > 0,
  )
  if (third.length !== 1 || usiOf(third[0]) !== entry.line[2])
    errors.push(`${label}: 3手目の正解が ${entry.line[2]} だけでない`)
  const text = appGetStepInstruction(problem, picked.activePathIndices, 2)
  if (!/^相手は△.+と指したにゃ。/.test(text))
    errors.push(`${label}: 3手目の前に相手の手が出ない（${text}）`)
  return errors
}

/** SFEN から、型の判定と同じ局面情報を作る */
function ctxOf(sfen: string) {
  const state = appParseSfen(sfen)
  const placements: Placement[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const q = state.board[row][col]
      if (q) placements.push({ type: q.type, owner: q.owner, pos: { row, col } })
    }
  }
  return buildContext(
    placements,
    { row: 0, col: 0 },
    state.capturedPieces.sente,
    state.capturedPieces.gote,
  )
}

/** 正解の手（1手目） */
const answersOf = (p: GeneratedProblem) => p.moveTree.map((path) => parseMove(stepMove(path[0])))

// =============================================================================
// テスト
// =============================================================================

describe('コース「中盤の戦い方」（入門 第5章）の自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generated(42).data))
    expect(JSON.stringify(generated(42).data)).not.toBe(JSON.stringify(generated(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', { timeout: 600_000 }, () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'chuban-course.json'), 'utf-8'),
    ) as LessonFullExport
    // 出力は問題の確かめ（soundness.ts）つきで作る（generate-lesson.ts と同じ）
    // 駒猫との対局（matches.ts）も generate-lesson.ts と同じく足す
    expect(
      withMatches('chuban-course', withStableKeys(withSoundness(() => generate(42)).data)),
    ).toEqual(committed)
  })

  it('コースの形: order 5・draft、5ユニット（解説・練習・解説・解説・練習）、1ユニット4〜6レッスン、1レッスン5〜10ステップ', () => {
    const { data, lessons } = generated(42)
    expect(data.items).toHaveLength(1)
    const course = data.items[0]
    expect(course.title).toBe('中盤の戦い方')
    expect(course.order).toBe(5)
    expect(course.status).toBe('draft')
    expect(course.sections.map((s) => s.title)).toEqual(UNITS.map(([t]) => t))
    for (const section of course.sections) {
      expect(section.lessons.length, section.title).toBeGreaterThanOrEqual(4)
      expect(section.lessons.length, section.title).toBeLessThanOrEqual(6)
      for (const lesson of section.lessons) {
        const label = `${section.title}/${lesson.title}`
        expect(lesson.problems.length, label).toBeGreaterThanOrEqual(MIN_STEPS)
        expect(lesson.problems.length, label).toBeLessThanOrEqual(MAX_STEPS)
        expect(
          lesson.problems.map((p) => p.order),
          label,
        ).toEqual(lesson.problems.map((_, i) => i + 1))
      }
    }
    // 21レッスン ＋ おさらい3つ（解説ユニットに1つずつ）
    expect(lessons.filter((l) => l.kind !== 'review')).toHaveLength(21)
    expect(lessons).toHaveLength(24)
    for (const l of lessons) {
      const kind = UNITS[unitIndex(l)][1]
      if (l.sectionTitle === NEW_PRACTICE) {
        // 応用練習は要点スライド1枚＋指す問題8問、まとめテストは指す問題10問
        expect(l.lecture.length, l.lessonTitle).toBeLessThanOrEqual(1)
        expect(l.problems.length, l.lessonTitle).toBeGreaterThanOrEqual(8)
      } else if (kind === 'P') {
        expect(l.lecture, l.lessonTitle).toHaveLength(0)
        expect(l.problems.length, l.lessonTitle).toBeGreaterThanOrEqual(5)
      } else expect(l.lecture.length, l.lessonTitle).toBeGreaterThan(0)
    }
  })

  it('出力の並びが、定義の並び（説明・クイズ・指す問題を混ぜた順）と同じ', () => {
    const { data } = generated(42)
    const exported = data.items[0].sections.flatMap((s) => s.lessons)
    const specs = chubanCourse.sections.flatMap((s) => s.lessons)
    for (const [i, spec] of specs.entries()) {
      const types = lessonSteps(spec).map((s) => (isLectureStep(s) ? s.type : 'move'))
      expect(
        exported[i].problems.map((p) => p.type ?? 'move'),
        spec.title,
      ).toEqual(types)
    }
  })

  it('ハート: 指す問題のないレッスン（形勢の見方）と、おさらいのレッスンはハートを使わない', () => {
    const { data } = generated(42)
    const noHearts: string[] = []
    for (const s of data.items[0].sections) {
      for (const l of s.lessons) {
        const uses = lessonUsesHearts(l.problems, l.kind)
        const hasMove = l.problems.some((p) => (p.type ?? 'move') === 'move')
        expect(uses, l.title).toBe(hasMove && l.kind !== 'review')
        if (!uses) noHearts.push(l.title)
      }
    }
    expect(noHearts).toEqual([
      '形勢の見方',
      'ここまでのおさらい',
      'おさらい: 駒得の技',
      'おさらい: 歩の使い方',
    ])
  })

  it('座学の決まり: 新しいことの説明の直後にクイズが2〜3問（同じクイズをくり返さない）', () => {
    const errors = chubanCourse.sections.flatMap((s) =>
      s.lessons.flatMap((l) => checkLessonSteps(l.title, lessonSteps(l))),
    )
    expect(errors).toEqual([])
  })

  it('座学を中心にする: 解説ユニットでは、説明とクイズが指す問題より多い', () => {
    const ls = generated(42).lessons.filter(
      (l) => UNITS[unitIndex(l)][1] === 'L' && l.kind !== 'review',
    )
    const lecture = ls.reduce((n, l) => n + l.lecture.length, 0)
    const moves = ls.reduce((n, l) => n + l.problems.length, 0)
    expect(lecture).toBeGreaterThan(moves)
  })

  it('クイズの正解の位置が偏らない', () => {
    const quizzes = generated(42)
      .lessons.filter((l) => l.kind !== 'review')
      .flatMap((l) => l.lecture.flatMap((s) => (s.type === 'quiz' ? [s.content] : [])))
    expect(quizzes.length).toBeGreaterThanOrEqual(20)
    expect(checkAnswerBalance(quizzes)).toEqual([])
  })

  it('難しさ: 各レッスンの指す問題は 易→難 の順', () => {
    for (const l of generated(42).lessons) {
      const ds = l.problems.map((p) => p.difficulty ?? 0)
      expect(
        ds.every((d) => d >= 1 && d <= 3),
        l.lessonTitle,
      ).toBe(true)
      expect([...ds].sort(), l.lessonTitle).toEqual(ds)
    }
  })

  it('最初の解説ユニットの指す問題は、この章の型と「成りこみ」だけ（戦法の形を使わない）。練習ユニットにはこの章の型が入る', () => {
    for (const l of generated(42).lessons) {
      const ids = l.problems.map((p) => p.patternId)
      if (unitIndex(l) === 0) {
        expect(
          ids.every((id) => id.startsWith('chuban-') || id === 'kangae-nari'),
          l.lessonTitle,
        ).toBe(true)
      }
      expect(
        ids.some((id) => id.startsWith('joban-') || id.startsWith('castle-')),
        l.lessonTitle,
      ).toBe(false)
    }
    const used = new Set(generated(42).lessons.flatMap((l) => l.problems.map((p) => p.patternId)))
    for (const id of [
      'chuban-asobi',
      'chuban-michi',
      'chuban-semeka-mamoru',
      'chuban-semeka-semeru',
    ])
      expect(used.has(id), id).toBe(true)
  })

  it('指示文・解説は駒猫の口調で、「ねこ」と書かず、指示文に座標を使わない', () => {
    for (const seed of [42, 1, 2]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems) {
          for (const text of [p.instruction, p.explanation]) {
            expect(text).toMatch(/にゃ/)
            expect(text).not.toMatch(NOT_KOMANEKO)
          }
          expect(p.instruction).not.toMatch(COORD)
          expect(p.playerTurn).toBe('black')
        }
      }
    }
  })

  it('攻めるか守るか: 守る型と攻める型は同じ指示文（どちらかを読むのが問題）', () => {
    const texts = (id: string) =>
      new Set(
        generated(42)
          .lessons.flatMap((l) => l.problems)
          .filter((p) => p.patternId === id)
          .map((p) => p.instruction),
      )
    const m = texts('chuban-semeka-mamoru')
    const s = texts('chuban-semeka-semeru')
    expect(m.size).toBe(1)
    expect([...m]).toEqual([...s])
  })

  it('座学のステップ: 中身の検査に通り、選択肢は2〜4個で重ならず、文は駒猫の口調で、「ねこ」と書かない', () => {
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
          expect(t, label).not.toMatch(NOT_KOMANEKO)
        }
        expect(JSON.stringify(step.content), label).not.toMatch(NOT_KOMANEKO)
        if (step.type === 'slide') {
          expect(step.content.body.length, label).toBeLessThanOrEqual(100)
          continue
        }
        const { choices, answerIndex } = step.content
        expect(choices.length, label).toBeGreaterThanOrEqual(2)
        expect(choices.length, label).toBeLessThanOrEqual(4)
        expect(new Set(choices).size, label).toBe(choices.length)
        expect(answerIndex, label).toBeLessThan(choices.length)
        expect(step.content.explanation.length, label).toBeLessThanOrEqual(100)
      }
    }
  })

  it('座学の盤の図: sfen はアプリで読めて、強調・矢印は範囲の中で、矢印は駒のいるマスから動ける先へ引く', () => {
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        const d = step.content.diagram
        if (!d) continue
        const label = `${l.lessonTitle} ${step.type === 'slide' ? step.content.title : step.content.question}`
        const state = appParseSfen(d.sfen)
        expect(state.turn, label).toBe('sente')
        for (const h of d.highlights ?? []) {
          expect(isSquareInRange(h.square, d.range), `${label} ${h.square}`).toBe(true)
        }
        const squares = (d.highlights ?? []).map((h) => h.square)
        expect(new Set(squares).size, `${label}: 同じマスを2回光らせている`).toBe(squares.length)
        for (const a of d.arrows ?? []) {
          expect(isSquareInRange(a.from, d.range), `${label} ${a.from}`).toBe(true)
          expect(isSquareInRange(a.to, d.range), `${label} ${a.to}`).toBe(true)
          const from = pos(a.from)
          const piece = state.board[from.row][from.col]
          expect(piece, `${label}: 矢印の元に駒がない`).not.toBeNull()
          if (!piece) continue
          const reach = appGetPossibleMoves(state.board, from, piece).map(key)
          expect(reach, `${label}: 矢印の先へ動けない`).toContain(a.to)
        }
      }
    }
  })

  it('座学の「事実」（遊び駒・玉のまわりの金銀・大駒の筋・駒の損得・動けるマス・取られて損をする駒）がアプリのルールで正しい', () => {
    const errors: string[] = []
    const kinds = new Set<string>()
    let n = 0
    for (const l of generated(42).lessons.filter((x) => x.kind !== 'review')) {
      for (const step of lectureOf(l)) {
        if (!step.fact) continue
        n++
        kinds.add(step.fact.kind)
        const label = `${l.lessonTitle} ${step.type === 'slide' ? step.content.title : step.content.question}`
        errors.push(...checkChubanFact(step, step.fact).map((e) => `${label}: ${e}`))
      }
    }
    expect(errors).toEqual([])
    expect(n).toBeGreaterThanOrEqual(18)
    expect([...kinds].sort()).toEqual(
      [
        ...CHUBAN_FACTS,
        'capture-result',
        'fork',
        'fork-choice',
        'gain-choice',
        'hanging-choice',
        'reach-count',
        'trade',
      ].sort(),
    )
  })

  it('事実の確かめ方は、まちがった図やクイズを見落とさない', () => {
    const steps = generated(42).lessons.flatMap(lectureOf)
    // 答えの番号をずらしたクイズ
    for (const kind of [
      'king-safety',
      'guards',
      'idle-choice',
      'line-open',
      'capture-result',
      'hanging-choice',
      'reach-count',
      'trade',
    ]) {
      const qs = steps.filter((s) => s.type === 'quiz' && s.fact?.kind === kind)
      expect(qs.length, kind).toBeGreaterThan(0)
      for (const q of qs) {
        if (!q.fact || q.type !== 'quiz') continue
        expect(checkChubanFact(q, q.fact), kind).toEqual([])
        const wrong = {
          ...q,
          content: {
            ...q.content,
            answerIndex: (q.content.answerIndex + 1) % q.content.choices.length,
          },
        } as FactStep
        expect(checkChubanFact(wrong, q.fact), `${kind} ${q.content.question}`).not.toEqual([])
      }
    }
    // 遊び駒の説明: ちがう駒にすると合わない。戦いの場所を変えると合わない
    const idle = steps.find((s) => s.fact?.kind === 'idle')
    if (!idle?.fact || idle.fact.kind !== 'idle') throw new Error('遊び駒の説明がない')
    expect(checkChubanFact(idle, { ...idle.fact, square: '3e' })).not.toEqual([])
    expect(checkChubanFact(idle, { ...idle.fact, battle: '8d' })).not.toEqual([])
    // 遊び駒を近づける手: 遠ざかる手・遊んでいない駒の手にすると合わない
    const act = steps.find((s) => s.fact?.kind === 'activate')
    if (!act?.fact || act.fact.kind !== 'activate') throw new Error('近づける手の説明がない')
    expect(checkChubanFact(act, { ...act.fact, move: '9i9h' })).not.toEqual([])
    expect(checkChubanFact(act, { ...act.fact, move: '2f2e' })).not.toEqual([])
    // 大駒の筋の説明: まっすぐ前に出る手にすると、筋が通らない
    const line = steps.find((s) => s.type === 'slide' && s.fact?.kind === 'line-open')
    if (!line?.fact || line.fact.kind !== 'line-open') throw new Error('筋を通す説明がない')
    expect(checkChubanFact(line, { ...line.fact, move: '2h2g' })).not.toEqual([])
    // 玉の堅さ: 先手と後手の数え方がちがう（図を入れかえると答えが変わる）
    const ks = steps.find((s) => s.fact?.kind === 'king-safety')
    const d = ks?.content.diagram
    if (!d) throw new Error('玉の堅さの図がない')
    const s = appParseSfen(d.sfen)
    expect(guardsOf(s, 'sente')).toBe(3)
    expect(guardsOf(s, 'gote')).toBe(1)
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる', () => {
    expect(checkLessons(42, generated(42).lessons)).toEqual([])
  }, 300_000)

  it('seed 1〜12: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件', () => {
    const errors: string[] = []
    let problems = 0
    for (let seed = 1; seed <= 12; seed++) {
      const { data, lessons } = generated(seed)
      errors.push(...validateExport(data, chubanCourse).map((e) => `seed=${seed}: ${e}`))
      errors.push(...checkLessons(seed, lessons))
      for (const l of lessons) {
        for (const [i, p] of l.problems.entries()) {
          problems++
          const back = serializeMoveTree(deserializeMoveTree(p.moveTree, p.sfen))
          const k = (t: unknown[]) => JSON.stringify(t.map((x) => JSON.stringify(x)).sort())
          if (k(back) !== k(p.moveTree)) {
            errors.push(
              `seed=${seed} ${l.lessonTitle} 問${i + 1}: 管理画面の手順ツリーに読み込むと moveTree が変わる`,
            )
          }
        }
      }
    }
    expect(problems).toBe(12 * generated(42).lessons.reduce((n, l) => n + l.problems.length, 0))
    expect(errors).toEqual([])
  }, 900_000)

  it('この章の型: 正解の手で駒を損しない。相手は最初から得をする取り合いがない（seed 42, 1〜5）', () => {
    let n = 0
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter((x) => isChuban(x) && !isLeveled(x))) {
          n++
          const label = `seed=${seed} ${l.lessonTitle} ${p.sfen}`
          const state = appParseSfen(p.sfen)
          for (const m of answersOf(p))
            expect(appMoveGain(state, m), `${label}: 正解の手で駒を損する`).toBeGreaterThanOrEqual(
              0,
            )
          if (metaOf(p).kind !== 'defend')
            expect(appExchange({ ...state, turn: 'gote' }, 'gote'), label).toBe(0)
          else expect(appExchange({ ...state, turn: 'gote' }, 'gote'), label).toBeGreaterThan(0)
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(6 * 25)
  })

  it('遊び駒: 遊び駒は1枚だけで、戦いの場所は1枚と1枚。正解は遊び駒が戦いに近づく手だけ（縦・横の差のどちらかが縮み、どちらも広がらない。seed 42, 1〜5）', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const p of generated(seed).lessons.flatMap((l) => l.problems)) {
        if (p.patternId !== 'chuban-asobi') continue
        const meta = p.meta as ActivateMeta
        const state = appParseSfen(p.sfen)
        const label = `seed=${seed} ${p.sfen}`
        expect(idleOf(state, key(meta.battle)), label).toBe(key(meta.idle))
        expect(appAttackers(state, meta.battle, 'sente'), label).toBe(1)
        expect(appAttackers(state, meta.battle, 'gote'), label).toBe(1)
        expect(state.board[meta.battle.row][meta.battle.col]?.owner, label).toBe('gote')
        for (const m of answersOf(p)) {
          expect(m.from && key(m.from), label).toBe(key(meta.idle))
          // 近づく: 縦の差も横の差も広がらず、どちらかが縮まる
          const dr = (q: { row: number }) => Math.abs(q.row - meta.battle.row)
          const dc = (q: { col: number }) => Math.abs(q.col - meta.battle.col)
          expect(dr(m.to) <= dr(meta.idle) && dc(m.to) <= dc(meta.idle), label).toBe(true)
          expect(dr(m.to) + dc(m.to), label).toBeLessThan(dr(meta.idle) + dc(meta.idle))
        }
        expect(toAppProblem(p).correctSequences.length, label).toBe(p.moveTree.length)
      }
    }
  })

  it('大駒の筋: はじめは敵陣に利かず、正解の手のあとは利く。大駒は自分で動いても敵陣に利かない（seed 42, 1〜5）', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const p of generated(seed).lessons.flatMap((l) => l.problems)) {
        if (p.patternId !== 'chuban-michi') continue
        const meta = p.meta as OpenLineMeta
        const state = appParseSfen(p.sfen)
        const label = `seed=${seed} ${p.sfen}`
        const major = state.board[meta.major.row][meta.major.col]
        expect(['hi', 'kaku'], label).toContain(major?.type)
        expect(appReachesCamp(state, meta.major), label).toBe(false)
        if (!major) continue
        for (const to of appGetPossibleMoves(state.board, meta.major, major) as Position[]) {
          const next = appApply(state, { type: 'move', from: meta.major, to })
          expect(appReachesCamp(next, to), `${label}: 大駒が自分で動いて利く`).toBe(false)
        }
        for (const m of answersOf(p))
          expect(appReachesCamp(appApply(state, m), meta.major), label).toBe(true)
      }
    }
  })

  it('攻めるか守るか: 守る型は、取れる歩を取ると損で、正解はねらわれた駒が逃げる手。攻める型は、取れる駒をタダで取る手（seed 42, 1〜5）', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const p of generated(seed).lessons.flatMap((l) => l.problems)) {
        const state = appParseSfen(p.sfen)
        const label = `seed=${seed} ${p.sfen}`
        const answers = answersOf(p)
        if (p.patternId === 'chuban-semeka-mamoru') {
          const from = new Set(answers.map((m) => m.from && key(m.from)))
          expect(from.size, label).toBe(1)
          for (const m of answers) expect(state.board[m.to.row][m.to.col], label).toBeNull()
        }
        if (p.patternId === 'chuban-semeka-semeru') {
          for (const m of answers) {
            const taken = state.board[m.to.row][m.to.col]
            expect(taken?.owner, label).toBe('gote')
            expect(appMoveGain(state, m), label).toBeGreaterThan(0)
          }
        }
      }
    }
  })

  it('同じレッスンに同じ局面の問題を出さない（seed 42, 1〜5）', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        const sfens = l.problems.map((p) => p.sfen)
        expect(new Set(sfens).size, `seed=${seed} ${l.lessonTitle}`).toBe(sfens.length)
      }
    }
  })
})

describe('コース「中盤の戦い方」の応用・実戦（やねうら王で選んだ局面）', () => {
  const leveled = (ls: GeneratedLesson[]) =>
    ls.flatMap((l) => l.problems.filter((p) => isLeveled(p)))

  it('応用・実戦の局面は、コースの中で重ならない。応用練習・まとめテストは応用・実戦だけ', () => {
    for (const seed of [42, 1, 2]) {
      const sfens = leveled(generated(seed).lessons).map((p) => p.sfen)
      expect(new Set(sfens).size, `seed=${seed}`).toBe(sfens.length)
    }
    const ls = generated(42).lessons.filter((l) => l.sectionTitle === NEW_PRACTICE)
    expect(ls.map((l) => l.lessonTitle)).toEqual([
      '練習（応用）: 駒得の技',
      '練習（応用）: 歩の使い方',
      '練習（応用）: 大駒と攻めの判断',
      '第5章のまとめテスト',
    ])
    for (const l of ls)
      expect(
        l.problems.every((p) => isLeveled(p)),
        l.lessonTitle,
      ).toBe(true)
    const test = ls[3]
    expect(test.problems).toHaveLength(10)
    expect(test.lecture).toHaveLength(0)
    const n = (level: string) => test.problems.filter((p) => p.level === level).length
    expect([n('applied'), n('real')]).toEqual([6, 4])
  })

  it('難しさの確かめ（候補12以上・まぎれあり・取れば正解でない・指示文が手を言わない）に通る。★★★', () => {
    for (const seed of [42, 1, 2]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter((x) => isLeveled(x))) {
          const label = `seed=${seed} ${l.lessonTitle} ${p.patternId} ${p.sfen}`
          const ctx = ctxOf(p.sfen)
          expect(difficultyIssues(ctx, p.moveTree, p.instruction), label).toEqual([])
          const m = measure(ctx, p.moveTree, p.instruction)
          expect(m.candidates, label).toBeGreaterThanOrEqual(12)
          expect(m.decoys, label).toBeGreaterThanOrEqual(1)
          expect(p.difficulty, label).toBe(3)
        }
      }
    }
  })

  it('両方の玉がいて、解説に相手の手（△）とまぎれの手（▲）の棋譜がある', () => {
    for (const p of leveled(generated(42).lessons)) {
      const st = appParseSfen(p.sfen)
      const kings = st.board
        .flat()
        .filter((q) => q?.type === 'ou')
        .map((q) => q?.owner)
      expect(kings.sort(), p.sfen).toEqual(['gote', 'sente'])
      expect(p.explanation, p.sfen).toMatch(/△/)
      expect((p.explanation.match(/▲/g) ?? []).length, p.sfen).toBeGreaterThanOrEqual(3)
      expect(p.hint?.text ?? '', p.sfen).not.toMatch(COORD)
    }
  })

  it('応用・実戦を足しても、足す前からある問題（基本）は変わらない（最初のおさらいの盤の問題はコースの最後に作るので除く）', () => {
    const basicOf = (ls: GeneratedLesson[], sections: string[]) =>
      ls
        .filter((l) => l.kind !== 'review' && sections.includes(l.sectionTitle))
        .map((l) => ({
          lesson: `${l.sectionTitle}/${l.lessonTitle}`,
          problems: l.problems.filter((p) => !isLeveled(p)).map((p) => [p.sfen, p.moveTree]),
        }))
    const before = ['中盤の考え方', '練習: 中盤の次の一手']
    // 足す前のコース（応用・実戦と新しいユニットを除いた定義）
    const base = generateCourse(
      {
        ...chubanBaseCourse,
        sections: chubanBaseCourse.sections
          .filter((s) => before.includes(s.title))
          .map((s) => ({
            ...s,
            lessons: s.lessons.map((l) => ({
              ...l,
              steps: lessonSteps(l).filter((x) => isLectureStep(x) || !isLeveled(x as Pattern)),
            })),
          })),
      },
      createRng(42),
      EXPORTED_AT,
    )
    expect(basicOf(generated(42).lessons, before)).toEqual(basicOf(base.lessons, before))
  })
})

describe('コース「中盤の戦い方」のおさらい（復習）レッスン', () => {
  const reviews = (seed: number) => generated(seed).lessons.filter((l) => l.kind === 'review')

  it('解説ユニットの3レッスン目のあとに1つ。練習ユニットにはない', () => {
    const { data } = generated(42)
    for (const [u, section] of data.items[0].sections.entries()) {
      const at = section.lessons.flatMap((l, i) => (l.kind === 'review' ? [i] : []))
      expect(at, section.title).toEqual(UNITS[u][1] === 'L' ? [3] : [])
    }
    expect(reviews(42).map((l) => l.lessonTitle)).toEqual([
      'ここまでのおさらい',
      'おさらい: 駒得の技',
      'おさらい: 歩の使い方',
    ])
  })

  it('最初のステップは「ここまでのおさらい」の要点スライド（ポイントカード）。座学の説明は丸写ししない', () => {
    const normalSlides = new Set(
      generated(42)
        .lessons.filter((l) => l.kind !== 'review')
        .flatMap((l) =>
          l.lecture.filter((s) => s.type === 'slide').map((s) => JSON.stringify(s.content)),
        ),
    )
    for (const l of reviews(42)) {
      expect(l.order[0], l.lessonTitle).toEqual({ kind: 'lecture', index: 0 })
      const first = l.lecture[0]
      if (first.type !== 'slide') throw new Error(`${l.lessonTitle}: 最初が説明でない`)
      expect(first.content.title, l.lessonTitle).toBe('ここまでのおさらい')
      expect(first.content.layout, l.lessonTitle).toBe('points')
      expect(first.content.points?.items, l.lessonTitle).toHaveLength(3)
      expect(first.content.body, l.lessonTitle).toMatch(/にゃ/)
      expect(validateLessonStepContent('slide', first.content), l.lessonTitle).toEqual([])
      expect(normalSlides.has(JSON.stringify(first.content)), l.lessonTitle).toBe(false)
      expect(
        l.lecture.filter((s) => s.type === 'slide'),
        l.lessonTitle,
      ).toHaveLength(1)
      expect(l.sources?.[0].summary, l.lessonTitle).toBe(true)
    }
  })

  it('要点スライド＋問題8問（9ステップ）。最初のおさらいの出どころは、いまのユニットのそれまでのレッスン（コースの最初のユニットのため）', () => {
    for (const seed of [42, 1, 2]) {
      for (const l of reviews(seed)) {
        expect(l.order.length, l.lessonTitle).toBe(9)
        expect(l.problems.length, l.lessonTitle).toBeGreaterThanOrEqual(3)
        const srcs = (l.sources ?? []).filter((x) => !x.summary)
        if (l.lessonTitle !== 'ここまでのおさらい') {
          // 後のおさらいは、前のユニットからも出す（出どころの割合は review.ts の決まり）
          expect(srcs.length, l.lessonTitle).toBe(8)
          expect(
            srcs.some((x) => x.back > 0),
            l.lessonTitle,
          ).toBe(true)
          continue
        }
        for (const src of srcs) {
          expect(src.back, l.lessonTitle).toBe(0)
          expect(['形勢の見方', '遊び駒を働かせる', '大駒を働かせる'], l.lessonTitle).toContain(
            src.lesson,
          )
        }
      }
    }
  })

  it('指す問題は元と同じ型で、局面はコースのどの問題ともちがう。クイズは元のまま（seed 42, 1〜5）', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      const all = generated(seed).lessons
      const normal = all.filter((l) => l.kind !== 'review')
      const originalSfens = new Set(normal.flatMap((l) => l.problems.map((p) => p.sfen)))
      for (const l of all.filter((x) => x.kind === 'review')) {
        const sources = l.sources ?? []
        expect(sources, l.lessonTitle).toHaveLength(l.order.length)
        for (const [i, o] of l.order.entries()) {
          const src = sources[i]
          if (src.summary) continue
          const from = normal.find(
            (x) => x.sectionTitle === src.section && x.lessonTitle === src.lesson,
          )
          if (!from) throw new Error(`${l.lessonTitle}: 出どころ ${src.lesson} がない`)
          const label = `seed=${seed} ${l.lessonTitle} ${i + 1}`
          if (o.kind === 'move') {
            const p = l.problems[o.index]
            expect(
              from.problems.map((x) => x.patternId),
              label,
            ).toContain(p.patternId)
            expect(originalSfens.has(p.sfen), `${label}: 元の問題と同じ局面`).toBe(false)
          } else {
            const step = l.lecture[o.index]
            expect(step.type, label).toBe('quiz')
            expect(from.lecture, label).toContainEqual(step)
          }
        }
        const sfens = l.problems.map((p) => p.sfen)
        expect(new Set(sfens).size, l.lessonTitle).toBe(sfens.length)
      }
    }
  })

  it('おさらいを足しても、ほかのレッスンの問題は変わらない（同じシード）', () => {
    const base = generateCourse(chubanBaseCourse, createRng(42), EXPORTED_AT)
    const withReview = generated(42).data.items[0].sections.map((s) => ({
      ...s,
      lessons: s.lessons.filter((l) => l.kind !== 'review').map((l, i) => ({ ...l, order: i + 1 })),
    }))
    expect(withReview).toEqual(base.data.items[0].sections)
  })

  it('取り込みの形式に kind: review が入り、ほかのレッスンには kind を書かない', () => {
    const lessons = generated(42).data.items[0].sections.flatMap((s) => s.lessons)
    expect(lessons.filter((l) => l.kind === 'review')).toHaveLength(3)
    expect(lessons.filter((l) => 'kind' in l && l.kind !== 'review')).toHaveLength(0)
    const parsed = lessonFullExportSchema.parse(generated(42).data)
    expect(
      parsed.items[0].sections.flatMap((s) => s.lessons).filter((l) => l.kind === 'review'),
    ).toHaveLength(3)
  })
})
