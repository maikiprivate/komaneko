/**
 * 型（パターン）からレッスン問題を組み立てるエンジン
 *
 * 流れ（1問ごと）:
 *   1. 型の sample() でランダムに駒を置く（シード付き乱数）
 *   2. 共通チェック（行き場のない駒・二重配置など）
 *   3. 合法手を生成し、型の reject() で「教える目的に合わない局面」を捨てる
 *   4. 型の solve() で、合法手の中から正解手を選ぶ（手で書かない）
 *   5. テンプレート文で instruction / explanation を作る
 *
 * LLM は使わない。盤面も正解も、ここでの計算だけで決まる。
 */

import type {
  MoveHint,
  MoveStepContent,
  MoveTreeStep,
  QuizStepContent,
  SlideStepContent,
} from '@komaneko/shared'
import { applyMove } from '../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../src/lib/shogi/rules'
import type {
  BoardState,
  CapturedPieces,
  Move,
  PieceType,
  Position,
} from '../../src/lib/shogi/types'
import {
  type Placement,
  buildState,
  hasDeadPiece,
  hasDoublePawn,
  inBoard,
  legalMoves,
  renderBoard,
  toSfen,
} from './board'
import { difficultyIssues } from './difficulty'
import { checkSingle } from './material'
import { isAllowedPiece, piecesIn, withPieces } from './pieces'
import type { ReviewInfo, ReviewSource } from './review'
import { type Rng, createRng } from './rng'
import { type SoundCheck, soundIssues, soundnessEnabled } from './soundness'

/** moveTree の1手（SFEN の文字列か { move, instruction }。相手の手番には "pass" も書ける） */
export type Step = MoveTreeStep

/** 1手の SFEN（指示文つきの手からも取り出す） */
export function stepMove(step: Step): string {
  return typeof step === 'string' ? step : step.move
}

/** 難しさ（1 = ★ やさしい、2 = ★★ ふつう、3 = ★★★ むずかしい） */
export type Difficulty = 1 | 2 | 3

/**
 * 問題の段階（docs/plans/lesson-volume-up.md の4）
 * - basic: 教えたいことだけが盤にある（いままでの問題。省略時もこれ）
 * - applied（応用）: 同じ概念に、まぎれを1つ以上足す。候補の手12以上・「取れば正解」にしない・指示文が手を言わない
 * - real（実戦に近い）: 応用の条件に加えて、両方の玉がある実戦の形（囲い・終盤）か、2〜3手読む
 * applied・real の問題は、生成の中で「難しさの確かめ」（difficulty.ts）に通るものだけを採る
 */
export type Level = 'basic' | 'applied' | 'real'

/** 合法手1つ（Move と SFEN文字列） */
export interface LegalMove {
  move: Move
  sfen: string
}

/** 型の判定に渡す局面情報 */
export interface PatternContext {
  placements: Placement[]
  /** 先手の持ち駒 */
  hand: CapturedPieces
  /** 主役の駒（この型で教える駒）の位置 */
  subject: Position
  state: BoardState
  sfen: string
  /** 先手の全合法手 */
  legal: LegalMove[]
  /** 主役の駒の合法手 */
  subjectMoves: LegalMove[]
}

/** sample() の戻り値 */
export interface Sampled {
  placements: Placement[]
  subject: Position
  /** 先手の持ち駒（打つ型で使う） */
  hand?: CapturedPieces
  /** 後手の持ち駒（1手詰めで使う。合い駒に関わる） */
  goteHand?: CapturedPieces
  /** 型固有の情報（目標マスなど） */
  params?: Record<string, unknown>
}

