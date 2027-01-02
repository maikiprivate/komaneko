/**
 * コース「駒とルール」（駒塾 入門 第1章）の自動生成のテスト
 *
 * 最小コース・囲いのコースと同じ方針で確かめる:
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生・まだ習っていない駒（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - 指す問題のアプリの判定（appCheck の checkProblem）: レッスン画面と同じ関数で問題を進め、アプリの盤面で
 *   指せる手をすべて試して、正解になる手が「指示文どおりの手」とちょうど一致するか（2手の問題は3手目も）
 * - 座学: 中身の検査、駒猫の口調、盤の図の「事実」（光ったマス・マスの名前・打てる筋・王手など）を、
 *   生成とは別にアプリ側のルール（app/lib/shogi）で確かめ直す
 * - コースの形: 9ユニット、1ユニット4〜6レッスン、1レッスン5〜10ステップ、練習ユニットは指す問題だけ
 * - おさらいのレッスン: 解説ユニットの3レッスン目のあと、出どころの割合（6:3:1）、
 *   指す問題は元と同じ型で局面がちがう、クイズは元のまま、ハートを使わない
 * - 座学の決まり（lectureRules.ts）: 新しいことの説明の直後にクイズ2〜3問、正解の位置が偏らない
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isSquareInRange, lessonUsesHearts, validateLessonStepContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'
import { lessonFullExportSchema } from '../../../api/src/modules/admin/backup/backup.schema'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import type { PieceType } from '../../src/lib/shogi/types'
import {
  type Intended,
  allUiMoves,
  appApply,
  appLegal,
  asTurn,
  both,
  checkProblem,
  movesPiece,
  playerStates,
  toAppProblem,
  usiOf,
} from './appCheck'
import { appParseSfen } from './appLogic'
import { appGetStepInstruction, appMatchPlayerMove, appPickOpponentStep } from './appSequence'
import {
  type GeneratedLesson,
  type GeneratedProblem,
  type LessonFullExport,
  type Pattern,
  generateCourse,
  isLectureStep,
  isLeveled,
  lessonSteps,
} from './generator'
import { appReach, checkFact, pos } from './lectureFactCheck'
import { MAX_STEPS, MIN_STEPS, checkAnswerBalance, checkLessonSteps } from './lectureRules'
import { withMatches } from './matches'
import { LEARN_ORDER, komaRulesBaseCourse, komaRulesCourse } from './patterns/komaRules'
import { type Concept, bankEntries } from './patterns/komaRulesBank'
import type { FactStep } from './patterns/komaRulesDiagram'
import { piecesIn } from './pieces'
import { createRng } from './rng'
import { withSoundness } from './soundness'
import { withStableKeys } from './stableKeys'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(komaRulesCourse, createRng(seed), EXPORTED_AT)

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
  ['将棋ってどんなゲーム？', 'L'],
  ['歩・香・桂', 'L'],
  ['金・銀', 'L'],
  ['飛車・角', 'L'],
  ['練習: 駒の動き', 'P'],
  ['取る・打つ（持ち駒）', 'L'],
  ['成る・成らない', 'L'],
  ['反則', 'L'],
  ['練習: ルール', 'P'],
  ['応用練習とまとめテスト', 'P'],
]
/** 応用・実戦の問題の数（seed 42） */
const APPLIED_COUNT = 34
const REAL_COUNT = 22
/** 応用練習のユニット（要点スライド・おさらいのクイズがある練習ユニット） */
const APPLIED_UNIT = '応用練習とまとめテスト'
/** 応用練習のユニットに手で書いたおさらい */
const CHAPTER_REVIEW = 'おさらい: 第1章'
const unitIndex = (l: GeneratedLesson) => UNITS.findIndex(([t]) => t === l.sectionTitle)

/** 第1章だけの駒の動きの練習（komaRulesDrills.ts）の「指示文どおりの手」。行が下がるのが後ろ */
const step = (m: Parameters<Intended>[0]) =>
  m.from ? { dr: m.to.row - m.from.row, dc: m.to.col - m.from.col } : { dr: -9, dc: -9 }
