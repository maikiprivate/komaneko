/**
 * 対局のステップ（content）の編集用の下書き
 *
 * 画面では数・マス・手を文字のまま持ち、保存のときに content にする（検査は validateMatchContent）。
 * - マス・手は空白か「,」「、」で区切る（例: "2c 3c"、"G*5b 5a4a"）
 * - はじめの駒猫の手は1行に1手分（候補を空白で区切る）
 * - 形は「駒 マス」を「,」で区切る（例: "ou 2h, gin 3h"）
 *
 * 詳細: docs/designs/lesson-match.md
 */

import {
  type MatchCpuLevel,
  type MatchGoal,
  type MatchGoalType,
  type MatchPiece,
  type MatchSide,
  type MatchStepContent,
  isMatchPiece,
  parseMatchContent,
} from '@komaneko/shared'

export interface MatchDraft {
  title: string
  intro: string
  playerSide: MatchSide
  goalType: MatchGoalType
  /** 駒を取る: 取る数（空 = 数えない） */
  captureCount: string
  /** 駒を取る: 取る駒（空 = どの駒でも） */
  capturePieces: MatchPiece[]
  /** 駒を取る: 駒得（空 = 数えない） */
  captureMaterial: string
  /** 守りきる: 許す駒損（空 = 数えない） */
  surviveMaxLoss: string
  reachPiece: MatchPiece
  reachSquares: string
  reachPromote: boolean
  /** 形: 「駒 マス」を「,」で区切る */
  shape: string
  maxMoves: string
  cpuLevel: MatchCpuLevel
  /** 駒猫が動かしてよい駒（空 = しぼらない） */
  cpuPieces: MatchPiece[]
  /** はじめの駒猫の手（1行に1手分） */
  cpuOpening: string
  hintText: string
  hintSquares: string
  solution: string
  review: string
}

export function createEmptyMatchDraft(): MatchDraft {
  return {
    title: '',
    intro: '',
    playerSide: 'sente',
    goalType: 'mate',
    captureCount: '',
    capturePieces: [],
    captureMaterial: '',
    surviveMaxLoss: '',
    reachPiece: 'gin',
    reachSquares: '',
    reachPromote: false,
    shape: '',
    maxMoves: '10',
    cpuLevel: 'hajimete',
    cpuPieces: [],
    cpuOpening: '',
    hintText: '',
    hintSquares: '',
    solution: '',
    review: '',
  }
}

const split = (value: string) =>
  value
    .split(/[\s,、]+/)
    .map((s) => s.trim())
    .filter((s) => s !== '')

/** 数の文字を数にする（空は undefined。数でなければ NaN にして検査で落とす） */
function num(value: string): number | undefined {
  const v = value.trim()
  if (v === '') return undefined
  return /^-?\d+$/.test(v) ? Number(v) : Number.NaN
}

/** 保存された content から下書きを作る（形がくずれていれば空の下書き） */
export function toMatchDraft(content: unknown): MatchDraft {
  const c = parseMatchContent(content)
  const draft = createEmptyMatchDraft()
  if (!c) return draft
  const goal = c.goal
  return {
    ...draft,
    title: c.title,
    intro: c.intro,
    playerSide: c.playerSide,
    goalType: goal.type,
    captureCount: goal.type === 'capture' && goal.count !== undefined ? String(goal.count) : '',
    capturePieces: goal.type === 'capture' ? (goal.pieces ?? []) : [],
    captureMaterial:
      goal.type === 'capture' && goal.material !== undefined ? String(goal.material) : '',
    surviveMaxLoss:
      goal.type === 'survive' && goal.maxLoss !== undefined ? String(goal.maxLoss) : '',
    reachPiece: goal.type === 'reach' ? goal.piece : draft.reachPiece,
    reachSquares: goal.type === 'reach' ? goal.squares.join(' ') : '',
    reachPromote: goal.type === 'reach' ? !!goal.promote : false,
    shape:
      goal.type === 'shape' ? goal.placements.map((p) => `${p.piece} ${p.square}`).join(', ') : '',
    maxMoves: String(c.maxMoves),
    cpuLevel: c.cpuLevel,
    cpuPieces: c.cpuPieces ?? [],
    cpuOpening: (c.cpuOpening ?? []).map((line) => line.join(' ')).join('\n'),
    hintText: c.hint.text,
    hintSquares: (c.hint.squares ?? []).join(' '),
    solution: c.solution.join(' '),
    review: c.review ?? '',
  }
}

function buildGoal(d: MatchDraft): MatchGoal | Record<string, unknown> {
  switch (d.goalType) {
    case 'mate':
      return { type: 'mate' }
    case 'capture': {
      const count = num(d.captureCount)
      const material = num(d.captureMaterial)
      return {
        type: 'capture',
        ...(count !== undefined && { count }),
        ...(material !== undefined && { material }),
        ...(d.capturePieces.length > 0 && { pieces: d.capturePieces }),
      }
    }
    case 'survive': {
      const maxLoss = num(d.surviveMaxLoss)
      return { type: 'survive', ...(maxLoss !== undefined && { maxLoss }) }
    }
    case 'reach':
      return {
        type: 'reach',
        piece: d.reachPiece,
        squares: split(d.reachSquares),
        ...(d.reachPromote && { promote: true }),
      }
    case 'shape':
      return {
        type: 'shape',
        placements: d.shape
          .split(/[,、]/)
          .map((s) => s.trim())
          .filter((s) => s !== '')
          .map((s) => {
            const [piece, square] = s.split(/\s+/)
            return { piece: isMatchPiece(piece) ? piece : piece, square: square ?? '' }
          }),
      }
  }
}

/** 下書きを保存する content にする（正しいかは validateMatchContent で確かめる） */
export function buildMatchContent(d: MatchDraft): MatchStepContent {
  const opening = d.cpuOpening
    .split('\n')
    .map((line) => split(line))
    .filter((line) => line.length > 0)
  const hintSquares = split(d.hintSquares)
  const review = d.review.trim()
  return {
    title: d.title.trim(),
    intro: d.intro.trim(),
    playerSide: d.playerSide,
    goal: buildGoal(d) as MatchGoal,
    maxMoves: num(d.maxMoves) ?? Number.NaN,
    cpuLevel: d.cpuLevel,
    ...(d.cpuPieces.length > 0 && { cpuPieces: d.cpuPieces }),
    ...(opening.length > 0 && { cpuOpening: opening }),
    hint: { text: d.hintText.trim(), ...(hintSquares.length > 0 && { squares: hintSquares }) },
    solution: split(d.solution),
    ...(review !== '' && { review }),
  }
}

/** 局面の SFEN の手番を、あなたの側にそろえる（対局はあなたの手番から始まる） */
export function withTurn(sfen: string, side: MatchSide): string {
  const parts = sfen.trim().split(/\s+/)
  parts[1] = side === 'gote' ? 'w' : 'b'
  if (parts.length < 3) parts[2] = '-'
  if (parts.length < 4) parts[3] = '1'
  return parts.join(' ')
}
