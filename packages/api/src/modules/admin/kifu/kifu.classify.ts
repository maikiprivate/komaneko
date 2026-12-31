/**
 * 参考棋譜の戦型・囲いを自動で決める（目安）
 *
 * 決め方は docs/designs/kifu-collection.md「戦型・囲いの決め方」。
 * - 戦型: はじめからいた飛車が、30手目までに自陣の２段目（先手なら８段目）で最後にいた筋
 *   （先手は５八＝中飛車、６八＝四間飛車、７八＝三間飛車、８八＝向かい飛車、９八＝その他の振り飛車、１〜４筋＝居飛車。
 *   後手は盤を回して同じ）。途中で通っただけの筋（１八を通って６八へ など）は数えない
 * - 囲い: 80手目までに、決めたマスに決めた駒がそろった形のうち、いちばん進んだもの（と、初めてそうなった手数）
 * - 攻め方（居飛車の側だけ）: はじめに３九（後手は７一）にいた銀が、50手目までにどのマスを通ったか（棒銀・斜め棒銀・早繰り銀・腰掛け銀）。
 *   銀ではない「４五歩早仕掛け」は、相手が振り飛車で、50手目までに４五に歩を進めたとき（右の銀が上の形でないとき）
 *
 * 平手のはじめの局面からの棋譜だけを見る（駒落ちなどは決めない）。
 */

import { Color, type ImmutablePosition, type Move, PieceType, Position, Square } from 'tsshogi'

export type Side = 'sente' | 'gote'

export const STYLES = ['ibisha', 'naka', 'shiken', 'sankan', 'mukai', 'furi_other'] as const
export type KifuStyle = (typeof STYLES)[number]

export const MATCHUPS = ['aiibisha', 'taikou', 'aifuri'] as const
export type KifuMatchup = (typeof MATCHUPS)[number]

export const CASTLES = [
  'fune',
  'kata_mino',
  'hon_mino',
  'taka_mino',
  'gin_kanmuri',
  'kimura_mino',
  'kin_musou',
  'yagura',
  'anaguma',
] as const
export type KifuCastle = (typeof CASTLES)[number]

/** 攻め方（居飛車の側の、右の銀の使い方など） */
export const ATTACKS = ['bougin', 'naname_bougin', 'hayakuri', 'hayashikake', 'koshikake'] as const
export type KifuAttack = (typeof ATTACKS)[number]

/** 攻め方を見る手数 */
export const ATTACK_SCAN_PLY = 50

/** 戦型を決める手数（この手数までに飛車が振られなければ居飛車） */
export const STYLE_DECIDE_PLY = 30
/** これより短い棋譜は戦型を決めない */
export const STYLE_MIN_PLY = 10
/** 囲いを探す手数 */
export const CASTLE_SCAN_PLY = 80

export const HIRATE_SFEN = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1'

/** 先手から見た筋・段を、その側の実際のマスにする（後手は盤を 180 度回す） */
function squareFor(side: Side, file: number, rank: number): Square {
  return side === 'sente' ? new Square(file, rank) : new Square(10 - file, 10 - rank)
}

/** 実際のマスを、その側から見た筋・段にする */
function viewOf(side: Side, square: Square): { file: number; rank: number } {
  return side === 'sente'
    ? { file: square.file, rank: square.rank }
    : { file: 10 - square.file, rank: 10 - square.rank }
}

const colorOf = (side: Side): Color => (side === 'sente' ? Color.BLACK : Color.WHITE)

// =============================================================================
// 囲い
// =============================================================================

type Cell = [file: number, rank: number, type: PieceType]

interface CastleShape {
  key: KifuCastle
  /** 進み具合（大きいほど進んだ形。同じ棋譜で複数の形になったら大きいほうを採る） */
  rank: number
  /** どれか1つの並びがそろえばよい */
  has: Cell[][]
  /** このマスにこの駒がいたら、その形とは言わない */
  not?: Cell[]
}

