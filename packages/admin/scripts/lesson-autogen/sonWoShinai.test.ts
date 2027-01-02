/**
 * コース「損をしない」（駒塾 入門 第3章）の自動生成のテスト
 *
 * 第1章（komaRules.test.ts）・第2章（outeTsumi.test.ts）と同じ方針で確かめる:
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - 指す問題のアプリの判定（appCheck の checkProblem）: レッスン画面と同じ関数で問題を進め、アプリの盤面で
 *   指せる手をすべて試して、正解になる手が「指示文どおりの手」とちょうど一致するか。
 *   駒の損得の型は、アプリ側で書き直した損得の読み（appMoveGain）で正解を決め直す:
 *   取る型は「いちばん得な手だけ」、守る型は「指したあと相手に取り合いで得をされない手すべて」
 * - 1手詰め: 正解は「指して相手の玉が詰む合法手」全部で、打ち歩詰めの手は正解にない
 * - 座学: 中身の検査、駒猫の口調、盤の図の「事実」（駒の点数・取り合いの損得・ひも・浮き駒・両取り・串刺し）を、
 *   生成とは別にアプリ側のルール（app/lib/shogi）で確かめ直す
 * - コースの形: 8ユニット、1ユニット4〜6レッスン、1レッスン5〜10ステップ、練習ユニットは指す問題だけ
 *   （応用練習は最初に要点スライドが1枚）
 * - おさらい（復習）レッスン: 解説ユニットの3レッスン目のあと、ハートを使わない、要点スライド＋問題8問
 * - 応用・実戦（patterns/sonApplied.ts・sonMate.ts）: 段階の数、玉が両方ある、局面が重ならない、
 *   手順がアプリで指せる、指示文が答えを言わない、解説が相手の手を棋譜（△）で書き、まぎれの手の損を言う
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isSquareInRange, lessonUsesHearts, validateLessonStepContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'
import { lessonFullExportSchema } from '../../../api/src/modules/admin/backup/backup.schema'
import type { SequenceMove, SequenceStep } from '../../../app/mocks/lessonData'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import { appApply, appLegal, appMoveGain, checkProblem, toAppProblem } from './appCheck'
import { appGetPossibleMoves, appParseSfen, appPieceValues, movesMatch } from './appLogic'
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
  LABEL,
  checkFact,
  hangingApp,
  key,
  matesApp,
  parseMove as parse,
  pos,
} from './lectureFactCheck'
import { MAX_STEPS, MIN_STEPS, checkAnswerBalance, checkLessonSteps } from './lectureRules'
import { withMatches } from './matches'
import type { FactStep } from './patterns/komaRulesDiagram'
import { sonWoShinaiBaseCourse, sonWoShinaiCourse } from './patterns/sonWoShinai'
import { createRng } from './rng'
import { withSoundness } from './soundness'
import { withStableKeys } from './stableKeys'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(sonWoShinaiCourse, createRng(seed), EXPORTED_AT)

const cache = new Map<number, ReturnType<typeof generate>>()
const generated = (seed: number) => {
  const hit = cache.get(seed)
  if (hit) return hit
  const g = generate(seed)
  cache.set(seed, g)
  return g
}

/** seed 1〜SEEDS を確かめる */
const SEEDS = 12

const COORD = /[１２３４５６７８９][一二三四五六七八九]|[1-9][a-i]/
/** 「ねこ」と書かない（「駒猫」はよい） */
const NOT_KOMANEKO = /ねこ|ネコ|(?<!駒)猫/

/** ユニット（セクション）の名前と種類（L = 解説、P = 練習） */
const UNITS: [string, 'L' | 'P'][] = [
  ['駒の価値と損得の数え方', 'L'],
  ['取られない・守る', 'L'],
  ['練習: 1手詰め②', 'P'],
  ['取り合いを読む', 'L'],
  ['両取り・串刺し・王手飛車', 'L'],
  ['いろいろな両取りと受け', 'L'],
  ['練習: 駒得と受けの次の一手', 'P'],
  ['応用練習とまとめテスト', 'P'],
]
const REVIEW_TITLES = [
  'ここまでのおさらい',
  'おさらい: 駒の損得',
  'おさらい: 守りと1手詰め',
  'おさらい: 取り合いと合駒',
  'おさらい: 両取り・串刺し・王手飛車',
]
const unitIndex = (l: GeneratedLesson) => UNITS.findIndex(([t]) => t === l.sectionTitle)