const CH1_INTENDED: Record<string, Intended> = {
  // 前に進まない（横と真後ろ）
  'koma-kin-no-forward': both(movesPiece('kin'), (m) => step(m).dr >= 0),
  // 金では行けない（斜め後ろ）
  'koma-gin-not-kin': both(movesPiece('gin'), (m) => step(m).dr === 1 && step(m).dc !== 0),
  // 銀では行けない（横と真後ろ）
  'koma-to-not-gin': both(
    movesPiece('to'),
    (m) => step(m).dr === 0 || (step(m).dr === 1 && step(m).dc === 0),
  ),
}

const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) => {
      const label = `seed=${seed} ${l.lessonTitle} 問${i + 1}`
      return isLeveled(p)
        ? checkBankProblem(label, p)
        : checkProblem(label, p, i, { intended: CH1_INTENDED })
    }),
  )

/** 応用・実戦の問題の考え方（patternId の koma-<考え方>-<段>-<段階> から） */
const conceptOf = (p: GeneratedProblem) => p.patternId.split('-')[1] as Concept

/**
 * 応用・実戦（やねうら王で選んだ局面）を、レッスン画面と同じ進め方で確かめる。
 * 正解の手はやねうら王の手順（komaRulesBank.json）の手だけ。相手の応手はアプリで指せる手。3手で終わり、3手目の前に相手の手を見せる
 */