const { KING: K, GOLD: G, SILVER: S, LANCE: L, PAWN: P } = PieceType

/** 先手から見た形（後手は盤を回して同じ表で見る） */
export const CASTLE_SHAPES: CastleShape[] = [
  // 舟囲い: 玉７八・金５八・金６九
  {
    key: 'fune',
    rank: 1,
    has: [
      [
        [7, 8, K],
        [5, 8, G],
        [6, 9, G],
      ],
    ],
  },
  // 片美濃: 玉２八・銀３八・金４九（５八・４七に金がない）
  {
    key: 'kata_mino',
    rank: 2,
    has: [
      [
        [2, 8, K],
        [3, 8, S],
        [4, 9, G],
      ],
    ],
    not: [
      [5, 8, G],
      [4, 7, G],
    ],
  },
  // 金無双: 玉２八・銀３八・金４八・金５八
  {
    key: 'kin_musou',
    rank: 2,
    has: [
      [
        [2, 8, K],
        [3, 8, S],
        [4, 8, G],
        [5, 8, G],
      ],
    ],
  },
  // 本美濃: 片美濃 ＋ 金５八
  {
    key: 'hon_mino',
    rank: 3,
    has: [
      [
        [2, 8, K],
        [3, 8, S],
        [4, 9, G],
        [5, 8, G],
      ],
    ],
  },
  // 木村美濃: 玉２八・銀４七・金３八
  {
    key: 'kimura_mino',
    rank: 3,
    has: [
      [
        [2, 8, K],
        [4, 7, S],
        [3, 8, G],
      ],
    ],
  },
  // 矢倉（金矢倉）: 玉８八・銀７七・金７八・金６七
  {
    key: 'yagura',
    rank: 3,
    has: [
      [
        [8, 8, K],
        [7, 7, S],
        [7, 8, G],
        [6, 7, G],
      ],
    ],
  },
  // 高美濃: 玉２八・銀３八・金４九・金４七・歩４六
  {
    key: 'taka_mino',
    rank: 4,
    has: [
      [
        [2, 8, K],
        [3, 8, S],
        [4, 9, G],
        [4, 7, G],
        [4, 6, P],
      ],
    ],
  },
  // 銀冠: 玉２八・銀２七・金３八
  {
    key: 'gin_kanmuri',
    rank: 5,
    has: [
      [
        [2, 8, K],
        [2, 7, S],
        [3, 8, G],
      ],
    ],
  },
  // 穴熊: 玉９九・香９八・銀８八（居飛車穴熊）、または 玉１九・香１八・銀２八（振り飛車穴熊）
  {
    key: 'anaguma',
    rank: 5,
    has: [
      [
        [9, 9, K],
        [9, 8, L],
        [8, 8, S],
      ],
      [
        [1, 9, K],
        [1, 8, L],
        [2, 8, S],
      ],
    ],
  },
]

function hasPiece(position: ImmutablePosition, side: Side, [file, rank, type]: Cell): boolean {
  const piece = position.board.at(squareFor(side, file, rank))
  return piece !== null && piece.color === colorOf(side) && piece.type === type
}

/** その局面で、その側がなっている囲い（いちばん進んだもの。なければ null） */
export function castleOf(position: ImmutablePosition, side: Side): KifuCastle | null {
  let best: CastleShape | null = null
  for (const shape of CASTLE_SHAPES) {
    if (best && shape.rank <= best.rank) continue
    const ok =
      shape.has.some((cells) => cells.every((c) => hasPiece(position, side, c))) &&
      !(shape.not ?? []).some((c) => hasPiece(position, side, c))
    if (ok) best = shape
  }
  return best?.key ?? null
}

const castleRank = (key: KifuCastle) => CASTLE_SHAPES.find((s) => s.key === key)?.rank ?? 0

// =============================================================================
// 戦型
// =============================================================================

