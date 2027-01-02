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
 * - コースの形: 6ユニット、1ユニット4〜6レッスン、1レッスン5〜10ステップ、練習ユニットは指す問題だけ（応用練習は最初に要点スライド1枚）
 * - 応用・実戦（docs/plans/lesson-volume-up.md）: 足しても基本の問題は変わらない、難しさの確かめ、
 *   1手詰めはソルバーで詰む手がちょうど1つで自然な王手は詰まない、かわし方は2番目より香1枚分（3）以上よい
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isSquareInRange, lessonUsesHearts, validateLessonStepContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'
import type { SequenceMove, SequenceStep } from '../../../app/mocks/lessonData'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import { parseSfen } from '../../src/lib/shogi/sfen'
import { encodeUsi, moveKey } from '../content-audit/engine'
import { cachedEvasion, evasionReadIssue } from '../content-audit/yaneuraou/evasion'
import { placeKings } from '../content-audit/yaneuraou/kings'
import {
  type Ctx,
  appHasMate1,
  appLegal,
  appMate3First,
  checkProblem,
  movesPiece,
  toAppProblem,
  usiOf,
} from './appCheck'
import { appGetPossibleMoves, appIsDropPawnMate, appParseSfen, movesMatch } from './appLogic'
import type { Placement } from './board'
import { difficultyIssues, measure, moveIdea } from './difficulty'
import { buildContext } from './generator'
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
import { withMatches } from './matches'
import type { FactStep } from './patterns/komaRulesDiagram'
import { outeTsumiBaseCourse, outeTsumiCourse } from './patterns/outeTsumi'
import {
  type AppliedMateMeta,
  type EvasionMeta,
  KIFU_DOU_OPENINGS,
  type RealMate3Meta,
  solverMates1,
} from './patterns/outeTsumiApplied'
import { play } from './patterns/outeTsumiPatterns'
import { createRng } from './rng'
import { withSoundness } from './soundness'
import { withStableKeys } from './stableKeys'
import { MAX_LESSON_STEPS, validateExport } from './validate'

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
  ['いろいろな王手とかわし方', 'L'],
  ['詰みとは・1手詰め', 'L'],
  ['練習: 1手詰め①', 'P'],
  ['練習: 1手詰め②と3手詰め', 'L'],
  ['勝負の決まり方', 'L'],
  ['はじめての一局', 'L'],
  ['応用練習とまとめテスト', 'P'],
]
/** 足した練習のユニット（応用の問題と、要点スライド・クイズだけ。基本の問題はない） */
const MORE_UNITS = ['練習: 1手詰め②と3手詰め']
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

/** 棋譜の「同」の手か（「▲同銀」を生成とは別に読む。相手が直前に動いた８八で取る） */
const kifuDouIntended = (m: SequenceMove, c: Ctx) => {
  const hit = c.instruction.match(/▲同(歩|香|桂|銀|金|角|飛)/)
  if (!hit || m.type !== 'move' || !m.from || m.promote) return false
  const piece = c.state.board[m.from.row][m.from.col]
  return m.to.row === 7 && m.to.col === 1 && piece !== null && KIFU[piece.type] === hit[1]
}

const OPTIONS = {
  intended: {
    'oute-escape-one': movesPiece('ou'),
    'kifu-move': kifuIntended,
    'ap-kifu-dou': kifuDouIntended,
  },
}

const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) =>
      checkProblem(`seed=${seed} ${l.lessonTitle} 問${i + 1}`, p, i, OPTIONS),
    ),
  )

const lectureOf = (l: GeneratedLesson) => l.lecture as FactStep[]
const isMateProblem = (p: GeneratedProblem) => (p.meta as { kind?: string })?.kind === 'mate'

/** SFEN から、型の判定と同じ局面情報を作る */
function ctxOf(sfen: string) {
  const state = parseSfen(sfen)
  const placements: Placement[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = state.board[row][col]
      if (p) placements.push({ type: p.type, owner: p.owner, pos: { row, col } })
    }
  }
  return buildContext(
    placements,
    { row: 0, col: 0 },
    state.capturedPieces.sente,
    state.capturedPieces.gote,
  )
}

