/**
 * レッスン問題の手順（moveTree）の共通処理
 *
 * moveTree は正解手順の全パスの配列。1パス = [自分, 相手, 自分, ...]（位置の偶奇で手番が決まる）。
 * 1手（ステップ）は次のどちらか:
 * - 文字列: SFEN の手（例: "7g7f", "P*5e"）。相手の手番では "pass"（相手は指さない）も書ける
 * - オブジェクト: { move, instruction?, explanation? }。instruction・explanation は自分の手番だけに書ける
 *
 * explanation は「この手を指して正解したときの解説」。正解が2つ以上あって、どの正解にも合う
 * 共通の解説（問題の explanation）が書けないときの最後の手段。なければ共通の解説を出す。
 *
 * 詳細: docs/designs/lesson-multimove.md、docs/designs/lesson-per-answer-explanation.md
 */

/** 相手が指さない（自分が続けて指す）ことを表す手 */
export const PASS_MOVE = 'pass'

/** SFEN形式の手（移動: "7g7f" / "7g7f+"、駒打ち: "P*5e"） */
const SFEN_MOVE_PATTERN = /^([1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/

/** 保存・取り込みの形式の1手 */
export type MoveTreeStep = string | { move: string; instruction?: string; explanation?: string }

/** 保存・取り込みの形式の moveTree */
export type MoveTreeData = MoveTreeStep[][]

/** そろえた形の1手 */
export interface NormalizedMoveStep {
  /** SFEN の手、または PASS_MOVE */
  move: string
  /** この手番になったときに出す指示文（なければ直前の指示文のまま） */
  instruction?: string
  /** この手を指して正解したときの解説（自分の手番だけ。なければ共通の解説） */
  explanation?: string
}

/** 相手が指さない手か */
export function isPassMove(move: string): boolean {
  return move === PASS_MOVE
}

/** SFEN形式の手か（pass は含まない） */
export function isSfenMove(move: string): boolean {
  return SFEN_MOVE_PATTERN.test(move)
}

/** 位置から自分の手番かを返す（0, 2, 4, ... が自分） */
export function isPlayerStepIndex(index: number): boolean {
  return index % 2 === 0
}

/**
 * 1手を保存の形式にする
 *
 * 指示文・解説がなければ文字列（既存のデータと同じ形）、あればオブジェクト。
 */
export function serializeMoveStep(
  move: string,
  instruction?: string,
  explanation?: string,
): MoveTreeStep {
  const text = instruction?.trim()
  const note = explanation?.trim()
  if (!text && !note) return move
  return { move, ...(text && { instruction: text }), ...(note && { explanation: note }) }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * moveTree を検査する
 *
 * @returns エラー文の配列（空なら正しい）
 */
export function validateMoveTree(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return ['手順は配列で指定してください']
  }

  const errors: string[] = []
  // 同じ局面（そこまでの手順）の自分の手番に書かれた指示文
  const instructionsByPosition = new Map<string, string>()
  // 同じ手（そこまでの手順 + その手）に書かれた解説
  const explanationsByMove = new Map<string, string>()

  value.forEach((path, pathIndex) => {
    const pathLabel = `手順${pathIndex + 1}`
    if (!Array.isArray(path)) {
      errors.push(`${pathLabel}: 手の配列で指定してください`)
      return
    }

    const moves: string[] = []
    path.forEach((step, stepIndex) => {
      const label = `${pathLabel}の${stepIndex + 1}手目`
      const isPlayer = isPlayerStepIndex(stepIndex)
      let move: string | undefined
      let instruction: string | undefined
      let explanation: string | undefined

      if (typeof step === 'string') {
        move = step
      } else if (isPlainObject(step)) {
        const extraKeys = Object.keys(step).filter(
          (k) => k !== 'move' && k !== 'instruction' && k !== 'explanation',
        )
        if (extraKeys.length > 0) {
          errors.push(`${label}: 使えない項目があります（${extraKeys.join(', ')}）`)
        }
        if (typeof step.move !== 'string') {
          errors.push(`${label}: move は文字列で指定してください`)
        } else {
          move = step.move
        }
        if (step.instruction !== undefined) {
          if (typeof step.instruction !== 'string') {
            errors.push(`${label}: instruction は文字列で指定してください`)
          } else if (step.instruction.trim() !== '') {
            instruction = step.instruction.trim()
          }
        }
        if (step.explanation !== undefined) {
          if (typeof step.explanation !== 'string') {
            errors.push(`${label}: explanation は文字列で指定してください`)
          } else if (step.explanation.trim() !== '') {
            explanation = step.explanation.trim()
          }
        }
      } else {
        errors.push(`${label}: 手は文字列か { move, instruction, explanation } で指定してください`)
      }

      if (move !== undefined) {
        if (isPassMove(move)) {
          if (isPlayer) {
            errors.push(`${label}: pass は相手の手番にだけ書けます`)
          } else if (stepIndex === path.length - 1) {
            errors.push(`${label}: 手順の最後を pass にはできません`)
          }
        } else if (!isSfenMove(move)) {
          errors.push(`${label}: 無効な手の形式です（${move}）`)
        }
      }

      if (instruction !== undefined) {
        if (!isPlayer) {
          errors.push(`${label}: 指示文は自分の手番にだけ書けます`)
        } else {
          const positionKey = moves.join(' ')
          const existing = instructionsByPosition.get(positionKey)
          if (existing !== undefined && existing !== instruction) {
            errors.push(`${label}: 同じ局面の指示文がほかの手順と違います`)
          } else {
            instructionsByPosition.set(positionKey, instruction)
          }
        }
      }

      if (explanation !== undefined) {
        if (!isPlayer) {
          errors.push(`${label}: 正解ごとの解説は自分の手番にだけ書けます`)
        } else {
          const moveKey = [...moves, move ?? '?'].join(' ')
          const existing = explanationsByMove.get(moveKey)
          if (existing !== undefined && existing !== explanation) {
            errors.push(`${label}: 同じ手の解説がほかの手順と違います`)
          } else {
            explanationsByMove.set(moveKey, explanation)
          }
        }
      }

      moves.push(move ?? '?')
    })
  })

  return errors
}

/**
 * moveTree をそろえた形にする
 *
 * 形が正しくない値（配列でないなど）は空の配列として扱う。検査は validateMoveTree で行う。
 * 読めない1手は move を空文字にする（呼び出し側でそのパスを捨てる）。
 */
export function normalizeMoveTree(value: unknown): NormalizedMoveStep[][] {
  if (!Array.isArray(value)) return []

  return value.map((path) => {
    if (!Array.isArray(path)) return []
    return path.map((step): NormalizedMoveStep => {
      if (typeof step === 'string') return { move: step }
      if (isPlainObject(step)) {
        const move = typeof step.move === 'string' ? step.move : ''
        const instruction =
          typeof step.instruction === 'string' && step.instruction.trim() !== ''
            ? step.instruction.trim()
            : undefined
        const explanation =
          typeof step.explanation === 'string' && step.explanation.trim() !== ''
            ? step.explanation.trim()
            : undefined
        return {
          move,
          ...(instruction && { instruction }),
          ...(explanation && { explanation }),
        }
      }
      return { move: '' }
    })
  })
}

/**
 * いまの手番で出す指示文を求める
 *
 * - いまの位置（index）に指示文があれば、それ（残っているパスのうち最初に書かれたもの）
 * - なければ、それより前の自分の手番の指示文を新しい順に探す
 * - どこにもなければ fallback（問題の指示文）
 *
 * @param paths 正解のパス（各手に instruction を持てる）
 * @param activePathIndices いま残っているパスの番号
 * @param index いまの位置（0 = 最初の手）
 * @param fallback 問題の指示文
 */
export function findStepInstruction(
  paths: ReadonlyArray<ReadonlyArray<{ instruction?: string }>>,
  activePathIndices: ReadonlyArray<number>,
  index: number,
  fallback: string,
): string {
  for (let i = index; i >= 0; i--) {
    if (!isPlayerStepIndex(i)) continue
    for (const pathIndex of activePathIndices) {
      const text = paths[pathIndex]?.[i]?.instruction
      if (text) return text
    }
  }
  return fallback
}

/**
 * 正解した手順で出す解説を求める
 *
 * 正解ごとの解説は「最後の手段」の上書き。手順の自分の手のうち、いちばん後ろ（最後に分かれたところ）に
 * 書かれた解説を使う。どこにもなければ fallback（問題の共通の解説）。
 *
 * - 1手目で分かれる問題: 1手目に書けば、その先の手順すべてに効く
 * - 3手目で分かれる問題: 3手目に書けば、その手を指した人だけに出る
 *
 * @param path 正解した手順（各手に explanation を持てる）
 * @param fallback 問題の共通の解説
 */
export function findPathExplanation(
  path: ReadonlyArray<{ explanation?: string }> | undefined,
  fallback: string,
): string {
  if (!path) return fallback
  for (let i = path.length - 1; i >= 0; i--) {
    if (!isPlayerStepIndex(i)) continue
    const text = path[i]?.explanation?.trim()
    if (text) return text
  }
  return fallback
}