/** 自陣の２段目（先手は８段目）の筋 → 振り飛車の戦型（５〜９筋。１〜４筋は null = 居飛車） */
function styleOfFile(file: number): KifuStyle | null {
  switch (file) {
    case 5:
      return 'naka'
    case 6:
      return 'shiken'
    case 7:
      return 'sankan'
    case 8:
      return 'mukai'
    case 9:
      return 'furi_other'
    default:
      return null
  }
}

export function matchupOf(sente: KifuStyle | null, gote: KifuStyle | null): KifuMatchup | null {
  if (!sente || !gote) return null
  const senteFuri = sente !== 'ibisha'
  const goteFuri = gote !== 'ibisha'
  if (senteFuri && goteFuri) return 'aifuri'
  if (!senteFuri && !goteFuri) return 'aiibisha'
  return 'taikou'
}

// =============================================================================
// 1局を見る
// =============================================================================

export interface KifuClassification {
  senteStyle: KifuStyle | null
  goteStyle: KifuStyle | null
  matchup: KifuMatchup | null
  senteCastle: KifuCastle | null
  goteCastle: KifuCastle | null
  senteCastlePly: number | null
  goteCastlePly: number | null
  senteAttack: KifuAttack | null
  goteAttack: KifuAttack | null
}

const EMPTY: KifuClassification = {
  senteStyle: null,
  goteStyle: null,
  matchup: null,
  senteCastle: null,
  goteCastle: null,
  senteCastlePly: null,
  goteCastlePly: null,
  senteAttack: null,
  goteAttack: null,
}

const sameSquare = (a: Square | null, b: Square | null) =>
  a !== null && b !== null && a.file === b.file && a.rank === b.rank

/** SFEN の手数を除いて比べる */
function isHirate(sfen: string): boolean {
  return (
    sfen.trim().split(/\s+/).slice(0, 3).join(' ') === HIRATE_SFEN.split(' ').slice(0, 3).join(' ')
  )
}

/**
 * 1局の戦型・囲いを決める。
 * 平手でない、または指し手が読めないときは、決められるところまで（指し手が読めなくなったらそこで止める）
 */
