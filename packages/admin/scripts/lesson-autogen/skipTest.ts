/**
 * 飛び級テストの問題（章ごとの蓄え）を作る
 *
 * 決めたこと（docs/designs/lesson-skip.md）:
 * - その章の練習ユニット（P）のレッスンに並んでいる、指す問題の型を使う（同じ型で局面を新しく作る）
 * - ★（やさしい型。「どこへ動かしても正解」など）は使わない
 * - 経験者だけが通れる難しさにする（オーナーの感想「簡単すぎる」「相手に取られるだけの問題がある」を受けて）:
 *   - 相手の応手まで読んで確かめられる型だけを使う（詰み・駒の損得・受け）。ルールを教えるだけの型
 *     （歩を打つ・成る・二歩・行き所など）は、相手の応手で損をすることがあるので使わない
 *   - 正解の手は、相手のいちばん良い応手のあとでも得をする（受けは損をしない）: material.ts の seqGain
 *   - まぎらわしい手がある局面だけにする（qualifySkipTestProblem）: 詰みは正解でない王手が3つ以上。
 *     駒の損得の問題は「取れそうに見えて損をする手」（取ると取り返されて損）が1つ以上。そのために、
 *     型の局面に「わな」の駒を足す（withTrapPieces）。いくつか作って、いちばんまぎらわしいものを選ぶ
 * - 置いてよい駒は、元のレッスンの決まり（pieces）のまま
 * - 型を順にくり返して、1章 SKIP_TEST_POOL_SIZE 問。コースのどのレッスンの局面とも、蓄えのほかの問題の局面・形とも重ならない
 * - 解説はテストでは出さないので、書き出さない（指示文は出す）
 *
 * 出力は skipTestExport 形式（管理画面の「飛び級」から取り込む。API の skipTestExportSchema）
 */

import { applyMove, getPossibleMoves } from '../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../src/lib/shogi/rules'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { BoardState, PieceType } from '../../src/lib/shogi/types'
import { type Placement, buildState, legalMoves } from './board'
import {
  type CourseSpec,
  type Difficulty,
  type GeneratedLesson,
  type GeneratedProblem,
  type Pattern,
  type Step,
  generateCourse,
  generatePlainProblem,
  isLectureStep,
  isLeveled,
  lessonSteps,
  replaceUnsound,
  stepMove,
} from './generator'
import { moveGain, seqGain } from './material'
import { KOMA_RULES_UNITS, komaRulesCourse } from './patterns/komaRules'
import { OUTE_TSUMI_UNITS, outeTsumiCourse } from './patterns/outeTsumi'
import { SON_WO_SHINAI_UNITS, sonWoShinaiCourse } from './patterns/sonWoShinai'
import { allowedTypes, withPieces } from './pieces'
import type { UnitKind } from './review'
import { type Rng, createRng } from './rng'
import { soundIssues, soundnessEnabled } from './soundness'
import { PIECE_VALUES } from './tactics'

/** 1章の問題の数 */
export const SKIP_TEST_POOL_SIZE = 36
/** 1問を作るときに、条件に合う局面が出るまで作り直す回数 */
const TRIES_PER_PROBLEM = 12
/** 1問につき、条件に合う局面をこれだけ集めて、いちばんまぎらわしいものを選ぶ */
const CANDIDATES = 2
/** 条件に合う局面が作れなかった回数がこれに達した型は、その章では使わない */
const SOURCE_GIVE_UP = 2

/** まぎらわしさ（取ると損をする手を重く数える） */
const confusion = (p: { decoys: number; traps: number }) => p.traps * 3 + p.decoys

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

/** 第2章「王手と詰み」のユニット（patterns/outeTsumi.ts。応用・実戦の型は飛び級テストに使わない） */
export { OUTE_TSUMI_UNITS }

/** 公開する章（第1〜3章） */
export const SKIP_TEST_SPECS: SkipTestSpec[] = [
  { courseTitle: '駒とルール', chapter: 1, course: komaRulesCourse, units: KOMA_RULES_UNITS },
  { courseTitle: '王手と詰み', chapter: 2, course: outeTsumiCourse, units: OUTE_TSUMI_UNITS },
  { courseTitle: '損をしない', chapter: 3, course: sonWoShinaiCourse, units: SON_WO_SHINAI_UNITS },
]

