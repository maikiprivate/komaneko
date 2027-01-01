/**
 * おさらい（復習）レッスンを、コースの定義に差し込む
 *
 * 決めたこと（docs/designs/lesson-review.md）:
 * - 入れる場所: 解説ユニット（L）の、after レッスン目（既定 3）のあとに1つ。練習ユニット（P）には入れない
 * - 最初に「ここまでのおさらい」の要点スライドを1枚（ポイントカード。role: 'wrap'）。
 *   出題したユニットの要点（options.summaries に書いたもの）から3つを選ぶ。いちばん多く出したユニットから2つ、次のユニットから1つ
 * - 問題: 既定 8問（スライドと合わせて9ステップ。1レッスンは10ステップまで）。
 *   約6割を1つ前のユニット、約3割を2〜3つ前、約1割をそれより前から出す。
 *   クイズと盤の問題はだいたい半々（数のちがいは1まで）。まとまりごとに、少ない方の種類から割り当てる。
 *   ある種類が足りないときは、同じ種類を いまのユニットのそれまでのレッスン → 1つ前 → 2〜3つ前 → それより前 の順で探し、
 *   それでも足りなければ、もう一方の種類で埋める（ユニット1つ目は前がないので、そのユニットのそれまでのレッスンから出す）
 * - 並び: クイズ → 盤の問題 → クイズ … の交互
 * - 盤の問題は、元の問題と同じ型（Pattern）を入れておき、生成器が局面を新しく作る。
 *   元の問題と同じ局面は出さない（generateCourse が、コースの全レッスンの局面を避ける）。
 *   正解が一意かどうかは、ふつうの問題と同じ型の判定・検証・テストで確かめる
 * - 座学のクイズは、そのまま抜き出す。座学の説明（slide）は出さない（要点スライドは別に書く）
 * - おさらいのレッスンは kind = review。ハートを使わない（@komaneko/shared の lessonUsesHearts）
 *
 * 使い方（第2章以降でも同じ）:
 *   export const course = withReviewLessons(baseCourse, { units: ['L', 'L', 'P', ...], titles: {...} })
 *   units はセクションと同じ順のユニットの種類。乱数は使わない（どの問題を選ぶかはシードによらず同じ）
 */

import type { SlidePointIcon } from '@komaneko/shared'
import type { PieceType } from '../../src/lib/shogi/types'
import {
  type CourseSpec,
  type LessonStepSpec,
  type Pattern,
  isLectureStep,
  lessonSteps,
} from './generator'

/** ユニットの種類（L = 解説、P = 練習） */
export type UnitKind = 'L' | 'P'

export interface ReviewOptions {
  /** ユニットの種類（sections と同じ順） */
  units: UnitKind[]
  /** 何レッスン目のあとに入れるか（既定 3）。レッスンがこれより少ないユニットには入れない */
  after?: number
  /** おさらいを入れない解説ユニット（セクションの番号 0 始まり。もう6レッスンあるユニットなど） */
  skip?: number[]
  /** 1レッスンの問題の数（要点スライドを除く。既定 8。5〜8） */
  count?: number
  /** レッスン名（セクションの番号 0 始まり → 名前）。省略時は「おさらい」 */
  titles?: Record<number, string>
  /** ユニットの要点（セクションの番号 0 始まり → 要点）。おさらいの最初のスライドに使う。おさらいの出どころになるユニットには必ず書く */
  summaries: Record<number, UnitSummary>
}

/** 1つのユニットの要点（座学の説明から抜き出して短くまとめたもの） */
export interface UnitSummary {
  /** ポイントカードの大事な一文（そのユニットがいちばん多く出たときに使う） */
  headline: string
  /** 要点。大事な順に3つ以上。lesson はその要点を教えるレッスン（0 始まり。いまのユニットから出すときは、それまでのレッスンの要点だけ使う） */
  items: { icon: SlidePointIcon; title: string; text: string; lesson: number }[]
}

