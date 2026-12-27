/**
 * レッスンで盤に置いてよい駒（まだ習っていない駒を出さないため）
 *
 * コースの定義（CourseSpec のレッスンの pieces）から、生成器がレッスンを作る間だけ設定する。
 * 型の sample() は allowedTypes() で駒の候補をしぼる。設定がないとき（ほかのコース）は候補をそのまま返すので、
 * 乱数の使い方も出力も変わらない。
 * 生成器は、置いた駒（自分・相手・持ち駒）や、正解の手順を進めたあとの局面（相手が成った駒など）に
 * 設定外の駒があれば、その局面を捨てる。
 */

import type { BoardState, PieceType } from '../../src/lib/shogi/types'

let current: ReadonlySet<PieceType> | null = null

/** 置いてよい駒を設定して fn を実行する（null なら制限なし） */
export function withPieces<T>(pieces: readonly PieceType[] | undefined, fn: () => T): T {
  const saved = current
  current = pieces ? new Set(pieces) : null
  try {
    return fn()
  } finally {
    current = saved
  }
}

/** 候補のうち、いま置いてよい駒だけ */
export function allowedTypes<T extends PieceType>(types: readonly T[]): T[] {
  const set = current
  return set ? types.filter((t) => set.has(t)) : [...types]
}

/** いま置いてよい駒か */
export function isAllowedPiece(t: PieceType): boolean {
  return current ? current.has(t) : true
}

/** 置いてよい駒の制限があるか */
export function hasPieceLimit(): boolean {
  return current !== null
}

/** 候補のうち置いてよい最初の駒（なければ最後の候補） */
export function firstAllowed(types: readonly PieceType[]): PieceType {
  return types.find(isAllowedPiece) ?? types[types.length - 1]
}

/** 局面にある駒の種類（盤の上と、両方の持ち駒） */
export function piecesIn(state: BoardState): Set<PieceType> {
  const used = new Set<PieceType>()
  for (const row of state.board) for (const p of row) if (p) used.add(p.type)
  for (const hand of [state.capturedPieces.sente, state.capturedPieces.gote]) {
    for (const [t, n] of Object.entries(hand)) if (n) used.add(t as PieceType)
  }
  return used
}
