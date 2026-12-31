/**
 * コース「駒とルール」の座学で使う盤の図の部品
 *
 * 盤の図は駒の置き場所だけを書き、光らせるマス（駒の動ける先など）は lib/shogi の駒の動きで計算する。手で書かない。
 * 図や問いの「事実」（光ったマスが駒の動ける先と同じか、答えのマスの名前が合っているか など）は fact に書き、
 * テスト（komaRules.test.ts）がアプリ側のルールで確かめ直す。
 */

import type { BoardDiagram, DiagramHighlight, DiagramRange } from '@komaneko/shared'
import { getPossibleMoves } from '../../../src/lib/shogi/moveGenerator'
import type { CapturedPieces, PieceType, Player, Position } from '../../../src/lib/shogi/types'
import { type Placement, buildState, toSfen } from '../board'
import type { LectureStep } from '../generator'

// =============================================================================
// マス
// =============================================================================

/** 図のマス（"5e" = ５五）→ 盤の位置 */
export function toPos(square: string): Position {
  const file = Number(square[0])
  const rank = square.charCodeAt(1) - 96
  if (!(file >= 1 && file <= 9 && rank >= 1 && rank <= 9))
    throw new Error(`マスがおかしい: ${square}`)
  return { row: rank - 1, col: 9 - file }
}

/** 盤の位置 → 図のマス */
export function toSquare(pos: Position): string {
  return `${9 - pos.col}${String.fromCharCode(97 + pos.row)}`
}

const FILE_ZEN = ['', '１', '２', '３', '４', '５', '６', '７', '８', '９']
const RANK_KANJI = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九']

/** 図のマス → 日本語の名前（"7f" → "７六"） */
export function squareLabel(square: string): string {
  return `${FILE_ZEN[Number(square[0])]}${RANK_KANJI[square.charCodeAt(1) - 96]}`
}

/** 筋の全部のマス（上から） */
export function fileSquares(file: number): string[] {
  return Array.from({ length: 9 }, (_, i) => `${file}${String.fromCharCode(97 + i)}`)
}

/** 段の全部のマス（右=1筋から） */
export function rankSquares(rank: number): string[] {
  return Array.from({ length: 9 }, (_, i) => `${i + 1}${String.fromCharCode(96 + rank)}`)
}

// =============================================================================
// 盤
// =============================================================================

/** 図に置く駒（"5e" のマスに、先手 / 後手の駒） */
export interface DiagramPiece {
  type: PieceType
  owner: Player
  square: string
}

export const me = (type: PieceType, square: string): DiagramPiece => ({
  type,
  owner: 'sente',
  square,
})
export const opp = (type: PieceType, square: string): DiagramPiece => ({
  type,
  owner: 'gote',
  square,
})

/** 駒の並び → SFEN（先手番） */
export function sfenOf(pieces: DiagramPiece[], hand: CapturedPieces = {}): string {
  const placements: Placement[] = pieces.map((p) => ({
    type: p.type,
    owner: p.owner,
    pos: toPos(p.square),
  }))
  return toSfen(buildState(placements, hand))
}

/** 平手の初期配置 */
export const INITIAL_SFEN = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1'
/** 何も置いていない盤 */
export const EMPTY_SFEN = '9/9/9/9/9/9/9/9/9 b - 1'

/** 盤の上で、square の駒が動ける先（味方の駒のマスには行けない。相手の駒は取れる） */
export function reachOn(pieces: DiagramPiece[], square: string): string[] {
  const state = buildState(
    pieces.map((p) => ({ type: p.type, owner: p.owner, pos: toPos(p.square) })),
  )
  const from = toPos(square)
  const piece = state.board[from.row][from.col]
  if (!piece) throw new Error(`${square} に駒がない`)
  return getPossibleMoves(state.board, from, piece).map(toSquare)
}

/** 何もない盤に駒を1つだけ置いたときに動ける先 */
export function reachAlone(type: PieceType, square: string): string[] {
  return reachOn([me(type, square)], square)
}

const strong = (square: string): DiagramHighlight => ({ square, tone: 'strong' })
const soft = (square: string): DiagramHighlight => ({ square, tone: 'soft' })

/** 範囲（筋 fileMin〜fileMax・段 rankMin〜rankMax） */
export const range = (
  fileMin: number,
  fileMax: number,
  rankMin: number,
  rankMax: number,
): DiagramRange => ({ fileMin, fileMax, rankMin, rankMax })

