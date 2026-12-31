/**
 * コース「王手と詰み」（駒塾 入門 第2章）の自動生成のテスト
 *
 * 第1章（komaRules.test.ts）と同じ方針で確かめる:
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - 指す問題のアプリの判定（appCheck の checkProblem）: レッスン画面と同じ関数で問題を進め、アプリの盤面で
 *   指せる手をすべて試して、正解になる手が「指示文どおりの手」とちょうど一致するか。
 *   1手詰めは「指して相手の玉が詰む合法手」とちょうど一致する（本当に詰み・ほかの詰み手も正解に入っている）
 * - 1手詰め: 正解に打ち歩詰めの手がない（アプリのルールで確かめる）
 * - 座学: 中身の検査、駒猫の口調、盤の図の「事実」（王手・詰み・かわし方・打ち歩詰め・棋譜）を、
 *   生成とは別にアプリ側のルール（app/lib/shogi）で確かめ直す
 * - コースの形: 5ユニット、1ユニット4〜6レッスン、1レッスン5〜8ステップ、練習ユニットは指す問題だけ
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isSquareInRange, lessonUsesHearts, validateLessonStepContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'
import type { SequenceMove, SequenceStep } from '../../../app/mocks/lessonData'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import { type Ctx, appLegal, checkProblem, movesPiece, toAppProblem } from './appCheck'
import { appGetPossibleMoves, appIsDropPawnMate, appParseSfen, movesMatch } from './appLogic'
import {
  type GeneratedLesson,
  type GeneratedProblem,
  type LessonFullExport,
  generateCourse,
  isLectureStep,
  lessonSteps,
  stepMove,
} from './generator'
import {
  KANJI,
  KIFU,
  ZEN,
  checkFact,
  isLegalFor,
  key,
  matesApp,
  parseMove as parse,
  pos,
} from './lectureFactCheck'
import { MAX_STEPS, MIN_STEPS, checkAnswerBalance, checkLessonSteps } from './lectureRules'
import type { FactStep } from './patterns/komaRulesDiagram'
import { outeTsumiCourse } from './patterns/outeTsumi'
import { createRng } from './rng'
import { withSoundness } from './soundness'
import { withStableKeys } from './stableKeys'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(outeTsumiCourse, createRng(seed), EXPORTED_AT)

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
  ['王手と3つのかわし方', 'L'],
  ['詰みとは・1手詰め', 'L'],
  ['練習: 1手詰め①', 'P'],
  ['勝負の決まり方', 'L'],
  ['はじめての一局', 'L'],
]
const unitIndex = (l: GeneratedLesson) => UNITS.findIndex(([t]) => t === l.sectionTitle)

/** 正解の手順の1手目（相手の手番の pass ではない） */
function firstMove(step: SequenceStep): SequenceMove {
  if (step.type === 'pass') throw new Error('1手目が pass')
  return step
}

/** 棋譜どおりの手か（指示文の「▲７六歩」を、生成とは別に読む） */
const kifuIntended = (m: SequenceMove, c: Ctx) => {
  const hit = c.instruction.match(/▲([１-９])([一二三四五六七八九])(歩|香|桂|銀|金|角|飛|玉)/)
  if (!hit || m.type !== 'move' || !m.from || m.promote) return false
  const file = ZEN.indexOf(hit[1])
  const rank = KANJI.indexOf(hit[2])
  const piece = c.state.board[m.from.row][m.from.col]
  return (
    m.to.row === rank - 1 &&
    m.to.col === 9 - file &&
    piece !== null &&
    KIFU[piece.type] === hit[3] &&
    !c.state.board[m.to.row][m.to.col]
  )
}

const OPTIONS = {
  intended: { 'oute-escape-one': movesPiece('ou'), 'kifu-move': kifuIntended },
}

const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) =>
      checkProblem(`seed=${seed} ${l.lessonTitle} 問${i + 1}`, p, i, OPTIONS),
    ),
  )

const lectureOf = (l: GeneratedLesson) => l.lecture as FactStep[]
const isMateProblem = (p: GeneratedProblem) => (p.meta as { kind?: string })?.kind === 'mate'

// =============================================================================
// テスト
// =============================================================================