/** おさらいの1ステップの出どころ（レポート用） */
export interface ReviewSource {
  /** 元のユニット（セクション）の名前 */
  section: string
  /** 元のレッスンの名前 */
  lesson: string
  /** いまのユニットから数えて何ユニット前か（0 = いまのユニット） */
  back: number
  /** 要点スライド（おさらいの最初のステップ。section・lesson はおさらい自身） */
  summary?: true
}

/** おさらいのレッスンが持つ情報（CourseSpec のレッスンの review） */
export interface ReviewInfo {
  /** steps と同じ順の、出どころ */
  sources: ReviewSource[]
  /** steps と同じ順の、元のレッスンで置いてよかった駒（指す問題を作るときに使う） */
  pieces: (PieceType[] | undefined)[]
}

type SpecLesson = CourseSpec['sections'][number]['lessons'][number]

interface Candidate {
  step: LessonStepSpec
  source: ReviewSource
  pieces: PieceType[] | undefined
  /** 同じものを2回出さないための名前 */
  key: string
  /** 元のコースでの並び（古い順） */
  seq: number
}

const DEFAULT_AFTER = 3
const DEFAULT_COUNT = 8
/** 要点スライドの名前 */
export const REVIEW_SUMMARY_TITLE = 'ここまでのおさらい'
/** 1つ前・2〜3つ前・それより前 の割合 */
const RATIOS = [0.6, 0.3, 0.1] as const

/** 型か座学のステップの名前（同じものを2回出さない） */
function stepKey(step: LessonStepSpec): string {
  // 同じ問いでも、図や選択肢がちがえば別のクイズ（「光っているマスの名前は？」など）
  if (isLectureStep(step)) return `${step.type}:${JSON.stringify(step.content)}`
  return `move:${step.id}`
}

const isEasyPattern = (step: LessonStepSpec) =>
  !isLectureStep(step) && (step as Pattern).difficulty === 1

/** 1つのレッスンから、おさらいに使えるステップ（クイズと指す問題） */
function candidatesOf(
  lesson: SpecLesson,
  section: string,
  back: number,
  seqStart: number,
): Candidate[] {
  return lessonSteps(lesson)
    .filter((s) => !isLectureStep(s) || s.type === 'quiz')
    .map((step, i) => ({
      step,
      source: { section, lesson: lesson.title, back },
      pieces: lesson.pieces,
      key: stepKey(step),
      seq: seqStart + i,
    }))
}

/**
 * まとまり（バケツ）の中の並べ方: 指す問題とクイズを交互に、元のレッスンをまんべんなく。
 * まだほかのおさらいで使っていないもの → 使ったもの、やさしすぎる型（★。「どこへ動かしても正解」など）は最後
 */
function preferenceOrder(cands: Candidate[], usedKeys: ReadonlySet<string>): Candidate[] {
  const roundRobin = (xs: Candidate[]) => {
    const byLesson = new Map<string, Candidate[]>()
    for (const c of xs) {
      const k = `${c.source.section}/${c.source.lesson}`
      byLesson.set(k, [...(byLesson.get(k) ?? []), c])
    }
    const queues = [...byLesson.values()]
    const out: Candidate[] = []
    for (let i = 0; out.length < xs.length; i++) {
      for (const q of queues) if (q[i]) out.push(q[i])
    }
    return out
  }
  const rank = (c: Candidate) => (usedKeys.has(c.key) ? 2 : 0) + (isEasyPattern(c.step) ? 4 : 0)
  const groups = new Map<number, Candidate[]>()
  for (const c of cands) groups.set(rank(c), [...(groups.get(rank(c)) ?? []), c])
  const out: Candidate[] = []
  for (const r of [...groups.keys()].sort((a, b) => a - b)) {
    const g = groups.get(r) ?? []
    const moves = roundRobin(g.filter((c) => !isLectureStep(c.step)))
    const quizzes = roundRobin(g.filter((c) => isLectureStep(c.step)))
    while (moves.length || quizzes.length) {
      const m = moves.shift()
      if (m) out.push(m)
      const q = quizzes.shift()
      if (q) out.push(q)
    }
  }
  return out
}