/**
 * 駒の動ける先を光らせた図。from の駒は濃く、動ける先は淡く光る
 * （相手の駒のマスも、取れるなら淡く光る）
 */
export function movesDiagram(
  pieces: DiagramPiece[],
  from: string[],
  diagramRange?: DiagramRange,
): BoardDiagram {
  const targets = [...new Set(from.flatMap((sq) => reachOn(pieces, sq)))]
  return {
    sfen: sfenOf(pieces),
    ...(diagramRange && { range: diagramRange }),
    highlights: [...from.map(strong), ...targets.filter((t) => !from.includes(t)).map(soft)],
  }
}

/** マスを光らせただけの図（strong は濃く、soft は淡く） */
export function marksDiagram(
  sfen: string,
  marks: { strong?: string[]; soft?: string[] },
  diagramRange?: DiagramRange,
): BoardDiagram {
  return {
    sfen,
    ...(diagramRange && { range: diagramRange }),
    highlights: [...(marks.strong ?? []).map(strong), ...(marks.soft ?? []).map(soft)],
  }
}

// =============================================================================
// 図や問いの「事実」（テストがアプリ側のルールで確かめる）
// =============================================================================

export type LectureFact =
  /** 淡く光ったマスが、濃く光ったマス（from）の駒の動ける先とちょうど同じ */
  | { kind: 'reach'; from: string[] }
  /**
   * 「光ったマスに動ける駒はどれ？」: 選択肢 i は駒 pieces[i]。何もない盤の at に置いたとき、
   * 答えの駒だけが、淡く光ったマスにちょうど動ける
   */
  | { kind: 'which-piece'; at: string; pieces: PieceType[] }
  /** 答え（クイズは正解の選択肢、説明は本文）に、濃く光ったマスの名前が書いてある */
  | { kind: 'square-name' }
  /** 「何マス動ける？」: 選択肢 i は counts[i] マス。答えが from の駒の動ける先の数 */
  | { kind: 'reach-count'; from: string; counts: number[] }
  /** 「どの筋に打てる？」: 選択肢 i は筋 files[i]。持ち駒 piece を、答えの筋にだけ打てる */
  | { kind: 'drop-files'; piece: PieceType; files: number[] }
  /** 「どの段に打てない？」: 選択肢 i は段 ranks[i]。何もない盤で、持ち駒 piece を答えの段にだけ打てない */
  | { kind: 'drop-ranks'; piece: PieceType; ranks: number[] }
  /** 「打てる？」: 持ち駒 piece を筋 file に打てるなら、答えが「打てる」で始まる */
  | { kind: 'can-drop'; piece: PieceType; file: number }
  /** 図の局面で、side の玉が王手されている（されていない） */
  | { kind: 'check'; side: Player; inCheck: boolean }
  /** 「どこに置く？」: 選択肢 i はマス squares[i]。答えのマスにだけ、自分の piece がある */
  | { kind: 'piece-at'; piece: PieceType; squares: string[] }
  // ---- ここから第2章「王手と詰み」（outeTsumiLecture.ts）で使う ----
  /** 図の局面で、相手（後手）の玉が詰んでいる（いない）。クイズなら「詰んでいる」の選択肢が答えと合う */
  | { kind: 'mate'; mated: boolean }
  /** 図の局面で、自分（先手）の手 move（SFEN の手）は指せて、指すと相手の玉が詰む */
  | { kind: 'mate-move'; move: string }
  /** 「どれで詰む？」: 選択肢 i は手 moves[i]（指せる手）。答えの手だけ相手の玉が詰む。選択肢に行き先のマスの名前がある */
  | { kind: 'mate-choice'; moves: string[] }
  /** 図の局面で、自分の玉は王手されていて、手 move は指せて、かわし方は how */
  | { kind: 'evasion'; move: string; how: Evasion }
  /** 図の局面で、自分の玉は王手されていて、できるかわし方はちょうど available */
  | { kind: 'evasion-set'; available: Evasion[] }
  /** 「どうかわす？」: 選択肢 i はかわし方 kinds[i]。答えのかわし方だけができる */
  | { kind: 'evasion-kinds'; kinds: Evasion[] }
  /** 淡く光ったマスが、濃く光った from の玉が（王手をかわして）逃げられるマスとちょうど同じ */
  | { kind: 'escapes'; from: string }
  /** 「どのマス？」: 選択肢 i はマス squares[i]。from の玉がそこへ逃げられるか（指せるか）が legal と同じなのは答えだけ */
  | { kind: 'escape-choice'; from: string; squares: string[]; legal: boolean }
  /** 淡く光ったマスが、持ち駒 piece を打てる（王手を防げる）マスとちょうど同じ */
  | { kind: 'block-drops'; piece: PieceType }
  /** 「どれ？」: 選択肢 i は手 moves[i]。答えの手だけ指せる。選択肢に動かす駒の名前がある */
  | { kind: 'legal-choice'; moves: string[] }
  /** 持ち駒の歩を to に打つと打ち歩詰め（詰むが、打てない）。クイズなら答えが「打てない」で始まる */
  | { kind: 'uchifuzume'; to: string }
  /** from → to の手の棋譜（「７六歩」）。図に矢印があり、説明なら本文に、クイズなら答えの選択肢に書いてある */
  | { kind: 'kifu'; from: string; to: string }
  /** 淡く光ったマスが筋 file の全部のマスで、答え（クイズ）は「◯筋」 */
  | { kind: 'file'; file: number }
  /** 淡く光ったマスが段 rank の全部のマスで、答え（クイズ）は「◯段目」 */
  | { kind: 'rank'; rank: number }
  /** 持ち駒の歩を to に打てて、王手になるが詰まない（打ち歩詰めではない）。クイズなら答えが「打てる」で始まる */
  | { kind: 'drop-check'; to: string }
  // ---- ここから第3章「損をしない」（sonWoShinaiLecture.ts）で使う ----
  /** 図解の棒が駒の点数（アプリの駒の価値 × 10）と同じ。棒の名前は駒の名前 */
  | { kind: 'value-chart' }
  /** 「どれが高い（安い）？」: 選択肢 i は駒 pieces[i]。答えの駒だけが、いちばん高い（安い） */
  | { kind: 'value-choice'; pieces: PieceType[]; pick: 'max' | 'min' }
  /** 「どうなった？」: 自分の駒 gave を取られて、相手の駒 got を取った。答えが「得をした・損をした・損得なし」の正しいもの */
  | { kind: 'trade'; gave: PieceType[]; got: PieceType[] }
  /** 図の局面で、自分の手 move の駒の損得（取った駒 − 取り合いで取られる駒）が gain。矢印がある */
  | { kind: 'gain'; move: string; gain: number }
  /** 「取るとどうなる？」: 手 move の駒の損得の向きが、答え（得をする・損をする・損得なし）と同じ。矢印がある */
  | { kind: 'capture-result'; move: string }
  /**
   * 「どの手？」: 選択肢 i は手 moves[i]（指せる手）。
   * best: 答えの手だけ駒の損得がいちばん大きい / safe: 答えの手だけ、指したあと相手に取り合いで得をされない（損得が 0 以上）
   */
  | { kind: 'gain-choice'; moves: string[]; mode: 'best' | 'safe' }
  /** 「どの駒？」: 選択肢 i は自分の駒 squares[i]。want が himo なら答えだけひもが付いている、uki なら答えだけ浮き駒 */
  | { kind: 'himo-choice'; squares: string[]; want: 'himo' | 'uki' }
  /** 「どの駒？」: 選択肢 i は自分の駒 squares[i]。答えの駒だけ、相手の番なら取られて損をする（タダで取られる） */
  | { kind: 'hanging-choice'; squares: string[] }
  /** 図の局面で、相手の番なら取られて損をする自分の駒が、ちょうど squares（濃く光らせる） */
  | { kind: 'hanging'; squares: string[] }
  /** 図の局面で、自分の駒 square にひもを付けている自分の駒が、ちょうど by（square を濃く、by を淡く光らせる） */
  | { kind: 'himo'; square: string; by: string[] }
  /** 図の局面で、自分の駒がどれか取られて損をする。手 move を指すと、相手は取り合いで得をできない。矢印がある */
  | { kind: 'safe-move'; move: string }
  /** 手 move のあと、動かした（打った）駒が、ちょうど targets の相手の駒をねらう（2つ以上）。その駒は取られて損をしない */
  | { kind: 'fork'; move: string; targets: string[] }
  /** 「どこ？」: 選択肢 i は手 moves[i]。答えの手だけ、両取り（相手の駒を2つ以上ねらう）で、取られて損をしない */
  | { kind: 'fork-choice'; moves: string[] }
  /** 手 move のあと、動かした駒が front の相手の駒をねらい、front がどくと、うしろの back をねらう（串刺し） */
  | { kind: 'skewer'; move: string; front: string; back: string }
  /** 「どこ？」: 選択肢 i は手 moves[i]。答えの手だけ串刺しになり、取られて損をしない */
  | { kind: 'skewer-choice'; moves: string[] }
  // ---- ここから第4章「序盤と作戦」（jobanLecture.ts）で使う ----
  /**
   * 図の局面は、初期配置から moves を（先手・後手の交互に）指した局面。
   * next があれば、その手は指せて、その手の矢印があり、棋譜（「２六歩」「同銀成」）が本文か答えの選択肢にある
   */
  | { kind: 'opening-line'; moves: string[]; next?: string }
  /**
   * 「どの手？」: 図は初期配置から line を指した局面。選択肢 i は手 moves[i]（指せる手）の棋譜。答えの手だけが rule に合う。
   * kakumichi: 角の動ける先がいちばん増える / hishasaki: 飛車の前の歩を進める / ou-away: 玉が飛車からいちばん遠くなる /
   * bogin: 棒銀の棋譜（lectureFactCheck.ts に別に書いたもの）の次の手
   */
  | {
      kind: 'opening-choice'
      line: string[]
      moves: string[]
      rule: 'kakumichi' | 'hishasaki' | 'ou-away' | 'bogin'
    }
  /** 囲いの形: 選択肢 i は囲い castles[i]（説明なら castles[0] だけ）。答えの囲いの形だけが、図の自分の駒にある */
  | { kind: 'castle'; castles: ('mino' | 'fune' | 'yagura' | 'anaguma')[] }
  /** 「何枚？」: 選択肢 i は counts[i] 枚。答えが、マス square に利いている side の駒の数 */
  | { kind: 'attackers'; square: string; side: Player; counts: number[] }
  /** 「どちらに囲う？」: 答えが、自分の飛車と反対のほう（左のほう / 右のほう） */
  | { kind: 'king-side' }
  /** 「居飛車？振り飛車？」: 自分の飛車が２筋にいれば居飛車、ほかの筋なら振り飛車 */
  | { kind: 'senkei' }
  // ---- ここから第5章「中盤の戦い方」（chubanLecture.ts）で使う。確かめ方は chubanFactCheck.ts ----
  /** 「どちらの玉が堅い？」: 答えが、すぐまわり（8マス）にいる金・銀の多いほうの玉（自分の玉 / 相手の玉） */
  | { kind: 'king-safety' }
  /** 「何枚？」: 答えが、side の玉のすぐまわりにいる金・銀の数（選択肢は「◯枚」） */
  | { kind: 'guards'; side: Player }
  /** 図: battle（戦いの場所）から遠い自分の駒（遊び駒）が square の1枚だけで、ほかの自分の駒は戦いのそば */
  | { kind: 'idle'; battle: string; square: string }
  /** 「遊んでいる駒はどれ？」: 選択肢は「９九の銀」の形。答えの駒だけが遊び駒 */
  | { kind: 'idle-choice'; battle: string }
  /** 図: 遊び駒を動かす手 move の矢印があり、その手で battle に近づく */
  | { kind: 'activate'; battle: string; move: string }
  /**
   * 大駒の筋: major（飛車・角）はいま敵陣に利いていない。説明なら move で筋が通り（矢印つき）、
   * クイズなら「通る・通らない」の答えが、move のあと major が敵陣に利くかと同じ
   */
  | { kind: 'line-open'; major: string; move: string }
  // ---- ここから第6章「終盤の勝ち方」（shubanLecture.ts）で使う ----
  /**
   * 自分の手 move の種類（詰み・王手・必至・詰めろ・どれでもない。必至は詰めろより先に数える）。図に矢印がある。
   * 説明なら本文に、クイズなら答えの選択肢に、その種類の名前がある（クイズの選択肢は種類の名前で、重ならない）
   */
  | { kind: 'yose-kind'; move: string }
  /**
   * 「どの手？」: 選択肢 i は手 moves[i]（指せる手）。答えの手だけが want に合う。選択肢に行き先のマスの名前がある。
   * mate: 詰む / tsumero: 王手でない詰めろ（必至も入る） / hisshi: 王手でない必至 / uke: 王手でなく、自玉の詰めろを消す
   */
  | { kind: 'yose-choice'; moves: string[]; want: 'mate' | 'tsumero' | 'hisshi' | 'uke' }
  /** 「自分の玉に詰めろがかかっている？」: 相手の番なら相手に1手詰めがあるかが threatened。クイズなら答えが「かかっている」「かかっていない」の正しいもの */
  | { kind: 'threat'; threatened: boolean }
  /** 「玉の逃げ道は何マス？」: 選択肢 i は counts[i] マス。答えが、相手の玉が動けるマスの数（move があれば、その手を指したあと） */
  | { kind: 'king-escapes'; counts: number[]; move?: string }
  /** 「3手で詰むのはどれ？」: 選択肢 i は手 moves[i]（指せる手）。答えの手だけが、王手で、相手のどの応手のあとにも1手で詰む */
  | { kind: 'mate3-choice'; moves: string[] }
  /** 3手詰めの手順 moves（自分・相手・自分）。どれも指せて、1手目は3手詰めの1手目（どの応手にも詰む）、3手目で詰む。図に1手目の矢印 */
  | { kind: 'mate3-line'; moves: [string, string, string] }
  // ---- ここから第7章「戦法」（senpoLecture.ts）で使う。確かめ方は senpoFactCheck.ts ----
  /** 「どの手？」: 図は初期配置から line を指した局面。選択肢 i は手 moves[i] の棋譜。答えの手だけが、戦法 senpo の棋譜の次の手 */
  | { kind: 'senpo-choice'; senpo: 'shiken' | 'naka' | 'kyusen'; line: string[]; moves: string[] }
  /** 「何筋？」: 選択肢 i は files[i] 筋。答えが side の飛車のいる筋 */
  | { kind: 'rook-file'; side: Player; files: number[] }
  /** 囲いの名前: 選択肢 i は囲い castles[i]（説明なら castles[0] だけ）。答えの囲いの形だけが、図の side の駒にある */
  | {
      kind: 'castle-shape'
      side: Player
      castles: ('kata-mino' | 'hon-mino' | 'taka-mino' | 'fune')[]
    }