/** 応用・実戦の「次の一手」（patterns/sonApplied.ts）。アプリの判定は checkSonApplied で確かめる */
const isSonApplied = (p: GeneratedProblem) => metaKind(p) === 'son-applied'

const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) => {
      const label = `seed=${seed} ${l.lessonTitle} 問${i + 1}`
      return isSonApplied(p) ? checkSonApplied(label, p) : checkProblem(label, p, i)
    }),
  )

/**
 * 応用・実戦の「次の一手」を、アプリ側のルールで確かめる
 * - 手順（1手目・相手の応手・3手目）がアプリで指せる。相手の応手は1つだけ
 * - 両方の玉がある。先手の玉は王手されていない
 * - 正解（1手目）は1つの手（成・不成のちがいだけ）
 * 正解が1つに決まることは、生成の駒の損得の読みと、やねうら王（content-audit/yaneuraou/son.ts）で確かめている
 */
function checkSonApplied(label: string, p: GeneratedProblem): string[] {
  const errors: string[] = []
  const state = appParseSfen(p.sfen)
  const kings = { sente: 0, gote: 0 }
  for (const row of state.board) for (const x of row) if (x?.type === 'ou') kings[x.owner]++
  if (kings.sente !== 1 || kings.gote !== 1) errors.push(`${label}: 玉が両方ない`)
  const firsts = new Set(p.moveTree.map((path) => stepMove(path[0]).replace('+', '')))
  if (firsts.size !== 1) errors.push(`${label}: 正解の1手目が2つ以上ある`)
  const replies = new Set(p.moveTree.map((path) => (path[1] ? stepMove(path[1]) : '')))
  if (replies.size !== 1) errors.push(`${label}: 相手の応手が2つ以上ある`)
  for (const path of p.moveTree) {
    if (path.length !== 1 && path.length !== 3) errors.push(`${label}: 手順が1手でも3手でもない`)
    const problem = toAppProblem({ ...p, moveTree: [path] })
    const seq = problem.correctSequences[0]
    let s = state
    for (const [i, step] of seq.entries()) {
      if (step.type === 'pass') {
        errors.push(`${label}: pass がある`)
        break
      }
      const side = i % 2 === 0 ? 'sente' : 'gote'
      const legal = appLegal(s, side)
      if (!legal.some((m) => movesMatch(step, m))) {
        errors.push(`${label}: ${i + 1}手目がアプリで指せない`)
        break
      }
      s = appApply(s, step, side)
    }
  }
  return errors
}

const lectureOf = (l: GeneratedLesson) => l.lecture as FactStep[]
const metaKind = (p: GeneratedProblem) => (p.meta as { kind?: string } | undefined)?.kind
const isMateProblem = (p: GeneratedProblem) => metaKind(p) === 'mate'
const isDefend = (p: GeneratedProblem) => metaKind(p) === 'defend'
/** 手筋（両取り・串刺し・王手飛車）の型 */
const isTesuji = (p: GeneratedProblem) =>
  /^(fork-|drop-fork-|naru-fork|skewer|oute-fork-)/.test(p.patternId)

/** 正解の手順の1手目（相手の手番の pass ではない） */
function firstMove(step: SequenceStep): SequenceMove {
  if (step.type === 'pass') throw new Error('1手目が pass')
  return step
}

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

// =============================================================================
// テスト
// =============================================================================