/** 応用・実戦の型と、新しく足したレッスン（応用練習・章末テスト）・おさらいを除いた定義（足す前のコース） */
function basicOnly(spec: CourseSpec): CourseSpec {
  return {
    ...spec,
    sections: spec.sections
      .filter((s) => s.title !== '応用練習とまとめテスト')
      .map((s) => ({
        ...s,
        lessons: s.lessons
          .filter((l) => l.kind !== 'review')
          .map((l) => ({
            ...l,
            steps: lessonSteps(l).filter((x) => isLectureStep(x) || !isLeveled(x as Pattern)),
          })),
      })),
  }
}

/** 型の id から定義を引く（難しさの確かめの候補の下限 minCandidates を見る） */
const PATTERNS = new Map(
  outeTsumiCourse.sections
    .flatMap((s) => s.lessons.flatMap((l) => lessonSteps(l)))
    .filter((x) => !isLectureStep(x))
    .map((x) => [(x as Pattern).id, x as Pattern]),
)
/** 駒の少ない形で作る型（中くらいのかわし方・両王手・移動合は9枚以上、3手詰めの入り口は4枚以上） */
const MIN_BOARD: Record<string, number> = {
  'real-mate3-castle': 18,
  'mid-evade-escape': 9,
  'mid-evade-capture': 9,
  'double-check-evade': 9,
  'move-aigoma-evade': 9,
  'mate3-intro': 4,
}