/** 型の定義 */
export interface Pattern {
  /** 型のID（レポート用） */
  id: string
  /** 応用・実戦の難しさの確かめで、候補の手の数の下限（既定 difficulty.ts の MIN_CANDIDATES。両王手など手が少ない型だけ下げる） */
  minCandidates?: number
  /** 型の説明（レポート用） */
  description: string
  /** ランダムに駒を置く */
  sample(rng: Rng): Sampled
  /** 教える目的に合わなければ、不採用の理由を返す。合えば null */
  reject(ctx: PatternContext, params: Record<string, unknown>): string | null
  /** 正解の手順（moveTree）を合法手から選ぶ */
  solve(ctx: PatternContext, params: Record<string, unknown>): Step[][]
  instruction(ctx: PatternContext, params: Record<string, unknown>): string
  explanation(ctx: PatternContext, params: Record<string, unknown>, moveTree: Step[][]): string
  /**
   * ヒント（応用・実戦の型で書く）。答えの駒・升は言わず、見る場所と考え方だけ。
   * 書くと、アプリはヒントのボタンで答えの駒を光らせず、これを出す（lessonFullExport の content.hint）
   */
  hint?(ctx: PatternContext, params: Record<string, unknown>, moveTree: Step[][]): MoveHint
  /** 局面を作り直す回数の上限（省略時 3000。条件のきびしい応用・実戦の型で増やす） */
  maxAttempts?: number
  /** 盤面図で色を付けるマス（省略時は正解手の移動元・移動先から作る） */
  marks?(ctx: PatternContext, params: Record<string, unknown>, moveTree: Step[][]): BoardMarks
  /** 難しさ（レポート・viewer 用。lessonFullExport には出さない） */
  difficulty?: Difficulty
  /**
   * 段階（省略 = basic）。applied・real の型は、コースの乱数を進めずに、自分の乱数で局面を作る
   * （あとから足しても、ほかの問題が変わらないように。generateCourse）
   */
  level?: Level
  /**
   * 問題の意図（テスト用。lessonFullExport には出さない）
   * 2手の問題では、ゴールの条件と1手目の条件をここに書き、テストがアプリ側のルールで確かめる
   */
  meta?(ctx: PatternContext, params: Record<string, unknown>): unknown
  /**
   * 駒の損得が関わる型（material.ts）。
   *   - single: 正解の手がどれも、ほかのどの手より駒の損得で歩1枚分以上得（生成器が確かめる）
   *   - seq: 2手の問題。1手目・2手目とも同じ（seqPattern の中で確かめる）
   */
  material?: 'single' | 'seq'
  /**
   * 問題の「形」（同じレッスンで同じ形の問題を続けないため。省略時は SFEN）
   * reject() が null を返した後に呼ばれる
   */
  signature?(ctx: PatternContext, params: Record<string, unknown>): string
  /**
   * 問題の確かめ（soundness.ts。相手の最善の応手まで読んで、正解が損をしないか・ほかに良い手がないか）で見る項目。
   * 省略時は指示文のねらいから決める。false なら確かめない
   */
  soundness?: SoundCheck[] | false
  /**
   * 確かめに落ちた問題を作り直すときに使う、駒の置き方（省略時は sample）。
   * 相手の駒が逃げられないように駒を足すなど、確かめに通りやすい置き方にする
   */
  soundSample?(rng: Rng): Sampled
  /** 問題の確かめに足す、型ごとの条件（落ちたら理由を返す）。確かめが有効なときだけ呼ぶ */
  soundCheck?(
    ctx: PatternContext,
    params: Record<string, unknown>,
    moveTree: Step[][],
  ): string | null
}

/** 盤面図で色を付けるマス */
export interface BoardMarks {
  /** 動かす駒（打つ手なら持ち駒なので空） */
  from: Position[]
  /** 正解の行き先 */
  to: Position[]
  /** ねらう／取られる相手の駒 */
  targets: Position[]
}

/** 捨てた候補の例（レポート用） */
export interface RejectedExample {
  sfen: string
  reason: string
  diagram: string
  marks: BoardMarks
}