describe('コース「損をしない」（入門 第3章）の自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generated(42).data))
    expect(JSON.stringify(generated(42).data)).not.toBe(JSON.stringify(generated(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', { timeout: 600_000 }, () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'son-wo-shinai-course.json'), 'utf-8'),
    ) as LessonFullExport
    // 出力は問題の確かめ（soundness.ts）つきで作る（generate-lesson.ts と同じ）
    // 駒猫との対局（matches.ts）も generate-lesson.ts と同じく足す
    expect(
      withMatches('son-wo-shinai-course', withStableKeys(withSoundness(() => generate(42)).data)),
    ).toEqual(committed)
  })

  it('コースの形: order 3・draft、8ユニット、1ユニット4〜6レッスン、1レッスン5〜10ステップ', () => {
    const { data, lessons } = generated(42)
    expect(data.items).toHaveLength(1)
    const course = data.items[0]
    expect(course.title).toBe('損をしない')
    expect(course.order).toBe(3)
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
    // 39レッスン ＋ おさらい5つ（解説ユニット5つに1つずつ）
    expect(lessons.filter((l) => l.kind !== 'review')).toHaveLength(39)
    expect(lessons).toHaveLength(44)
    for (const l of lessons) {
      const kind = UNITS[unitIndex(l)][1]
      if (kind === 'P') {
        // 応用練習は最初に要点スライドが1枚（新しいことは教えない）。ほかの練習は指す問題だけ
        const intro = l.lessonTitle.startsWith('練習（応用）') ? 1 : 0
        expect(l.lecture, l.lessonTitle).toHaveLength(intro)
        expect(l.problems.length, l.lessonTitle).toBeGreaterThanOrEqual(5)
      } else expect(l.lecture.length, l.lessonTitle).toBeGreaterThan(0)
    }
    // 練習: 1手詰め②は、飛車・龍・角・馬・桂・香・成って詰ます1手詰めと、実戦の3手詰めだけ
    const mate2 = lessons.filter((l) => unitIndex(l) === 2)
    for (const l of mate2)
      expect(
        l.problems.every((p) => isMateProblem(p) || metaKind(p) === 'mate3'),
        l.lessonTitle,
      ).toBe(true)
    const ids = new Set(
      mate2.flatMap((l) => l.problems.filter((p) => !isLeveled(p)).map((p) => p.patternId)),
    )
    expect([...ids].sort()).toEqual([
      'mate-hi',
      'mate-kaku',
      'mate-kei',
      'mate-kyo-drop',
      'mate-naru',
      'mate-ryu',
      'mate-uma',
    ])
  })

  it('出力の並びが、定義の並び（説明・クイズ・指す問題を混ぜた順）と同じ', () => {
    const { data } = generated(42)
    const exported = data.items[0].sections.flatMap((s) => s.lessons)
    const specs = sonWoShinaiCourse.sections.flatMap((s) => s.lessons)
    for (const [i, spec] of specs.entries()) {
      const types = lessonSteps(spec).map((s) => (isLectureStep(s) ? s.type : 'move'))
      expect(
        exported[i].problems.map((p) => p.type ?? 'move'),
        spec.title,
      ).toEqual(types)
    }
  })

  it('ハート: 指す問題のないレッスンと、おさらいのレッスンはハートを使わない（このコースではおさらいだけ）', () => {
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
    expect(noHearts).toEqual(REVIEW_TITLES)
  })

  it('座学の決まり: 新しいことの説明の直後にクイズが2〜3問（同じクイズをくり返さない）', () => {
    const errors = sonWoShinaiCourse.sections.flatMap((s) =>
      s.lessons.flatMap((l) => checkLessonSteps(l.title, lessonSteps(l))),
    )
    expect(errors).toEqual([])
    // 決まりの確かめ方は、クイズが1問しかない並びを見落とさない
    const steps = lessonSteps(sonWoShinaiCourse.sections[0].lessons[0])
    const firstQuiz = steps.findIndex((s) => isLectureStep(s) && s.type === 'quiz')
    expect(
      checkLessonSteps('壊した並び', [
        ...steps.slice(0, firstQuiz + 1),
        ...steps.slice(firstQuiz + 2),
      ]),
    ).not.toEqual([])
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

  it('並び: 損得の数え方 → 取られない・守る → 手筋（両取り・串刺し・王手飛車）の順に教える', () => {
    const lessons = generated(42).lessons.filter((l) => l.kind !== 'review')
    const first = (f: (p: GeneratedProblem) => boolean) =>
      lessons.findIndex((l) => l.problems.some(f))
    const firstGain = first((p) => metaKind(p) === 'best-gain')
    const firstDefend = first(isDefend)
    const firstTesuji = first(isTesuji)
    expect(firstGain).toBeLessThan(firstDefend)
    expect(firstDefend).toBeLessThan(firstTesuji)
    // 手筋より前の解説ユニット（新15・新16）には、手筋の型を出さない
    for (const l of lessons.filter((x) => unitIndex(x) < 3)) {
      expect(l.problems.some(isTesuji), l.lessonTitle).toBe(false)
    }
  })

  it('駒の点数: 座学・指示文・解説に書いた「◯は△点」が、アプリの駒の価値と同じ', () => {
    const errors: string[] = []
    const re = /(飛車|角|金|銀|桂|香|歩)は(\d+)点/g
    const type = Object.fromEntries(Object.entries(LABEL).map(([t, l]) => [l, t]))
    let n = 0
    const check = (label: string, text: string) => {
      for (const [, name, v] of text.matchAll(re)) {
        n++
        const t = type[name] as keyof typeof appPieceValues
        if (appPieceValues[t] !== Number(v)) errors.push(`${label}: ${name}は${v}点`)
      }
    }
    for (const seed of [42, 1, 2]) {
      for (const l of generated(seed).lessons) {
        for (const step of lectureOf(l)) for (const t of textsOf(step)) check(l.lessonTitle, t)
        for (const p of l.problems)
          for (const t of [p.instruction, p.explanation]) check(l.lessonTitle, t)
      }
    }
    expect(errors).toEqual([])
    expect(n).toBeGreaterThanOrEqual(20)
  })

  it('取る型（交換・ねらってきた駒を取る）: 解説の「◯点の得」が、正解の手の駒の損得（アプリの読み）と同じ', () => {
    let n = 0
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter((x) => metaKind(x) === 'best-gain')) {
          n++
          const state = appParseSfen(p.sfen)
          const hit = p.explanation.match(/(\d+)点の得/)
          if (!hit) throw new Error(`${p.explanation}: 「◯点の得」がない`)
          // 交換の型は、同じマスへ成る・成らないの両方が正解（成った駒を取り返されると数え方が1〜2点変わる）。
          // 解説の点は、いちばん得な正解の手の点
          const gains = p.moveTree.map((path) => appMoveGain(state, parse(stepMove(path[0]))))
          expect(Math.max(...gains), `${l.lessonTitle} ${p.sfen}`).toBe(Number(hit[1]))
          const tos = new Set(p.moveTree.map((path) => stepMove(path[0]).replace('+', '')))
          if (gains.some((g) => g !== Number(hit[1])))
            expect(tos.size, `${l.lessonTitle} ${p.sfen}`).toBe(1)
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(6 * 10)
  })

  it('守る型: 相手の番なら取られて損をする駒がちょうど1枚あり、どの手も駒得にならず、正解は損をしない手すべて', () => {
    let n = 0
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter(isDefend)) {
          n++
          const label = `seed=${seed} ${l.lessonTitle} ${p.sfen}`
          const state = appParseSfen(p.sfen)
          const hanging: string[] = []
          for (let row = 0; row < 9; row++) {
            for (let col = 0; col < 9; col++) {
              const sq = key({ row, col })
              if (state.board[row][col]?.owner === 'sente' && hangingApp(state, sq))
                hanging.push(sq)
            }
          }
          expect(hanging, label).toHaveLength(1)
          const legal = appLegal(state, 'sente')
          const gains = legal.map((m) => appMoveGain(state, m))
          expect(Math.max(...gains), label).toBe(0)
          const correct = toAppProblem(p).correctSequences.map((seq) => firstMove(seq[0]))
          expect(correct.length, label).toBe(gains.filter((g) => g >= 0).length)
          // 間違える手は、駒を取られて損をする
          expect(Math.min(...gains), label).toBeLessThan(0)
          // 「逃がす」問題の正解は、ねらわれた駒を動かす手だけ。「ひも」の問題の正解は、ほかの駒を動かす手だけ
          const target = pos(hanging[0])
          const movesTarget = (m: SequenceMove) =>
            m.type === 'move' && m.from?.row === target.row && m.from?.col === target.col
          if (p.patternId === 'defend-escape') expect(correct.every(movesTarget), label).toBe(true)
          if (p.patternId === 'defend-himo') expect(correct.some(movesTarget), label).toBe(false)
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(6 * 15)
  })

  it('1手詰め②: 正解は「指して詰む合法手」全部（アプリのルール）で、打ち歩詰めの手は正解にない', () => {
    let n = 0
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter(isMateProblem)) {
          n++
          const label = `seed=${seed} ${l.lessonTitle} ${p.sfen}`
          const state = appParseSfen(p.sfen)
          const mating = appLegal(state, 'sente').filter((m) => matesApp(state, m))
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
            if (m.type === 'drop' && m.piece === 'fu') expect.fail(`${label}: 打ち歩詰め`)
          }
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(4 * 30)
  })

  it('指示文・解説は駒猫の口調で、「ねこ」と書かず、指示文に座標を使わない', () => {
    for (const seed of [42, 1, 2, 3]) {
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

  it('図のない説明は、見せ方（駒猫が主役・ポイントカード・図解つき）を選ぶ', () => {
    const used = new Set<string>()
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        if (step.type !== 'slide' || step.content.diagram) continue
        expect(step.content.layout, step.content.title).toBeDefined()
        used.add(step.content.layout as string)
      }
    }
    expect([...used].sort()).toEqual(['character', 'chart', 'points'])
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

  it('座学の「事実」（駒の点数・損得・ひも・浮き駒・両取り・串刺し）がアプリのルールで正しい', () => {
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
    expect(n).toBeGreaterThanOrEqual(35)
    expect([...kinds].sort()).toEqual([
      'attackers',
      'capture-result',
      'fork',
      'fork-choice',
      'gain',
      'gain-choice',
      'hanging',
      'hanging-choice',
      'himo',
      'himo-choice',
      'safe-move',
      'skewer',
      'skewer-choice',
      'trade',
      'value-chart',
      'value-choice',
    ])
  })

  it('駒の点数は目安と書く: 最初のスライドで断り、見出し・図・要点は「目安」、人や本を出典にしない', () => {
    const lessons = generated(42).lessons
    const slides = lessons.flatMap(lectureOf).filter((s) => s.type === 'slide')
    const charts = slides.filter((s) => s.content.layout === 'chart')
    // 最初に点数を出すスライド
    const first = charts[0]
    expect(first.content.title).toBe('駒の強さの目安')
    expect(first.content.body).toContain('将棋のルールに駒の点数はないにゃ')
    expect(first.content.body).toContain('本や人によって少しちがうにゃ')
    expect(first.content.body).toContain('駒塾ではこの点数で数えるにゃ')
    for (const c of charts) {
      expect(c.content.chart?.title, c.content.title).toContain('目安')
      expect(c.content.chart?.note, c.content.title).toBe('歩を1点としたときの目安')
    }
    // 見出し（レッスン名・スライド名・要点の見出し）に「駒の点数」と言い切らない
    for (const l of lessons) {
      expect(l.lessonTitle).not.toContain('駒の点数')
      for (const s of lectureOf(l)) {
        if (s.type !== 'slide') continue
        expect(s.content.title, l.lessonTitle).not.toContain('駒の点数')
        for (const x of s.content.points?.items ?? []) {
          expect(x.title, l.lessonTitle).not.toMatch(/^(駒の点数|点数をくらべる)$/)
          if (/飛車10・角8/.test(x.text))
            expect(`${x.title}${x.text}`, l.lessonTitle).toContain('目安')
        }
      }
    }
    // 人や本を出典として書かない
    const all = lessons.flatMap((l) => lectureOf(l).flatMap(textsOf)).join('\n')
    expect(all).not.toMatch(/九段|八段|七段|名人|竜王|先生の点数|本の点数|による点数/)
  })

  it('事実の確かめ方は、まちがった図やクイズを見落とさない', () => {
    const steps = generated(42).lessons.flatMap(lectureOf)
    // 答えの番号をずらしたクイズ
    for (const kind of [
      'value-choice',
      'trade',
      'capture-result',
      'gain-choice',
      'himo-choice',
      'hanging-choice',
      'fork-choice',
      'skewer-choice',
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
    // まちがった点数の図解
    const chart = steps.find((s) => s.fact?.kind === 'value-chart')
    if (!chart?.fact || chart.type !== 'slide' || !chart.content.chart)
      throw new Error('図解がない')
    const bars = chart.content.chart.bars.map((b, i) =>
      i === 0 ? { ...b, value: b.value + 10 } : b,
    )
    expect(
      checkFact(
        { ...chart, content: { ...chart.content, chart: { ...chart.content.chart, bars } } },
        chart.fact,
      ),
    ).not.toEqual([])
    // まちがった損得・ひも・両取り・串刺し
    const find = (kind: string) => {
      const s = steps.find((x) => x.fact?.kind === kind)
      if (!s?.fact) throw new Error(`${kind} がない`)
      return s
    }
    const gain = find('gain')
    if (gain.fact?.kind === 'gain') {
      expect(checkFact(gain, { ...gain.fact, gain: gain.fact.gain + 1 })).not.toEqual([])
    }
    const himo = find('himo')
    if (himo.fact?.kind === 'himo')
      expect(checkFact(himo, { ...himo.fact, by: [] })).not.toEqual([])
    const hanging = find('hanging')
    expect(checkFact(hanging, { kind: 'hanging', squares: [] })).not.toEqual([])
    const fork = find('fork')
    if (fork.fact?.kind === 'fork') {
      expect(checkFact(fork, { ...fork.fact, targets: fork.fact.targets.slice(0, 1) })).not.toEqual(
        [],
      )
    }
    const skewer = find('skewer')
    if (skewer.fact?.kind === 'skewer') {
      expect(checkFact(skewer, { ...skewer.fact, back: skewer.fact.front })).not.toEqual([])
    }
    const safe = find('safe-move')
    if (safe.fact?.kind === 'safe-move') {
      // ねらわれた駒を守らない手（別の駒を動かすだけ）は、安全な手ではない
      const d = safe.content.diagram
      if (!d) throw new Error('図がない')
      const s = appParseSfen(d.sfen)
      const bad = appLegal(s, 'sente').find((m) => appMoveGain(s, m) < 0)
      if (!bad || bad.type !== 'move' || !bad.from) throw new Error('損をする手がない')
      const mv = `${key(bad.from)}${key(bad.to)}`
      expect(checkFact(safe, { kind: 'safe-move', move: mv })).not.toEqual([])
    }
  })

  it('段階の数: 解説に応用、練習に応用10・実戦5（ユニットごと）、応用練習3つ（応用12・実戦12）、章末テスト（応用5・実戦5）', () => {
    const { lessons } = generated(42)
    const count = (ls: GeneratedLesson[], level: 'applied' | 'real') =>
      ls.reduce((n, l) => n + l.problems.filter((p) => p.level === level).length, 0)
    const normal = lessons.filter((l) => l.kind !== 'review')
    const inUnit = (t: string) => normal.filter((l) => l.sectionTitle === t)
    for (const t of ['練習: 1手詰め②', '練習: 駒得と受けの次の一手']) {
      expect([count(inUnit(t), 'applied'), count(inUnit(t), 'real')], t).toEqual([10, 5])
      for (const l of inUnit(t)) expect(l.problems, l.lessonTitle).toHaveLength(9)
    }
    const applied = normal.filter((l) => l.lessonTitle.startsWith('練習（応用）'))
    expect(applied).toHaveLength(3)
    for (const l of applied) {
      expect(l.order.length, l.lessonTitle).toBe(9)
      expect(l.order[0].kind, l.lessonTitle).toBe('lecture')
    }
    expect([count(applied, 'applied'), count(applied, 'real')]).toEqual([12, 12])
    const test = normal.filter((l) => l.lessonTitle === '第3章のまとめテスト')
    expect(test[0].problems).toHaveLength(10)
    expect(test[0].lecture).toHaveLength(0)
    expect([count(test, 'applied'), count(test, 'real')]).toEqual([5, 5])
    // 章末テストの詰みは2問まで、受けは3問
    const sons = test[0].problems.filter(isSonApplied)
    const defends = sons.filter((p) =>
      ['defend', 'aigoma', 'forkDefense'].includes((p.meta as { son: string }).son),
    )
    expect(test[0].problems.length - sons.length).toBeLessThanOrEqual(2)
    expect(defends.length).toBe(3)
    // 解説ユニットの、まとめでないレッスンのほとんどに応用がある（新しいユニットは応用・実戦だけ）
    const lecture = normal.filter((l) => UNITS[unitIndex(l)][1] === 'L')
    expect(count(lecture, 'applied') + count(lecture, 'real')).toBeGreaterThanOrEqual(30)
    for (const t of ['取り合いを読む', 'いろいろな両取りと受け'])
      for (const l of inUnit(t))
        expect(
          l.problems.every((p) => isLeveled(p)),
          l.lessonTitle,
        ).toBe(true)
    // 応用・実戦の局面は、コースの中で重ならない
    const sfens = lessons.flatMap((l) => l.problems.filter((p) => isLeveled(p)).map((p) => p.sfen))
    expect(new Set(sfens).size).toBe(sfens.length)
  })

  it('応用・実戦の次の一手: 指示文は答えを言わず、解説は相手の手を棋譜（△）で書き、まぎれの手の損と理由を言う', () => {
    let n = 0
    for (const seed of [42, 1, 2]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter(isSonApplied)) {
          n++
          const label = `seed=${seed} ${l.lessonTitle} ${p.sfen}`
          // 指示文は、どの駒をどこへ、を言わない
          expect(p.instruction, label).not.toMatch(/(歩|香|桂|銀|金|角|飛車|玉)[をで]/)
          expect(p.instruction, label).not.toMatch(COORD)
          // 解説: 正解の手、相手の手（△）、点数の差し引き、まぎれの手とその損
          expect(p.explanation, label).toMatch(/のが正解にゃ/)
          expect(p.explanation, label).toMatch(/△/)
          expect(p.explanation, label).toMatch(/\d+点/)
          expect(p.explanation, label).toMatch(/と、[^。]*△[^。]*(損|取られるだけ)/)
          // 3手の問題: 相手の応手のあとの指示文
          for (const path of p.moveTree) {
            if (path.length !== 3) continue
            const third = path[2]
            expect(typeof third === 'object' && 'instruction' in third, label).toBe(true)
          }
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(3 * 70)
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる（2手の問題は3手目も）', () => {
    expect(checkLessons(42, generated(42).lessons)).toEqual([])
  })

  // 応用・実戦を足して1シード30秒ほどかかるので、12シードにする（足す前は30シードで、1シード15秒ほど）
  it('seed 1〜12: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件', () => {
    const errors: string[] = []
    let problems = 0
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { data, lessons } = generated(seed)
      errors.push(...validateExport(data, sonWoShinaiCourse).map((e) => `seed=${seed}: ${e}`))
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
    expect(problems).toBe(SEEDS * generated(42).lessons.reduce((n, l) => n + l.problems.length, 0))
    expect(errors).toEqual([])
  }, 600_000)
})

describe('コース「損をしない」のおさらい（復習）レッスン', () => {
  const reviews = (seed: number) => generated(seed).lessons.filter((l) => l.kind === 'review')

  it('解説ユニットの3レッスン目のあとに1つずつ。練習ユニットにはない', () => {
    const { data } = generated(42)
    for (const [u, section] of data.items[0].sections.entries()) {
      const at = section.lessons.flatMap((l, i) => (l.kind === 'review' ? [i] : []))
      expect(at, section.title).toEqual(UNITS[u][1] === 'L' ? [3] : [])
    }
    expect(reviews(42).map((l) => l.lessonTitle)).toEqual(REVIEW_TITLES)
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
      const sections = new Set((l.sources ?? []).slice(1).map((s) => s.section))
      for (const name of sections) expect(first.content.body).toContain(name.replace(/（.*）$/, ''))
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
      [0, 0, 0, 8], // 新15: コースの最初のユニットなので、そのユニットのそれまでのレッスンから
      [5, 0, 0, 3], // 新16: 前は1つだけ。足りない分はいまのユニットのそれまでから
      [2, 2, 0, 4], // 取り合いを読む: 1つ前が練習ユニット（クイズがない）ので、クイズはいまのユニットのそれまでから
      [5, 2, 1, 0], // 新18（両取り・串刺し・王手飛車）
      [5, 2, 1, 0], // いろいろな両取りと受け
    ])
    for (const l of reviews(42)) {
      for (const src of l.sources ?? []) expect(src.back, l.lessonTitle).toBeGreaterThanOrEqual(0)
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
    const base = generateCourse(sonWoShinaiBaseCourse, createRng(42), EXPORTED_AT)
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