export function classifyKifu(startSfen: string, moves: readonly string[]): KifuClassification {
  if (!isHirate(startSfen)) return { ...EMPTY }
  const position = Position.newBySFEN(startSfen)
  if (!position) return { ...EMPTY }

  // はじめからいた飛車の場所（取られたら null）
  const rook: Record<Side, Square | null> = {
    sente: squareFor('sente', 2, 8),
    gote: squareFor('gote', 2, 8),
  }
  // 自陣の２段目で、飛車が最後にいた筋（はじめは２筋）
  const backFile: Record<Side, number> = { sente: 2, gote: 2 }
  const castle: Record<Side, { key: KifuCastle; ply: number } | null> = { sente: null, gote: null }
  // はじめに３九（後手は７一）にいた銀と、それが通ったマス（その側から見た筋・段）
  const silver: Record<Side, Square | null> = {
    sente: squareFor('sente', 3, 9),
    gote: squareFor('gote', 3, 9),
  }
  const silverPath: Record<Side, { file: number; rank: number }[]> = { sente: [], gote: [] }
  // ４五に歩を進めたか（その側から見て）
  const pawn45: Record<Side, boolean> = { sente: false, gote: false }

  const lookCastles = (ply: number) => {
    for (const side of ['sente', 'gote'] as const) {
      const key = castleOf(position, side)
      if (!key) continue
      const current = castle[side]
      if (!current || castleRank(key) > castleRank(current.key)) castle[side] = { key, ply }
    }
  }

  lookCastles(0)
  const last = Math.min(moves.length, CASTLE_SCAN_PLY)
  let played = 0
  for (let i = 0; i < last; i++) {
    const move = position.createMoveByUSI(moves[i] ?? '')
    if (!move || !position.isValidMove(move) || !position.doMove(move)) break
    played = i + 1
    const side: Side = move.color === Color.BLACK ? 'sente' : 'gote'
    const other: Side = side === 'sente' ? 'gote' : 'sente'
    trackRook(rook, side, other, move)
    if (played <= ATTACK_SCAN_PLY) {
      if (sameSquare(silver[other], move.to)) silver[other] = null
      if (move.from instanceof Square && sameSquare(silver[side], move.from)) {
        silver[side] = move.to
        if (move.pieceType === PieceType.SILVER && !move.promote) {
          silverPath[side].push(viewOf(side, move.to))
        } else silver[side] = null
      }
      const p45 = position.board.at(squareFor(side, 4, 5))
      if (p45 && p45.color === colorOf(side) && p45.type === PieceType.PAWN) pawn45[side] = true
    }
    if (played <= STYLE_DECIDE_PLY) {
      const at = rook[side]
      if (at && position.board.at(at)?.type === PieceType.ROOK) {
        const view = viewOf(side, at)
        if (view.rank >= 8) backFile[side] = view.file
      }
    }
    lookCastles(played)
  }

  const decided = (side: Side): KifuStyle | null => {
    // 30手目まで（短い棋譜は最後まで）読めて、10手以上あるときだけ決める
    const enough = played >= Math.min(STYLE_DECIDE_PLY, moves.length) && played >= STYLE_MIN_PLY
    return enough ? (styleOfFile(backFile[side]) ?? 'ibisha') : null
  }
  const senteStyle = decided('sente')
  const goteStyle = decided('gote')
  const attack = (side: Side, own: KifuStyle | null, opp: KifuStyle | null) =>
    own === 'ibisha'
      ? attackOf(silverPath[side], pawn45[side], opp !== null && opp !== 'ibisha')
      : null
  return {
    senteStyle,
    goteStyle,
    matchup: matchupOf(senteStyle, goteStyle),
    senteCastle: castle.sente?.key ?? null,
    goteCastle: castle.gote?.key ?? null,
    senteCastlePly: castle.sente?.ply ?? null,
    goteCastlePly: castle.gote?.ply ?? null,
    senteAttack: attack('sente', senteStyle, goteStyle),
    goteAttack: attack('gote', goteStyle, senteStyle),
  }
}

/**
 * 右の銀が通ったマス（その側から見た筋・段、通った順）から、攻め方を決める
 * - 棒銀: ２筋の６段目より前（２六・２五・２四）か、１五・１四へ出た
 * - 斜め棒銀: ５七を通って４六へ出た
 * - 早繰り銀: ３七を通って４六へ出た
 * - ４五歩早仕掛け: 相手が振り飛車で、４五に歩を進めた（上の3つでないとき。舟囲い急戦では左の銀が５七へ出る）
 * - 腰掛け銀: ５六へ出た（上のどれでもないとき）
 */
export function attackOf(
  path: readonly { file: number; rank: number }[],
  pawn45: boolean,
  vsFuri: boolean,
): KifuAttack | null {
  const at = (file: number, rank: number) =>
    path.findIndex((p) => p.file === file && p.rank === rank)
  const after = (first: number, file: number, rank: number) =>
    first >= 0 && path.some((p, i) => i > first && p.file === file && p.rank === rank)
  if (path.some((p) => (p.file === 2 && p.rank <= 6) || (p.file === 1 && p.rank <= 5))) {
    return 'bougin'
  }
  if (after(at(5, 7), 4, 6)) return 'naname_bougin'
  if (after(at(3, 7), 4, 6)) return 'hayakuri'
  if (vsFuri && pawn45) return 'hayashikake'
  if (at(5, 6) >= 0) return 'koshikake'
  return null
}

function trackRook(rook: Record<Side, Square | null>, side: Side, other: Side, move: Move) {
  // 相手の飛車がいたマスへ動いたら、その飛車は取られた
  if (sameSquare(rook[other], move.to)) rook[other] = null
  if (move.from instanceof Square && sameSquare(rook[side], move.from)) rook[side] = move.to
}