/** 生成された1問 */
export interface GeneratedProblem {
  patternId: string
  sfen: string
  playerTurn: 'black'
  moveTree: Step[][]
  instruction: string
  explanation: string
  /** ヒント（Pattern.hint。応用・実戦） */
  hint?: MoveHint
  /** 難しさ（レポート・viewer 用） */
  difficulty?: Difficulty
  /** 段階（applied・real のときだけ。レポートの【応用】【実戦】） */
  level?: Level
  /** 問題の意図（テスト用） */
  meta?: unknown
  /** 何回目の試行で採用されたか（レポート用） */
  attempts: number
  /** 不採用にした理由の集計（レポート用） */
  rejections: Record<string, number>
  /** 盤面図（正解の移動先に印付き） */
  diagram: string
  /** 盤面図で色を付けるマス */
  marks: BoardMarks
  /** 捨てた候補の最初の1つ（型の条件で捨てたもの。なければ undefined） */
  rejectedExample?: RejectedExample
  /** 問題の形（同じレッスンでの重なりの判定用） */
  signature: string
  /** 駒の損得が関わる型か（テスト用） */
  material?: 'single' | 'seq'
  /**
   * 問題の確かめ（soundness.ts）に落ちて作り直したとき、元の局面（同じ局面を後で出さないために覚えておく）
   */
  replaced?: { sfen: string; signature: string; issues: string[] }
  /** 型ごとの確かめ（Pattern.soundCheck）に落ちた理由 */
  soundExtra?: string
}

const MAX_ATTEMPTS = 3000

/** 駒の配置から、型の判定に渡す局面情報を作る */
export function buildContext(
  placements: Placement[],
  subject: Position,
  hand: CapturedPieces = {},
  goteHand: CapturedPieces = {},
): PatternContext {
  const state = buildState(placements, hand, goteHand)
  const legal = legalMoves(state, 'sente')
  const subjectMoves = legal.filter(
    (m) =>
      m.move.type === 'move' && m.move.from.row === subject.row && m.move.from.col === subject.col,
  )
  return { placements, hand, subject, state, sfen: toSfen(state), legal, subjectMoves }
}

/**
 * 型から1問を作る。条件に合う局面が見つからなければ例外
 *
 * 問題の確かめ（soundness.ts）が有効なとき（withSoundness の中）は、できた問題を確かめ、落ちたら
 * 別の乱数（型と局面から決める）で、確かめに通る問題を作り直す。元の乱数の進み方は変えないので、
 * ほかの問題は変わらない。
 */
export function generateProblem(
  pattern: Pattern,
  rng: Rng,
  /** 同じレッスンですでに使った局面・形（重ならないようにする） */
  used: Set<string> = new Set(),
): GeneratedProblem {
  const p = generateProblemWith(pattern, rng, used, false)
  if (!soundnessEnabled() || pattern.soundness === false) return p
  const issues = soundIssues(pattern, p)
  if (issues.length === 0) return p
  return replaceUnsound(pattern, p, issues, used)
}

/** 型から1問を作る（問題の確かめはしない。飛び級テストは、候補を集めてから確かめるのでこちらを使う） */
export function generatePlainProblem(
  pattern: Pattern,
  rng: Rng,
  used: Set<string> = new Set(),
): GeneratedProblem {
  return generateProblemWith(pattern, rng, used, false)
}

/** 確かめに落ちた問題 p を、確かめに通る問題に作り直す */
export function replaceUnsound(
  pattern: Pattern,
  p: GeneratedProblem,
  issues: string[],
  used: Set<string>,
): GeneratedProblem {
  const side = createRng(hashString(`${pattern.id}|${p.sfen}`))
  const avoid = new Set([...used, p.sfen, p.signature])
  const q = generateProblemWith(pattern, side, avoid, true)
  return { ...q, replaced: { sfen: p.sfen, signature: p.signature, issues } }
}

/** 応用・実戦の型か */
export function isLeveled(pattern: Pick<Pattern, 'level'>): boolean {
  return pattern.level === 'applied' || pattern.level === 'real'
}

/** 文字列から乱数の種を作る（FNV-1a） */
export function hashString(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h
}