/** 王手のかわし方（逃げる・取る・合駒） */
export type Evasion = 'nige' | 'toru' | 'aigoma'

/**
 * 座学の1ステップ（テスト用の事実つき）
 * role: 'wrap' は、新しいことを教えない説明（あいさつ・まとめの一言・次への誘い）。
 * それ以外の説明は「新しいことの説明」で、直後にクイズを2〜3問置く（lectureRules.ts・テストで確かめる）
 */
export type FactStep = LectureStep & { fact?: LectureFact; role?: 'wrap' }

export const slide = (
  title: string,
  body: string,
  diagram?: BoardDiagram,
  fact?: LectureFact,
): FactStep => ({
  type: 'slide',
  content: { title, body, ...(diagram && { diagram }) },
  ...(fact && { fact }),
})

/** 図のない説明（駒猫が主役） */
export const talk = (title: string, body: string): FactStep => ({
  type: 'slide',
  content: { title, body, layout: 'character' },
})

/** 新しいことを教えない説明（あいさつ・まとめの一言・次への誘い。駒猫が主役） */
export const wrap = (title: string, body: string): FactStep => ({
  ...talk(title, body),
  role: 'wrap',
})

/** 図のない説明（ポイントカード） */
export const points = (
  title: string,
  body: string,
  headline: string,
  items: { icon?: 'bolt' | 'shield' | 'check' | 'clock' | 'star'; title: string; text: string }[],
): FactStep => ({
  type: 'slide',
  content: { title, body, layout: 'points', points: { headline, items } },
})

export const quiz = (
  question: string,
  choices: string[],
  answerIndex: number,
  explanation: string,
  diagram?: BoardDiagram,
  fact?: LectureFact,
): FactStep => ({
  type: 'quiz',
  content: { question, choices, answerIndex, explanation, ...(diagram && { diagram }) },
  ...(fact && { fact }),
})
