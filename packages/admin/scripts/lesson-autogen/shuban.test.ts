/**
 * コース「終盤の勝ち方」（駒塾 入門 第6章）の自動生成のテスト
 *
 * 第1〜4章のテスト（komaRules.test.ts・outeTsumi.test.ts・sonWoShinai.test.ts・jobanSakusen.test.ts）と同じ方針で確かめる:
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - 指す問題: アプリの判定（appCheck の checkProblem）で、レッスン画面と同じ関数で問題を進め、アプリの盤面で指せる手をすべて試して、
 *   正解になる手が「規則どおりの手」（生成とは別にアプリ側のルールで決めたもの）とちょうど一致するか。
 *   詰み・詰めろ・必至・受け・3手詰めは、相手のすべての応手を指して確かめる（appCheck の BY_META の mate・tsumero・hisshi・uke と mate3）
 * - 寄せの考え方: 型ごとのねらい（駒得より速さ・下から攻める・逃げ道をふさぐ・必至と詰めろのちがい・受けと攻めの速さ比べ）が
 *   局面に本当にあるか（アプリのルールで確かめ直す）
 * - 座学: 中身の検査、駒猫の口調、盤の図の「事実」（手の種類・詰むか・逃げ道の数・自玉の詰めろ・3手詰めの手順）を、
 *   生成とは別にアプリ側のルール（app/lib/shogi）で確かめ直す。まちがった図やクイズを見落とさないか
 * - コースの形: 5ユニット、1ユニット5〜6レッスン、1レッスン5〜10ステップ、練習ユニットは指す問題だけ、
 *   指す問題のないレッスンはハートを使わない
 * - おさらい（復習）レッスン: 解説ユニットの3レッスン目のあと、ハートを使わない、要点スライド＋問題8問
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isSquareInRange, lessonUsesHearts, validateLessonStepContent } from '@komaneko/shared'
import { beforeAll, describe, expect, it } from 'vitest'
import { lessonFullExportSchema } from '../../../api/src/modules/admin/backup/backup.schema'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import type { BoardState } from '../../src/lib/shogi/types'
import {
  appDefends,
  appGivesCheck,
  appHasMate1,
  appIsHisshi,
  appIsTsumero,
  appKingEscapes,
  appLegal,
  appMate3First,
  appMatesBy,
  appMoveGain,
  appPlay,
  appThreatened,
  checkProblem,
} from './appCheck'
import { appGetPossibleMoves, appParseSfen, movesMatch } from './appLogic'
import { instructionTellsMove } from './difficulty'
import {
  type CourseSpec,
  type GeneratedLesson,
  type GeneratedProblem,
  type LessonFullExport,
  type Pattern,
  generateCourse,
  isLectureStep,
  isLeveled,
  lessonSteps,
  stepMove,
} from './generator'
import { checkFact, key, parseMove, pos } from './lectureFactCheck'
import { MAX_STEPS, MIN_STEPS, checkAnswerBalance, checkLessonSteps } from './lectureRules'
import { withMatches } from './matches'
import type { FactStep, LectureFact } from './patterns/komaRulesDiagram'
import { shubanBaseCourse, shubanCourse } from './patterns/shuban'
import { createRng } from './rng'
import { withSoundness } from './soundness'
import { withStableKeys } from './stableKeys'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(shubanCourse, createRng(seed), EXPORTED_AT)

/**
 * 応用・実戦の型（とそれだけのユニット）を除いた定義。おさらいのレッスンはそのまま。
 * 応用・実戦の問題は1シードの生成に数分かかるので、ほかのシード（SEEDS）ではこちらで基本の問題だけを確かめる
 */
function basicOnly(spec: CourseSpec): CourseSpec {
  return {
    ...spec,
    sections: spec.sections
      .filter((s) => s.title !== APPLIED_UNIT)
      .map((s) => ({
        ...s,
        lessons: s.lessons.map((l) =>
          l.kind === 'review'
            ? l
            : {
                ...l,
                steps: lessonSteps(l).filter((x) => isLectureStep(x) || !isLeveled(x as Pattern)),
              },
        ),
      })),
  }
}
const APPLIED_UNIT = '応用練習とまとめテスト'