/**
 * 飛び級テストで使う型の種類（相手の応手まで読んで確かめられるもの）
 * - mate: 1手詰め（詰めば相手に応手はない）
 * - single: 1手で駒を取る型（駒の損得を読む）
 * - seq: 2手の型（両取り・追う・串刺しなど。2手目まで読む）
 * - defend: 受け（相手のねらいから守る）
 */
export type SkipTestKind = 'mate' | 'single' | 'seq' | 'defend'

/** 型の種類（null: テストに使わない。ルールを教えるだけの型など） */
export function skipTestKindOf(pattern: Pattern): SkipTestKind | null {
  if (pattern.id.startsWith('mate')) return 'mate'
  if (pattern.id.startsWith('defend-')) return 'defend'
  if (pattern.material === 'single') return 'single'
  if (pattern.material === 'seq') return 'seq'
  return null
}

/** まぎらわしい手（正解でない王手・駒を取る手）の最少数（詰みは正解でない王手が3つ以上、ほかは1つ以上。駒の損得の問題はわなも要る） */
export const SKIP_TEST_MIN_DECOYS: Record<SkipTestKind, number> = {
  mate: 3,
  single: 1,
  seq: 1,
  defend: 1,
}

/** 型1つと、そのレッスンで置いてよい駒 */
export interface SkipTestSource {
  pattern: Pattern
  kind: SkipTestKind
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
            .filter((p) => p.difficulty !== 1 && !isLeveled(p))
            .flatMap((pattern) => {
              const kind = skipTestKindOf(pattern)
              return kind ? [{ pattern, kind }] : []
            })
            .map(({ pattern, kind }) => ({
              pattern,
              kind,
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

/** わなの駒（取れそうに見えるが、取ると取り返されて損をする駒）と、それを守る駒 */
const TRAP_TARGETS: PieceType[] = ['kin', 'gin', 'kei', 'kyo', 'fu']
const TRAP_GUARDS: PieceType[] = ['fu', 'gin', 'kin']
/** わなを置く場所を探す回数 */
const TRAP_ATTEMPTS = 8

/**
 * 型の局面に「わな」を1組足す: 先手の駒が取れる位置に、それより安い後手の駒を置き、
 * そのとなりに、そのマスに利く後手の駒（歩・銀・金）を置く。
 * 取ると取り返されて損をする。正解は型の solve と駒の損得の確かめ（generateProblem）が、足した駒も入れて決め直す
 */
export function withTrapPieces(pattern: Pattern): Pattern {
  return {
    ...pattern,
    sample(rng) {
      const base = pattern.sample(rng)
      const trap = trapPlacements(base.placements, rng)
      return trap ? { ...base, placements: [...base.placements, ...trap] } : base
    },
  }
}

function trapPlacements(placements: Placement[], rng: Rng): Placement[] | null {
  const state = buildState(placements)
  const attackers = placements.filter((p) => p.owner === 'sente' && PIECE_VALUES[p.type] >= 3)
  const guards = allowedTypes(TRAP_GUARDS)
  if (attackers.length === 0 || guards.length === 0) return null
  const empty = (r: number, c: number) => r >= 0 && r < 9 && c >= 0 && c < 9 && !state.board[r][c]
  for (let attempt = 0; attempt < TRAP_ATTEMPTS; attempt++) {
    const s = rng.pick(attackers)
    const targets = allowedTypes(TRAP_TARGETS).filter((t) => PIECE_VALUES[t] < PIECE_VALUES[s.type])
    const squares = getPossibleMoves(state.board, s.pos, { type: s.type, owner: 'sente' }).filter(
      (t) => empty(t.row, t.col),
    )
    if (targets.length === 0 || squares.length === 0) continue
    const to = rng.pick(squares)
    const guardType = rng.pick(guards)
    // 守る駒: わなの駒のとなりの空きマスで、わなのマスに利く所
    const around = [-1, 0, 1].flatMap((dr) =>
      [-1, 0, 1].map((dc) => ({ row: to.row + dr, col: to.col + dc })),
    )
    const guardSquares = around.filter(
      (g) =>
        empty(g.row, g.col) &&
        !(g.row === to.row && g.col === to.col) &&
        getPossibleMoves(state.board, g, { type: guardType, owner: 'gote' }).some(
          (x) => x.row === to.row && x.col === to.col,
        ),
    )
    if (guardSquares.length === 0) continue
    const trap: Placement[] = [
      { type: rng.pick(targets), owner: 'gote', pos: to },
      { type: guardType, owner: 'gote', pos: rng.pick(guardSquares) },
    ]
    // 足した駒で先手の玉に王手がかかるなら足さない
    if (isCheck(buildState([...placements, ...trap]).board, 'sente')) continue
    return trap
  }
  return null
}

/** 作った1問（レポート・テスト用の情報つき） */
export interface SkipTestProblem extends GeneratedProblem {
  source: SkipTestSource
  /** まぎらわしい手の数（詰みは正解でない王手。ほかは正解でない、取る・王手・ねらう手） */
  decoys: number
  /** そのうち、相手に取られて損をする手の数 */
  traps: number
}

/** 飛び級テストに使えるかの判定（生成の側のルールで読む。テストはアプリのルールで同じことを確かめる） */
export interface SkipTestQuality {
  ok: boolean
  reason?: string
  decoys: number
  traps: number
}

const sameSquares = (a: string, b: string) => a.replace(/\+$/, '') === b.replace(/\+$/, '')

/**
 * 1問が飛び級テストに使えるか
 *
 * - 正解の手は、相手のいちばん良い応手のあとでも得をする（seqGain ≥ 1。受けは ≥ 0。詰みは読まない）
 * - まぎらわしい手が SKIP_TEST_MIN_DECOYS 以上。成る・成らないだけちがう手は除く。
 *   詰みは正解でない王手。ほかは、正解でない「駒を取る・王手をかける・動かした駒で相手の駒をねらう」手
 * - 駒の損得の問題（single・seq）は、そのうち相手に取られて損をする手（moveGain < 0）が1つ以上
 */
export function qualifySkipTestProblem(p: GeneratedProblem, kind: SkipTestKind): SkipTestQuality {
  const state: BoardState = { ...parseSfen(p.sfen), turn: 'sente' }
  const legal = legalMoves(state, 'sente')
  const answers = p.moveTree.map((path) => stepMove(path[0]))
  const correct = legal.filter((m) => answers.includes(m.sfen))
  const wrong = legal.filter((m) => !answers.some((a) => sameSquares(a, m.sfen)))
  const captures = (m: (typeof legal)[number]) => {
    const t = state.board[m.move.to.row][m.move.to.col]
    return m.move.type === 'move' && !!t && t.owner === 'gote'
  }
  const checks = (m: (typeof legal)[number]) => isCheck(applyMove(state, m.move).board, 'gote')
  // 動かした（打った）駒が、新しく相手の駒をねらう手（「取れそう」「ねらえそう」に見える）
  const aims = (m: (typeof legal)[number]) => {
    const after = applyMove(state, m.move)
    const piece = after.board[m.move.to.row][m.move.to.col]
    if (!piece) return false
    return getPossibleMoves(after.board, m.move.to, piece).some(
      (t) => after.board[t.row][t.col]?.owner === 'gote',
    )
  }
  // 詰みの問題は王手だけを数える（王手の候補の中から詰む手を探す）
  const active =
    kind === 'mate'
      ? wrong.filter(checks)
      : wrong.filter((m) => captures(m) || checks(m) || aims(m))
  const decoys = active.length
  // 取れそう・ねらえそうに見えて、相手に取られて損をする手
  const traps = kind === 'mate' ? 0 : active.filter((m) => moveGain(state, m) < 0).length
  const result = (reason?: string): SkipTestQuality => ({ ok: !reason, reason, decoys, traps })

  if (correct.length === 0) return result('正解の手が合法手にない')
  if (kind !== 'mate') {
    const low = Math.min(...correct.map((m) => seqGain(state, m)))
    const need = kind === 'defend' ? 0 : 1
    if (low < need) return result(`相手の応手を読むと得にならない（${low}）`)
  }
  if (decoys < SKIP_TEST_MIN_DECOYS[kind]) return result(`まぎらわしい手が少ない（${decoys}）`)
  if ((kind === 'single' || kind === 'seq') && traps === 0) {
    return result('取れそうに見えて損をする手がない')
  }
  return result()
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
  // 型ごとの、条件に合わなかった回数（多すぎる型は、その章では使わない）
  const misses = new Map<SkipTestSource, number>()
  let skipped = 0
  for (let i = 0; problems.length < size; i++) {
    const source = sources[i % sources.length]
    if ((misses.get(source) ?? 0) >= SOURCE_GIVE_UP) {
      if (++skipped > sources.length) {
        throw new Error(`${spec.courseTitle}: ${size} 問を作れなかった（${problems.length} 問）`)
      }
      continue
    }
    skipped = 0
    // 条件に合う局面をいくつか作り、いちばんまぎらわしいものを選ぶ
    // わなの駒を足した局面と、足さない局面（足すと型の条件に合わない型もある）を交互に試す
    const variants =
      source.kind === 'mate' ? [source.pattern] : [withTrapPieces(source.pattern), source.pattern]
    const found: SkipTestProblem[] = []
    const patternOf = new Map<SkipTestProblem, Pattern>()
    for (let tries = 0; tries < TRIES_PER_PROBLEM && found.length < CANDIDATES; tries++) {
      const pattern = variants[tries % variants.length]
      let p: GeneratedProblem
      try {
        p = withPieces(source.pieces, () => generatePlainProblem(pattern, rng, used))
      } catch {
        // この形ではもう新しい局面が作れない
        continue
      }
      used.add(p.sfen)
      const q = qualifySkipTestProblem(p, source.kind)
      if (q.ok) {
        const c = { ...p, source, decoys: q.decoys, traps: q.traps }
        found.push(c)
        patternOf.set(c, pattern)
      }
    }
    if (found.length === 0) {
      misses.set(source, (misses.get(source) ?? 0) + 1)
      continue
    }
    let best = found.reduce((a, b) => (confusion(b) > confusion(a) ? b : a))
    if (soundnessEnabled()) {
      best = soundBest(found, best, patternOf, source, used) ?? best
    }
    used.add(best.signature)
    problems.push(best)
  }
  return problems
}

/**
 * 問題の確かめ（soundness.ts）: いちばんまぎらわしい候補が確かめに落ちたら、確かめに通る候補を選ぶ。
 * どの候補も落ちたら、別の乱数で確かめに通る問題を作り直す（元の乱数の進み方は変えない）
 */
function soundBest(
  found: SkipTestProblem[],
  best: SkipTestProblem,
  patternOf: Map<SkipTestProblem, Pattern>,
  source: SkipTestSource,
  used: Set<string>,
): SkipTestProblem | null {
  const issuesOf = (c: SkipTestProblem) => soundIssues(patternOf.get(c) as Pattern, c)
  const issues = issuesOf(best)
  if (issues.length === 0) return null
  const ranked = [...found].sort((a, b) => confusion(b) - confusion(a))
  const ok = ranked.find((c) => issuesOf(c).length === 0)
  if (ok) return { ...ok, replaced: { sfen: best.sfen, signature: best.signature, issues } }
  for (const c of ranked) {
    const pattern = patternOf.get(c) as Pattern
    for (let k = 0; k < 4; k++) {
      let p: GeneratedProblem
      try {
        p = withPieces(source.pieces, () =>
          replaceUnsound(pattern, { ...c, sfen: `${c.sfen}#${k}` }, issues, used),
        )
      } catch {
        continue
      }
      const q = qualifySkipTestProblem(p, source.kind)
      if (q.ok) {
        return {
          ...p,
          source,
          decoys: q.decoys,
          traps: q.traps,
          replaced: { sfen: best.sfen, signature: best.signature, issues },
        }
      }
      used.add(p.sfen)
    }
  }
  throw new Error(`${source.lessonTitle}: 確かめに通る飛び級の問題を作れなかった`)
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
    // 問題の確かめで作り直した問題は、元の局面も避ける（作り直す前と同じ問題を選ぶため）
    const avoid = new Set(
      course.lessons.flatMap((l) =>
        l.problems.flatMap((p) => (p.replaced ? [p.sfen, p.replaced.sfen] : [p.sfen])),
      ),
    )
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
        `まぎらわしい手 ${p.decoys}（うち、取ると損をする手 ${p.traps}）`,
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