/** 型から1問を作る。sound なら問題の確かめ（soundness.ts）に通るものだけを採る */
function generateProblemWith(
  pattern: Pattern,
  rng: Rng,
  used: Set<string>,
  sound: boolean,
): GeneratedProblem {
  const rejections: Record<string, number> = {}
  let rejectedExample: RejectedExample | undefined
  const reject = (reason: string) => {
    rejections[reason] = (rejections[reason] ?? 0) + 1
  }

  const maxAttempts = pattern.maxAttempts ?? MAX_ATTEMPTS
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const sample = sound && pattern.soundSample ? pattern.soundSample : pattern.sample
    const { placements, subject, hand = {}, goteHand = {}, params = {} } = sample(rng)

    // 共通チェック
    if (placements.some((p) => !inBoard(p.pos))) {
      reject('盤の外に駒を置こうとした')
      continue
    }
    const keys = placements.map((p) => `${p.pos.row},${p.pos.col}`)
    if (new Set(keys).size !== keys.length) {
      reject('同じマスに駒が重なった')
      continue
    }
    if (hasDeadPiece(placements)) {
      reject('行き場のない駒がある')
      continue
    }
    if (hasDoublePawn(placements)) {
      reject('同じ筋に歩が2枚ある（二歩）')
      continue
    }
    const pieceTypes = [
      ...placements.map((p) => p.type),
      ...Object.keys(hand),
      ...Object.keys(goteHand),
    ] as PieceType[]
    if (!pieceTypes.every(isAllowedPiece)) {
      reject('まだ習っていない駒がある')
      continue
    }
    const kings = (owner: string) =>
      placements.filter((p) => p.type === 'ou' && p.owner === owner).length
    if (kings('sente') > 1 || kings('gote') > 1) {
      reject('玉が2枚ある')
      continue
    }

    const ctx = buildContext(placements, subject, hand, goteHand)
    if (ctx.legal.length === 0) {
      reject('先手に合法手がない')
      continue
    }
    const { state, legal } = ctx
    if (isCheck(state.board, 'gote')) {
      // 先手の番なのに相手の玉が王手されている（ありえない局面）
      reject('相手の玉が王手されたまま先手の番になっている')
      continue
    }
    if (used.has(ctx.sfen)) {
      reject('同じレッスンで同じ局面がすでに出ている')
      continue
    }

    const reason = pattern.reject(ctx, params)
    if (reason) {
      reject(reason)
      if (!rejectedExample) {
        const marks = pattern.marks?.(ctx, params, []) ?? { from: [], to: [], targets: [] }
        rejectedExample = { sfen: ctx.sfen, reason, diagram: renderBoard(state, marks.to), marks }
      }
      continue
    }
    const signature = pattern.signature?.(ctx, params) ?? ctx.sfen
    if (used.has(signature)) {
      reject('同じレッスンに同じ形の問題がすでにある')
      continue
    }

    const moveTree = pattern.solve(ctx, params)
    if (moveTree.length === 0 || moveTree.some((seq) => seq.length === 0)) {
      reject('正解手が作れなかった')
      continue
    }
    if (isLeveled(pattern)) {
      const hard = difficultyIssues(
        ctx,
        moveTree,
        pattern.instruction(ctx, params),
        pattern.minCandidates,
      )
      if (hard.length > 0) {
        reject(`難しさの確かめに落ちた（${hard[0]}）`)
        continue
      }
    }

    if (moveTree.some((seq) => reachesUnlearned(state, seq))) {
      reject('手順を進めると、まだ習っていない駒が出る')
      continue
    }

    if (pattern.material === 'single') {
      const check = checkSingle(state, legal, new Set(moveTree.map((seq) => stepMove(seq[0]))))
      if (!check.ok) {
        reject(check.reason ?? '駒の損得が合わない')
        continue
      }
    }

    const firstMoves = moveTree.map((seq) => {
      const first = legal.find((m) => m.sfen === stepMove(seq[0]))
      if (!first) throw new Error(`solve() が合法手以外を返した: ${stepMove(seq[0])}`)
      return first.move
    })
    const targets = firstMoves.map((m) => m.to)
    const marks: BoardMarks = pattern.marks?.(ctx, params, moveTree) ?? {
      from: firstMoves.flatMap((m) => (m.type === 'move' ? [m.from] : [])),
      to: targets,
      targets: targets.filter((p) => state.board[p.row][p.col]?.owner === 'gote'),
    }

    const problem: GeneratedProblem = {
      patternId: pattern.id,
      sfen: ctx.sfen,
      playerTurn: 'black',
      moveTree,
      instruction: pattern.instruction(ctx, params),
      explanation: pattern.explanation(ctx, params, moveTree),
      ...(pattern.hint && { hint: pattern.hint(ctx, params, moveTree) }),
      difficulty: pattern.difficulty,
      ...(isLeveled(pattern) && { level: pattern.level }),
      meta: pattern.meta?.(ctx, params),
      attempts: attempt,
      rejections,
      diagram: renderBoard(state, targets),
      marks,
      rejectedExample,
      signature,
      ...(pattern.material && { material: pattern.material }),
    }
    if (pattern.soundCheck && soundnessEnabled()) {
      const extra = pattern.soundCheck(ctx, params, moveTree)
      if (extra) problem.soundExtra = extra
    }
    if (sound) {
      const issues = soundIssues(pattern, problem)
      if (issues.length > 0) {
        reject(`問題の確かめに落ちた（${issues[0]}）`)
        continue
      }
    }
    return problem
  }

  const top = Object.entries(rejections)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([reason, n]) => `${reason}(${n})`)
    .join(', ')
  throw new Error(
    `型 ${pattern.id}: ${maxAttempts}回試しても条件に合う局面が見つからなかった: ${top}`,
  )
}