const cache = new Map<number, ReturnType<typeof generate>>()
/** seed=42 はコース全体（コミットする出力と同じもの）、ほかのシードは基本の問題だけ（basicOnly） */
const generated = (seed: number) => {
  const hit = cache.get(seed)
  if (hit) return hit
  const g =
    seed === 42
      ? // 出力と同じく、問題の確かめ（soundness.ts）つきで作る（やねうら王の読みは verdicts.json などに残っている）
        withSoundness(() => generate(seed))
      : generateCourse(basicOnly(shubanCourse), createRng(seed), EXPORTED_AT)
  cache.set(seed, g)
  return g
}

/** いくつかのシードで確かめる（基本の問題だけ。応用・実戦は seed=42 で確かめる） */
const SEEDS = [1, 2, 3, 4]

const COORD = /[１２３４５６７８９][一二三四五六七八九]|[1-9][a-i]/
/** 「ねこ」と書かない（「駒猫」はよい） */
const NOT_KOMANEKO = /ねこ|ネコ|(?<!駒)猫/

/** ユニット（セクション）の名前と種類（L = 解説、P = 練習） */
const UNITS: [string, 'L' | 'P'][] = [
  ['寄せの考え方', 'L'],
  ['練習: 1手詰め③（実戦の形）', 'P'],
  ['3手詰め入門', 'L'],
  ['練習: 3手詰め', 'P'],
  ['寄せの手筋', 'L'],
  ['練習: 終盤の次の一手', 'P'],
  ['応用練習とまとめテスト', 'P'],
]
/** 応用練習のレッスン（最初に要点スライドが1枚） */
const isAppliedPractice = (title: string) => title.startsWith('練習（応用）')
const unitIndex = (l: GeneratedLesson) => UNITS.findIndex(([t]) => t === l.sectionTitle)

const lectureOf = (l: GeneratedLesson) => l.lecture as FactStep[]
/**
 * アプリの判定で確かめる。受けの問題は、やねうら王でほかの受けより100点以上悪い受けを正解から外す（choice.json）ので、
 * 「受けだが正解でない」手はあってよい（出力と同じ、確かめつきの生成の seed=42）。正解が受けでない・受けでない手を正解にする、は見つける
 */
const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) =>
      checkProblem(`seed=${seed} ${l.lessonTitle} 問${i + 1}`, p, i).filter(
        (e) =>
          !(
            (p.meta as { kind?: string } | undefined)?.kind === 'uke' &&
            e.endsWith('の判定が false（期待 true）')
          ),
      ),
    ),
  )

/** 正解の手（1手目。アプリの手の形） */
const answersOf = (p: GeneratedProblem) => p.moveTree.map((path) => parseMove(stepMove(path[0])))
const isAnswer = (p: GeneratedProblem, m: ReturnType<typeof parseMove>) =>
  answersOf(p).some((a) => movesMatch(a as never, m as never))

/** すべてのシードの、型 id の問題（おさらいも入れる） */
function problemsOf(id: string, seeds = [42, ...SEEDS]): { label: string; p: GeneratedProblem }[] {
  return seeds.flatMap((seed) =>
    generated(seed).lessons.flatMap((l) =>
      l.problems.flatMap((p, i) =>
        p.patternId === id ? [{ label: `seed=${seed} ${l.lessonTitle} 問${i + 1}`, p }] : [],
      ),
    ),
  )
}

const stateOf = (p: GeneratedProblem): BoardState => appParseSfen(p.sfen)

// =============================================================================
// テスト
// =============================================================================

