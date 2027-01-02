/**
 * レッスンの「対局」ステップ（駒猫とのミニ対局）の型と検査
 *
 * 決まった局面から、目的（詰ます・駒を取る・守りきる・マスへ・形を作る）を手数の上限までに果たす。
 * 駒猫（CPU）は段（はじめて・やさしい・ふつう）と、手のしぼり（動かしてよい駒・はじめの決まった手）で決める。
 *
 * - 局面は LessonProblem.sfen（手番はあなたの側）。あなたの側は LessonProblem.playerTurn（black / white）と
 *   content.playerSide の両方に書く（古いアプリ・管理画面の一覧が playerTurn を見るため）
 * - moveTree は空の配列にする。古いアプリは知らない種類を「指す問題」とみなし、手順がないので黙ってとばす
 * - 盤の正しさ・目的が果たせるか（お手本の手順）は、将棋のルールを持つアプリ・管理画面の側で確かめる
 *   （packages/app/lib/lesson/match/）。ここは形だけを見る
 *
 * 詳細: docs/designs/lesson-match.md
 */

import type { MoveHint } from './lessonStep.js'

// =============================================================================
// 型
// =============================================================================

/** 目的の種類 */
export const MATCH_GOAL_TYPES = ['mate', 'capture', 'survive', 'reach', 'shape'] as const
export type MatchGoalType = (typeof MATCH_GOAL_TYPES)[number]

/** 目的の種類の表示名 */
export const MATCH_GOAL_LABELS: Record<MatchGoalType, string> = {
  mate: '詰ます',
  capture: '駒を取る',
  survive: '守りきる',
  reach: 'マスへ・成る',
  shape: '形を作る',
}

/** 目的・手のしぼりに書く駒（成り駒は元の駒として数える） */
export const MATCH_PIECES = ['fu', 'kyo', 'kei', 'gin', 'kin', 'kaku', 'hi', 'ou'] as const
export type MatchPiece = (typeof MATCH_PIECES)[number]

/** 駒の表示名 */
export const MATCH_PIECE_LABELS: Record<MatchPiece, string> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛車',
  ou: '玉',
}

/** 駒猫の強さ（CPU の段のうち、レッスンで使うもの） */
export const MATCH_CPU_LEVELS = ['hajimete', 'yasashii', 'futsuu'] as const
export type MatchCpuLevel = (typeof MATCH_CPU_LEVELS)[number]

/** あなたの側 */
export const MATCH_SIDES = ['sente', 'gote'] as const
export type MatchSide = (typeof MATCH_SIDES)[number]

/**
 * 目的
 * - mate: 駒猫の玉を詰ます
 * - capture: 駒を取る。pieces の駒（省略 = どの駒でも）を合わせて count 枚取る、
 *   または駒の損得が始めより material（歩 = 1）以上よくなる。count と material の少なくとも一方を書く。
 *   material は駒猫が応じたあとで数える（取り返されたら数えない）
 * - survive: 手数の上限まで、詰まされない。maxLoss を書いたら、駒の損得が始めより maxLoss より悪くならない
 * - reach: piece の駒（あなたの駒）を squares のどれかへ。promote なら成っていること。
 *   駒猫が応じたあとも、そのマスに残っていれば達成（取られたら数えない）
 * - shape: placements の駒がすべてそのマスにそろったら達成（囲いなど）
 */
export type MatchGoal =
  | { type: 'mate' }
  | { type: 'capture'; pieces?: MatchPiece[]; count?: number; material?: number }
  | { type: 'survive'; maxLoss?: number }
  | { type: 'reach'; piece: MatchPiece; squares: string[]; promote?: boolean }
  | { type: 'shape'; placements: { piece: MatchPiece; square: string }[] }