/** 生成スクリプトの出力（lessonFullExport 形式） */
export interface LessonFullExport {
  meta: { version: string; exportedAt: string; type: 'lesson'; count: number }
  items: {
    /** 変わらない目印（stableKeys.ts の withStableKeys が付ける） */
    key?: string
    order: number
    title: string
    description: string
    status: 'draft'
    sections: {
      key?: string
      order: number
      title: string
      lessons: {
        key?: string
        order: number
        title: string
        /** おさらいのレッスンだけ書く（省略 = normal） */
        kind?: 'review'
        problems: {
          order: number
          sfen: string
          playerTurn: 'black'
          moveTree: Step[][]
          instruction: string
          explanation: string
          /** 説明・クイズのときだけ書く（指す問題は省略 = move） */
          type?: 'slide' | 'quiz'
          /** 説明・クイズの中身。指す問題はヒント（応用・実戦）だけ */
          content?: SlideStepContent | QuizStepContent | MoveStepContent
        }[]
      }[]
    }[]
  }[]
}

export interface LessonSpec {
  courseOrder: number
  courseTitle: string
  courseDescription: string
  sectionTitle: string
  lessonTitle: string
  patterns: Pattern[]
}

/** 型の並びから1レッスンを作り、lessonFullExport 形式にまとめる */
export function generateLesson(
  spec: LessonSpec,
  rng: Rng,
  exportedAt: string,
): { data: LessonFullExport; problems: GeneratedProblem[] } {
  const problems = spec.patterns.map((pattern) => generateProblem(pattern, rng))

  const data: LessonFullExport = {
    meta: { version: '1.0', exportedAt, type: 'lesson', count: 1 },
    items: [
      {
        order: spec.courseOrder,
        title: spec.courseTitle,
        description: spec.courseDescription,
        status: 'draft',
        sections: [
          {
            order: 1,
            title: spec.sectionTitle,
            lessons: [
              {
                order: 1,
                title: spec.lessonTitle,
                problems: problems.map((p, i) => ({
                  order: i + 1,
                  sfen: p.sfen,
                  playerTurn: p.playerTurn,
                  moveTree: p.moveTree,
                  instruction: p.instruction,
                  explanation: p.explanation,
                })),
              },
            ],
          },
        ],
      },
    ],
  }
  return { data, problems }
}

/** 1コースに複数のセクション・レッスンを持たせる定義 */
export interface CourseSpec {
  courseOrder: number
  courseTitle: string
  courseDescription: string
  sections: {
    title: string
    lessons: {
      title: string
      /** 指す問題の型（steps を書いたときは書かない） */
      patterns?: Pattern[]
      /** 盤に置いてよい駒（自分・相手・持ち駒。省略時は制限なし。pieces.ts） */
      pieces?: PieceType[]
      /**
       * 座学のステップ（説明・クイズ）。指す問題（patterns）より前に、この順で並べる。
       * patterns が空なら座学だけのレッスン（ハートを使わない）。docs/designs/lesson-lecture-steps.md
       */
      lecture?: LectureStep[]
      /**
       * 説明・クイズ・指す問題を好きな順で混ぜた並び。書いたときは lecture・patterns を書かない。
       * 指す問題はこの順で作る（乱数の使い方は patterns に並べたときと同じ）
       */
      steps?: LessonStepSpec[]
      /**
       * おさらい（復習）のレッスン。ハートを使わない。withReviewLessons（review.ts）が作る。
       * 指す問題は元の問題と同じ型で局面を作り直す（コースのほかのレッスンと同じ局面は出さない）
       */
      kind?: 'review'
      /** おさらいのステップの出どころと、ステップごとの置いてよい駒（kind = review のとき） */
      review?: ReviewInfo
    }[]
  }[]
}