describe('コース「終盤の勝ち方」（入門 第6章）の自動生成', () => {
  // コース全体の生成（応用・実戦の問題を含む）は数分かかるので、先に1回だけ作る
  beforeAll(() => {
    generated(42)
  }, 1_800_000)

  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    // コース全体の生成は数分かかるので、同じシードでの再生成は基本の問題だけのコースで確かめる
    const again = generateCourse(basicOnly(shubanCourse), createRng(1), EXPORTED_AT)
    expect(JSON.stringify(again.data)).toBe(JSON.stringify(generated(1).data))
    expect(JSON.stringify(generated(2).data)).not.toBe(JSON.stringify(generated(1).data))
  }, 300_000)

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', { timeout: 600_000 }, () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'shuban-course.json'), 'utf-8'),
    ) as LessonFullExport
    // 出力は問題の確かめ（soundness.ts）つきで作る（generate-lesson.ts と同じ。generated(42) も同じ作り方）
    // 駒猫との対局（matches.ts）も generate-lesson.ts と同じく足す
    expect(withMatches('shuban-course', withStableKeys(generated(42).data))).toEqual(committed)
  })

  it('コースの形: order 6・draft、7ユニット（解説3・練習4）、1ユニット5〜6レッスン（応用練習とまとめテストは3）、1レッスン5〜10ステップ', () => {
    const { data, lessons } = generated(42)
    expect(data.items).toHaveLength(1)
    const course = data.items[0]
    expect(course.title).toBe('終盤の勝ち方')
    expect(course.order).toBe(6)
    expect(course.status).toBe('draft')
    expect(course.sections.map((s) => s.title)).toEqual(UNITS.map(([t]) => t))
    for (const section of course.sections) {
      expect(section.lessons.length, section.title).toBeGreaterThanOrEqual(
        section.title === '応用練習とまとめテスト' ? 3 : 5,
      )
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
    // 33レッスン ＋ おさらい3つ（解説ユニット3つに1つずつ）
    expect(lessons.filter((l) => l.kind !== 'review')).toHaveLength(33)
    expect(lessons).toHaveLength(36)
    for (const l of lessons) {
      const kind = UNITS[unitIndex(l)][1]
      if (kind === 'P') {
        // 練習ユニットは指す問題だけ。応用練習だけ、最初に要点スライド（新しいことを教えない wrap）が1枚
        expect(l.lecture, l.lessonTitle).toHaveLength(isAppliedPractice(l.lessonTitle) ? 1 : 0)
        expect(l.problems.length, l.lessonTitle).toBeGreaterThanOrEqual(5)
      } else expect(l.lecture.length, l.lessonTitle).toBeGreaterThan(0)
    }
  })

  it('出力の並びが、定義の並び（説明・クイズ・指す問題を混ぜた順）と同じ', () => {
    const { data } = generated(42)
    const exported = data.items[0].sections.flatMap((s) => s.lessons)
    const specs = shubanCourse.sections.flatMap((s) => s.lessons)
    for (const [i, spec] of specs.entries()) {
      const types = lessonSteps(spec).map((s) => (isLectureStep(s) ? s.type : 'move'))
      expect(
        exported[i].problems.map((p) => p.type ?? 'move'),
        spec.title,
      ).toEqual(types)
    }
  })

  it('ハート: 指す問題のないレッスンと、おさらいのレッスンはハートを使わない', () => {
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
      'ここまでのおさらい',
      'おさらい: 1手詰めと3手詰め',
      'おさらい: 寄せの手筋',
    ])
  })

  it('座学の決まり: 新しいことの説明の直後にクイズが2〜3問（同じクイズをくり返さない）', () => {
    const errors = shubanCourse.sections.flatMap((s) =>
      s.lessons.flatMap((l) => checkLessonSteps(l.title, lessonSteps(l))),
    )
    expect(errors).toEqual([])
    const steps = lessonSteps(shubanCourse.sections[0].lessons[0])
    const firstQuiz = steps.findIndex((s) => isLectureStep(s) && s.type === 'quiz')
    expect(
      checkLessonSteps('壊した並び', [
        ...steps.slice(0, firstQuiz + 1),
        ...steps.slice(firstQuiz + 2),
      ]),
    ).not.toEqual([])
  })

  it('解説ユニットでは、説明とクイズが指す問題と同じくらいある', () => {
    for (const u of [0, 2, 4]) {
      const ls = generated(42).lessons.filter((l) => unitIndex(l) === u && l.kind !== 'review')
      const lecture = ls.reduce((n, l) => n + l.lecture.length, 0)
      const moves = ls.reduce((n, l) => n + l.problems.length, 0)
      expect(lecture, UNITS[u][0]).toBeGreaterThanOrEqual(moves)
    }
  })

  it('クイズの正解の位置が偏らない', () => {
    const quizzes = generated(42)
      .lessons.filter((l) => l.kind !== 'review')
      .flatMap((l) => l.lecture.flatMap((s) => (s.type === 'quiz' ? [s.content] : [])))
    expect(quizzes.length).toBeGreaterThanOrEqual(25)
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

  it('並び: 寄せの考え方（速さ → 下から → 詰めろ → 必至 → 受け）→ 1手詰め → 3手詰め の順に教える', () => {
    const lessons = generated(42).lessons.filter((l) => l.kind !== 'review')
    const first = (prefix: string) =>
      lessons.findIndex((l) => l.problems.some((p) => p.patternId.startsWith(prefix)))
    const order = [
      'yose-hayasa',
      'yose-shita',
      'yose-tsumero',
      'yose-hisshi',
      'yose-uke',
      'mate-castle-',
      'mate3-',
    ].map(first)
    expect(order.every((i) => i >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  it('指示文・解説は駒猫の口調で、「ねこ」と書かず、指示文に座標を使わない', () => {
    for (const seed of [42, ...SEEDS]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems) {
          for (const text of [p.instruction, p.explanation]) {
            expect(text).toMatch(/にゃ/)
            expect(text).not.toMatch(NOT_KOMANEKO)
          }
          expect(p.instruction).not.toMatch(COORD)
          expect(p.playerTurn).toBe('black')
          for (const path of p.moveTree) {
            for (const step of path) {
              if (typeof step !== 'string' && step.instruction) {
                expect(step.instruction).toMatch(/にゃ/)
                expect(step.instruction).not.toMatch(COORD)
              }
            }
          }
        }
      }
    }
  }, 300_000)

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

  it('駒の点数を使うなら「目安」と書く（第3章と同じ）', () => {
    for (const l of generated(42).lessons) {
      const texts = [
        ...lectureOf(l).flatMap((s) => [JSON.stringify(s.content)]),
        ...l.problems.flatMap((p) => [p.instruction, p.explanation]),
      ]
      for (const t of texts) {
        if (/\d+点/.test(t)) expect(t, l.lessonTitle).toMatch(/目安/)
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

  it('座学の「事実」（手の種類・詰むか・逃げ道の数・自玉の詰めろ・3手詰めの手順）がアプリのルールで正しい', () => {
    const errors: string[] = []
    const kinds = new Set<string>()
    let n = 0
    for (const l of generated(42).lessons.filter((x) => x.kind !== 'review')) {
      for (const step of lectureOf(l)) {
        if (!step.fact) continue
        n++
        kinds.add(step.fact.kind)
        const label = `${l.lessonTitle} ${step.type === 'slide' ? step.content.title : step.content.question}`
        errors.push(...checkFact(step, step.fact).map((e) => `${label}: ${e}`))
      }
    }
    expect(errors).toEqual([])
    expect(n).toBeGreaterThanOrEqual(30)
    expect([...kinds].sort()).toEqual([
      'king-escapes',
      'mate3-choice',
      'mate3-line',
      'threat',
      'yose-choice',
      'yose-kind',
    ])
  })

  it('事実の確かめ方は、まちがった図やクイズを見落とさない', () => {
    const steps = generated(42).lessons.flatMap(lectureOf)
    // 答えの番号をずらしたクイズ
    for (const kind of ['yose-kind', 'yose-choice', 'threat', 'king-escapes', 'mate3-choice']) {
      const qs = steps.filter((s) => s.type === 'quiz' && s.fact?.kind === kind)
      expect(qs.length, kind).toBeGreaterThan(0)
      for (const q of qs) {
        if (!q.fact || q.type !== 'quiz') continue
        expect(checkFact(q, q.fact), kind).toEqual([])
        const wrong = {
          ...q,
          content: {
            ...q.content,
            answerIndex: (q.content.answerIndex + 1) % q.content.choices.length,
          },
        } as FactStep
        expect(checkFact(wrong, q.fact), `${kind} ${q.content.question}`).not.toEqual([])
      }
    }
    const slideOf = (k: LectureFact['kind']) =>
      steps.filter((s) => s.type === 'slide' && s.fact?.kind === k)
    // 手の種類の説明: 本文と合わない手にすると、はじかれる（詰みの手を、王手だけの手に変える）
    const kindSlides = slideOf('yose-kind')
    expect(kindSlides.length).toBeGreaterThanOrEqual(5)
    const g5b = kindSlides.find((s) => s.fact?.kind === 'yose-kind' && s.fact.move === 'G*5b')
    if (!g5b) throw new Error('５二金の説明がない')
    expect(checkFact(g5b, { kind: 'yose-kind', move: '7f8e' })).not.toEqual([])
    // 必至の説明: 成らない角（詰めろ）に変えると、はじかれる
    const hs = kindSlides.find((s) => s.fact?.kind === 'yose-kind' && s.fact.move === '2d1c+')
    if (!hs) throw new Error('必至の説明がない')
    expect(checkFact(hs, { kind: 'yose-kind', move: '2d1c' })).not.toEqual([])
    // 自玉の詰めろ: かかっている・いないを逆にすると、はじかれる
    for (const s of steps.filter((x) => x.fact?.kind === 'threat')) {
      if (s.fact?.kind !== 'threat') continue
      expect(checkFact(s, { kind: 'threat', threatened: !s.fact.threatened })).not.toEqual([])
    }
    // 3手詰めの手順: 3手目を変える・応手を変えると、はじかれる
    const lines = slideOf('mate3-line')
    expect(lines.length).toBeGreaterThanOrEqual(4)
    for (const s of lines) {
      if (s.fact?.kind !== 'mate3-line') continue
      const [a, b, c] = s.fact.moves
      expect(checkFact(s, s.fact)).toEqual([])
      expect(checkFact(s, { kind: 'mate3-line', moves: [c, b, a] })).not.toEqual([])
    }
    // 3手で詰む王手のクイズ: 正解の手を選択肢から外すと、はじかれる
    const m3 = steps.find((s) => s.type === 'quiz' && s.fact?.kind === 'mate3-choice')
    if (m3?.type !== 'quiz' || m3.fact?.kind !== 'mate3-choice')
      throw new Error('3手詰めのクイズがない')
    const others = m3.fact.moves.filter((_, i) => i !== m3.content.answerIndex)
    expect(checkFact(m3, { kind: 'mate3-choice', moves: [others[0], ...others] })).not.toEqual([])
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる（3手詰めは3手目まで）', () => {
    expect(checkLessons(42, generated(42).lessons)).toEqual([])
  }, 300_000)

  it(`seed ${SEEDS.join('・')}: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件`, () => {
    const errors: string[] = []
    let problems = 0
    for (const seed of SEEDS) {
      const { data, lessons } = generated(seed)
      errors.push(...validateExport(data, shubanCourse).map((e) => `seed=${seed}: ${e}`))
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
    // SEEDS は基本の問題だけのコース（basicOnly）なので、どのシードも問題の数は同じ
    expect(problems).toBe(
      SEEDS.length * generated(SEEDS[0]).lessons.reduce((n, l) => n + l.problems.length, 0),
    )
    expect(errors).toEqual([])
  }, 900_000)

  it('同じレッスンに同じ局面の問題を出さない', () => {
    for (const seed of [42, ...SEEDS]) {
      for (const l of generated(seed).lessons) {
        const sfens = l.problems.map((p) => p.sfen)
        expect(new Set(sfens).size, `seed=${seed} ${l.lessonTitle}`).toBe(sfens.length)
      }
    }
  })
})

describe('寄せの考え方: 型のねらいが局面に本当にある（アプリのルールで確かめ直す）', () => {
  it('駒得より速さ: 相手の大駒がタダで取れる（目安で飛車・角の分の得）が、その手では詰まず、詰ませる手だけが正解', () => {
    const ps = [...problemsOf('yose-hayasa-hi'), ...problemsOf('yose-hayasa-kaku')]
    expect(ps.length).toBeGreaterThanOrEqual(10)
    for (const { label, p } of ps) {
      const s = stateOf(p)
      const legal = appLegal(s, 'sente')
      const grab = legal.filter((m) => appMoveGain(s, m) >= 5 && !appMatesBy(s, m))
      expect(grab.length, `${label}: 大駒を取る手がない`).toBeGreaterThan(0)
      for (const m of grab) expect(isAnswer(p, m), label).toBe(false)
      for (const a of answersOf(p)) expect(appMatesBy(s, a as never), label).toBe(true)
    }
  }, 300_000)

  it('玉は下から攻める: 正解（詰み）はどれも玉と同じ段かうしろから。前からの王手もあるが詰まない', () => {
    const ps = problemsOf('yose-shita')
    expect(ps.length).toBeGreaterThanOrEqual(10)
    for (const { label, p } of ps) {
      const s = stateOf(p)
      const king = findGoteKing(s)
      for (const a of answersOf(p)) {
        expect(appMatesBy(s, a as never), label).toBe(true)
        expect(a.to.row, label).toBeLessThanOrEqual(king.row)
      }
      const front = appLegal(s, 'sente').filter(
        (m) => m.to.row > king.row && appGivesCheck(s, m) && !appMatesBy(s, m),
      )
      expect(front.length, `${label}: 前からの王手がない`).toBeGreaterThan(0)
    }
  }, 300_000)

  it('王手より逃げ道をふさぐ: 3手以内に詰まない局面で、正解は王手でない詰めろで、玉の逃げ道がへる', () => {
    const ps = problemsOf('yose-tsumero')
    expect(ps.length).toBeGreaterThanOrEqual(10)
    for (const { label, p } of ps) {
      const s = stateOf(p)
      const legal = appLegal(s, 'sente')
      expect(appHasMate1(s), label).toBe(false)
      expect(
        legal.some((m) => appMate3First(s, m)),
        `${label}: 3手で詰む`,
      ).toBe(false)
      const before = appKingEscapes(s)
      for (const a of answersOf(p)) {
        const m = a as never
        expect(appGivesCheck(s, m), label).toBe(false)
        expect(appIsTsumero(s, m), label).toBe(true)
        expect(appKingEscapes(appPlay(s, m)), label).toBeLessThan(before)
      }
      // 王手はあるが、どれも正解ではない
      expect(
        legal.some((m) => appGivesCheck(s, m)),
        `${label}: 王手がない`,
      ).toBe(true)
    }
  }, 300_000)

  it('詰めろと必至: 正解は必至の手だけ。必至でない詰めろ（わな）がある', () => {
    const ps = problemsOf('yose-hisshi')
    expect(ps.length).toBeGreaterThanOrEqual(6)
    for (const { label, p } of ps) {
      const s = stateOf(p)
      for (const a of answersOf(p)) expect(appIsHisshi(s, a as never), label).toBe(true)
      const trap = appLegal(s, 'sente').filter(
        (m) => !isAnswer(p, m) && appIsTsumero(s, m) && !appIsHisshi(s, m),
      )
      expect(trap.length, `${label}: 必至でない詰めろがない`).toBeGreaterThan(0)
    }
  }, 600_000)

  it('自玉の安全度: 受けの問題は自玉に詰めろがかかり、相手の玉は3手以内に詰まない。正解は王手でない受けで、受けにならない詰めろ（わな）がある', () => {
    const ps = problemsOf('yose-uke')
    expect(ps.length).toBeGreaterThanOrEqual(10)
    for (const { label, p } of ps) {
      const s = stateOf(p)
      const legal = appLegal(s, 'sente')
      expect(appThreatened(s), label).toBe(true)
      expect(appHasMate1(s), label).toBe(false)
      expect(
        legal.some((m) => appMate3First(s, m)),
        label,
      ).toBe(false)
      for (const a of answersOf(p)) {
        expect(appGivesCheck(s, a as never), label).toBe(false)
        expect(appDefends(s, a as never), label).toBe(true)
      }
      const trap = legal.filter((m) => appIsTsumero(s, m) && !appDefends(s, m))
      expect(trap.length, `${label}: 受けにならない詰めろがない`).toBeGreaterThan(0)
    }
  }, 300_000)

  it('速いほうが勝つ: 自玉に詰めろがかかっているが、詰ませる手がある。正解は詰ませる手だけ', () => {
    const ps = problemsOf('yose-hayasa-jigyoku')
    expect(ps.length).toBeGreaterThanOrEqual(6)
    for (const { label, p } of ps) {
      const s = stateOf(p)
      expect(appThreatened(s), label).toBe(true)
      for (const a of answersOf(p)) expect(appMatesBy(s, a as never), label).toBe(true)
      expect(
        appLegal(s, 'sente').some((m) => !appMatesBy(s, m) && appDefends(s, m)),
        `${label}: 受ける手がない`,
      ).toBe(true)
    }
  }, 300_000)

  it('3手詰め: 1手では詰まない。1手目はどれも王手で、相手のどの応手にも1手で詰む。王手はほかにもある', () => {
    for (const id of ['mate3-any', 'mate3-sute', 'mate3-nige']) {
      const ps = problemsOf(id)
      expect(ps.length, id).toBeGreaterThanOrEqual(8)
      for (const { label, p } of ps) {
        const s = stateOf(p)
        expect(appHasMate1(s), label).toBe(false)
        const legal = appLegal(s, 'sente')
        for (const a of answersOf(p)) expect(appMate3First(s, a as never), label).toBe(true)
        // 1手目の正解（3手目の詰ませ方が2通りあると、同じ1手目の手順が2つある）より、王手が多い
        const firsts = new Set(p.moveTree.map((path) => stepMove(path[0])))
        expect(legal.filter((m) => appGivesCheck(s, m)).length, label).toBeGreaterThan(firsts.size)
        for (const path of p.moveTree) expect(path, label).toHaveLength(3)
      }
    }
  }, 600_000)
})

/** 相手の玉の位置 */
function findGoteKing(s: BoardState) {
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) {
      const p = s.board[row][col]
      if (p?.type === 'ou' && p.owner === 'gote') return { row, col }
    }
  throw new Error('相手の玉がない')
}

describe('コース「終盤の勝ち方」のおさらい（復習）レッスン', () => {
  const reviews = (seed: number) => generated(seed).lessons.filter((l) => l.kind === 'review')

  it('解説ユニットの3レッスン目のあとに1つずつ。練習ユニットにはない', () => {
    const { data } = generated(42)
    for (const [u, section] of data.items[0].sections.entries()) {
      const at = section.lessons.flatMap((l, i) => (l.kind === 'review' ? [i] : []))
      expect(at, section.title).toEqual(UNITS[u][1] === 'L' ? [3] : [])
    }
    expect(reviews(42).map((l) => l.lessonTitle)).toEqual([
      'ここまでのおさらい',
      'おさらい: 1手詰めと3手詰め',
      'おさらい: 寄せの手筋',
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

  it('要点スライド＋問題8問（10ステップまで）。クイズと盤の問題はだいたい半々で、交互に並ぶ', () => {
    for (const seed of [42, ...SEEDS]) {
      for (const l of reviews(seed)) {
        expect(l.order.length, l.lessonTitle).toBe(9)
        const q = l.lecture.filter((s) => s.type === 'quiz').length
        expect(Math.abs(q - l.problems.length), l.lessonTitle).toBeLessThanOrEqual(1)
        const kinds = l.order.slice(1).map((o) => (o.kind === 'move' ? 'M' : 'Q'))
        expect(kinds.join(''), l.lessonTitle).toBe('QMQMQMQM')
      }
    }
  })

  it('出どころ: 約6割が1つ前、約3割が2〜3つ前（足りない分はいまのユニットのそれまで）', () => {
    // [1つ前, 2〜3つ前, それより前, いまのユニット]（要点スライドは数えない）
    const counts = reviews(42).map((l) => {
      const c = [0, 0, 0, 0]
      for (const src of (l.sources ?? []).filter((x) => !x.summary)) {
        c[src.back === 0 ? 3 : src.back === 1 ? 0 : src.back <= 3 ? 1 : 2]++
      }
      return c
    })
    expect(counts).toEqual(EXPECTED_REVIEW_SOURCES)
  })

  it('指す問題は元と同じ型で、局面はコースのどの問題ともちがう。クイズは元のまま', () => {
    for (const seed of [42, ...SEEDS]) {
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
            // SEEDS（basicOnly）では元のレッスンから応用・実戦を除いているので、応用・実戦の型は seed=42 で確かめる
            if (seed === 42 || !p.level)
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
    // コース全体の生成は数分かかるので、基本の問題だけのコース（seed=1）で確かめる
    const base = generateCourse(basicOnly(shubanBaseCourse), createRng(1), EXPORTED_AT)
    const withReview = generated(1).data.items[0].sections.map((s) => ({
      ...s,
      lessons: s.lessons.filter((l) => l.kind !== 'review').map((l, i) => ({ ...l, order: i + 1 })),
    }))
    expect(withReview).toEqual(base.data.items[0].sections)
  }, 120_000)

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

/** おさらいの出どころの数（[1つ前, 2〜3つ前, それより前, いまのユニット]） */
const EXPECTED_REVIEW_SOURCES = [
  [0, 0, 0, 8], // 寄せの考え方: コースの最初のユニットなので、そのユニットのそれまでのレッスンから
  // 3手詰め入門: 1つ前（1手詰め③）は練習ユニットでクイズがないので盤の問題2つだけ。2つ前（寄せの考え方）から2、
  // 足りない分（クイズ）はいまのユニットのそれまでのレッスンから
  [2, 2, 0, 4],
  // 寄せの手筋: 1つ前（練習: 3手詰め）は練習ユニットでクイズがないので盤の問題2つだけ。2〜3つ前から2、それより前から1、
  // 足りない分（クイズ）はいまのユニットのそれまでのレッスンから
  [2, 2, 1, 3],
]

describe('少し難しく・数を多く（docs/plans/lesson-volume-up.md。第2章と同じやり方）', () => {
  const normal = () => generated(42).lessons.filter((l) => l.kind !== 'review')
  const count = (ls: GeneratedLesson[], lv: 'applied' | 'real') =>
    ls.reduce((n, l) => n + l.problems.filter((p) => p.level === lv).length, 0)

  it('指す問題は全問にヒントがある（レビューの指摘: 第6章はヒントが0）', () => {
    for (const seed of [42, ...SEEDS]) {
      for (const l of generated(seed).lessons) {
        for (const [i, p] of l.problems.entries()) {
          expect(p.hint?.text, `seed=${seed} ${l.lessonTitle} 問${i + 1}`).toMatch(/にゃ/)
          expect(p.hint?.text ?? '', `seed=${seed} ${l.lessonTitle} 問${i + 1}`).not.toMatch(COORD)
        }
      }
    }
  })

  it('応用・実戦: 両方の玉があり、指示文は手を言わず、解説に棋譜（▲△）で手を書く', () => {
    for (const seed of [42, ...SEEDS]) {
      for (const l of generated(seed).lessons) {
        for (const [i, p] of l.problems.entries()) {
          if (!p.level) continue
          const label = `seed=${seed} ${l.lessonTitle} 問${i + 1}`
          const board = p.sfen.split(' ')[0]
          expect(board, label).toContain('K')
          expect(board, label).toContain('k')
          expect(instructionTellsMove(p.instruction), label).toBe(false)
          expect(p.explanation, label).toMatch(/[▲△]/)
          expect(p.difficulty, label).toBe(3)
        }
      }
    }
  })

  it('段の数: 解説レッスンに応用、練習は9問、応用練習2つ（要点＋8問）と章末テスト（10問。応用6・実戦4）', () => {
    const ls = normal()
    const lecture = ls.filter((l) => UNITS[unitIndex(l)][1] === 'L')
    const practice = ls.filter(
      (l) => UNITS[unitIndex(l)][1] === 'P' && l.sectionTitle !== '応用練習とまとめテスト',
    )
    for (const l of practice) expect(l.problems, l.lessonTitle).toHaveLength(9)
    const applied = ls.filter((l) => isAppliedPractice(l.lessonTitle))
    expect(applied).toHaveLength(2)
    for (const l of applied) {
      expect(l.lecture, l.lessonTitle).toHaveLength(1)
      expect(l.problems, l.lessonTitle).toHaveLength(8)
      expect(
        l.problems.every((p) => p.level),
        l.lessonTitle,
      ).toBe(true)
    }
    const test = ls.find((l) => l.lessonTitle === '第6章のまとめテスト')
    if (!test) throw new Error('章末テストがない')
    expect(test.lecture).toHaveLength(0)
    expect([count([test], 'applied'), count([test], 'real')]).toEqual([6, 4])
    // 解説レッスン（寄せの手筋の座学だけの何手すきも含めて）の最後に、応用か実戦が1問以上
    for (const l of lecture) {
      expect(
        l.problems.some((p) => p.level),
        l.lessonTitle,
      ).toBe(true)
    }
    const boards = generated(42).lessons.reduce((n, l) => n + l.problems.length, 0)
    expect(boards).toBeGreaterThanOrEqual(200)
  })

  it('3手詰め: 解説に、アプリが指さないほかの応手と詰め方も書く（ほかの応手があるとき）', () => {
    for (const l of generated(42).lessons) {
      for (const [i, p] of l.problems.entries()) {
        if ((p.meta as { kind?: string } | undefined)?.kind !== 'mate3') continue
        expect(p.explanation, `${l.lessonTitle} 問${i + 1}`).toMatch(/▲.+△.+▲/)
      }
    }
  })

  it('応用の詰めろ・必至の解説は、次に何で詰むか（▲の手）を書く', () => {
    for (const l of generated(42).lessons) {
      for (const [i, p] of l.problems.entries()) {
        const kind = (p.meta as { kind?: string } | undefined)?.kind
        if (!p.level || (kind !== 'tsumero' && kind !== 'hisshi')) continue
        expect(p.explanation, `${l.lessonTitle} 問${i + 1}`).toMatch(/▲[^。]*で詰/)
      }
    }
  })
})
