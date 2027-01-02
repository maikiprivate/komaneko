/**
 * コース「序盤と作戦」（駒塾 入門 第4章）の自動生成のテスト
 *
 * 第1〜3章（komaRules.test.ts・outeTsumi.test.ts・sonWoShinai.test.ts）と同じ方針で確かめる:
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - 序盤の次の一手: アプリの判定（appCheck の checkProblem）で、レッスン画面と同じ関数で問題を進め、アプリの盤面で
 *   指せる手をすべて試して、正解になる手が「規則どおりの手」（生成とは別にアプリ側のルールで決めたもの）とちょうど一致するか。
 *   局面は、初期配置からアプリのルールで手順を指し直して同じ局面になるか。正解の手で駒を損しないか。
 *   棒銀の手順は、生成とは別に書いた棒銀の棋譜（lectureFactCheck.ts の BOGIN_KIFU）と同じか
 * - 囲いを組む問題: castleCheck.ts の checkBuild（残りの手数で囲いが完成する手だけが正解・相手の手・途中の局面）
 * - 座学: 中身の検査、駒猫の口調、盤の図の「事実」（手順・棋譜・角道・飛車先・玉と飛車・囲いの形・利いている駒の数・王手）を、
 *   生成とは別にアプリ側のルール（app/lib/shogi）で確かめ直す
 * - 攻めと守りの考え方: 指す問題の正解が、利いている駒の数の比べ方（アプリの駒の動きで数え直す）と駒の損得で決めた手とちょうど一致し、
 *   正解の手で駒を損しない（appCheck の BY_META の kazu-capture・add-attacker・pawn-break・add-defender・safe-promote）
 * - コースの形: 5ユニット、1ユニット5〜6レッスン、1レッスン5〜10ステップ、練習ユニットは指す問題だけ、
 *   指す問題のないレッスンはハートを使わない
 * - おさらい（復習）レッスン: 解説ユニットの3レッスン目のあと、ハートを使わない、要点スライド＋問題8問
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isSquareInRange, lessonUsesHearts, validateLessonStepContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'
import { lessonFullExportSchema } from '../../../api/src/modules/admin/backup/backup.schema'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import type { BoardState, Position } from '../../src/lib/shogi/types'
import {
  allUiMoves,
  appApply,
  appAttackers,
  appLegal,
  appMoveGain,
  asTurn,
  checkProblem,
  pieceOf,
  toAppProblem,
  usiOf,
} from './appCheck'
import { appGetPossibleMoves, appIsCheck, appParseSfen, movesMatch } from './appLogic'
import { appGetStepInstruction, appMatchPlayerMove, appPickOpponentStep } from './appSequence'
import { checkBuild, isBuild, senteKing } from './castleCheck'
import {
  type GeneratedLesson,
  type GeneratedProblem,
  type LessonFullExport,
  generateCourse,
  isLectureStep,
  isLeveled,
  lessonSteps,
  stepMove,
} from './generator'
import {
  BOGIN_KIFU,
  LABEL,
  boginErrors,
  checkFact,
  key,
  parseMove,
  pos,
  replayApp,
} from './lectureFactCheck'
import { MAX_STEPS, MIN_STEPS, checkAnswerBalance, checkLessonSteps } from './lectureRules'
import { withMatches } from './matches'
import type { BuildMeta } from './patterns/castleBuild'
import type { OpeningMeta } from './patterns/joban'
import { bankEntries } from './patterns/jobanBank'
import { jobanSakusenBaseCourse, jobanSakusenCourse } from './patterns/jobanSakusen'
import type { FactStep } from './patterns/komaRulesDiagram'
import { createRng } from './rng'
import { withSoundness } from './soundness'
import { withStableKeys } from './stableKeys'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(jobanSakusenCourse, createRng(seed), EXPORTED_AT)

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
  ['序盤の基本と玉を囲う理由', 'L'],
  ['美濃囲いと舟囲い', 'L'],
  ['攻めと守りの考え方', 'L'],
  ['棒銀', 'L'],
  ['相手の手に応じる', 'L'],
  ['練習: 序盤の次の一手', 'P'],
  ['応用練習とまとめテスト', 'P'],
]
const unitIndex = (l: GeneratedLesson) => UNITS.findIndex(([t]) => t === l.sectionTitle)

const metaOf = (p: GeneratedProblem) => p.meta as { kind?: string } | undefined
const isOpening = (p: GeneratedProblem) => metaOf(p)?.kind === 'opening'
const isBogin = (p: GeneratedProblem) => p.patternId.startsWith('joban-bogin-')
const isKangae = (p: GeneratedProblem) => p.patternId.startsWith('kangae-')
/** 応用・実戦（やねうら王で選んだ局面。patterns/jobanApplied.ts） */
const isBank = (p: GeneratedProblem) => p.patternId.startsWith('joban4-bank-')
const lectureOf = (l: GeneratedLesson) => l.lecture as FactStep[]