describe('コース「王手と詰み」（入門 第2章）の自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generated(42).data))
    expect(JSON.stringify(generated(42).data)).not.toBe(JSON.stringify(generated(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', { timeout: 600_000 }, () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'oute-tsumi-course.json'), 'utf-8'),
    ) as LessonFullExport
    // 出力は問題の確かめ（soundness.ts）つきで作る（generate-lesson.ts と同じ）
    expect(withStableKeys(withSoundness(() => generate(42)).data)).toEqual(committed)
  })

  it('コースの形: order 2・draft、5ユニット（練習は新12）、1ユニット4〜6レッスン、1レッスン5〜10ステップ', () => {
    const { data, lessons } = generated(42)
    expect(data.items).toHaveLength(1)
    const course = data.items[0]
    expect(course.title).toBe('王手と詰み')
    expect(course.order).toBe(2)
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
    expect(lessons).toHaveLength(26)
    for (const l of lessons) {
      const kind = UNITS[unitIndex(l)][1]
      if (kind === 'P') {
        expect(l.lecture, l.lessonTitle).toHaveLength(0)
        expect(l.problems.length, l.lessonTitle).toBeGreaterThanOrEqual(5)
        // 練習は 金・銀・頭金 の1手詰め
        expect(l.problems.every(isMateProblem), l.lessonTitle).toBe(true)
      } else expect(l.lecture.length, l.lessonTitle).toBeGreaterThan(0)
    }
  })

  it('出力の並びが、定義の並び（説明・クイズ・指す問題を混ぜた順）と同じ', () => {
    const { data } = generated(42)
    const exported = data.items[0].sections.flatMap((s) => s.lessons)
    const specs = outeTsumiCourse.sections.flatMap((s) => s.lessons)
    for (const [i, spec] of specs.entries()) {
      const types = lessonSteps(spec).map((s) => (isLectureStep(s) ? s.type : 'move'))
      expect(
        exported[i].problems.map((p) => p.type ?? 'move'),
        spec.title,
      ).toEqual(types)
    }
  })

  it('ハート: 指す問題のないレッスンだけハートを使わない', () => {
    const { data } = generated(42)
    const noHearts: string[] = []
    for (const s of data.items[0].sections) {
      for (const l of s.lessons) {
        const uses = lessonUsesHearts(l.problems)
        expect(uses, l.title).toBe(l.problems.some((p) => (p.type ?? 'move') === 'move'))
        if (!uses) noHearts.push(l.title)
      }
    }
    expect(noHearts).toEqual([
      '千日手',
      '入玉と持将棋',
      '投了と「負けました」',
      '対局の流れ',
      '棋譜の読み方',
      '対局の心得',
      '駒猫と対局してみよう',
    ])
  })

  it('座学の決まり: 新しいことの説明の直後にクイズが2〜3問（同じクイズをくり返さない）', () => {
    const errors = outeTsumiCourse.sections.flatMap((s) =>
      s.lessons.flatMap((l) => checkLessonSteps(l.title, lessonSteps(l))),
    )
    expect(errors).toEqual([])
    // 決まりの確かめ方は、クイズが1問しかない並びを見落とさない
    const lesson = outeTsumiCourse.sections[0].lessons[0]
    const steps = lessonSteps(lesson)
    const firstQuiz = steps.findIndex((s) => isLectureStep(s) && s.type === 'quiz')
    expect(
      checkLessonSteps('壊した並び', [
        ...steps.slice(0, firstQuiz + 1),
        ...steps.slice(firstQuiz + 3),
      ]),
    ).not.toEqual([])
  })

  it('クイズの正解の位置が偏らない', () => {
    const quizzes = generated(42).lessons.flatMap((l) =>
      l.lecture.flatMap((s) => (s.type === 'quiz' ? [s.content] : [])),
    )
    expect(checkAnswerBalance(quizzes)).toEqual([])
    expect(checkAnswerBalance(quizzes.map((q) => ({ ...q, answerIndex: 0 })))).not.toEqual([])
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

  it('並び: かわし方（ユニット1）は詰み（ユニット2）より前、打ち歩詰めは詰みの後', () => {
    const { lessons } = generated(42)
    const firstMate = lessons.findIndex((l) => l.problems.some(isMateProblem))
    const lastEvasion = lessons
      .map((l) => l.problems.some((p) => p.patternId.startsWith('oute-')))
      .lastIndexOf(true)
    expect(lastEvasion).toBeLessThan(firstMate)
    const uchifu = lessons.findIndex((l) =>
      l.lecture.some((s) => JSON.stringify(s.content).includes('打ち歩詰め')),
    )
    expect(uchifu).toBeGreaterThan(firstMate)
    // 最後のレッスンで CPU 対局（駒猫と対局）へ誘う
    const last = lessons[lessons.length - 1]
    expect(last.lessonTitle).toBe('駒猫と対局してみよう')
    expect(JSON.stringify(last.lecture.at(-1)?.content)).toMatch(/駒猫と対局してみる/)
  })

  it('1手詰め: 正解は「指して詰む合法手」全部（アプリのルール）で、打ち歩詰めの手は正解にない', () => {
    let n = 0
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter(isMateProblem)) {
          n++
          const label = `seed=${seed} ${l.lessonTitle} ${p.sfen}`
          const state = appParseSfen(p.sfen)
          const legal = appLegal(state, 'sente')
          const mating = legal.filter((m) => matesApp(state, m))
          const correct = toAppProblem(p).correctSequences.map((seq) => firstMove(seq[0]))
          expect(correct.length, label).toBe(mating.length)
          for (const m of mating) {
            expect(
              correct.some((c) => movesMatch(c, m)),
              `${label}: 詰む手が正解にない`,
            ).toBe(true)
          }
          for (const path of p.moveTree) {
            expect(path, label).toHaveLength(1)
            const m = parse(stepMove(path[0]))
            expect(matesApp(state, m), `${label}: 正解の手で詰まない`).toBe(true)
            if (m.type === 'drop' && m.piece === 'fu') {
              expect.fail(`${label}: 持ち駒の歩を打って詰ませている（打ち歩詰め）`)
            }
          }
          // アプリで押せる「歩を打つ手」のうち打ち歩詰めになるマスは、正解に入らない
          for (let row = 0; row < 9; row++) {
            for (let col = 0; col < 9; col++) {
              if ((state.capturedPieces.sente.fu ?? 0) === 0 || state.board[row][col]) continue
              if (!appIsDropPawnMate(state, { row, col }, 'sente')) continue
              expect(
                correct.some(
                  (c) =>
                    c.type === 'drop' && c.piece === 'fu' && c.to.row === row && c.to.col === col,
                ),
                label,
              ).toBe(false)
            }
          }
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(6 * 40)
  })

  it('打ち歩詰めの問題: 玉の前に歩を打つと打ち歩詰めで、その手はアプリで押せるが正解にならない', () => {
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter((x) => x.patternId.startsWith('uchifuzume'))) {
          const state = appParseSfen(p.sfen)
          const correct = toAppProblem(p).correctSequences.map((seq) => firstMove(seq[0]))
          let found = 0
          for (let row = 0; row < 9; row++) {
            for (let col = 0; col < 9; col++) {
              if (state.board[row][col] || !appIsDropPawnMate(state, { row, col }, 'sente'))
                continue
              found++
              const drop: SequenceMove = { type: 'drop', piece: 'fu', to: { row, col } }
              expect(isLegalFor(state, drop), p.sfen).toBe(false)
              expect(
                correct.some((c) => movesMatch(c, drop)),
                p.sfen,
              ).toBe(false)
            }
          }
          expect(found, p.sfen).toBeGreaterThan(0)
        }
      }
    }
  })

  it('指示文・解説は駒猫の口調で、「ねこ」と書かず、指示文に座標を使わない（棋譜の問題を除く）', () => {
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems) {
          for (const text of [p.instruction, p.explanation]) {
            expect(text).toMatch(/にゃ/)
            expect(text).not.toMatch(NOT_KOMANEKO)
          }
          if (p.patternId === 'kifu-move') {
            expect(p.instruction).toMatch(
              /「▲[１-９][一二三四五六七八九](歩|香|桂|銀|金|角|飛|玉)」/,
            )
          } else {
            expect(p.instruction).not.toMatch(COORD)
          }
          expect(p.playerTurn).toBe('black')
        }
      }
    }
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

  it('図のない説明は、見せ方（駒猫が主役・ポイントカード）を選ぶ', () => {
    const used = new Set<string>()
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        if (step.type !== 'slide' || step.content.diagram) continue
        expect(step.content.layout, step.content.title).toBeDefined()
        used.add(step.content.layout as string)
      }
    }
    expect([...used].sort()).toEqual(['character', 'points'])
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
          expect(isSquareInRange(a.from, d.range), label).toBe(true)
          expect(isSquareInRange(a.to, d.range), label).toBe(true)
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

  it('座学の「事実」（王手・詰み・かわし方・打ち歩詰め・棋譜）がアプリのルールで正しい', () => {
    const errors: string[] = []
    const kinds = new Set<string>()
    let n = 0
    for (const l of generated(42).lessons) {
      for (const step of lectureOf(l)) {
        if (!step.fact) continue
        n++
        kinds.add(step.fact.kind)
        const label = `${l.lessonTitle} ${step.type === 'slide' ? step.content.title : step.content.question}`
        errors.push(...checkFact(step, step.fact).map((e) => `${label}: ${e}`))
      }
    }
    expect(errors).toEqual([])
    expect(n).toBeGreaterThanOrEqual(25)
    expect([...kinds].sort()).toEqual([
      'block-drops',
      'check',
      'drop-check',
      'escape-choice',
      'escapes',
      'evasion',
      'evasion-kinds',
      'evasion-set',
      'kifu',
      'legal-choice',
      'mate',
      'mate-choice',
      'mate-move',
      'uchifuzume',
    ])
  })

  it('事実の確かめ方は、まちがった図やクイズを見落とさない', () => {
    const steps = generated(42).lessons.flatMap(lectureOf)
    // 答えの番号をずらしたクイズ
    for (const kind of [
      'check',
      'mate',
      'mate-choice',
      'evasion-kinds',
      'escape-choice',
      'legal-choice',
      'uchifuzume',
      'kifu',
    ]) {
      const q = steps.find((s) => s.type === 'quiz' && s.fact?.kind === kind)
      if (!q?.fact || q.type !== 'quiz') throw new Error(`${kind} のクイズがない`)
      expect(checkFact(q, q.fact), kind).toEqual([])
      const wrong = {
        ...q,
        content: {
          ...q.content,
          answerIndex: (q.content.answerIndex + 1) % q.content.choices.length,
        },
      } as FactStep
      expect(checkFact(wrong, q.fact), kind).not.toEqual([])
    }
    // 光ったマスを1つ減らした図
    for (const kind of ['escapes', 'block-drops']) {
      const s = steps.find((x) => x.fact?.kind === kind && x.content.diagram)
      if (!s?.fact || !s.content.diagram) throw new Error(`${kind} の図がない`)
      const broken = {
        ...s,
        content: {
          ...s.content,
          diagram: {
            ...s.content.diagram,
            highlights: (s.content.diagram.highlights ?? []).slice(0, -1),
          },
        },
      } as FactStep
      expect(checkFact(broken, s.fact), kind).not.toEqual([])
    }
    // 詰まない手を「詰む」とした説明・別のかわし方
    const mm = steps.find((x) => x.fact?.kind === 'mate-move')
    if (!mm?.fact || mm.fact.kind !== 'mate-move') throw new Error('mate-move がない')
    expect(checkFact(mm, { kind: 'mate-move', move: 'G*1i' })).not.toEqual([])
    const ev = steps.find((x) => x.fact?.kind === 'evasion')
    if (!ev?.fact || ev.fact.kind !== 'evasion') throw new Error('evasion がない')
    expect(checkFact(ev, { ...ev.fact, how: 'nige' })).not.toEqual([])
    const es = steps.find((x) => x.fact?.kind === 'evasion-set')
    if (!es?.fact) throw new Error('evasion-set がない')
    expect(checkFact(es, { kind: 'evasion-set', available: ['nige', 'aigoma'] })).not.toEqual([])
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる', () => {
    expect(checkLessons(42, generated(42).lessons)).toEqual([])
  })

  it('seed 1〜30: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件', () => {
    const errors: string[] = []
    let problems = 0
    for (let seed = 1; seed <= 30; seed++) {
      const { data, lessons } = generated(seed)
      errors.push(...validateExport(data, outeTsumiCourse).map((e) => `seed=${seed}: ${e}`))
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
    expect(problems).toBe(30 * generated(42).lessons.reduce((n, l) => n + l.problems.length, 0))
    expect(errors).toEqual([])
  }, 600_000)
})
