/**
 * 飛び級テストの問題（章ごとの蓄え）を作る
 *
 * 決めたこと（docs/designs/lesson-skip.md）:
 * - その章の練習ユニット（P）のレッスンに並んでいる、指す問題の型を使う（同じ型で局面を新しく作る）
 * - ★（やさしい型。「どこへ動かしても正解」など）は使わない
 * - 置いてよい駒は、元のレッスンの決まり（pieces）のまま
 * - 型を順にくり返して、1章 SKIP_TEST_POOL_SIZE 問。コースのどのレッスンの局面とも、蓄えのほかの問題の局面・形とも重ならない
 * - 解説はテストでは出さないので、書き出さない（指示文は出す）
 *
 * 出力は skipTestExport 形式（管理画面の「飛び級」から取り込む。API の skipTestExportSchema）
 */

import type { PieceType } from '../../src/lib/shogi/types'
import {
  type CourseSpec,
  type Difficulty,
  type GeneratedLesson,
  type GeneratedProblem,
  type Pattern,
  type Step,
  generateCourse,
  generateProblem,
  isLectureStep,
  lessonSteps,
} from './generator'
import { KOMA_RULES_UNITS, komaRulesCourse } from './patterns/komaRules'
import { outeTsumiCourse } from './patterns/outeTsumi'
import { SON_WO_SHINAI_UNITS, sonWoShinaiCourse } from './patterns/sonWoShinai'
import { withPieces } from './pieces'
import type { UnitKind } from './review'
import { type Rng, createRng } from './rng'

/** 1章の問題の数 */
export const SKIP_TEST_POOL_SIZE = 36

/** 1章ぶんの決まり */
export interface SkipTestSpec {
  /** 章の名前（取り込みでコースを探す） */
  courseTitle: string
  /** 章の順（入門の第何章か。取り込みでは使わない。レポート用） */
  chapter: number
  /** 章のコースの定義（おさらいを入れたもの。局面が重ならないようにする） */
  course: CourseSpec
  /** ユニットの種類（sections と同じ順。P のユニットから型を取る） */
  units: UnitKind[]
}

/** 第2章「王手と詰み」のユニット（練習は「練習: 1手詰め①」だけ） */
export const OUTE_TSUMI_UNITS: UnitKind[] = ['L', 'L', 'P', 'L', 'L']

/** 公開する章（第1〜3章） */
export const SKIP_TEST_SPECS: SkipTestSpec[] = [
  { courseTitle: '駒とルール', chapter: 1, course: komaRulesCourse, units: KOMA_RULES_UNITS },
  { courseTitle: '王手と詰み', chapter: 2, course: outeTsumiCourse, units: OUTE_TSUMI_UNITS },
  { courseTitle: '損をしない', chapter: 3, course: sonWoShinaiCourse, units: SON_WO_SHINAI_UNITS },
]

/** 型1つと、そのレッスンで置いてよい駒 */
export interface SkipTestSource {
  pattern: Pattern
  pieces: PieceType[] | undefined
  sectionTitle: string
  lessonTitle: string
}

/**
 * 練習ユニットの指す問題の型（★を除く）
 *
 * 並びは、練習のレッスンを1つずつ順に回す（1つ目のレッスンの1問目、2つ目のレッスンの1問目、…、1つ目のレッスンの2問目、…）。
 * 問題の数が型の数より少なくても、どのレッスンの型も入るようにするため
 */
export function skipTestSources(spec: SkipTestSpec): SkipTestSource[] {
  if (spec.units.length !== spec.course.sections.length) {
    throw new Error(`${spec.courseTitle}: units とセクションの数が合わない`)
  }
  const byLesson = spec.course.sections.flatMap((section, u) =>
    spec.units[u] !== 'P'
      ? []
      : section.lessons.flatMap((lesson) =>
          lessonSteps(lesson)
            .filter((s): s is Pattern => !isLectureStep(s))
            .filter((p) => p.difficulty !== 1)
            .map((pattern) => ({
              pattern,
              pieces: lesson.pieces,
              sectionTitle: section.title,
              lessonTitle: lesson.title,
            })),
        ),
  )
  const lessons = [...new Set(byLesson.map((x) => `${x.sectionTitle}/${x.lessonTitle}`))].map(
    (key) => byLesson.filter((x) => `${x.sectionTitle}/${x.lessonTitle}` === key),
  )
  const out: SkipTestSource[] = []
  for (let i = 0; out.length < byLesson.length; i++) {
    for (const queue of lessons) if (queue[i]) out.push(queue[i])
  }
  return out
}

/** 作った1問（レポート・テスト用の情報つき） */
export interface SkipTestProblem extends GeneratedProblem {
  source: SkipTestSource
}

/**
 * 1章ぶんの問題を作る
 *
 * @param avoid 出してはいけない局面（コースのレッスンの局面）
 */