/** 対局のステップの中身 */
export interface MatchStepContent {
  /** 題（「頭金で詰ませよう」） */
  title: string
  /** 始める前の駒猫の一言 */
  intro: string
  /** あなたの側 */
  playerSide: MatchSide
  goal: MatchGoal
  /** 手数の上限（あなたの手の数） */
  maxMoves: number
  /** 駒猫の強さ */
  cpuLevel: MatchCpuLevel
  /** 駒猫が動かしてよい駒（省略 = しぼらない）。打つ手もこの駒だけ */
  cpuPieces?: MatchPiece[]
  /**
   * はじめの駒猫の手。i 番目の配列が、駒猫の i 手目の候補（USI。例 "5a4a"）。
   * 候補のうち指せる手から、駒猫が読んで選ぶ。指せる手がなければ、ふつうに考える
   */
  cpuOpening?: string[][]
  /** 1回失敗したら出すヒント */
  hint: MoveHint
  /** お手本（USI の手の並び。あなたの手から、自分・駒猫・自分…）。目的を果たす手順 */
  solution: string[]
  /** 達成したあとのふりかえり（省略可） */
  review?: string
}

// =============================================================================
// 上限
// =============================================================================

export const MATCH_LIMITS = {
  title: 30,
  intro: 120,
  review: 200,
  hintText: 80,
  hintSquares: 12,
  minMoves: 1,
  maxMoves: 30,
  maxOpening: 6,
  maxOpeningCandidates: 8,
  maxSolution: 61,
  maxPlacements: 8,
  maxSquares: 12,
  maxMaterial: 40,
  maxCount: 10,
} as const

/** 1回目で達成できなかったら何回目からお手本を出すか・とばせるか（失敗の回数） */
export const MATCH_SOLUTION_AFTER_FAILS = 2
export const MATCH_SKIP_AFTER_FAILS = 3

// =============================================================================
// 小さな関数
// =============================================================================