const NEW_UNIT = '応用練習とまとめテスト'
const REVIEWS = [
  'おさらい: かわし方',
  'おさらい: いろいろな王手',
  'おさらい: 詰みと1手詰め',
  'おさらい: 勝負の決まり方と棋譜',
]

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
    const g = withSoundness(() => generate(42))
    // 駒猫との対局（matches.ts）も generate-lesson.ts と同じく足す
    expect(withMatches('oute-tsumi-course', withStableKeys(g.data))).toEqual(committed)
    // 王手のかわし方（応用・実戦）は、やねうら王で読んでも正解がはっきり1つ（読んだ結果が evasion.json にある）
    let n = 0
    for (const l of g.lessons) {
      for (const p of l.problems.filter((x) => (x.meta as EvasionMeta)?.kind === 'evasion')) {
        n++
        const answers = [...new Set(p.moveTree.map((path) => stepMove(path[0])))]
        const read = cachedEvasion(placeKings(p.sfen, p.moveTree).sfen, answers)
        const label = `${l.lessonTitle} ${p.patternId} ${p.sfen}`
        expect(read, label).not.toBeNull()
        if (read) expect(evasionReadIssue(read), label).toBeNull()
      }
    }
    expect(n).toBeGreaterThanOrEqual(15)
  })

  it('コースの形: order 2・draft、6ユニット（練習は新12と応用練習）、1ユニット4〜6レッスン、1レッスン5〜10ステップ', () => {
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
    // ふつう26 ＋ 足した練習7 ＋ おさらい4 ＋ 応用練習3 ＋ 章末テスト1
    expect(lessons).toHaveLength(41)
    expect(lessons.filter((l) => l.kind === 'review').map((l) => l.lessonTitle)).toEqual(REVIEWS)
    for (const l of lessons) {
      const kind = UNITS[unitIndex(l)][1]
      if (kind === 'P') {
        // 練習は指す問題だけ（応用練習は、最初に要点スライドが1枚）
        if (l.sectionTitle === NEW_UNIT) {
          expect(l.lecture.length, l.lessonTitle).toBeLessThanOrEqual(1)
          expect(
            l.problems.every((p) => isLeveled(p)),
            l.lessonTitle,
          ).toBe(true)
        } else {
          expect(l.lecture, l.lessonTitle).toHaveLength(0)
          // 練習は 金・銀・頭金 の1手詰め（6問）に、応用2（1手詰め）・実戦1（3手詰め）
          expect(
            l.problems.every((p) => isMateProblem(p) || p.patternId === 'real-mate3-castle'),
            l.lessonTitle,
          ).toBe(true)
          expect(l.problems, l.lessonTitle).toHaveLength(9)
        }
        expect(l.problems.length, l.lessonTitle).toBeGreaterThanOrEqual(5)
      } else expect(l.lecture.length, l.lessonTitle).toBeGreaterThan(0)
    }
  })

  it('1レッスンが10ステップを超えたら、検証で落ちる', () => {
    const { data } = generated(42)
    expect(validateExport(data, outeTsumiCourse)).toEqual([])
    const lesson = data.items[0].sections[0].lessons[0]
    const extra = { ...lesson.problems[0], order: MAX_LESSON_STEPS + 1 }
    const broken = structuredClone(data)
    broken.items[0].sections[0].lessons[0].problems = [
      ...lesson.problems.slice(0, MAX_LESSON_STEPS),
      extra,
    ]
    expect(validateExport(broken, outeTsumiCourse).join('\n')).toMatch(/10ステップまで/)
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

  it('ハート: 指す問題のないレッスンと、おさらいはハートを使わない。章末テスト・応用練習は使う', () => {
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
      'おさらい: かわし方',
      'おさらい: いろいろな王手',
      'おさらい: 詰みと1手詰め',
      '千日手',
      '入玉と持将棋',
      '投了と「負けました」',
      '対局の流れ',
      '棋譜の読み方',
      'おさらい: 勝負の決まり方と棋譜',
      '対局の心得',
      '駒猫と対局してみよう',
    ])
    const test = data.items[0].sections.at(-1)?.lessons.at(-1)
    expect(test?.title).toBe('第2章のまとめテスト')
    expect(lessonUsesHearts(test?.problems ?? [], test?.kind)).toBe(true)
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
    // おさらい・応用練習・章末テストは前のユニットから出すので除く
    const lessons = generated(42).lessons.filter(
      (l) => l.kind !== 'review' && l.sectionTitle !== NEW_UNIT,
    )
    const firstMate = lessons.findIndex((l) => l.problems.some(isMateProblem))
    const lastEvasion = lessons
      .map((l) => l.problems.some((p) => p.patternId.startsWith('oute-')))
      .lastIndexOf(true)
    expect(lastEvasion).toBeLessThan(firstMate)
    const uchifu = lessons.findIndex((l) =>
      l.lecture.some((s) => JSON.stringify(s.content).includes('打ち歩詰め')),
    )
    expect(uchifu).toBeGreaterThan(firstMate)
    // 「はじめての一局」の最後のレッスンで CPU 対局（駒猫と対局）へ誘う
    const last = lessons[lessons.length - 1]
    expect(last.lessonTitle).toBe('駒猫と対局してみよう')
    expect(JSON.stringify(last.lecture.at(-1)?.content)).toMatch(/駒猫と対局してみる/)
    // 章末テストは章の最後
    expect(generated(42).lessons.at(-1)?.lessonTitle).toBe('第2章のまとめテスト')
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
          } else if (p.patternId === 'ap-kifu-dou') {
            expect(p.instruction).toMatch(/「△８八角成」.*「▲同(銀|飛|金)」/)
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

  it('座学の盤の図: sfen はアプリで読めて、玉のほかの駒と強調・矢印は範囲の中で、矢印は駒のいるマスから動ける先へ引く', () => {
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
        // 玉のほかの駒（王手している飛車など）は、どれも範囲の中に見える
        if (d.range) {
          const r = d.range
          state.board.forEach((row, i) =>
            row.forEach((p, j) => {
              if (!p || p.type === 'ou') return
              const [file, rank] = [9 - j, i + 1]
              const inside =
                file >= r.fileMin && file <= r.fileMax && rank >= r.rankMin && rank <= r.rankMax
              expect(inside, `${label}: ${file}${rank}の駒が図の外`).toBe(true)
            }),
          )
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

  it('応用・実戦を足しても、いままでの問題（基本）は1問も変わらない', { timeout: 300_000 }, () => {
    const base = generateCourse(basicOnly(outeTsumiCourse), createRng(42), EXPORTED_AT)
    const full = generated(42)
    const basicOf = (ls: GeneratedLesson[]) =>
      ls
        .filter(
          (l) =>
            l.kind !== 'review' &&
            l.sectionTitle !== NEW_UNIT &&
            !MORE_UNITS.includes(l.sectionTitle),
        )
        .map((l) => ({
          lesson: `${l.sectionTitle}/${l.lessonTitle}`,
          problems: l.problems
            .filter((p) => !isLeveled(p))
            .map((p) => [p.sfen, p.moveTree, p.instruction]),
        }))
    expect(basicOf(full.lessons)).toEqual(basicOf(base.lessons))
    // 足す前の定義（outeTsumiBaseCourse から応用・実戦を除いたもの）とも同じ
    expect(basicOnly(outeTsumiBaseCourse).sections.map((s) => s.title)).toEqual(
      UNITS.slice(0, 7).map(([t]) => t),
    )
  })

  it('段階の数: 解説に応用24、練習に応用10・実戦5、足した練習に応用31・実戦7、応用練習3つ（応用15・実戦9）、章末テスト（応用6・実戦4）、3手詰めは全体で28', () => {
    const { lessons } = generated(42)
    const count = (ls: GeneratedLesson[], level: 'applied' | 'real') =>
      ls.reduce((n, l) => n + l.problems.filter((p) => p.level === level).length, 0)
    const normal = lessons.filter((l) => l.kind !== 'review')
    const more = normal.filter((l) => MORE_UNITS.includes(l.sectionTitle))
    const lecture = normal.filter((l) => UNITS[unitIndex(l)][1] === 'L' && !more.includes(l))
    const practice = normal.filter((l) => l.sectionTitle === '練習: 1手詰め①')
    const applied = normal.filter((l) => l.lessonTitle.startsWith('練習（応用）'))
    const test = normal.filter((l) => l.lessonTitle === '第2章のまとめテスト')
    // 解説: 各レッスンの応用1問に、両王手・開き王手5・中くらいのかわし方7・突いた歩の詰み2を足した
    expect([count(lecture, 'applied'), count(lecture, 'real')]).toEqual([24, 0])
    expect([count(more, 'applied'), count(more, 'real')]).toEqual([31, 7])
    const mate3 = lessons.flatMap((l) =>
      l.problems.filter(
        (p) => p.patternId === 'real-mate3-castle' || p.patternId === 'mate3-intro',
      ),
    )
    expect(mate3).toHaveLength(28)
    expect([count(practice, 'applied'), count(practice, 'real')]).toEqual([10, 5])
    expect(applied).toHaveLength(3)
    for (const l of applied) {
      expect(l.order.length, l.lessonTitle).toBe(9)
      expect(l.order[0].kind, l.lessonTitle).toBe('lecture')
    }
    expect([count(applied, 'applied'), count(applied, 'real')]).toEqual([15, 9])
    expect(test[0].problems).toHaveLength(10)
    expect(test[0].lecture).toHaveLength(0)
    expect([count(test, 'applied'), count(test, 'real')]).toEqual([6, 4])
    // 応用・実戦の局面は、コースの中で重ならない
    const sfens = lessons.flatMap((l) => l.problems.filter((p) => isLeveled(p)).map((p) => p.sfen))
    expect(new Set(sfens).size).toBe(sfens.length)
  })

  it('応用・実戦: 難しさの確かめ（候補12以上・まぎれあり・取れば正解でない・指示文が手を言わない）に通る', () => {
    for (const seed of [42, 1, 2]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter((x) => isLeveled(x))) {
          const label = `seed=${seed} ${l.lessonTitle} ${p.patternId} ${p.sfen}`
          const ctx = ctxOf(p.sfen)
          const min = PATTERNS.get(p.patternId)?.minCandidates ?? 12
          expect(difficultyIssues(ctx, p.moveTree, p.instruction, min), label).toEqual([])
          const m = measure(ctx, p.moveTree, p.instruction)
          expect(m.candidates, label).toBeGreaterThanOrEqual(min)
          expect(m.decoys, label).toBeGreaterThanOrEqual(1)
          expect(p.difficulty, label).toBe(3)
        }
      }
    }
    // 確かめ方は、ひと目でわかる問題を見落とさない（基本の頭金の問題: 候補が少ないか、まぎれがない）
    const basic = generated(42).lessons[0].problems[0]
    expect(
      difficultyIssues(ctxOf(basic.sfen), basic.moveTree, '銀を、まっすぐ前に進めるにゃ'),
    ).toContain('指示文が手を言っている')
  })

  it('応用・実戦の1手詰め: ソルバーでも詰む手はちょうど1つ、王手は6つ以上（開き王手は4つ以上）、いちばん自然な王手は詰まない', () => {
    let n = 0
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter((x) => isLeveled(x) && isMateProblem(x))) {
          n++
          const label = `seed=${seed} ${l.lessonTitle} ${p.patternId} ${p.sfen}`
          const solved = solverMates1(p.sfen)
          expect(solved?.size, label).toBe(1)
          const keys = new Set(p.moveTree.map((seq) => moveKey(encodeUsi(stepMove(seq[0])))))
          expect([...keys], label).toEqual([...(solved ?? [])])
          const state = appParseSfen(p.sfen)
          const legal = appLegal(state, 'sente')
          const ctx = ctxOf(p.sfen)
          // 開き王手は、うしろの駒の筋に王手の手が集まるので下限を下げてある（minChecks 4）
          const minChecks = p.patternId === 'ap-mate-discovered' ? 4 : 6
          expect(measure(ctx, p.moveTree, p.instruction).checks, label).toBeGreaterThanOrEqual(
            minChecks,
          )
          // まぎれ（自然な王手）: アプリのルールで王手だが詰まない
          const meta = p.meta as AppliedMateMeta
          expect(meta.traps.length, label).toBeGreaterThan(0)
          for (const t of meta.traps) {
            const m = parse(t)
            expect(isLegalFor(state, m), `${label} ${t}`).toBe(true)
            expect(matesApp(state, m), `${label} ${t}: まぎれの王手で詰む`).toBe(false)
          }
          void legal
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(4 * 20)
  })

  it('3手詰め（実戦・入り口）: 1手では詰まない。1手目はソルバーとアプリのルールで同じ1つ、相手のどの応手にも詰む', () => {
    let n = 0
    for (const seed of [42, 1, 2]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter(
          (x) => x.patternId === 'real-mate3-castle' || x.patternId === 'mate3-intro',
        )) {
          n++
          const label = `seed=${seed} ${l.lessonTitle} ${p.sfen}`
          expect((p.meta as RealMate3Meta).kind, label).toBe('mate3')
          for (const path of p.moveTree) expect(path, label).toHaveLength(3)
          const state = appParseSfen(p.sfen)
          // 1手では詰まない（アプリのルール・ソルバー）
          expect(appHasMate1(state), label).toBe(false)
          expect(solverMates1(p.sfen)?.size, label).toBe(0)
          // 3手詰めの1手目（王手で、相手のどの応手にも1手で詰む）は、正解の1手目とぴったり同じ
          const firsts = appLegal(state, 'sente').filter((m) => appMate3First(state, m))
          const answer = new Set(p.moveTree.map((path) => stepMove(path[0])))
          expect(new Set(firsts.map(usiOf)), label).toEqual(answer)
          expect(new Set(firsts.map((m) => moveKey(encodeUsi(usiOf(m))))).size, label).toBe(1)
          // 実戦は、盤の駒が多い（実戦に近い）・両方の玉がいる
          if (p.patternId !== 'real-mate3-castle') continue
          const board = state.board.flat().filter(Boolean)
          expect(board.length, label).toBeGreaterThanOrEqual(18)
          expect(board.filter((x) => x?.type === 'ou')).toHaveLength(2)
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(3 * 8)
  })

  it('応用・実戦のヒント: 考え方を言い、答えの駒（動かす駒・打つ駒の名前）と答えの升を言わない', () => {
    const PIECE = /[金銀飛角桂香歩龍馬]/
    for (const seed of [42, 1]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter((x) => isLeveled(x))) {
          const label = `seed=${seed} ${l.lessonTitle} ${p.patternId} ${p.sfen}`
          expect(p.hint, label).toBeDefined()
          const hint = p.hint as NonNullable<typeof p.hint>
          expect(validateLessonStepContent('move', { hint }), label).toEqual([])
          expect(hint.text, label).toMatch(/にゃ/)
          expect(hint.text, label).not.toMatch(COORD)
          expect(hint.text, label).not.toMatch(NOT_KOMANEKO)
          const squares = hint.squares ?? []
          for (const path of p.moveTree) {
            const m = stepMove(path[0])
            // 動かす駒（から）を光らせない
            if (!m.includes('*')) expect(squares, `${label} ${m}`).not.toContain(m.slice(0, 2))
            // 打つ駒の名前を言わない
            else expect(hint.text, `${label} ${m}`).not.toMatch(PIECE)
            // 答えの升（へ）を光らせない（棋譜の「同」は、指示文がそのマスを言っている）
            const to = m.slice(2, 4)
            if (p.patternId !== 'ap-kifu-dou') expect(squares, `${label} ${m}`).not.toContain(to)
          }
          if (p.patternId === 'ap-kifu-dou') continue
          expect(hint.text, label).not.toMatch(PIECE)
        }
      }
    }
  })

  it('応用・実戦の解説: 「損」「よくない」だけで終わらず、相手の次の手（△）と何が起きるかを書く', () => {
    for (const seed of [42, 1]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter((x) => isLeveled(x))) {
          const label = `seed=${seed} ${l.lessonTitle} ${p.patternId} ${p.sfen}: ${p.explanation}`
          expect(p.explanation, label).not.toMatch(/正解よりも損|損になるにゃ|よくないにゃ/)
          // 読みにくい文: 「△２二金とと金を」、逃げ道が1つなのに「全部ふさがる」、「玉で桂を取る（逃げる）」
          expect(p.explanation, label).not.toMatch(
            /とと金|た[１-９][一二三四五六七八九]も、全部|^玉で.*（逃げる/,
          )
          if (p.patternId === 'ap-kifu-dou') continue
          // 相手の手を棋譜で言う（取られる・逃げられる・取り返せる・詰む手順）
          expect(p.explanation, label).toMatch(/[△▲][１-９][一二三四五六七八九]/)
          if ((p.meta as EvasionMeta)?.kind === 'evasion') {
            // 正解のよいわけ（取られない・取り返せる）と、まぎれで何を取られるか
            expect(p.explanation, label).toMatch(/取られる駒がない|取り返せる/)
            expect(p.explanation, label).toMatch(/を取られてしまうにゃ/)
          }
          if ((p.meta as { kind?: string })?.kind === 'mate') {
            // 詰みのわけ（取れない・逃げるマスがない）
            expect(p.explanation, label).toMatch(/取れない|取ることはできない|取れる駒もない/)
            expect(p.explanation, label).toMatch(/ふさがる|逃げるマスもない/)
          }
        }
      }
    }
  })

  it('応用・実戦の局面: 盤の駒が多い（詰み・かわし方は10枚以上、実戦の3手詰めは18枚以上。駒の少ない練習の型は型ごとの下限）', () => {
    for (const seed of [42, 1]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter((x) => isLeveled(x))) {
          const label = `seed=${seed} ${l.lessonTitle} ${p.patternId} ${p.sfen}`
          const count = appParseSfen(p.sfen).board.flat().filter(Boolean).length
          expect(count, label).toBeGreaterThanOrEqual(MIN_BOARD[p.patternId] ?? 10)
        }
      }
    }
  })

  it('応用・実戦のかわし方: 王手されていて、正解は2番目の手より香1枚分（3）以上よく、型の種類どおり', () => {
    let n = 0
    for (const seed of [42, 1, 2]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems.filter((x) => (x.meta as EvasionMeta)?.kind === 'evasion')) {
          n++
          const label = `seed=${seed} ${l.lessonTitle} ${p.patternId} ${p.sfen}`
          const meta = p.meta as EvasionMeta
          expect(meta.best - meta.second, label).toBeGreaterThanOrEqual(3)
          const ctx = ctxOf(p.sfen)
          expect(ctx.legal.length, label).toBeGreaterThan(0)
          const ideas = new Set(
            ctx.legal.filter((m) => p.moveTree.some((s) => s[0] === m.sfen)).map(moveIdea),
          )
          expect(ideas.size, label).toBeLessThanOrEqual(2)
          if (p.patternId === 'ap-evade-aigoma') {
            expect(
              p.moveTree.every((s) => stepMove(s[0]).includes('*')),
              label,
            ).toBe(true)
          }
          if (p.patternId === 'ap-evade-escape') {
            const king = ctx.state.board
              .flat()
              .findIndex((x) => x?.type === 'ou' && x.owner === 'sente')
            const from = `${9 - (king % 9)}${'abcdefghi'[Math.floor(king / 9)]}`
            expect(
              p.moveTree.every((s) => stepMove(s[0]).startsWith(from)),
              label,
            ).toBe(true)
          }
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(3 * 15)
  })

  it('棋譜の「同」: 直前の相手の手（△８八角成）のあとの局面で、８八を取れる駒が2種類ある', () => {
    for (const o of KIFU_DOU_OPENINGS) {
      const state = play(o.moves)
      expect(state.board[7][1]?.type).toBe('uma')
      expect(state.board[7][1]?.owner).toBe('gote')
    }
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