const checkOne = (label: string, p: GeneratedProblem, i: number) =>
  isLeveled(p)
    ? checkBankProblem(label, p)
    : isBuild(p)
      ? checkBuild(label, p)
      : checkProblem(label, p, i)

/** 応用・実戦の問題の考え方（patternId の joban4-bank-<考え方>-<段> から） */
const conceptOf = (p: GeneratedProblem) =>
  p.patternId.split('-')[2] as Parameters<typeof bankEntries>[0]

/**
 * 応用・実戦（やねうら王で選んだ局面）を、レッスン画面と同じ進め方で確かめる（第5章の chuban.test.ts と同じ）。
 * 正解の手はやねうら王の手順（jobanBank.json）の手だけ。相手の応手はアプリで指せる手。3手で終わり、3手目の前に相手の手を見せる
 */
function checkBankProblem(label: string, p: GeneratedProblem): string[] {
  const errors: string[] = []
  const entry = bankEntries(conceptOf(p)).find((e) => e.sfen === p.sfen)
  if (!entry) return [`${label}: jobanBank.json にない局面`]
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
  // 両方の玉がある（オーナーの決まり2）
  const kings = state.board.flat().filter((x) => x?.type === 'ou')
  if (kings.length !== 2) errors.push(`${label}: 玉が2つない`)
  // 解説は手順を棋譜で書く（オーナーの決まり5）
  if (!/[▲△]/.test(p.explanation)) errors.push(`${label}: 解説に棋譜がない`)
  return errors
}
const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) => checkOne(`seed=${seed} ${l.lessonTitle} 問${i + 1}`, p, i)),
  )

/** 正解の手（1手目） */
const answersOf = (p: GeneratedProblem) => p.moveTree.map((path) => stepMove(path[0]))

/** 座学のステップの文（説明は本文、クイズは問い・選択肢・解説） */
function textsOf(step: FactStep): string[] {
  if (step.type === 'slide') {
    const c = step.content
    return [
      c.title,
      c.body,
      ...(c.points ? [c.points.headline, ...c.points.items.flatMap((x) => [x.title, x.text])] : []),
    ]
  }
  return [step.content.question, ...step.content.choices, step.content.explanation]
}

/** 成った駒 */
const PROMOTED = ['to', 'narikyo', 'narikei', 'narigin', 'uma', 'ryu']
const hasPromoted = (s: BoardState) =>
  s.board.some((row) => row.some((p) => p !== null && PROMOTED.includes(p.type)))

// =============================================================================
// テスト
// =============================================================================