const USI_MOVE = /^(?:[1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/
const SQUARE = /^[1-9][a-i]$/

/** USI の手の形か（"7g7f"・"2b8h+"・"P*5e"） */
export function isUsiMove(value: unknown): value is string {
  return typeof value === 'string' && USI_MOVE.test(value)
}

export function isMatchPiece(value: unknown): value is MatchPiece {
  return typeof value === 'string' && (MATCH_PIECES as readonly string[]).includes(value)
}

/** LessonProblem.playerTurn（black / white）をあなたの側にする */
export function matchSideFromPlayerTurn(playerTurn: unknown): MatchSide {
  return playerTurn === 'white' ? 'gote' : 'sente'
}

/** あなたの側を LessonProblem.playerTurn にする */
export function matchSideToPlayerTurn(side: MatchSide): 'black' | 'white' {
  return side === 'gote' ? 'white' : 'black'
}

/** 目的の一文（「10手以内に詰ます」） */
export function describeMatchGoal(goal: MatchGoal, maxMoves: number): string {
  const within = `${maxMoves}手以内に`
  switch (goal.type) {
    case 'mate':
      return `${within}駒猫の玉を詰ます`
    case 'capture': {
      if (goal.material !== undefined && goal.count === undefined) {
        return `${within}駒得を歩${goal.material}枚分以上に`
      }
      const kinds = goal.pieces?.length
        ? goal.pieces.map((p) => MATCH_PIECE_LABELS[p]).join('か')
        : '駒'
      return `${within}${kinds}を${goal.count ?? 1}つ取る`
    }
    case 'survive':
      return goal.maxLoss !== undefined
        ? `${maxMoves}手のあいだ、詰まされず駒損しない`
        : `${maxMoves}手のあいだ、詰まされない`
    case 'reach': {
      const piece = MATCH_PIECE_LABELS[goal.piece]
      if (goal.promote) return `${within}${piece}を成らせる`
      return `${within}${piece}を取られずに目的のマスへ`
    }
    case 'shape':
      return `${within}形を完成させる`
  }
}

// =============================================================================
// 検査
// =============================================================================

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isIntIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function checkText(
  errors: string[],
  value: unknown,
  label: string,
  max: number,
  required: boolean,
): void {
  if (value === undefined && !required) return
  if (typeof value !== 'string' || (required && value.trim() === '')) {
    errors.push(`${label}を入力してください`)
  } else if (value.length > max) {
    errors.push(`${label}は${max}文字以内にしてください`)
  }
}

function checkPieceList(errors: string[], value: unknown, label: string): void {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    !value.every(isMatchPiece) ||
    new Set(value).size !== value.length
  ) {
    errors.push(
      `${label}は駒の種類（${MATCH_PIECES.join('・')}）を重ならずに1つ以上で指定してください`,
    )
  }
}

const GOAL_KEYS: Record<MatchGoalType, string[]> = {
  mate: ['type'],
  capture: ['type', 'pieces', 'count', 'material'],
  survive: ['type', 'maxLoss'],
  reach: ['type', 'piece', 'squares', 'promote'],
  shape: ['type', 'placements'],
}

function validateGoal(goal: unknown, errors: string[]): void {
  if (!isPlainObject(goal) || !(MATCH_GOAL_TYPES as readonly unknown[]).includes(goal.type)) {
    errors.push(`目的の種類は ${MATCH_GOAL_TYPES.join('・')} のどれかにしてください`)
    return
  }
  const type = goal.type as MatchGoalType
  const extra = Object.keys(goal).filter((k) => !GOAL_KEYS[type].includes(k))
  if (extra.length > 0)
    errors.push(`目的（${MATCH_GOAL_LABELS[type]}）に書けない項目: ${extra.join(', ')}`)
  switch (type) {
    case 'mate':
      return
    case 'capture':
      if (goal.count === undefined && goal.material === undefined) {
        errors.push('駒を取る目的は、取る数か駒得のどちらかを書いてください')
      }
      if (goal.count !== undefined && !isIntIn(goal.count, 1, MATCH_LIMITS.maxCount)) {
        errors.push(`取る数は1〜${MATCH_LIMITS.maxCount}にしてください`)
      }
      if (goal.material !== undefined && !isIntIn(goal.material, 1, MATCH_LIMITS.maxMaterial)) {
        errors.push(`駒得は歩1〜${MATCH_LIMITS.maxMaterial}枚分にしてください`)
      }
      if (goal.pieces !== undefined) checkPieceList(errors, goal.pieces, '取る駒')
      return
    case 'survive':
      if (goal.maxLoss !== undefined && !isIntIn(goal.maxLoss, 0, MATCH_LIMITS.maxMaterial)) {
        errors.push(`許す駒損は歩0〜${MATCH_LIMITS.maxMaterial}枚分にしてください`)
      }
      return
    case 'reach':
      if (!isMatchPiece(goal.piece)) errors.push('マスへ運ぶ駒を選んでください')
      if (
        !Array.isArray(goal.squares) ||
        goal.squares.length === 0 ||
        goal.squares.length > MATCH_LIMITS.maxSquares ||
        !goal.squares.every((s) => typeof s === 'string' && SQUARE.test(s))
      ) {
        errors.push(
          `目的のマスは1〜${MATCH_LIMITS.maxSquares}個の SFEN のマス（例: "2c"）で指定してください`,
        )
      }
      if (goal.promote !== undefined && typeof goal.promote !== 'boolean') {
        errors.push('成るかどうかは true か false で指定してください')
      }
      return
    case 'shape':
      if (
        !Array.isArray(goal.placements) ||
        goal.placements.length === 0 ||
        goal.placements.length > MATCH_LIMITS.maxPlacements ||
        !goal.placements.every(
          (p) =>
            isPlainObject(p) &&
            isMatchPiece(p.piece) &&
            typeof p.square === 'string' &&
            SQUARE.test(p.square) &&
            Object.keys(p).every((k) => k === 'piece' || k === 'square'),
        )
      ) {
        errors.push(`形は1〜${MATCH_LIMITS.maxPlacements}個の { piece, square } で指定してください`)
      } else if (
        new Set(goal.placements.map((p) => (p as { square: string }).square)).size !==
        goal.placements.length
      ) {
        errors.push('形のマスが重なっています')
      }
      return
  }
}

const CONTENT_KEYS = [
  'title',
  'intro',
  'playerSide',
  'goal',
  'maxMoves',
  'cpuLevel',
  'cpuPieces',
  'cpuOpening',
  'hint',
  'solution',
  'review',
]

/** 対局のステップの中身を検査する（形だけ。盤の正しさはアプリ・管理画面の側） */
export function validateMatchContent(content: unknown): string[] {
  if (!isPlainObject(content)) return ['対局の中身はオブジェクトで指定してください']
  const errors: string[] = []
  const extra = Object.keys(content).filter((k) => !CONTENT_KEYS.includes(k))
  if (extra.length > 0) errors.push(`対局の中身に書けない項目: ${extra.join(', ')}`)
  checkText(errors, content.title, '題', MATCH_LIMITS.title, true)
  checkText(errors, content.intro, '始める前の駒猫の一言', MATCH_LIMITS.intro, true)
  checkText(errors, content.review, 'ふりかえり', MATCH_LIMITS.review, false)
  if (!(MATCH_SIDES as readonly unknown[]).includes(content.playerSide)) {
    errors.push('あなたの側は sente か gote にしてください')
  }
  validateGoal(content.goal, errors)
  if (!isIntIn(content.maxMoves, MATCH_LIMITS.minMoves, MATCH_LIMITS.maxMoves)) {
    errors.push(`手数の上限は${MATCH_LIMITS.minMoves}〜${MATCH_LIMITS.maxMoves}手にしてください`)
  }
  if (!(MATCH_CPU_LEVELS as readonly unknown[]).includes(content.cpuLevel)) {
    errors.push(`駒猫の強さは ${MATCH_CPU_LEVELS.join('・')} のどれかにしてください`)
  }
  if (content.cpuPieces !== undefined)
    checkPieceList(errors, content.cpuPieces, '駒猫が動かしてよい駒')
  if (content.cpuOpening !== undefined) {
    const o = content.cpuOpening
    if (
      !Array.isArray(o) ||
      o.length > MATCH_LIMITS.maxOpening ||
      !o.every(
        (c) =>
          Array.isArray(c) &&
          c.length > 0 &&
          c.length <= MATCH_LIMITS.maxOpeningCandidates &&
          c.every(isUsiMove),
      )
    ) {
      errors.push(
        `はじめの駒猫の手は${MATCH_LIMITS.maxOpening}手まで、1手あたり1〜${MATCH_LIMITS.maxOpeningCandidates}個の候補（USI。例 "5a4a"）で指定してください`,
      )
    }
  }
  const hint = content.hint
  if (!isPlainObject(hint)) {
    errors.push('ヒントを入力してください')
  } else {
    checkText(errors, hint.text, 'ヒントの文', MATCH_LIMITS.hintText, true)
    if (
      hint.squares !== undefined &&
      (!Array.isArray(hint.squares) ||
        hint.squares.length > MATCH_LIMITS.hintSquares ||
        !hint.squares.every((s) => typeof s === 'string' && SQUARE.test(s)))
    ) {
      errors.push(
        `ヒントのマスは${MATCH_LIMITS.hintSquares}個までの SFEN のマス（例: "5a"）で指定してください`,
      )
    }
    const unknownKeys = Object.keys(hint).filter((k) => k !== 'text' && k !== 'squares')
    if (unknownKeys.length > 0) errors.push('ヒントに書けるのは text と squares だけです')
  }
  if (
    !Array.isArray(content.solution) ||
    content.solution.length === 0 ||
    content.solution.length > MATCH_LIMITS.maxSolution ||
    !content.solution.every(isUsiMove)
  ) {
    errors.push('お手本は1手以上の USI の手の並び（例: ["G*5b"]）で指定してください')
  }
  return errors
}

/** 対局の中身（形が正しくなければ null） */
export function parseMatchContent(content: unknown): MatchStepContent | null {
  return validateMatchContent(content).length === 0 ? (content as MatchStepContent) : null
}