function checkBankProblem(label: string, p: GeneratedProblem): string[] {
  const errors: string[] = []
  const entry = bankEntries(conceptOf(p)).find((e) => e.sfen === p.sfen)
  if (!entry) return [`${label}: komaRulesBank.json にない局面`]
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

const lectureOf = (l: GeneratedLesson) => l.lecture as FactStep[]

// =============================================================================
// テスト
// =============================================================================

describe('コース「駒とルール」（入門 第1章）の自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generated(42).data))
    expect(JSON.stringify(generated(42).data)).not.toBe(JSON.stringify(generated(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', { timeout: 600_000 }, () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'koma-rules-course.json'), 'utf-8'),
    ) as LessonFullExport
    // 出力は問題の確かめ（soundness.ts）つきで作る（generate-lesson.ts と同じ）
    // 駒猫との対局（matches.ts）も generate-lesson.ts と同じく足す
    expect(
      withMatches('koma-rules-course', withStableKeys(withSoundness(() => generate(42)).data)),
    ).toEqual(committed)
  })

  it('コースの形: order 1・draft、9ユニット（練習は新5・新9）、1ユニット4〜6レッスン、1レッスン5〜10ステップ', () => {
    const { data, lessons } = generated(42)
    expect(data.items).toHaveLength(1)
    const course = data.items[0]
    expect(course.title).toBe('駒とルール')
    expect(course.order).toBe(1)
    expect(course.status).toBe('draft')
    expect(course.sections.map((s) => s.title)).toEqual(UNITS.map(([t]) => t))
    for (const section of course.sections) {
      expect(section.lessons.length, section.title).toBeGreaterThanOrEqual(4)
      expect(section.lessons.length, section.title).toBeLessThanOrEqual(6)
      for (const lesson of section.lessons) {
        const label = `${section.title}/${lesson.title}`
        expect(lesson.problems.length, label).toBeGreaterThanOrEqual(MIN_STEPS)
        expect(lesson.problems.length, label).toBeLessThanOrEqual(MAX_STEPS)
        // order は 1 から連番
        expect(
          lesson.problems.map((p) => p.order),
          label,
        ).toEqual(lesson.problems.map((_, i) => i + 1))
      }
    }
    // 46レッスン ＋ おさらい8つ（解説ユニット7つに1つずつと、応用練習のユニットに1つ）
    expect(lessons).toHaveLength(54)
    // 練習ユニットは指す問題だけ（応用練習は最初の要点スライドだけ、おさらいはクイズも）。
    // 解説ユニットは、どのレッスンにも説明かクイズがある
    for (const l of lessons) {
      const kind = UNITS[unitIndex(l)][1]
      if (kind === 'P' && l.sectionTitle === APPLIED_UNIT && l.kind !== 'review')
        expect(
          l.lecture.filter((s) => s.type === 'quiz'),
          l.lessonTitle,
        ).toHaveLength(0)
      else if (kind === 'P' && l.kind !== 'review') expect(l.lecture, l.lessonTitle).toHaveLength(0)
      else if (l.kind !== 'review') expect(l.lecture.length, l.lessonTitle).toBeGreaterThan(0)
    }
  })

  it('出力の並びが、定義の並び（説明・クイズ・指す問題を混ぜた順）と同じ', () => {
    const { data } = generated(42)
    const exported = data.items[0].sections.flatMap((s) => s.lessons)
    const specs = komaRulesCourse.sections.flatMap((s) => s.lessons)
    for (const [i, spec] of specs.entries()) {
      const types = lessonSteps(spec).map((s) => (isLectureStep(s) ? s.type : 'move'))
      expect(
        exported[i].problems.map((p) => p.type ?? 'move'),
        spec.title,
      ).toEqual(types)
    }
  })

  it('座学の決まり: 新しいことの説明の直後にクイズが2〜3問（同じクイズをくり返さない）', () => {
    const errors = komaRulesCourse.sections.flatMap((s) =>
      s.lessons.flatMap((l) => checkLessonSteps(l.title, lessonSteps(l))),
    )
    expect(errors).toEqual([])
    // 決まりの確かめ方は、クイズが1問しかない並びを見落とさない
    const steps = lessonSteps(komaRulesCourse.sections[0].lessons[1])
    const firstQuiz = steps.findIndex((s) => isLectureStep(s) && s.type === 'quiz')
    expect(
      checkLessonSteps('壊した並び', [
        ...steps.slice(0, firstQuiz + 1),
        ...steps.slice(firstQuiz + 2),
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

  it('ハート: 指す問題のないレッスン（ユニット1・4・8）と、おさらいのレッスンはハートを使わない', () => {
    const { data } = generated(42)
    const noHearts: string[] = []
    for (const s of data.items[0].sections) {
      for (const l of s.lessons) {
        const uses = lessonUsesHearts(l.problems, l.kind)
        expect(uses, l.title).toBe(
          l.kind !== 'review' && l.problems.some((p) => (p.type ?? 'move') === 'move'),
        )
        if (!uses) noHearts.push(l.title)
      }
    }
    expect(noHearts).toEqual([
      '将棋ってどんなゲーム？',
      '盤とマスの名前',
      '駒の並べ方',
      'ここまでのおさらい',
      '先手と後手',
      'おさらい: 将棋の基本と玉',
      'おさらい: 歩・香・桂',
      'おさらい: 金・銀',
      '駒の動きのまとめ',
      'おさらい: 駒の動き',
      'おさらい: 取る・打つ',
      '反則ってなに？',
      'おさらい: 成る・成らない',
      '反則のまとめ',
      'おさらい: 第1章',
    ])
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

  it('まだ習っていない駒を使わない（駒は 玉→歩→香→桂→金→銀→飛車→角 の順。成った駒は「成る・成らない」から）', () => {
    // 生成とは別に、ユニットとレッスンの並びから「その時点で習った駒」を決める
    const learnedAt: Record<string, PieceType> = {
      玉の動き: 'ou',
      歩の動き: 'fu',
      香の動き: 'kyo',
      桂の動き: 'kei',
      'おさらい: 将棋の基本と玉': 'kei',
      前に進む駒のまとめ: 'kei',
      金の動き: 'kin',
      銀の動き: 'gin',
      金と銀のちがい: 'gin',
      'おさらい: 歩・香・桂': 'gin',
      金・銀で両取り: 'gin',
      飛車の動き: 'hi',
      角の動き: 'kaku',
      大駒の使い方: 'kaku',
      'おさらい: 金・銀': 'kaku',
    }
    const promoted: PieceType[] = ['to', 'narikyo', 'narikei', 'narigin', 'uma', 'ryu']
    expect(LEARN_ORDER).toEqual(['ou', 'fu', 'kyo', 'kei', 'kin', 'gin', 'hi', 'kaku'])
    const errors: string[] = []
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generated(seed).lessons) {
        const u = unitIndex(l)
        const last = learnedAt[l.lessonTitle]
        const allowed = new Set<PieceType>(
          last ? LEARN_ORDER.slice(0, LEARN_ORDER.indexOf(last) + 1) : LEARN_ORDER,
        )
        if (u >= 6) for (const t of promoted) allowed.add(t)
        for (const p of l.problems) {
          for (const s of playerStates(p)) {
            const extra = [...piecesIn(s)].filter((t) => !allowed.has(t))
            if (extra.length > 0) {
              errors.push(`seed=${seed} ${l.lessonTitle} ${p.sfen}: ${extra.join(',')}`)
            }
          }
        }
      }
    }
    expect(errors).toEqual([])
  })

  it('「成る」を習う前（ユニット1〜6）は、どの局面でも成りの選択が出ない', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        if (unitIndex(l) >= 6) continue
        for (const p of l.problems) {
          for (const s of playerStates(p)) {
            const promotions = allUiMoves(s).filter((m) => m.promote)
            expect(promotions, `${l.lessonTitle} ${p.sfen}`).toHaveLength(0)
          }
        }
      }
    }
  })

  it('打ち歩詰めは第2章で教えるので、このコースには出さない', () => {
    const ids = generated(42).lessons.flatMap((l) => l.problems.map((p) => p.patternId))
    expect(ids.filter((id) => id.startsWith('uchifuzume'))).toEqual([])
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        expect(JSON.stringify(step.content), l.lessonTitle).not.toMatch(/打ち歩詰め/)
      }
    }
  })

  it('指示文・解説は駒猫の口調で、「ねこ」と書かず、指示文に座標を使わない（手ごとの指示文も）', () => {
    for (const seed of [42, 1, 2, 3]) {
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
              if (typeof step === 'string' || !step.instruction) continue
              expect(step.instruction).toMatch(/にゃ/)
              // 応用・実戦の3手目の前は、相手の指した手を棋譜で見せる（答えは言わない）
              if (isLeveled(p) && /^相手は△[^。]+と指したにゃ。続けて/.test(step.instruction))
                continue
              expect(step.instruction).not.toMatch(COORD)
            }
          }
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

  it('座学の盤の図: sfen はアプリで読めて、強調・矢印は範囲の中で、矢印は駒のいるマスから引く', () => {
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        const d = step.content.diagram
        if (!d) continue
        const label = `${l.lessonTitle} ${step.type === 'slide' ? step.content.title : step.content.question}`
        const state = appParseSfen(d.sfen)
        expect(state.turn, label).toBe('sente')
        for (const h of d.highlights ?? []) {
          expect(isSquareInRange(h.square, d.range), label).toBe(true)
        }
        const squares = (d.highlights ?? []).map((h) => h.square)
        expect(new Set(squares).size, `${label}: 同じマスを2回光らせている`).toBe(squares.length)
        for (const a of d.arrows ?? []) {
          const from = pos(a.from)
          expect(state.board[from.row][from.col], `${label}: 矢印の元に駒がない`).not.toBeNull()
          // 矢印は動ける先へ引く
          expect(appReach(state, a.from), `${label}: 矢印の先へ動けない`).toContain(a.to)
        }
      }
    }
  })

  it('座学の「事実」（光ったマス・マスの名前・打てる筋と段・王手・駒の置き場所）がアプリのルールで正しい', () => {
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
    expect(n).toBeGreaterThanOrEqual(60)
    expect([...kinds].sort()).toEqual([
      'can-drop',
      'check',
      'drop-files',
      'drop-ranks',
      'file',
      'piece-at',
      'rank',
      'reach',
      'reach-count',
      'square-name',
      'which-piece',
    ])
  })

  it('事実の確かめ方は、まちがった図やクイズを見落とさない', () => {
    // 光ったマスを1つ減らした図
    const reach = generated(42)
      .lessons.flatMap(lectureOf)
      .find((s) => s.fact?.kind === 'reach' && s.content.diagram)
    if (!reach?.fact || !reach.content.diagram) throw new Error('reach の図がない')
    const broken: FactStep = {
      ...reach,
      content: {
        ...reach.content,
        diagram: {
          ...reach.content.diagram,
          highlights: (reach.content.diagram.highlights ?? []).slice(0, -1),
        },
      },
    } as FactStep
    expect(checkFact(broken, reach.fact)).not.toEqual([])

    // 答えの番号をずらしたクイズ
    for (const kind of ['which-piece', 'drop-files', 'drop-ranks', 'piece-at', 'square-name']) {
      const q = generated(42)
        .lessons.flatMap(lectureOf)
        .find((s) => s.type === 'quiz' && s.fact?.kind === kind)
      if (!q?.fact || q.type !== 'quiz') throw new Error(`${kind} のクイズがない`)
      const wrong = {
        ...q,
        content: {
          ...q.content,
          answerIndex: (q.content.answerIndex + 1) % q.content.choices.length,
        },
      } as FactStep
      expect(checkFact(wrong, q.fact), kind).not.toEqual([])
    }
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる（2手の問題は3手目も）', () => {
    expect(checkLessons(42, generated(42).lessons)).toEqual([])
  })

  it('seed 1〜30: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件', () => {
    const errors: string[] = []
    let problems = 0
    for (let seed = 1; seed <= 30; seed++) {
      const { data, lessons } = generated(seed)
      errors.push(...validateExport(data, komaRulesCourse).map((e) => `seed=${seed}: ${e}`))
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

describe('コース「駒とルール」のおさらい（復習）レッスン', () => {
  /** 自動で作るおさらい（withReviewLessons）。応用練習のユニットの「おさらい: 第1章」は手で書いたもの */
  const reviews = (seed: number) =>
    generated(seed).lessons.filter((l) => l.kind === 'review' && l.lessonTitle !== CHAPTER_REVIEW)

  it('解説ユニットの3レッスン目のあとに1つずつ。練習ユニットにはない', () => {
    const { data } = generated(42)
    for (const [u, section] of data.items[0].sections.entries()) {
      const at = section.lessons.flatMap((l, i) => (l.kind === 'review' ? [i] : []))
      // 応用練習のユニットは、まとめテストの前に手で書いたおさらい（4つ目）
      expect(at, section.title).toEqual(
        UNITS[u][1] === 'L' || section.title === APPLIED_UNIT ? [3] : [],
      )
    }
    const all = generated(42).lessons.filter((l) => l.kind === 'review')
    expect(all.map((l) => l.lessonTitle)).toEqual([
      'ここまでのおさらい',
      'おさらい: 将棋の基本と玉',
      'おさらい: 歩・香・桂',
      'おさらい: 金・銀',
      'おさらい: 駒の動き',
      'おさらい: 取る・打つ',
      'おさらい: 成る・成らない',
      'おさらい: 第1章',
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
      expect(normalSlides.has(JSON.stringify(first.content)), l.lessonTitle).toBe(false)
      // 説明は要点スライドの1枚だけ（あとはクイズと盤の問題）
      expect(
        l.lecture.filter((s) => s.type === 'slide'),
        l.lessonTitle,
      ).toHaveLength(1)
      expect(l.sources?.[0].summary, l.lessonTitle).toBe(true)
      // 要点は、出題したユニットのもの（いちばん多く出したユニットの大事な一文）
      const sections = new Set((l.sources ?? []).slice(1).map((s) => s.section))
      expect(sections.size, l.lessonTitle).toBeGreaterThan(0)
      for (const name of sections) expect(first.content.body).toContain(name.replace(/（.*）$/, ''))
    }
  })

  it('1レッスンは10ステップまで（要点スライド1枚＋問題8問）', () => {
    for (const seed of [42, 1, 2]) {
      for (const l of reviews(seed)) {
        expect(l.order.length, l.lessonTitle).toBeLessThanOrEqual(10)
        expect(l.order.length - 1, l.lessonTitle).toBeGreaterThanOrEqual(5)
        expect(l.order.length - 1, l.lessonTitle).toBeLessThanOrEqual(8)
      }
    }
  })

  it('クイズと盤の問題はだいたい半々で、交互に並ぶ（ユニット1つ目は、それまでに盤の問題がないのでクイズだけ）', () => {
    const counts = reviews(42).map((l) => [
      l.lecture.filter((s) => s.type === 'quiz').length,
      l.problems.length,
    ])
    expect(counts).toEqual([
      [8, 0],
      [4, 4],
      [4, 4],
      [4, 4],
      [4, 4],
      [4, 4],
      [4, 4],
    ])
    for (const l of reviews(42).slice(1)) {
      // 後半（取る・打つ / 成る・成らない / 反則）のおさらいにも、座学のクイズが入る
      const kinds = l.order.slice(1).map((o) => (o.kind === 'move' ? 'M' : 'Q'))
      expect(kinds.join(''), l.lessonTitle).toBe('QMQMQMQM')
    }
  })

  it('出どころ: 約6割が1つ前、約3割が2〜3つ前、約1割がそれより前（足りない分はいまのユニットのそれまで）', () => {
    // [1つ前, 2〜3つ前, それより前, いまのユニット]（要点スライドは数えない）
    const counts = reviews(42).map((l) => {
      const c = [0, 0, 0, 0]
      for (const src of (l.sources ?? []).filter((x) => !x.summary)) {
        c[src.back === 0 ? 3 : src.back === 1 ? 0 : src.back <= 3 ? 1 : 2]++
      }
      return c
    })
    expect(counts).toEqual([
      [0, 0, 0, 8], // ユニット1: 前がないので、そのユニットのそれまでのレッスンから
      [4, 0, 0, 4], // ユニット2: 前は1つだけ
      [5, 2, 0, 1],
      [5, 2, 0, 1],
      [2, 2, 1, 3], // ユニット6: 1つ前が練習ユニット（クイズがない）ので、クイズはいまのユニットから
      [5, 2, 1, 0],
      [5, 2, 1, 0],
    ])
    for (const l of reviews(42)) {
      // 出どころは、いまのユニットか前のユニットだけ（あとのユニットからは出さない）
      for (const src of l.sources ?? []) expect(src.back, l.lessonTitle).toBeGreaterThanOrEqual(0)
    }
  })

  it('指す問題は元と同じ型で、局面はコースのどの問題ともちがう。クイズは元のまま（seed 42, 1〜5）', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      const all = generated(seed).lessons
      const normal = all.filter((l) => l.kind !== 'review')
      const originalSfens = new Set(normal.flatMap((l) => l.problems.map((p) => p.sfen)))
      for (const l of all.filter((x) => x.kind === 'review' && x.lessonTitle !== CHAPTER_REVIEW)) {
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
        // 同じおさらいの中で同じ局面は出さない
        const sfens = l.problems.map((p) => p.sfen)
        expect(new Set(sfens).size, l.lessonTitle).toBe(sfens.length)
      }
    }
  })

  it('「おさらい: 第1章」は、要点スライド1枚のあとに、クイズと応用の盤の問題を交互に4問ずつ', () => {
    const l = generated(42).lessons.find((x) => x.lessonTitle === CHAPTER_REVIEW)
    if (!l) throw new Error(`${CHAPTER_REVIEW} がない`)
    expect(l.kind).toBe('review')
    const first = l.lecture[0]
    if (first.type !== 'slide') throw new Error('最初が説明でない')
    expect(first.content.title).toBe('ここまでのおさらい')
    expect(first.content.layout).toBe('points')
    expect(l.order.slice(1).map((o) => (o.kind === 'move' ? 'M' : 'Q'))).toEqual([...'QMQMQMQM'])
    for (const p of l.problems) expect(p.level, p.sfen).toBe('applied')
  })

  it('おさらいを足しても、ほかのレッスンの問題は変わらない（同じシード）', () => {
    const base = generateCourse(komaRulesBaseCourse, createRng(42), EXPORTED_AT)
    const normal = (sections: LessonFullExport['items'][number]['sections']) =>
      sections.map((s) => ({
        ...s,
        lessons: s.lessons
          .filter((l) => l.kind !== 'review')
          .map((l, i) => ({ ...l, order: i + 1 })),
      }))
    expect(normal(generated(42).data.items[0].sections)).toEqual(
      normal(base.data.items[0].sections),
    )
  })

  it('取り込みの形式に kind: review が入り、ほかのレッスンには kind を書かない', () => {
    const lessons = generated(42).data.items[0].sections.flatMap((s) => s.lessons)
    expect(lessons.filter((l) => l.kind === 'review')).toHaveLength(8)
    expect(lessons.filter((l) => 'kind' in l && l.kind !== 'review')).toHaveLength(0)
    const parsed = lessonFullExportSchema.parse(generated(42).data)
    expect(
      parsed.items[0].sections.flatMap((s) => s.lessons).filter((l) => l.kind === 'review'),
    ).toHaveLength(8)
  })
})

describe('コース「駒とルール」の応用・実戦（やねうら王で選んだ局面）', () => {
  const leveled = (ls: GeneratedLesson[]) =>
    ls.flatMap((l) => l.problems.filter((p) => isLeveled(p)).map((p) => ({ l, p })))

  it('応用・実戦の問題は、コースの中で同じ局面を出さない（seed 42, 1〜3）', () => {
    for (const seed of [42, 1, 2, 3]) {
      const sfens = leveled(generated(seed).lessons).map(({ p }) => p.sfen)
      expect(new Set(sfens).size, `seed=${seed}`).toBe(sfens.length)
    }
  })

  it('ヒントがあり、解説に相手の手（△）と理由が書いてある。指示文は答えの駒を言わない', () => {
    for (const { l, p } of leveled(generated(42).lessons)) {
      const label = `${l.lessonTitle} ${p.sfen}`
      expect(p.hint?.text, label).toMatch(/にゃ/)
      expect(p.explanation, label).toMatch(/△/)
      expect(p.explanation, label).toMatch(/[▲△][１-９同]/)
      expect(p.instruction, label).not.toMatch(/(歩|香|桂|銀|金|角|飛車|龍|馬|と金)(を|で)/)
    }
  })

  it('段の数: 応用・実戦を足した数', () => {
    const count = (level: 'applied' | 'real') =>
      generated(42).lessons.reduce(
        (n, l) => n + l.problems.filter((p) => p.level === level).length,
        0,
      )
    expect([count('applied'), count('real')]).toEqual([APPLIED_COUNT, REAL_COUNT])
  })

  it('応用・実戦を足しても、前からある問題（基本）は変わらない', () => {
    const basicOnly = {
      ...komaRulesCourse,
      sections: komaRulesCourse.sections.map((s) => ({
        ...s,
        lessons: s.lessons.map((l) => ({
          ...l,
          steps: lessonSteps(l).filter((x) => isLectureStep(x) || !isLeveled(x as Pattern)),
        })),
      })),
    }
    const plain = generateCourse(basicOnly, createRng(42), EXPORTED_AT)
    const key = (ls: GeneratedLesson[]) =>
      ls
        .filter((l) => l.kind !== 'review')
        .map((l) => [
          l.lessonTitle,
          l.problems.filter((p) => !isLeveled(p)).map((p) => [p.sfen, p.moveTree]),
        ])
    expect(key(generated(42).lessons)).toEqual(key(plain.lessons))
  })
})