/** レッスンの1ステップの定義（座学のステップか、指す問題の型） */
export type LessonStepSpec = LectureStep | Pattern

export function isLectureStep(step: LessonStepSpec): step is LectureStep {
  return 'type' in step && (step.type === 'slide' || step.type === 'quiz')
}

/** レッスンのステップの並び（steps がなければ 座学 → 指す問題） */
export function lessonSteps(lesson: CourseSpec['sections'][number]['lessons'][number]) {
  if (lesson.steps && (lesson.lecture || lesson.patterns)) {
    throw new Error(`${lesson.title}: steps と lecture・patterns は一緒に書けない`)
  }
  return lesson.steps ?? [...(lesson.lecture ?? []), ...(lesson.patterns ?? [])]
}

/** 座学のステップ1つ（盤面も文も手で書く。乱数は使わない） */
export type LectureStep =
  | { type: 'slide'; content: SlideStepContent }
  | { type: 'quiz'; content: QuizStepContent }

/** 盤の図がないステップの sfen（取り込みの形式では sfen が必須のため。空の盤） */
export const LECTURE_EMPTY_SFEN = '9/9/9/9/9/9/9/9/9 b - 1'

/** 座学のステップを lessonFullExport の1問にする */
export function lectureToExport(step: LectureStep, order: number) {
  return {
    order,
    sfen: step.content.diagram?.sfen ?? LECTURE_EMPTY_SFEN,
    playerTurn: 'black' as const,
    moveTree: [] as Step[][],
    instruction: '',
    explanation: '',
    type: step.type,
    content: step.content,
  }
}

/** 手順を進めたあとの局面に、いま置いてよくない駒（相手が成った駒など）が出るか */
function reachesUnlearned(state: BoardState, seq: Step[]): boolean {
  let s = state
  for (const [i, step] of seq.entries()) {
    const player = i % 2 === 0 ? 'sente' : 'gote'
    const turn = { ...s, turn: player } as BoardState
    const m = legalMoves(turn, player).find((x) => x.sfen === stepMove(step))
    if (!m) return false
    s = applyMove(turn, m.move)
    if (![...piecesIn(s)].every(isAllowedPiece)) return true
  }
  return false
}

/** 生成した1レッスン分（レポート用） */
export interface GeneratedLesson {
  sectionTitle: string
  lessonTitle: string
  patterns: Pattern[]
  /** 座学のステップ（指す問題より前に並ぶ） */
  lecture: LectureStep[]
  problems: GeneratedProblem[]
  /** ステップの並び（lecture・problems の何番目か） */
  order: { kind: 'lecture' | 'move'; index: number }[]
  /** おさらいのレッスン */
  kind?: 'review'
  /** おさらいのステップの出どころ（order と同じ順） */
  sources?: ReviewSource[]
}

/**
 * コース定義から、複数レッスンをまとめた lessonFullExport を作る
 *
 * おさらいのレッスン（kind = review）は、ほかのレッスンをすべて作ってから、続きの乱数で作る。
 * そのため、おさらいを足しても、ほかのレッスンの問題は変わらない。
 * おさらいの指す問題は、コースのほかのレッスンで出た局面を避ける（同じ問題の丸写しにしない）。
 */