/** 何問ずつ出すか（count を 6:3:1 に分ける。端数は新しい方に寄せる） */
export function reviewQuota(count: number): [number, number, number] {
  const prev = Math.round(count * RATIOS[0])
  const mid = Math.round(count * RATIOS[1])
  return [prev, mid, Math.max(0, count - prev - mid)]
}

type StepType = 'quiz' | 'move'
const typeOf = (c: Candidate): StepType => (isLectureStep(c.step) ? 'quiz' : 'move')

/**
 * まとまりごとの、クイズと盤の問題の数。まとまりの中で1問ずつ、それまでに少ない方の種類に割り当てる（同じならクイズ）
 * 例: 8問 = [5, 2, 1] → 1つ前 クイズ3・盤2、2〜3つ前 クイズ1・盤1、それより前 盤1（合わせて 4・4）
 */
export function reviewTypeQuota(count: number): Record<StepType, number>[] {
  const total = { quiz: 0, move: 0 }
  return reviewQuota(count).map((n) => {
    const q = { quiz: 0, move: 0 }
    for (let i = 0; i < n; i++) {
      const t: StepType = total.quiz <= total.move ? 'quiz' : 'move'
      q[t]++
      total[t]++
    }
    return q
  })
}

/**
 * ステップの並び: クイズ → 指す問題 → クイズ … の交互。指す問題は やさしい順（★ → ★★★）
 */
function arrange(picked: Candidate[]): Candidate[] {
  const quizzes = picked.filter((c) => isLectureStep(c.step)).sort((a, b) => a.seq - b.seq)
  const moves = picked
    .filter((c) => !isLectureStep(c.step))
    .sort(
      (a, b) =>
        ((a.step as Pattern).difficulty ?? 0) - ((b.step as Pattern).difficulty ?? 0) ||
        a.seq - b.seq,
    )
  const out: Candidate[] = []
  while (quizzes.length || moves.length) {
    const q = quizzes.shift()
    if (q) out.push(q)
    const m = moves.shift()
    if (m) out.push(m)
  }
  return out
}

/**
 * 要点スライド: 出したユニットを、出した数の多い順（同じなら近い順。いまのユニットは最後）に並べ、
 * 1つ目のユニットから要点2つ、2つ目から1つ（ユニットが1つなら3つ）
 */
