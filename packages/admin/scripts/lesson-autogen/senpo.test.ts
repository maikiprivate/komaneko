/**
 * コース「戦法」（駒塾 入門 第7章）の自動生成のテスト
 *
 * 第4章（jobanSakusen.test.ts）と同じ方針で確かめる:
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - 戦法の手順の次の一手: アプリの判定（appCheck の checkProblem。BY_META の opening）で、レッスン画面と同じ関数で問題を進め、
 *   アプリの盤面で指せる手をすべて試して、正解になる手が型で決めた手（定跡の次の手）だけか。
 *   局面は、初期配置からアプリのルールで手順を指し直して同じ局面になり、途中で王手がないか。正解の手で駒を損しないか。
 *   手順と正解の手は、生成とは別に書いた棋譜（senpoFactCheck.ts の SENPO_KIFU）と同じか。相手の手は、その戦法に対するふつうの手か
 * - 座学: 中身の検査、駒猫の口調、盤の図の「事実」（手順・棋譜・戦法の次の手・飛車の筋・囲いの形・利いている駒の数・動けるマスの数）を、
 *   生成とは別にアプリ側のルール（app/lib/shogi）で確かめ直す。答えをずらすと、はじかれるか
 * - 新22（攻めと守りの考え方）の言葉: 戦法ごとに、うすい所・数の攻め・歩で突破口・玉の囲いを振り返る
 * - コースの形: 4ユニット、1ユニット5〜6レッスン、1レッスン5〜10ステップ、練習ユニットは指す問題だけ、
 *   指す問題のないレッスンはハートを使わない
 * - おさらい（復習）レッスン: 解説ユニットの3レッスン目のあと、ハートを使わない、要点スライド＋問題8問
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isSquareInRange, lessonUsesHearts, validateLessonStepContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'
import { lessonFullExportSchema } from '../../../api/src/modules/admin/backup/backup.schema'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import { parseSfen } from '../../src/lib/shogi/sfen'
import { appApply, appLegal, appMoveGain, checkProblem, toAppProblem } from './appCheck'
import { appGetPossibleMoves, appIsCheck, appParseSfen, movesMatch } from './appLogic'
import type { Placement } from './board'
import { difficultyIssues, instructionTellsMove, measure } from './difficulty'
import {
  type GeneratedLesson,
  type GeneratedProblem,
  type LessonFullExport,
  generateCourse,
  isLectureStep,
  lessonSteps,
  stepMove,
} from './generator'
import { buildContext } from './generator'
import { key, parseMove, pos, replayApp } from './lectureFactCheck'
import { MAX_STEPS, MIN_STEPS, checkAnswerBalance, checkLessonSteps } from './lectureRules'
import { withMatches } from './matches'
import type { OpeningMeta } from './patterns/joban'
import type { FactStep } from './patterns/komaRulesDiagram'
import { senpoBaseCourse, senpoCourse } from './patterns/senpo'
import { loadSenpoBank } from './patterns/senpoBank'
import { goalMoves } from './patterns/senpoGoals'
import { SENPO_LINES, SENPO_STEPS, type Senpo } from './patterns/senpoPatterns'
import { createRng } from './rng'
import {
  type SENPO_CASTLES,
  SENPO_FACTS,
  SENPO_KIFU,
  checkSenpoFact,
  hasSenpoCastle,
  senpoErrors,
} from './senpoFactCheck'
import { withSoundness } from './soundness'
import { withStableKeys } from './stableKeys'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(senpoCourse, createRng(seed), EXPORTED_AT)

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
  ['四間飛車', 'L'],
  ['中飛車', 'L'],
  ['居飛車で振り飛車と戦う', 'L'],
  ['練習: 戦法の狙い', 'P'],
  ['仕掛けと相手への応じ方', 'L'],
  ['応用練習とまとめテスト', 'P'],
]
const unitIndex = (l: GeneratedLesson) => UNITS.findIndex(([t]) => t === l.sectionTitle)

/** 戦法の手順の問題（基本。型 ID は senpo-shiken-3 など） */
const isSenpo = (p: GeneratedProblem) => /^senpo-(shiken|naka|kyusen)-\d+$/.test(p.patternId)
/** 局面集（senpoBank.json）から作った応用・実戦の問題 */
const isBank = (p: GeneratedProblem) => (p.meta as { kind?: string })?.kind === 'senpo-bank'
/** 問題の戦法（基本は型 ID、応用・実戦は局面集の戦法） */
const senpoOf = (p: GeneratedProblem) =>
  (isBank(p) ? (p.meta as { senpo: Senpo }).senpo : p.patternId.split('-')[1]) as Senpo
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
const lectureOf = (l: GeneratedLesson) => l.lecture as FactStep[]