describe('コース「序盤と作戦」（入門 第4章）の自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generated(42).data))
    expect(JSON.stringify(generated(42).data)).not.toBe(JSON.stringify(generated(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', { timeout: 600_000 }, () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'joban-sakusen-course.json'), 'utf-8'),
    ) as LessonFullExport
    // 出力は問題の確かめ（soundness.ts）つきで作る（generate-lesson.ts と同じ）
    // 駒猫との対局（matches.ts）も generate-lesson.ts と同じく足す
    expect(
      withMatches('joban-sakusen-course', withStableKeys(withSoundness(() => generate(42)).data)),
    ).toEqual(committed)
  })

  it('コースの形: order 4・draft、7ユニット（練習は新24と応用練習）、1ユニット4〜6レッスン、1レッスン5〜10ステップ', () => {
    const { data, lessons } = generated(42)
    expect(data.items).toHaveLength(1)
    const course = data.items[0]
    expect(course.title).toBe('序盤と作戦')
    expect(course.order).toBe(4)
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
    // 35レッスン ＋ おさらい5つ（解説ユニット5つに1つずつ）
    expect(lessons.filter((l) => l.kind !== 'review')).toHaveLength(35)
    expect(lessons).toHaveLength(40)
    for (const l of lessons) {
      const kind = UNITS[unitIndex(l)][1]
      if (kind === 'P') {
        // 応用練習は、最初に要点スライドを1枚だけ置く（新しいことは教えない）
        expect(l.lecture.length, l.lessonTitle).toBe(
          l.lessonTitle.startsWith('練習（応用）') ? 1 : 0,
        )
        expect(l.problems.length, l.lessonTitle).toBeGreaterThanOrEqual(5)
      } else expect(l.lecture.length, l.lessonTitle).toBeGreaterThan(0)
    }
  })

  it('出力の並びが、定義の並び（説明・クイズ・指す問題を混ぜた順）と同じ', () => {
    const { data } = generated(42)
    const exported = data.items[0].sections.flatMap((s) => s.lessons)
    const specs = jobanSakusenCourse.sections.flatMap((s) => s.lessons)
    for (const [i, spec] of specs.entries()) {
      const types = lessonSteps(spec).map((s) => (isLectureStep(s) ? s.type : 'move'))
      expect(
        exported[i].problems.map((p) => p.type ?? 'move'),
        spec.title,
      ).toEqual(types)
    }
  })

  it('ハート: 指す問題のないレッスン（矢倉と穴熊の紹介）と、おさらいのレッスンはハートを使わない', () => {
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
      'おさらい: 序盤と囲い',
      '矢倉と穴熊（紹介）',
      'おさらい: 囲いと考え方',
      'おさらい: 考え方と棒銀',
      'おさらい: 棒銀と相手の手',
    ])
  })

  it('座学の決まり: 新しいことの説明の直後にクイズが2〜3問（同じクイズをくり返さない）', () => {
    const errors = jobanSakusenCourse.sections.flatMap((s) =>
      s.lessons.flatMap((l) => checkLessonSteps(l.title, lessonSteps(l))),
    )
    expect(errors).toEqual([])
    const steps = lessonSteps(jobanSakusenCourse.sections[0].lessons[0])
    const firstQuiz = steps.findIndex((s) => isLectureStep(s) && s.type === 'quiz')
    expect(
      checkLessonSteps('壊した並び', [
        ...steps.slice(0, firstQuiz + 1),
        ...steps.slice(firstQuiz + 2),
      ]),
    ).not.toEqual([])
  })

  it('座学を中心にする: 解説ユニットでは、説明とクイズが指す問題より多い', () => {
    for (const u of [0, 1, 2, 3, 4]) {
      const ls = generated(42).lessons.filter((l) => unitIndex(l) === u && l.kind !== 'review')
      const lecture = ls.reduce((n, l) => n + l.lecture.length, 0)
      const moves = ls.reduce((n, l) => n + l.problems.length, 0)
      expect(lecture, UNITS[u][0]).toBeGreaterThan(moves)
    }
  })

  it('クイズの正解の位置が偏らない', () => {
    const quizzes = generated(42)
      .lessons.filter((l) => l.kind !== 'review')
      .flatMap((l) => l.lecture.flatMap((s) => (s.type === 'quiz' ? [s.content] : [])))
    expect(quizzes.length).toBeGreaterThanOrEqual(40)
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

  it('並び: 序盤の基本 → 囲い → 攻めと守りの考え方 → 棒銀 の順に教える。組む囲いは美濃と舟だけ（矢倉・穴熊は紹介だけ）', () => {
    const lessons = generated(42).lessons.filter((l) => l.kind !== 'review')
    const first = (f: (p: GeneratedProblem) => boolean) =>
      lessons.findIndex((l) => l.problems.some(f))
    expect(first(isOpening)).toBeLessThan(first(isBuild))
    expect(first(isBuild)).toBeLessThan(first(isKangae))
    expect(first(isKangae)).toBeLessThan(first(isBogin))
    // 考え方のユニットの指す問題は、考え方の型と応用・実戦だけ（棒銀などの形を使わない）
    for (const l of lessons.filter((x) => unitIndex(x) === 2)) {
      expect(
        l.problems.every((p) => isKangae(p) || isBank(p)),
        l.lessonTitle,
      ).toBe(true)
    }
    // 応用・実戦は、考え方のレッスンの多くにある（歩で突破口・守りは、やねうら王で正解が1つに決まる局面が
    // 見つからなかった・足りなかったので基本だけのことがある）
    const withBank = lessons.filter((x) => unitIndex(x) === 2 && x.problems.some(isBank))
    expect(withBank.length).toBeGreaterThanOrEqual(3)
    for (const l of lessons.filter((x) => unitIndex(x) < 3)) {
      expect(l.problems.some(isBogin), l.lessonTitle).toBe(false)
    }
    const castles = new Set(
      generated(42).lessons.flatMap((l) =>
        l.problems.filter(isBuild).map((p) => (p.meta as BuildMeta).castle),
      ),
    )
    expect([...castles].sort()).toEqual(['fune', 'mino'])
    // 棒銀の手順は、全部の手を出す
    const steps = new Set(
      lessons.flatMap((l) => l.problems.filter(isBogin).map((p) => (p.meta as OpeningMeta).step)),
    )
    expect([...steps].sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })

  it('序盤の次の一手: 局面は初期配置から合法手で指した局面で、途中で王手がなく、正解の手で駒を損しない', () => {
    let n = 0
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter(isOpening)) {
          n++
          const label = `seed=${seed} ${l.lessonTitle} ${p.sfen}`
          const meta = p.meta as OpeningMeta
          expect(meta.line.length % 2, label).toBe(0)
          const played = replayApp(meta.line)
          if (!played) throw new Error(`${label}: 手順が指せない`)
          const state = appParseSfen(p.sfen)
          expect(JSON.stringify(played.state.board), label).toBe(JSON.stringify(state.board))
          // 手順の途中に王手がない（replayApp は合法手だけで指す。王手は局面ごとに確かめる）
          for (let k = 2; k <= meta.line.length; k += 2) {
            const s = replayApp(meta.line.slice(0, k))?.state
            if (!s) throw new Error(label)
            expect(appIsCheck(s.board, 'sente') || appIsCheck(s.board, 'gote'), label).toBe(false)
          }
          const king = senteKing(state)
          expect(king && king.row >= 6, `${label}: 自分の玉が自陣にいない`).toBe(true)
          // 銀を成るより前の局面には、成った駒がない
          if ((meta.step ?? 0) < 9) expect(hasPromoted(state), label).toBe(false)
          for (const mv of answersOf(p)) {
            const m = parseMove(mv)
            expect(appMoveGain(state, m), `${label}: ${mv} で駒を損する`).toBeGreaterThanOrEqual(0)
          }
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(6 * 40)
  })

  it('序盤の次の一手: 規則の型の正解は、アプリのルールで決め直した手と同じ（角道・飛車先・玉と飛車）', () => {
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter((x) => isOpening(x) && !isBogin(x))) {
          const label = `seed=${seed} ${l.lessonTitle} ${p.sfen}`
          const meta = p.meta as OpeningMeta
          const state = appParseSfen(p.sfen)
          const correct = toAppProblem(p).correctSequences.map((seq) => seq[0])
          const answers = answersOf(p).map(parseMove)
          expect(correct.length, label).toBe(answers.length)
          for (const m of answers) {
            const piece = pieceOf(state, m)
            if (meta.rule === 'kakumichi') {
              expect(piece, label).toBe('fu')
              // 角の斜め前の歩（７七の歩）を突く手
              expect(key(m.from ?? m.to), label).toBe('7g')
            }
            if (meta.rule === 'hishasaki') {
              expect(piece, label).toBe('fu')
              expect(9 - m.to.col, `${label}: ２筋の歩でない`).toBe(2)
            }
            if (meta.rule === 'ou-away') {
              expect(piece, label).toBe('ou')
              const hi = (() => {
                for (let r = 0; r < 9; r++)
                  for (let c = 0; c < 9; c++)
                    if (state.board[r][c]?.type === 'hi' && state.board[r][c]?.owner === 'sente')
                      return 9 - c
                return 0
              })()
              // 居飛車は左（筋の大きいほう）、振り飛車は右（筋の小さいほう）へ寄せる
              const fromFile = 9 - (m.from?.col ?? 0)
              const toFile = 9 - m.to.col
              if (hi < 5) expect(toFile, label).toBeGreaterThan(fromFile)
              else expect(toFile, label).toBeLessThan(fromFile)
            }
          }
          // 間違える手がある（1手目に指せる手のほとんどは正解でない）
          expect(appLegal(state, 'sente').length, label).toBeGreaterThan(answers.length + 10)
        }
      }
    }
  })

  it('攻めと守りの考え方: 正解は合法手で、利いている駒の数の比べ方どおりで、駒を損しない（アプリのルールで数え直す）', () => {
    let n = 0
    const kinds = new Set<string>()
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter(isKangae)) {
          n++
          const label = `seed=${seed} ${l.lessonTitle} ${p.sfen}`
          const meta = p.meta as { kind: string; square?: Position }
          kinds.add(meta.kind)
          const state = appParseSfen(p.sfen)
          const legal = appLegal(state, 'sente')
          const count = (s: BoardState, at: Position) =>
            [appAttackers(s, at, 'sente'), appAttackers(s, at, 'gote')] as const
          // 間違える手がある
          expect(legal.length, label).toBeGreaterThan(answersOf(p).length + 1)
          for (const mv of answersOf(p)) {
            const m = parseMove(mv)
            expect(
              legal.some((x) => movesMatch(x, m)),
              `${label}: ${mv} が指せない`,
            ).toBe(true)
            expect(appMoveGain(state, m), `${label}: ${mv} で駒を損する`).toBeGreaterThanOrEqual(0)
            const next = appApply(state, m)
            if (meta.kind === 'kazu-capture') {
              // 攻め2枚・守り1枚の歩を取って、歩1枚の得
              expect(count(state, m.to), label).toEqual([2, 1])
              expect(appMoveGain(state, m), label).toBe(1)
            } else if (meta.kind === 'add-attacker' && meta.square) {
              expect(count(state, meta.square), label).toEqual([1, 1])
              expect(count(next, meta.square), label).toEqual([2, 1])
            } else if (meta.kind === 'pawn-break') {
              expect(pieceOf(state, m), label).toBe('fu')
              const [mine, theirs] = count(next, m.to)
              expect(mine, label).toBeGreaterThanOrEqual(theirs)
            } else if (meta.kind === 'add-defender' && meta.square) {
              expect(count(state, meta.square), label).toEqual([0, 1])
              const [mine, theirs] = count(next, meta.square)
              expect(mine, label).toBeGreaterThanOrEqual(Math.max(1, theirs))
            } else if (meta.kind === 'safe-promote') {
              expect(m.promote, label).toBe(true)
              expect(['hi', 'kaku']).toContain(pieceOf(state, m))
            } else throw new Error(`${label}: 確かめ方のない meta ${meta.kind}`)
          }
          // わな: 数で負ける取り・歩のぶつけ・成りは損をする
          if (meta.kind !== 'add-attacker' && meta.kind !== 'add-defender') {
            const traps = legal.filter((m) => {
              if (meta.kind === 'kazu-capture')
                return state.board[m.to.row][m.to.col]?.owner === 'gote'
              if (meta.kind === 'safe-promote') return m.promote === true
              return (
                pieceOf(state, m) === 'fu' &&
                state.board[m.to.row - 1]?.[m.to.col]?.owner === 'gote'
              )
            })
            const wrong = traps.filter(
              (m) => !answersOf(p).some((a) => movesMatch(parseMove(a), m)),
            )
            expect(wrong.length, `${label}: わながない`).toBeGreaterThan(0)
            for (const m of wrong) expect(appMoveGain(state, m), label).toBeLessThan(0)
          }
        }
      }
    }
    expect([...kinds].sort()).toEqual([
      'add-attacker',
      'add-defender',
      'kazu-capture',
      'pawn-break',
      'safe-promote',
    ])
    // 基本の問題（玉のない考え方の型）は、1つのシードで12問以上（ほかの枠は応用・実戦の局面）
    expect(n).toBeGreaterThanOrEqual(6 * 12)
  })

  it('棒銀: 手順と正解の手が、別に書いた棒銀の棋譜（▲２六歩 … ▲同飛成）と同じ', () => {
    let n = 0
    const seen = new Set<string>()
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter(isBogin)) {
          n++
          const meta = p.meta as OpeningMeta
          const label = `seed=${seed} ${l.lessonTitle} ${p.sfen}`
          // 成る手を先に（棋譜の手）。成らない手は別解
          const sorted = [...answersOf(p)].sort(
            (x, y) => Number(y.endsWith('+')) - Number(x.endsWith('+')),
          )
          const [answer, ...rest] = sorted
          expect(boginErrors(meta.line, answer), label).toEqual([])
          // 別解は、棋譜の手（▲２三銀成）を成らずに指す手だけ（同じくらいよい手。やねうら王で確かめた）
          expect(rest.length, label).toBeLessThanOrEqual(1)
          for (const r of rest) expect(`${r}+`, label).toBe(answer)
          const played = replayApp(meta.line)
          if (!played) throw new Error(label)
          const m = parseMove(answer)
          seen.add(String(meta.step))
          // 指示文は答えを言わない: 動かす駒の名前を書かない（オーナーの決まり1）
          const piece = pieceOf(played.state, m)
          expect(p.instruction.replaceAll('棒銀', ''), label).not.toContain(LABEL[piece ?? 'fu'])
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(6 * 25)
    expect(seen.size).toBe(10)
    // 棋譜の確かめ方は、まちがった手順・手を見落とさない
    const line = ['2g2f', '8c8d', '2f2e', '8d8e', '3i3h', '4a3b']
    expect(boginErrors(line, '3h2g')).toEqual([])
    expect(boginErrors(line, '3h4h')).not.toEqual([]) // ３八銀からの横（指せない）
    expect(boginErrors(line, '7g7f')).not.toEqual([]) // 棒銀の次の手でない
    expect(boginErrors(['2g2f', '8c8d', '3i3h', '4a3b'], '3h2g')).not.toEqual([]) // ２五歩をとばした
    expect(BOGIN_KIFU.filter((k) => k.startsWith('▲'))).toHaveLength(10)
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

  it('覚える囲いの名前は4つだけ（美濃・舟・矢倉・穴熊）。矢倉と穴熊は紹介のレッスンだけに出る', () => {
    const allowed = new Set(['美濃囲い', '舟囲い', '矢倉囲い', '穴熊囲い'])
    for (const l of generated(42).lessons) {
      // クイズのまちがいの選択肢には、ほかの囲いの名前も出してよい
      const texts = [
        ...lectureOf(l).flatMap((s) =>
          s.type === 'quiz' ? [s.content.question, s.content.explanation] : textsOf(s),
        ),
        ...l.problems.flatMap((p) => [p.instruction, p.explanation]),
      ]
      for (const t of texts) {
        for (const [name] of t.matchAll(/[一-龥]+囲い/g)) {
          expect(allowed.has(name), `${l.lessonTitle}: ${name}`).toBe(true)
        }
        if (/矢倉|穴熊/.test(t) && l.kind !== 'review')
          expect(l.lessonTitle, t).toBe('矢倉と穴熊（紹介）')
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

  it('座学の「事実」（手順・棋譜・角道・飛車先・玉と飛車・囲いの形・利いている駒の数・王手）がアプリのルールで正しい', () => {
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
    expect(n).toBeGreaterThanOrEqual(40)
    expect([...kinds].sort()).toEqual([
      'attackers',
      'capture-result',
      'castle',
      'check',
      'fork-choice',
      'kifu',
      'king-side',
      'opening-choice',
      'opening-line',
      'piece-at',
      'reach-count',
      'senkei',
      'trade',
    ])
  })

  it('事実の確かめ方は、まちがった図やクイズを見落とさない', () => {
    const steps = generated(42).lessons.flatMap(lectureOf)
    // 答えの番号をずらしたクイズ
    for (const kind of [
      'opening-choice',
      'castle',
      'attackers',
      'capture-result',
      'king-side',
      'senkei',
      'piece-at',
      'reach-count',
      'check',
    ]) {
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
    // 棒銀の「次の手」のクイズ: 手順を1手ずらすと、答えが棋譜の次の手でなくなる
    const bq = steps.find(
      (s) =>
        s.type === 'quiz' &&
        s.fact?.kind === 'opening-choice' &&
        s.fact.rule === 'bogin' &&
        s.fact.line.length >= 4,
    )
    if (!bq?.fact || bq.fact.kind !== 'opening-choice') throw new Error('棒銀のクイズがない')
    expect(checkFact(bq, { ...bq.fact, line: bq.fact.line.slice(0, -2) })).not.toEqual([])
    // 手順の図: 手順を変えると、図と合わない。次の手を変えると、矢印・棋譜と合わない
    const ls = steps.filter((s) => s.type === 'slide' && s.fact?.kind === 'opening-line')
    expect(ls.length).toBeGreaterThanOrEqual(8)
    for (const s of ls) {
      if (s.fact?.kind !== 'opening-line') continue
      expect(checkFact(s, s.fact)).toEqual([])
      expect(checkFact(s, { ...s.fact, moves: [...s.fact.moves, '9g9f', '9c9d'] })).not.toEqual([])
      if (s.fact.next) expect(checkFact(s, { ...s.fact, next: '1g1f' })).not.toEqual([])
    }
    // 囲いの説明: ほかの囲いの名前にすると合わない
    const cs = steps.find((s) => s.type === 'slide' && s.fact?.kind === 'castle')
    if (!cs?.fact || cs.fact.kind !== 'castle') throw new Error('囲いの説明がない')
    const other = cs.fact.castles[0] === 'mino' ? 'fune' : 'mino'
    expect(checkFact(cs, { kind: 'castle', castles: [other] })).not.toEqual([])
    // 利いている駒の数: 別のマスにすると合わない
    const at = steps.find((s) => s.fact?.kind === 'attackers')
    if (!at?.fact || at.fact.kind !== 'attackers') throw new Error('利きのクイズがない')
    expect(checkFact(at, { ...at.fact, square: '5e' })).not.toEqual([])
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる（囲いを組む問題は最後の手まで）', () => {
    expect(checkLessons(42, generated(42).lessons)).toEqual([])
  }, 300_000)

  it('seed 1〜12: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件', () => {
    const errors: string[] = []
    let problems = 0
    for (let seed = 1; seed <= 12; seed++) {
      const { data, lessons } = generated(seed)
      errors.push(...validateExport(data, jobanSakusenCourse).map((e) => `seed=${seed}: ${e}`))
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

  it('同じレッスンに同じ局面の問題を出さない（seed 42, 1〜5）', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        const sfens = l.problems.map((p) => p.sfen)
        expect(new Set(sfens).size, `seed=${seed} ${l.lessonTitle}`).toBe(sfens.length)
      }
    }
  })

  it('正解の手は、規則の手をまちがえて指すとはじかれる（ちがう手で正解にならない）', () => {
    const p = generated(42)
      .lessons.flatMap((l) => l.problems)
      .find((x) => x.patternId === 'joban-bogin-9')
    if (!p) throw new Error('棒銀の問題がない')
    const state = appParseSfen(p.sfen)
    const problem = toAppProblem(p)
    // 同銀成も、成らない同銀も正解（どちらも同じくらいよい）。ほかの銀の手は正解でない
    const good = parseMove(answersOf(p).find((x) => x.endsWith('+')) ?? answersOf(p)[0])
    expect(good.promote).toBe(true)
    const legal = appLegal(state, 'sente')
    const narazu = legal.find((m) => movesMatch(m, { ...good, promote: undefined }))
    expect(narazu).toBeDefined()
    expect(
      problem.correctSequences.some((seq) => movesMatch(seq[0] as never, narazu as never)),
    ).toBe(true)
    const others = legal.filter(
      (m) => m.from && good.from && m.from.row === good.from.row && m.from.col === good.from.col,
    )
    const wrong = others.filter((m) => m.to.row !== good.to.row || m.to.col !== good.to.col)
    expect(wrong.length).toBeGreaterThan(0)
    for (const w of wrong)
      expect(problem.correctSequences.some((seq) => movesMatch(seq[0] as never, w as never))).toBe(
        false,
      )
  })
})

describe('コース「序盤と作戦」のおさらい（復習）レッスン', () => {
  const reviews = (seed: number) => generated(seed).lessons.filter((l) => l.kind === 'review')

  it('解説ユニットの3レッスン目のあとに1つずつ。練習ユニットにはない', () => {
    const { data } = generated(42)
    for (const [u, section] of data.items[0].sections.entries()) {
      const at = section.lessons.flatMap((l, i) => (l.kind === 'review' ? [i] : []))
      expect(at, section.title).toEqual(UNITS[u][1] === 'L' ? [3] : [])
    }
    expect(reviews(42).map((l) => l.lessonTitle)).toEqual([
      'ここまでのおさらい',
      'おさらい: 序盤と囲い',
      'おさらい: 囲いと考え方',
      'おさらい: 考え方と棒銀',
      'おさらい: 棒銀と相手の手',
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
    for (const seed of [42, 1, 2]) {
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
    expect(counts).toEqual([
      [0, 0, 0, 8], // 新20: コースの最初のユニットなので、そのユニットのそれまでのレッスンから
      [5, 0, 0, 3], // 新21: 前は1つだけ。足りない分はいまのユニットのそれまでから
      [5, 2, 0, 1], // 新22（考え方）: 1つ前（囲い）から5、2つ前（序盤の基本）から2、いまのユニットのそれまでから1
      [5, 2, 0, 1], // 新23（棒銀）: 1つ前（考え方）から5、2〜3つ前（囲い・序盤の基本）から2、いまのユニットのそれまでから1
      [5, 2, 1, 0], // 相手の手に応じる: 1つ前（棒銀）から5、2〜3つ前から2、それより前（序盤の基本）から1
    ])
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
    const base = generateCourse(jobanSakusenBaseCourse, createRng(42), EXPORTED_AT)
    const withReview = generated(42).data.items[0].sections.map((s) => ({
      ...s,
      lessons: s.lessons.filter((l) => l.kind !== 'review').map((l, i) => ({ ...l, order: i + 1 })),
    }))
    expect(withReview).toEqual(base.data.items[0].sections)
  })

  it('取り込みの形式に kind: review が入り、ほかのレッスンには kind を書かない', () => {
    const lessons = generated(42).data.items[0].sections.flatMap((s) => s.lessons)
    expect(lessons.filter((l) => l.kind === 'review')).toHaveLength(5)
    expect(lessons.filter((l) => 'kind' in l && l.kind !== 'review')).toHaveLength(0)
    const parsed = lessonFullExportSchema.parse(generated(42).data)
    expect(
      parsed.items[0].sections.flatMap((s) => s.lessons).filter((l) => l.kind === 'review'),
    ).toHaveLength(5)
  })
})
