/**
 * 座学の決まり（オーナー決定 2026-12-29）
 *
 * 1. 新しいことを説明したら、その直後にクイズを2〜3問置く。同じ問いのくり返しではなく、盤面や聞き方を変える。
 *    「新しいことの説明」は role: 'wrap'（あいさつ・まとめの一言）でない説明。説明が2つ続くのは、wrap を含むときだけ
 * 2. 1レッスンは5〜10ステップ。長くなるときはレッスンを分ける（1ユニットは4〜6レッスン）
 * 3. クイズの正解の位置が偏らないようにする（balanceAnswers で、コース全体の正解の位置を順にずらす）
 *
 * checkLectureRules はテストから使う（アプリのルールは使わない、並びだけの確かめ）。
 */

import type { CourseSpec, LessonStepSpec } from './generator'
import { isLectureStep } from './generator'
import type { FactStep, LectureFact } from './patterns/komaRulesDiagram'

export const MIN_STEPS = 5
export const MAX_STEPS = 10
export const MIN_QUIZZES_AFTER = 2
export const MAX_QUIZZES_AFTER = 3

/** 事実のうち、選択肢ごとに1つずつ並んだ配列（選択肢を並べ替えるときに一緒に並べ替える） */
const PER_CHOICE: Partial<Record<LectureFact['kind'], string>> = {
  'which-piece': 'pieces',
  'reach-count': 'counts',
  'drop-files': 'files',
  'drop-ranks': 'ranks',
  'piece-at': 'squares',
  'mate-choice': 'moves',
  'evasion-kinds': 'kinds',
  'escape-choice': 'squares',
  'legal-choice': 'moves',
  'value-choice': 'pieces',
  'gain-choice': 'moves',
  'himo-choice': 'squares',
  'hanging-choice': 'squares',
  'fork-choice': 'moves',
  'skewer-choice': 'moves',
  'opening-choice': 'moves',
  castle: 'castles',
  attackers: 'counts',
  'yose-choice': 'moves',
  'king-escapes': 'counts',
  'mate3-choice': 'moves',
  'senpo-choice': 'moves',
  'rook-file': 'files',
  'castle-shape': 'castles',
}

/** クイズの正解を target 番目に動かす（ほかの選択肢の順はそのまま。事実の配列も同じに並べ替える） */
export function moveAnswer(step: FactStep, target: number): FactStep {
  if (step.type !== 'quiz') return step
  const { choices, answerIndex } = step.content
  const rest = choices.map((_, i) => i).filter((i) => i !== answerIndex)
  const order = [...rest.slice(0, target), answerIndex, ...rest.slice(target)]
  const reorder = <T>(xs: T[]) => order.map((i) => xs[i])
  let fact = step.fact
  const key = fact && PER_CHOICE[fact.kind]
  if (fact && key) {
    const arr = (fact as unknown as Record<string, unknown[]>)[key]
    if (arr.length !== choices.length)
      throw new Error(`${step.content.question}: 事実の ${key} の数が選択肢と合わない`)
    fact = { ...fact, [key]: reorder(arr) } as LectureFact
  }
  return {
    ...step,
    content: { ...step.content, choices: reorder(choices), answerIndex: target },
    ...(fact && { fact }),
  }
}

/** 選択肢の数ごとの、正解の位置の順番（コースの頭から順に使う） */
const CYCLE: Record<number, number[]> = {
  2: [1, 0],
  3: [1, 2, 0],
  4: [2, 0, 3, 1],
}

/** コース全体のクイズの正解の位置を、選択肢の数ごとに順にずらして偏らないようにする */
export function balanceAnswers(spec: CourseSpec): CourseSpec {
  const counter = new Map<number, number>()
  const place = (step: LessonStepSpec): LessonStepSpec => {
    if (!isLectureStep(step) || step.type !== 'quiz') return step
    const n = step.content.choices.length
    const cycle = CYCLE[n]
    if (!cycle) throw new Error(`選択肢が ${n} 個のクイズは扱えない: ${step.content.question}`)
    const c = counter.get(n) ?? 0
    counter.set(n, c + 1)
    return moveAnswer(step as FactStep, cycle[c % cycle.length])
  }
  return {
    ...spec,
    sections: spec.sections.map((section) => ({
      ...section,
      lessons: section.lessons.map((lesson) => ({
        ...lesson,
        ...(lesson.steps && { steps: lesson.steps.map(place) }),
        ...(lesson.lecture && { lecture: lesson.lecture.map((s) => place(s) as FactStep) }),
      })),
    })),
  }
}

const kindOf = (s: LessonStepSpec): 'teach' | 'wrap' | 'quiz' | 'move' => {
  if (!isLectureStep(s)) return 'move'
  if (s.type === 'quiz') return 'quiz'
  return (s as FactStep).role === 'wrap' ? 'wrap' : 'teach'
}

/**
 * 1レッスンの並びが決まりに合っているか。合わなければ理由
 * - 新しいことの説明（teach）の直後（wrap の説明をはさんでもよい）にクイズが2〜3問続く
 * - 説明が続くときに、teach は1つまで
 * - teach の後のクイズは、問い・盤の図・選択肢の組が同じものをくり返さない
 */
export function checkLessonSteps(title: string, steps: LessonStepSpec[]): string[] {
  const errors: string[] = []
  const kinds = steps.map(kindOf)
  for (let i = 0; i < steps.length; i++) {
    if (kinds[i] !== 'teach') continue
    // 説明の並び（teach の前後の wrap も含む）の終わり
    let j = i + 1
    while (j < steps.length && (kinds[j] === 'wrap' || kinds[j] === 'teach')) {
      if (kinds[j] === 'teach')
        errors.push(`${title}: 新しいことの説明が2つ続く（${i + 1}・${j + 1}番目）`)
      j++
    }
    let q = 0
    while (j + q < steps.length && kinds[j + q] === 'quiz') q++
    if (q < MIN_QUIZZES_AFTER || q > MAX_QUIZZES_AFTER) {
      errors.push(`${title}: ${i + 1}番目の説明の直後のクイズが${q}問（2〜3問にする）`)
    }
    const keys = steps
      .slice(j, j + q)
      .map((s) =>
        isLectureStep(s) && s.type === 'quiz'
          ? JSON.stringify([s.content.question, s.content.diagram ?? null, s.content.choices])
          : '',
      )
    if (new Set(keys).size !== keys.length)
      errors.push(`${title}: ${i + 1}番目の説明の後に同じクイズがある`)
  }
  return errors
}

/**
 * クイズの正解の位置が偏っていないか。偏っていれば理由
 * 選択肢の数ごとに、どの位置も「均等な割合 ± 15%」に入る（その数のクイズが6問以上あるとき）
 */
export function checkAnswerBalance(
  quizzes: { choices: string[]; answerIndex: number }[],
): string[] {
  const errors: string[] = []
  const byN = new Map<number, number[]>()
  for (const q of quizzes) {
    const counts = byN.get(q.choices.length) ?? new Array(q.choices.length).fill(0)
    counts[q.answerIndex]++
    byN.set(q.choices.length, counts)
  }
  for (const [n, counts] of byN) {
    const total = counts.reduce((a, b) => a + b, 0)
    if (total < 6) continue
    counts.forEach((c, i) => {
      const share = c / total
      if (Math.abs(share - 1 / n) > 0.15) {
        errors.push(`選択肢${n}個のクイズ: 正解が${i + 1}番目のものが ${c}/${total}`)
      }
    })
  }
  return errors
}