export function generateSkipTestPool(
  spec: SkipTestSpec,
  rng: Rng,
  avoid: ReadonlySet<string>,
  size = SKIP_TEST_POOL_SIZE,
): SkipTestProblem[] {
  const sources = skipTestSources(spec)
  if (sources.length === 0) throw new Error(`${spec.courseTitle}: 練習ユニットに指す問題がない`)
  const used = new Set<string>(avoid)
  const problems: SkipTestProblem[] = []
  let failures = 0
  for (let i = 0; problems.length < size; i++) {
    const source = sources[i % sources.length]
    try {
      const p = withPieces(source.pieces, () => generateProblem(source.pattern, rng, used))
      used.add(p.sfen)
      used.add(p.signature)
      problems.push({ ...p, source })
    } catch {
      // この型ではもう新しい局面が作れない: 次の型へ
      failures++
      if (failures > sources.length * 3) {
        throw new Error(`${spec.courseTitle}: ${size} 問を作れなかった（${problems.length} 問）`)
      }
    }
  }
  return problems
}

/**
 * 第1〜3章の問題をまとめて作る
 *
 * 章ごとに、コースのレッスン（同じシードで作ったもの）の局面を避ける。乱数は章ごとに seed から作り直す
 * （ほかの章を足したり変えたりしても、その章の問題は変わらない）
 *
 * @param generated 章のコースを同じシードで作った結果（なければここで作る）
 */
export function buildSkipTestPools(
  seed: number,
  generated: (spec: SkipTestSpec) => { lessons: GeneratedLesson[] } | undefined = () => undefined,
  specs: SkipTestSpec[] = SKIP_TEST_SPECS,
): { spec: SkipTestSpec; problems: SkipTestProblem[] }[] {
  return specs.map((spec) => {
    const course =
      generated(spec) ?? generateCourse(spec.course, createRng(seed), '2026-01-01T00:00:00.000Z')
    const avoid = new Set(course.lessons.flatMap((l) => l.problems.map((p) => p.sfen)))
    // 章ごとに別の乱数（章の番号で変える）
    const problems = generateSkipTestPool(spec, createRng(seed * 1000 + spec.chapter), avoid)
    return { spec, problems }
  })
}

/** 取り込みの形式（skipTestExport） */
export interface SkipTestExport {
  meta: { version: '1.0'; exportedAt: string; type: 'skipTest'; count: number }
  items: {
    courseTitle: string
    problems: {
      order: number
      sfen: string
      playerTurn: 'black'
      moveTree: Step[][]
      instruction: string
      patternId: string
      difficulty: Difficulty
    }[]
  }[]
}

/** 章ごとの問題を、取り込みの形式にまとめる */
export function toSkipTestExport(
  pools: { spec: SkipTestSpec; problems: SkipTestProblem[] }[],
  exportedAt: string,
): SkipTestExport {
  return {
    meta: { version: '1.0', exportedAt, type: 'skipTest', count: pools.length },
    items: pools.map(({ spec, problems }) => ({
      courseTitle: spec.courseTitle,
      problems: problems.map((p, i) => ({
        order: i + 1,
        sfen: p.sfen,
        playerTurn: p.playerTurn,
        moveTree: p.moveTree,
        instruction: p.instruction,
        patternId: p.patternId,
        difficulty: p.difficulty ?? 2,
      })),
    })),
  }
}

/** レポート（Markdown）: 章ごとの型の数と、問題の一覧 */
export function renderSkipTestReport(
  pools: { spec: SkipTestSpec; problems: SkipTestProblem[] }[],
  seed: number,
): string {
  const lines: string[] = [
    '# 飛び級テストの問題',
    '',
    `seed=${seed}。1章 ${SKIP_TEST_POOL_SIZE} 問。テストを始めるたびに、サーバーがこの中から10問を選ぶ。`,
    '',
  ]
  for (const { spec, problems } of pools) {
    lines.push(`## 第${spec.chapter}章「${spec.courseTitle}」（${problems.length} 問）`, '')
    const byPattern = new Map<string, number>()
    for (const p of problems) byPattern.set(p.patternId, (byPattern.get(p.patternId) ?? 0) + 1)
    lines.push(
      `型 ${byPattern.size} 種類: ${[...byPattern].map(([id, n]) => `${id}×${n}`).join('、')}`,
      '',
    )
    for (const [i, p] of problems.entries()) {
      const answers = p.moveTree.map((path) =>
        path.map((s) => (typeof s === 'string' ? s : s.move)).join(' '),
      )
      lines.push(
        `### 問${i + 1}（${'★'.repeat(p.difficulty ?? 2)} ${p.patternId}・${p.source.lessonTitle}）`,
        '',
        p.instruction,
        '',
        '```',
        p.diagram,
        '```',
        '',
        `SFEN: \`${p.sfen}\``,
        '',
        `正解: ${answers.join(' / ')}`,
        '',
      )
    }
  }
  return `${lines.join('\n')}\n`
}