export function generateCourse(
  spec: CourseSpec,
  rng: Rng,
  exportedAt: string,
): { data: LessonFullExport; lessons: GeneratedLesson[] } {
  type SpecLesson = CourseSpec['sections'][number]['lessons'][number]
  const flat = spec.sections.flatMap((section) =>
    section.lessons.map((lesson) => ({ section, lesson })),
  )
  const courseSfens = new Set<string>()
  const leveledSfens = new Set<string>()

  const build = ({ section, lesson }: { section: { title: string }; lesson: SpecLesson }) => {
    const steps = lessonSteps(lesson)
    const isReview = lesson.kind === 'review'
    if (isReview && lesson.review && lesson.review.sources.length !== steps.length) {
      throw new Error(`${lesson.title}: review.sources と steps の数が合わない`)
    }
    const used = new Set<string>(isReview ? courseSfens : [])
    const problems: GeneratedProblem[] = []
    for (const [i, step] of steps.entries()) {
      if (isLectureStep(step)) continue
      const pieces = isReview && lesson.review ? lesson.review.pieces[i] : lesson.pieces
      // 応用・実戦の型は、コースの乱数を進めない（足しても、いままでの問題が変わらない）。
      // 自分の乱数は、コースのシードと「セクション/レッスン/何ステップ目」から決める
      const own = isLeveled(step)
        ? createRng(hashString(`${rng.seed ?? 0}|${section.title}/${lesson.title}/${i}`))
        : rng
      // 応用・実戦は、コースのほかの応用・実戦とも同じ局面を出さない（いままでの問題の作り方は変えない）
      const avoid = isLeveled(step) ? new Set([...used, ...leveledSfens]) : used
      const p = withPieces(pieces, () => generateProblem(step, own, avoid))
      if (isLeveled(step)) {
        leveledSfens.add(p.sfen)
        if (p.replaced) leveledSfens.add(p.replaced.sfen)
      }
      used.add(p.sfen)
      used.add(p.signature)
      if (p.replaced) {
        used.add(p.replaced.sfen)
        used.add(p.replaced.signature)
      }
      problems.push(p)
    }
    if (!isReview) {
      for (const p of problems) {
        courseSfens.add(p.sfen)
        if (p.replaced) courseSfens.add(p.replaced.sfen)
      }
    }
    // 並び（座学の何番目か・指す問題の何番目か）
    let nl = 0
    let np = 0
    const order = steps.map((s) =>
      isLectureStep(s)
        ? { kind: 'lecture' as const, index: nl++ }
        : { kind: 'move' as const, index: np++ },
    )
    const generated: GeneratedLesson = {
      sectionTitle: section.title,
      lessonTitle: lesson.title,
      patterns: steps.filter((s): s is Pattern => !isLectureStep(s)),
      lecture: steps.filter(isLectureStep),
      problems,
      order,
      ...(isReview && { kind: 'review' as const }),
      ...(isReview && lesson.review && { sources: lesson.review.sources }),
    }
    return generated
  }

  // ふつうのレッスン → おさらいのレッスン の順に作る
  const built = new Map<number, GeneratedLesson>()
  for (const [i, x] of flat.entries()) if (x.lesson.kind !== 'review') built.set(i, build(x))
  for (const [i, x] of flat.entries()) if (x.lesson.kind === 'review') built.set(i, build(x))
  const lessons = flat.map((_, i) => built.get(i) as GeneratedLesson)

  let k = 0
  const sections = spec.sections.map((section, si) => ({
    order: si + 1,
    title: section.title,
    lessons: section.lessons.map((lesson, li) => {
      const g = lessons[k++]
      return {
        order: li + 1,
        title: lesson.title,
        ...(lesson.kind === 'review' && { kind: 'review' as const }),
        problems: g.order.map((o, i) => {
          if (o.kind === 'lecture') return lectureToExport(g.lecture[o.index], i + 1)
          const p = g.problems[o.index]
          return {
            order: i + 1,
            sfen: p.sfen,
            playerTurn: p.playerTurn,
            moveTree: p.moveTree,
            instruction: p.instruction,
            explanation: p.explanation,
            ...(p.hint && { content: { hint: p.hint } }),
          }
        }),
      }
    }),
  }))
  const data: LessonFullExport = {
    meta: { version: '1.0', exportedAt, type: 'lesson', count: 1 },
    items: [
      {
        order: spec.courseOrder,
        title: spec.courseTitle,
        description: spec.courseDescription,
        status: 'draft',
        sections,
      },
    ],
  }
  return { data, lessons }
}