const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) =>
      isSenpo(p) ? checkProblem(`seed=${seed} ${l.lessonTitle} 問${i + 1}`, p, i) : [],
    ),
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

// =============================================================================
// テスト
// =============================================================================

describe('コース「戦法」（入門 第7章）の自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generated(42).data))
    expect(JSON.stringify(generated(42).data)).not.toBe(JSON.stringify(generated(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', { timeout: 600_000 }, () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'senpo-course.json'), 'utf-8'),
    ) as LessonFullExport
    // 出力は問題の確かめ（soundness.ts）つきで作る（generate-lesson.ts と同じ）
    // 駒猫との対局（matches.ts）も generate-lesson.ts と同じく足す
    expect(
      withMatches('senpo-course', withStableKeys(withSoundness(() => generate(42)).data)),
    ).toEqual(committed)
  })

  it('コースの形: order 7・draft、6ユニット（練習は新35と応用練習）、1ユニット4〜6レッスン、1レッスン5〜10ステップ', () => {
    const { data, lessons } = generated(42)
    expect(data.items).toHaveLength(1)
    const course = data.items[0]
    expect(course.title).toBe('戦法')
    expect(course.order).toBe(7)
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
    // 29レッスン ＋ おさらい4つ（解説ユニット4つに1つずつ）
    expect(lessons.filter((l) => l.kind !== 'review')).toHaveLength(29)
    expect(lessons).toHaveLength(33)
    for (const l of lessons) {
      const kind = UNITS[unitIndex(l)][1]
      if (kind === 'P') {
        // 練習は指す問題だけ（応用練習は、最初に要点スライドを1枚）
        expect(l.lecture.length, l.lessonTitle).toBeLessThanOrEqual(1)
        expect(l.problems.length, l.lessonTitle).toBeGreaterThanOrEqual(8)
      } else expect(l.lecture.length, l.lessonTitle).toBeGreaterThan(0)
    }
  })

  it('出力の並びが、定義の並び（説明・クイズ・指す問題を混ぜた順）と同じ', () => {
    const { data } = generated(42)
    const exported = data.items[0].sections.flatMap((s) => s.lessons)
    const specs = senpoCourse.sections.flatMap((s) => s.lessons)
    for (const [i, spec] of specs.entries()) {
      const types = lessonSteps(spec).map((s) => (isLectureStep(s) ? s.type : 'move'))
      expect(
        exported[i].problems.map((p) => p.type ?? 'move'),
        spec.title,
      ).toEqual(types)
    }
  })

  it('ハート: 指す問題のないレッスン（この章ではおさらいだけ）はハートを使わない', () => {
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
      'おさらい: 四間飛車と中飛車',
      'おさらい: 中飛車と急戦',
      'おさらい: 仕掛け',
    ])
    // 章末テストはハートを使う
    const test = data.items[0].sections
      .flatMap((x) => x.lessons)
      .find((l) => l.title === '第7章のまとめテスト')
    expect(test && lessonUsesHearts(test.problems, test.kind)).toBe(true)
  })

  it('座学の決まり: 新しいことの説明の直後にクイズが2〜3問（同じクイズをくり返さない）', () => {
    const errors = senpoCourse.sections.flatMap((s) =>
      s.lessons.flatMap((l) => checkLessonSteps(l.title, lessonSteps(l))),
    )
    expect(errors).toEqual([])
    const steps = lessonSteps(senpoCourse.sections[0].lessons[0])
    const firstQuiz = steps.findIndex((s) => isLectureStep(s) && s.type === 'quiz')
    expect(
      checkLessonSteps('壊した並び', [
        ...steps.slice(0, firstQuiz + 1),
        ...steps.slice(firstQuiz + 3),
      ]),
    ).not.toEqual([])
  })

  it('座学を中心にする: 解説ユニットでは、説明とクイズが指す問題より多い。どのレッスンにも指す問題がある', () => {
    for (const u of [0, 1, 2, 4]) {
      const ls = generated(42).lessons.filter((l) => unitIndex(l) === u && l.kind !== 'review')
      const lecture = ls.reduce((n, l) => n + l.lecture.length, 0)
      const moves = ls.reduce((n, l) => n + l.problems.length, 0)
      expect(lecture, UNITS[u][0]).toBeGreaterThan(moves)
      for (const l of ls) expect(l.problems.length, l.lessonTitle).toBeGreaterThanOrEqual(2)
    }
  })

  it('クイズの正解の位置が偏らない', () => {
    const quizzes = generated(42)
      .lessons.filter((l) => l.kind !== 'review')
      .flatMap((l) => l.lecture.flatMap((s) => (s.type === 'quiz' ? [s.content] : [])))
    expect(quizzes.length).toBeGreaterThanOrEqual(30)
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

  it('並び: 解説ユニットは、その戦法の問題だけ。具体的な手順より先に、考え方と狙いの説明がある。手順の手は全部出す', () => {
    const want: Senpo[] = ['shiken', 'naka', 'kyusen']
    const lessons = generated(42).lessons
    for (const [u, senpo] of want.entries()) {
      const ls = lessons.filter((l) => unitIndex(l) === u && l.kind !== 'review')
      for (const l of ls) {
        expect(
          l.problems.every((p) => (isSenpo(p) || isBank(p)) && senpoOf(p) === senpo),
          l.lessonTitle,
        ).toBe(true)
      }
      // 最初のレッスンの最初のステップは、戦法のねらい（ポイントカード）
      const first = ls[0].lecture[0]
      expect(first.type, ls[0].lessonTitle).toBe('slide')
      if (first.type === 'slide') {
        expect(first.content.layout).toBe('points')
        expect(first.content.title).toContain('ねらい')
      }
      const firstMove = lessonSteps(senpoCourse.sections[u].lessons[0]).findIndex(
        (s) => !isLectureStep(s),
      )
      expect(firstMove, UNITS[u][0]).toBeGreaterThanOrEqual(5)
    }
    // 手順の手（▲７六歩のほか）は、すべて問題に出す
    for (const senpo of want) {
      const steps = new Set(
        lessons.flatMap((l) =>
          l.problems
            .filter((p) => isSenpo(p) && senpoOf(p) === senpo)
            .map((p) => (p.meta as OpeningMeta).step),
        ),
      )
      expect(
        [...steps].sort((a, b) => (a ?? 0) - (b ?? 0)),
        senpo,
      ).toEqual(SENPO_STEPS[senpo])
    }
    // 練習ユニットは、3つの戦法を全部使う
    const practice = new Set(
      lessons
        .filter((l) => unitIndex(l) === 3)
        .flatMap((l) => l.problems.filter(isSenpo).map(senpoOf)),
    )
    expect([...practice].sort()).toEqual(['kyusen', 'naka', 'shiken'])
  })

  it('戦法の手順: 局面は初期配置から合法手で指した局面で、途中で王手がなく、正解の手は棋譜の次の手で、駒を損しない', () => {
    let n = 0
    const seen = new Set<string>()
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems) {
          if (isBank(p)) continue
          n++
          const label = `seed=${seed} ${l.lessonTitle} ${p.patternId} ${p.sfen}`
          expect(isSenpo(p), label).toBe(true)
          const meta = p.meta as OpeningMeta
          expect(meta.kind, label).toBe('opening')
          expect(meta.rule, label).toBe('plan')
          expect(meta.line.length % 2, label).toBe(0)
          const played = replayApp(meta.line)
          if (!played) throw new Error(`${label}: 手順が指せない`)
          const state = appParseSfen(p.sfen)
          expect(JSON.stringify(played.state.board), label).toBe(JSON.stringify(state.board))
          for (let k = 1; k <= meta.line.length; k++) {
            const s = replayApp(meta.line.slice(0, k))?.state
            if (!s) throw new Error(label)
            expect(appIsCheck(s.board, 'sente') || appIsCheck(s.board, 'gote'), label).toBe(false)
          }
          // 正解は1つで、別に書いた棋譜の次の手
          expect(p.moveTree, label).toHaveLength(1)
          const [answer] = answersOf(p)
          const senpo = senpoOf(p)
          expect(senpoErrors(senpo, meta.line, answer), label).toEqual([])
          expect(answer, label).toBe(SENPO_LINES[senpo][meta.step ?? -1]?.move)
          const m = parseMove(answer)
          expect(appMoveGain(state, m), `${label}: ${answer} で駒を損する`).toBeGreaterThanOrEqual(
            0,
          )
          // 指示文は答えの駒と向きを言わない（目的だけ）。目的に合う手は、定跡の手1つだけ
          expect(instructionTellsMove(p.instruction), label).toBe(false)
          expect(goalMoves(senpo, meta.step ?? -1, parseSfen(p.sfen)), label).toEqual([answer])
          seen.add(p.patternId)
          // 間違える手がある（1手目に指せる手のほとんどは正解でない）
          expect(appLegal(state, 'sente').length, label).toBeGreaterThan(20)
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(6 * 80)
    expect(seen.size).toBe(Object.values(SENPO_STEPS).reduce((a, s) => a + s.length, 0))
  })

  it('戦法の手順: 囲いの手を指すと、その囲いができる（片美濃・本美濃・高美濃・舟囲い）', () => {
    const want: Record<string, ['sente', keyof typeof SENPO_CASTLES]> = {
      'senpo-shiken-8': ['sente', 'kata-mino'],
      'senpo-shiken-9': ['sente', 'hon-mino'],
      'senpo-shiken-11': ['sente', 'taka-mino'],
      'senpo-naka-9': ['sente', 'kata-mino'],
      'senpo-kyusen-7': ['sente', 'fune'],
    }
    let n = 0
    for (const seed of [42, 1, 2]) {
      for (const p of generated(seed).lessons.flatMap((l) => l.problems)) {
        const w = want[p.patternId]
        if (!w) continue
        n++
        const state = appParseSfen(p.sfen)
        expect(hasSenpoCastle(state, w[0], w[1]), p.sfen).toBe(false)
        const after = appApply(state, parseMove(answersOf(p)[0]))
        expect(hasSenpoCastle(after, w[0], w[1]), `${p.patternId} ${p.sfen}`).toBe(true)
      }
    }
    expect(n).toBeGreaterThanOrEqual(10)
  })

  it('棋譜の確かめ方は、まちがった手順・手を見落とさない', () => {
    // 四間飛車: ▲７六歩 △８四歩 ▲６六歩 △６二銀 → 次は ▲６八飛
    const sh = ['7g7f', '8c8d', '6g6f', '7a6b']
    expect(senpoErrors('shiken', sh, '2h6h')).toEqual([])
    expect(senpoErrors('shiken', sh, '2h7h')).not.toEqual([]) // 三間飛車にした
    expect(senpoErrors('shiken', sh, '8h7g')).not.toEqual([]) // 手順をとばした
    // ▲６八飛のあと、相手が８五歩でない手を指した
    expect(senpoErrors('shiken', [...sh, '2h6h', '5a4b'], '8h7g')).not.toEqual([])
    // 相手が、ふつうでない手（△５四歩。四間飛車の相手の居飛車は、まん中の歩を突かない）
    expect(senpoErrors('shiken', ['7g7f', '5c5d', '6g6f', '8c8d'], '2h6h')).not.toEqual([])
    // 中飛車: ５五歩を飛車より先に突いた
    expect(
      senpoErrors('naka', ['7g7f', '8c8d', '5g5f', '8d8e', '8h7g', '7a6b'], '5f5e'),
    ).not.toEqual([])
    expect(senpoErrors('naka', ['7g7f', '8c8d', '5g5f', '8d8e', '8h7g', '7a6b'], '2h5h')).toEqual(
      [],
    )
    // 急戦: ２五歩のあと、相手が３三角でない
    expect(
      senpoErrors(
        'kyusen',
        [
          '7g7f',
          '3c3d',
          '2g2f',
          '4c4d',
          '3i4h',
          '8b4b',
          '5i6h',
          '5a6b',
          '6h7h',
          '6b7b',
          '5g5f',
          '7b8b',
          '4i5h',
          '7a7b',
          '2f2e',
          '1c1d',
        ],
        '9g9f',
      ),
    ).not.toEqual([])
    // 棋譜の先手の手は、問題の手順と同じ数
    for (const senpo of ['shiken', 'naka', 'kyusen'] as Senpo[]) {
      expect(
        SENPO_KIFU[senpo].filter((k) => k.startsWith('▲')),
        senpo,
      ).toHaveLength(SENPO_LINES[senpo].length)
    }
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

  it('新22の言葉で振り返る: 戦法ごとに、うすい所・数の攻め・守りの駒を足す・歩で突破口・玉の囲いが出てくる', () => {
    const texts = (u: number) =>
      generated(42)
        .lessons.filter((l) => unitIndex(l) === u && l.kind !== 'review')
        .flatMap((l) => [
          ...lectureOf(l).flatMap(textsOf),
          ...l.problems.flatMap((p) => [p.instruction, p.explanation]),
        ])
        .join('\n')
    const words: Record<number, RegExp[]> = {
      // 四間飛車は守ってからさばく作戦なので、守りの駒を足す・大駒をさばく
      0: [/守りの駒を足す/, /数/, /角道を開け/, /美濃囲い/, /玉と飛車は離す|飛車と反対/, /さばく/],
      1: [/数の攻め/, /歩で突破口/, /５筋の位/, /美濃囲い/, /飛車と離して|飛車と反対/],
      2: [/うすい所/, /数の攻め/, /突破/, /舟囲い/, /飛車と反対|飛車と離して/, /急戦/],
    }
    for (const [u, ws] of Object.entries(words)) {
      const t = texts(Number(u))
      for (const w of ws) expect(t, `${UNITS[Number(u)][0]}: ${w}`).toMatch(w)
    }
    // 名前だけのもの（ゴキゲン中飛車・居飛車穴熊）は、紹介だけ
    const all = generated(42)
      .lessons.flatMap((l) => lectureOf(l).flatMap(textsOf))
      .join('\n')
    expect(all).toMatch(/ゴキゲン中飛車/)
    expect(all).toMatch(/居飛車穴熊/)
    // 駒の点数は使わない（使うなら第3章と同じ「目安」と書く）
    expect(all).not.toMatch(/\d+点/)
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
    let n = 0
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        const d = step.content.diagram
        if (!d) continue
        n++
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
    expect(n).toBeGreaterThanOrEqual(30)
  })

  it('座学の「事実」（手順・棋譜・戦法の次の手・飛車の筋・囲いの形・利いている駒の数・動けるマスの数）がアプリのルールで正しい', () => {
    const errors: string[] = []
    const kinds = new Set<string>()
    let n = 0
    for (const l of generated(42).lessons.filter((x) => x.kind !== 'review')) {
      for (const step of lectureOf(l)) {
        if (!step.fact) continue
        n++
        kinds.add(step.fact.kind)
        const label = `${l.lessonTitle} ${step.type === 'slide' ? step.content.title : step.content.question}`
        errors.push(...checkSenpoFact(step, step.fact).map((e) => `${label}: ${e}`))
      }
    }
    expect(errors).toEqual([])
    expect(n).toBeGreaterThanOrEqual(40)
    expect([...kinds].sort()).toEqual(
      [
        'attackers',
        'castle',
        'castle-shape',
        'king-side',
        'opening-line',
        'piece-at',
        'reach-count',
        'rook-file',
        'senkei',
        'senpo-choice',
      ].sort(),
    )
  })

  it('事実の確かめ方は、まちがった図やクイズを見落とさない', () => {
    const steps = generated(42).lessons.flatMap(lectureOf)
    // 答えの番号をずらしたクイズ
    for (const kind of [
      ...SENPO_FACTS,
      'castle',
      'attackers',
      'king-side',
      'senkei',
      'piece-at',
      'reach-count',
    ]) {
      const qs = steps.filter((s) => s.type === 'quiz' && s.fact?.kind === kind)
      expect(qs.length, kind).toBeGreaterThan(0)
      for (const q of qs) {
        if (!q.fact || q.type !== 'quiz') continue
        expect(checkSenpoFact(q, q.fact), kind).toEqual([])
        const wrong = {
          ...q,
          content: {
            ...q.content,
            answerIndex: (q.content.answerIndex + 1) % q.content.choices.length,
          },
        } as FactStep
        expect(checkSenpoFact(wrong, q.fact), `${kind} ${q.content.question}`).not.toEqual([])
      }
    }
    // 戦法の「次の手」のクイズ: 手順を1手ずらすと、答えが棋譜の次の手でなくなる。戦法をかえても合わない
    const sq = steps.filter(
      (s) => s.type === 'quiz' && s.fact?.kind === 'senpo-choice' && s.fact.line.length >= 4,
    )
    expect(sq.length).toBeGreaterThanOrEqual(5)
    for (const q of sq) {
      if (q.fact?.kind !== 'senpo-choice') continue
      expect(checkSenpoFact(q, { ...q.fact, line: q.fact.line.slice(0, -2) })).not.toEqual([])
      const other = q.fact.senpo === 'kyusen' ? 'shiken' : 'kyusen'
      expect(checkSenpoFact(q, { ...q.fact, senpo: other })).not.toEqual([])
    }
    // 手順の図: 手順を変えると、図と合わない。次の手を変えると、矢印・棋譜と合わない
    const ls = steps.filter((s) => s.type === 'slide' && s.fact?.kind === 'opening-line')
    expect(ls.length).toBeGreaterThanOrEqual(12)
    for (const s of ls) {
      if (s.fact?.kind !== 'opening-line') continue
      expect(checkSenpoFact(s, s.fact)).toEqual([])
      expect(
        checkSenpoFact(s, { ...s.fact, moves: [...s.fact.moves, '1g1f', '1c1d'] }),
      ).not.toEqual([])
      if (s.fact.next) expect(checkSenpoFact(s, { ...s.fact, next: '1i1h' })).not.toEqual([])
    }
    // 囲いの説明: ほかの囲いの名前にすると合わない。相手と自分を入れかえても合わない
    const cs = steps.filter((s) => s.type === 'slide' && s.fact?.kind === 'castle-shape')
    expect(cs.length).toBeGreaterThanOrEqual(3)
    for (const s of cs) {
      if (s.fact?.kind !== 'castle-shape') continue
      const other = s.fact.castles[0] === 'kata-mino' ? 'hon-mino' : 'kata-mino'
      expect(checkSenpoFact(s, { ...s.fact, castles: [other] })).not.toEqual([])
      const side = s.fact.side === 'sente' ? 'gote' : 'sente'
      expect(checkSenpoFact(s, { ...s.fact, side })).not.toEqual([])
    }
    // 飛車の筋: 相手と自分を入れかえると合わない
    const rf = steps.find((s) => s.fact?.kind === 'rook-file')
    if (rf?.fact?.kind !== 'rook-file') throw new Error('飛車の筋のクイズがない')
    expect(
      checkSenpoFact(rf, { ...rf.fact, side: rf.fact.side === 'sente' ? 'gote' : 'sente' }),
    ).not.toEqual([])
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる', () => {
    expect(checkLessons(42, generated(42).lessons)).toEqual([])
  }, 300_000)

  it('seed 1〜12: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件', () => {
    const errors: string[] = []
    let problems = 0
    for (let seed = 1; seed <= 12; seed++) {
      const { data, lessons } = generated(seed)
      errors.push(...validateExport(data, senpoCourse).map((e) => `seed=${seed}: ${e}`))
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

  it('まちがえやすい手は正解にならない（三間飛車・５八金の右・玉の上がる向き）', () => {
    const lessons = generated(42).lessons.flatMap((l) => l.problems)
    const wrongs: [string, string][] = [
      ['senpo-shiken-3', '2h7h'], // 三間飛車にする
      ['senpo-shiken-9', '4i5h'], // 右の金を上がる
      ['senpo-naka-4', '2h6h'], // 四間飛車にする
      ['senpo-kyusen-4', '5i5h'], // 玉をまっすぐ上がる（飛車から遠ざからない）
      ['senpo-kyusen-7', '6i5h'], // 左の金を上がる
    ]
    for (const [id, mv] of wrongs) {
      const p = lessons.find((x) => x.patternId === id)
      if (!p) throw new Error(`${id} の問題がない`)
      const state = appParseSfen(p.sfen)
      const m = parseMove(mv)
      expect(
        appLegal(state, 'sente').some((x) => movesMatch(x, m)),
        `${id}: ${mv} が指せない`,
      ).toBe(true)
      const problem = toAppProblem(p)
      expect(
        problem.correctSequences.some((seq) => movesMatch(seq[0] as never, m as never)),
        `${id}: ${mv} が正解になる`,
      ).toBe(false)
    }
  })
})

describe('コース「戦法」の応用・実戦の問題（やねうら王で掘った局面集 senpoBank.json から）', () => {
  const bank = loadSenpoBank()
  const entryOf = (p: GeneratedProblem) => {
    const e = bank.find((x) => x.sfen === (p.meta as { sfen: string }).sfen)
    if (!e) throw new Error(`${p.patternId}: 局面集にない局面 ${p.sfen}`)
    return e
  }
  const bankProblems = (seed: number) =>
    generated(seed).lessons.flatMap((l) =>
      l.problems
        .filter(isBank)
        .map((p) => ({ l, p, label: `seed=${seed} ${l.lessonTitle} ${p.patternId} ${p.sfen}` })),
    )

  it('どの章末テスト・応用練習にも、3つの戦法の応用・実戦がある。問題は応用・実戦の段（difficulty 3）', () => {
    const xs = bankProblems(42)
    expect(xs.length).toBeGreaterThanOrEqual(40)
    for (const senpo of ['shiken', 'naka', 'kyusen'] as Senpo[]) {
      for (const level of ['applied', 'real']) {
        expect(
          xs.some(({ p }) => senpoOf(p) === senpo && p.patternId.startsWith(`senpo-${level}`)),
          `${senpo} ${level}`,
        ).toBe(true)
      }
    }
    for (const { p, label } of xs) expect(p.difficulty, label).toBe(3)
  })

  it('局面は局面集のまま、正解は局面集の手順（相手の応手つき）。やねうら王で正解がほかのどの手より180点以上よく、正解で負けない', () => {
    for (const seed of [42, 1, 2]) {
      for (const { p, label } of bankProblems(seed)) {
        const e = entryOf(p)
        expect(p.sfen.split(' ')[0], label).toBe(e.sfen.split(' ')[0])
        expect(
          p.moveTree.map((path) => path.map(stepMove)),
          label,
        ).toEqual([e.moves])
        expect(e.moves.length, label).toBeGreaterThanOrEqual(2)
        expect(e.first.answer.score - e.first.other.score, label).toBeGreaterThanOrEqual(180)
        expect(e.first.answer.score, label).toBeGreaterThanOrEqual(-300)
        expect(e.skip, label).toBeFalsy()
      }
    }
  })

  it('アプリの判定で、正解の手だけが正解になる。相手の応手もアプリで指せる', () => {
    for (const seed of [42, 1, 2]) {
      for (const { p, label } of bankProblems(seed)) {
        const state = appParseSfen(p.sfen)
        const problem = toAppProblem(p)
        const answer = parseMove(stepMove(p.moveTree[0][0]))
        const legal = appLegal(state, 'sente')
        expect(
          legal.some((m) => movesMatch(m, answer)),
          label,
        ).toBe(true)
        const ok = legal.filter((m) =>
          problem.correctSequences.some((seq) => movesMatch(seq[0] as never, m as never)),
        )
        expect(ok, label).toHaveLength(1)
        // 相手の応手（と3手目）を、アプリのルールで指せる
        let st = state
        for (const [i, step] of p.moveTree[0].entries()) {
          const side = i % 2 === 0 ? 'sente' : 'gote'
          const m = parseMove(stepMove(step))
          expect(
            appLegal(st, side).some((x) => movesMatch(x, m)),
            `${label} ${i + 1}手目`,
          ).toBe(true)
          st = appApply(st, m, side)
        }
      }
    }
  })

  it('難しさ: 候補が12手以上、取る手・王手のまぎれがある。指示文は手を言わない。ヒントと解説（相手の手を棋譜で）がある', () => {
    for (const seed of [42, 1, 2]) {
      for (const { p, label } of bankProblems(seed)) {
        const ctx = ctxOf(p.sfen)
        expect(difficultyIssues(ctx, p.moveTree, p.instruction, 12), label).toEqual([])
        const m = measure(ctx, p.moveTree, p.instruction)
        expect(m.decoys, label).toBeGreaterThanOrEqual(1)
        expect(instructionTellsMove(p.instruction), label).toBe(false)
        expect(p.instruction, label).not.toMatch(COORD)
        expect(p.hint?.text, label).toMatch(/にゃ/)
        expect(p.explanation, label).toMatch(/▲/)
        expect(p.explanation, label).toMatch(/△/)
        // 3手の問題は、3手目の指示で相手の手を棋譜で言う
        const third = p.moveTree[0][2]
        if (third) expect(typeof third === 'object' && third.instruction, label).toMatch(/相手は△/)
      }
    }
  })

  it('同じレッスンに同じ局面を出さない。章末テストと応用練習で同じ局面を出さない（seed 42）', () => {
    const ls = generated(42).lessons.filter((l) => l.sectionTitle === '応用練習とまとめテスト')
    const sfens = ls.flatMap((l) => l.problems.filter(isBank).map((p) => p.sfen))
    expect(new Set(sfens).size).toBe(sfens.length)
  })
})

describe('コース「戦法」のおさらい（復習）レッスン', () => {
  const reviews = (seed: number) => generated(seed).lessons.filter((l) => l.kind === 'review')

  it('解説ユニットの3レッスン目のあとに1つずつ。練習ユニットにはない', () => {
    const { data } = generated(42)
    for (const [u, section] of data.items[0].sections.entries()) {
      const at = section.lessons.flatMap((l, i) => (l.kind === 'review' ? [i] : []))
      expect(at, section.title).toEqual(UNITS[u][1] === 'L' ? [3] : [])
    }
    expect(reviews(42).map((l) => l.lessonTitle)).toEqual([
      'ここまでのおさらい',
      'おさらい: 四間飛車と中飛車',
      'おさらい: 中飛車と急戦',
      'おさらい: 仕掛け',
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
      [0, 0, 0, 8], // 新32（四間飛車）: コースの最初のユニットなので、そのユニットのそれまでのレッスンから
      [5, 0, 0, 3], // 新33（中飛車）: 前は1つだけ。足りない分はいまのユニットのそれまでから
      [5, 2, 0, 1], // 新34（急戦）: 1つ前（中飛車）から5、2つ前（四間飛車）から2、いまのユニットのそれまでから1
      [2, 2, 1, 3], // 仕掛け: 1つ前（練習）から2、2〜3つ前から2、それより前から1、いまのユニットのそれまでから3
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
    const base = generateCourse(senpoBaseCourse, createRng(42), EXPORTED_AT)
    const withReview = generated(42).data.items[0].sections.map((s) => ({
      ...s,
      lessons: s.lessons.filter((l) => l.kind !== 'review').map((l, i) => ({ ...l, order: i + 1 })),
    }))
    expect(withReview).toEqual(base.data.items[0].sections)
  })

  it('取り込みの形式に kind: review が入り、ほかのレッスンには kind を書かない', () => {
    const lessons = generated(42).data.items[0].sections.flatMap((s) => s.lessons)
    expect(lessons.filter((l) => l.kind === 'review')).toHaveLength(4)
    expect(lessons.filter((l) => 'kind' in l && l.kind !== 'review')).toHaveLength(0)
    const parsed = lessonFullExportSchema.parse(generated(42).data)
    expect(
      parsed.items[0].sections.flatMap((s) => s.lessons).filter((l) => l.kind === 'review'),
    ).toHaveLength(4)
  })
})