function summarySlide(
  spec: CourseSpec,
  u: number,
  picked: Candidate[],
  summaries: Record<number, UnitSummary>,
  after: number,
): LessonStepSpec {
  const counts = new Map<number, number>()
  for (const c of picked) counts.set(c.source.back, (counts.get(c.source.back) ?? 0) + 1)
  const backs = [...counts.keys()].sort(
    (a, b) =>
      (a === 0 ? 1 : 0) - (b === 0 ? 1 : 0) || (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a - b,
  )
  const itemsOf = (back: number) => {
    const unit = u - back
    const summary = summaries[unit]
    if (!summary) throw new Error(`${spec.sections[unit].title}: おさらいの要点（summaries）がない`)
    return summary.items.filter((it) => back !== 0 || it.lesson < after)
  }
  const items = (
    backs.length === 1
      ? itemsOf(backs[0]).slice(0, 3)
      : [...itemsOf(backs[0]).slice(0, 2), ...itemsOf(backs[1]).slice(0, 1)]
  ).map(({ icon, title, text }) => ({ icon, title, text }))
  const headline = summaries[u - backs[0]].headline
  const names = backs.map((b) => `「${spec.sections[u - b].title.replace(/（.*）$/, '')}」`)
  return {
    type: 'slide',
    content: {
      title: REVIEW_SUMMARY_TITLE,
      body: `${names.join('')}から出すにゃ。思い出しながら解いてみるにゃ！`,
      layout: 'points',
      points: { headline, items },
    },
    role: 'wrap',
  } as LessonStepSpec
}

/** おさらいのレッスンを入れたコースの定義を返す（元の定義は変えない） */
export function withReviewLessons(spec: CourseSpec, options: ReviewOptions): CourseSpec {
  const {
    units,
    after = DEFAULT_AFTER,
    count = DEFAULT_COUNT,
    titles = {},
    summaries,
    skip = [],
  } = options
  if (units.length !== spec.sections.length) {
    throw new Error(
      `${spec.courseTitle}: units（${units.length}）とセクションの数（${spec.sections.length}）が合わない`,
    )
  }
  if (count < 5 || count > 8) throw new Error(`おさらいの問題の数は5〜8: ${count}`)

  // 元のコースの並び（古い順の番号）
  let seq = 0
  const seqStart = spec.sections.map((s) =>
    s.lessons.map((l) => {
      const start = seq
      seq += lessonSteps(l).length
      return start
    }),
  )
  const unitCandidates = (u: number, back: number, lessonCount?: number) =>
    spec.sections[u].lessons
      .slice(0, lessonCount)
      .flatMap((l, li) => candidatesOf(l, spec.sections[u].title, back, seqStart[u][li]))

  const usedKeys = new Set<string>()
  const sections = spec.sections.map((section, u) => {
    if (units[u] !== 'L' || section.lessons.length < after || skip.includes(u)) return section

    const range = (from: number, to: number) =>
      Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => to - i).filter((x) => x >= 0)
    const buckets = [range(u - 1, u - 1), range(u - 3, u - 2), range(0, u - 4)].map((us) =>
      us.flatMap((x) => unitCandidates(x, u - x)),
    )
    const current = unitCandidates(u, 0, after)

    const picked: Candidate[] = []
    const take = (cands: Candidate[], n: number, type?: StepType) => {
      const chosen = new Set(picked.map((c) => c.key))
      let left = n
      for (const c of preferenceOrder(cands, usedKeys)) {
        if (left <= 0) break
        if (chosen.has(c.key) || (type && typeOf(c) !== type)) continue
        picked.push(c)
        chosen.add(c.key)
        left--
      }
    }
    const typeQuota = reviewTypeQuota(count)
    typeQuota.forEach((q, i) => {
      take(buckets[i], q.quiz, 'quiz')
      take(buckets[i], q.move, 'move')
    })
    // 足りない分: 同じ種類を いまのユニットのそれまで → 1つ前 → 2〜3つ前 → それより前。それでもなければもう一方の種類
    const fallback = [current, ...buckets]
    for (const type of ['quiz', 'move'] as const) {
      const want = typeQuota.reduce((n, q) => n + q[type], 0)
      for (const cands of fallback) {
        take(cands, want - picked.filter((c) => typeOf(c) === type).length, type)
      }
    }
    for (const cands of fallback) take(cands, count - picked.length)
    if (picked.length < 5) {
      throw new Error(`${section.title}: おさらいに使えるステップが ${picked.length} 個しかない`)
    }
    for (const c of picked) usedKeys.add(c.key)

    const ordered = arrange(picked)
    const stepPieces = ordered.map((c) => c.pieces)
    const union = stepPieces.some((p) => p === undefined)
      ? undefined
      : [...new Set(stepPieces.flatMap((p) => p ?? []))]
    const title = titles[u] ?? 'おさらい'
    const review: SpecLesson = {
      title,
      kind: 'review',
      steps: [summarySlide(spec, u, picked, summaries, after), ...ordered.map((c) => c.step)],
      ...(union && { pieces: union }),
      review: {
        sources: [
          { section: section.title, lesson: title, back: 0, summary: true },
          ...ordered.map((c) => c.source),
        ],
        pieces: [undefined, ...stepPieces],
      },
    }
    const lessons = [...section.lessons]
    lessons.splice(after, 0, review)
    return { ...section, lessons }
  })
  return { ...spec, sections }
}
