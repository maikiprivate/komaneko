/**
 * 囲いを組む型（コース「囲いを覚えよう」）
 *
 * 型 = 囲いが完成した局面（実戦でよく出る形）から、囲いの駒をいくつか「組む前のマス」に戻す。
 * 正解は、先手の合法手をすべて読んで「ちょうど N 手で囲いが完成する手順」を全部集める（手では書かない）。
 *
 * 手順は「自分 → 相手 → 自分 …」。自分の手が続く問題（相手のパス）は作らない。
 * 相手の手は、囲いに関係しない自然な手（端歩を突くなど）を前から順に使う。
 * 相手の手は、浅い読み（material.ts の replyGain）で相手にとっていちばん良い手の1つであることも確かめる。
 *
 * 採用の条件:
 *   - 囲いの完成まで、ちょうど N 手（それより短い手順がない）
 *   - どちらの玉にも王手がかかっていない
 *   - 正解の手順の数が多すぎない（maxPaths）
 *   - 正解の手を指しても駒を損しない（相手に駒を取られる手順がない）
 *   - 相手の手が合法で、相手にとっていちばん良い手の1つ
 *
 * 駒の損得の条件（正解がほかの手より歩1枚以上得）は、駒を取らない「組む」問題には当てはまらないので、
 * 代わりに「完成までの手数」で正解をしぼる（ほかの手では N 手で完成しない）。
 */

import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../../src/lib/shogi/rules'
import { parseSfen } from '../../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Position } from '../../../src/lib/shogi/types'
import { type Placement, legalMoves, samePos } from '../board'
import type { BoardMarks, Pattern, Step } from '../generator'
import { moveGain, replyGain } from '../material'
import { PIECE_LABEL } from './tesuji'

/** 囲いの駒1つ（このマスにこの駒があれば完成） */
export interface CastleSquare {
  type: PieceType
  pos: Position
}

/** 組む前のマスに戻せる駒 */
export interface UndoOption {
  /** 囲いのどのマスの駒か */
  at: Position
  /** 組む前にいたマス（ここから1つ選ぶ） */
  priors: Position[]
}

/** 囲い1つの定義 */
export interface CastleDef {
  /** 型 ID に使う名前（mino など） */
  key: string
  /** 表示名（美濃囲い など） */
  name: string
  /** 囲いが完成した局面（先手番・持ち駒なし。後手は初期配置） */
  completedSfen: string
  formation: CastleSquare[]
  undo: UndoOption[]
  /** 相手が指す手（前から順に使う。囲いに関係しない自然な手） */
  fillers: string[]
  /** 完成したときの解説（座標を使ってよい） */
  explanation: string
}

/** 筋・段 → Position（例: sq(2, 8) = ２八） */
export function sq(file: number, rank: number): Position {
  return { row: rank - 1, col: 9 - file }
}

const withTurn = (s: BoardState, turn: 'sente' | 'gote'): BoardState => ({ ...s, turn })

function placementsOf(state: BoardState): Placement[] {
  const result: Placement[] = []
  state.board.forEach((row, r) =>
    row.forEach((p, c) => {
      if (p) result.push({ type: p.type, owner: p.owner, pos: { row: r, col: c } })
    }),
  )
  return result
}

/** 囲いのマスのうち、まだ駒がそろっていないマス */
export function missingSquares(state: BoardState, formation: CastleSquare[]): CastleSquare[] {
  return formation.filter(({ type, pos }) => {
    const p = state.board[pos.row][pos.col]
    return !(p && p.owner === 'sente' && p.type === type)
  })
}

/**
 * 完成までに少なくとも必要な手数（読みの打ち切りに使う）
 * 玉: 今のマスから囲いのマスまでの距離（1手で1マスしか動けない）。玉以外: そろっていないマス1つにつき1手
 */
export function lowerBound(state: BoardState, formation: CastleSquare[]): number {
  let n = 0
  for (const f of missingSquares(state, formation)) {
    if (f.type !== 'ou') {
      n += 1
      continue
    }
    let king: Position | null = null
    state.board.forEach((row, r) =>
      row.forEach((p, c) => {
        if (p && p.owner === 'sente' && p.type === 'ou') king = { row: r, col: c }
      }),
    )
    const k = king as Position | null
    n += k ? Math.max(Math.abs(k.row - f.pos.row), Math.abs(k.col - f.pos.col)) : 99
  }
  return n
}

/**
 * ちょうど depth 手（自分の手の数）で囲いが完成する手順をすべて集める。自分の手の間に相手の手（fillers）をはさむ。
 * 読みは lowerBound で打ち切る（必要な手数が残りの手数より多くなったら、その先を読まない）
 */
export function findCompletions(
  start: BoardState,
  formation: CastleSquare[],
  fillers: string[],
  depth: number,
): string[][] {
  const results: string[][] = []
  const walk = (state: BoardState, left: number, line: string[]) => {
    for (const m of legalMoves(withTurn(state, 'sente'), 'sente')) {
      const next = applyMove(withTurn(state, 'sente'), m.move)
      const need = lowerBound(next, formation)
      if (need > left - 1) continue
      if (left === 1) {
        results.push([...line, m.sfen])
        continue
      }
      const filler = fillers[line.length / 2]
      const gote = filler
        ? legalMoves(withTurn(next, 'gote'), 'gote').find((g) => g.sfen === filler)
        : undefined
      if (!gote) continue
      walk(applyMove(withTurn(next, 'gote'), gote.move), left - 1, [...line, m.sfen, gote.sfen])
    }
  }
  if (lowerBound(start, formation) <= depth) walk(start, depth, [])
  return results
}

/** 手順の途中の局面（自分の手番の前）をすべて、手順の前から順に */
function statesAlong(start: BoardState, line: string[]): BoardState[] {
  const states: BoardState[] = [start]
  let s = start
  for (const [i, mv] of line.entries()) {
    const player = i % 2 === 0 ? 'sente' : 'gote'
    const m = legalMoves(withTurn(s, player), player).find((x) => x.sfen === mv)
    if (!m) throw new Error(`合法手でない: ${mv}`)
    s = applyMove(withTurn(s, player), m.move)
    states.push(s)
  }
  return states
}

const labelOf = (t: PieceType) => PIECE_LABEL[t] ?? t

/** そろっていない囲いの駒の名前（「玉と銀」など。同じ駒は1回） */
export function missingPieceText(state: BoardState, formation: CastleSquare[]): string {
  const types = [...new Set(missingSquares(state, formation).map((f) => f.type))]
  const order: PieceType[] = ['ou', 'kin', 'gin', 'kyo', 'kei']
  types.sort((a, b) => order.indexOf(a) - order.indexOf(b))
  return types.map(labelOf).join('と')
}

/** 相手の手のようす（座標を使わない） */
function replyText(sfen: string): string {
  const file = Number(sfen[0])
  return file === 1 || file === 9 ? '相手は端の歩を突いたにゃ。' : '相手は歩を突いたにゃ。'
}

export interface BuildOptions {
  castle: CastleDef
  /** 完成までの自分の手数 */
  distance: number
  /** 戻してよい駒の種類（省略時はすべて） */
  only?: PieceType[]
  /** 正解の手順の最大数（既定 4） */
  maxPaths?: number
  /** 指示文の書き出し（省略時は「〇〇を組むにゃ！」） */
  lead?: string
  /** 型 ID の後ろにつける文字（同じ囲い・手数で別の型にするとき） */
  suffix?: string
  /** 指示文に囲いの名前を出さない（まとめ: 形からどの囲いか見分ける。解説で名前を明かす） */
  hideName?: boolean
}

interface BuildParams {
  moved: { from: Position; to: Position }[]
  sequences?: string[][]
}

/** 囲いを組む問題のメタ情報（テストがアプリ側のルールで確かめるため） */
export interface BuildMeta {
  kind: 'castle-build'
  castle: string
  formation: CastleSquare[]
  distance: number
  /** 相手が指す手（前から順に） */
  fillers: string[]
}

export function buildPattern(opts: BuildOptions): Pattern {
  const { castle, distance } = opts
  const base = placementsOf(parseSfen(castle.completedSfen))
  const undo = opts.only
    ? castle.undo.filter((u) => {
        const piece = base.find((p) => samePos(p.pos, u.at))
        return piece && opts.only?.includes(piece.type)
      })
    : castle.undo
  if (undo.length === 0) throw new Error(`${castle.key}: 戻せる駒がない`)
  const maxPaths = opts.maxPaths ?? 4

  const sequencesOf = (raw: Record<string, unknown>) =>
    (raw as unknown as BuildParams).sequences ?? []

  return {
    id: `castle-${castle.key}-build-${distance}${opts.suffix ?? ''}${opts.hideName ? '-guess' : ''}`,
    description: `${castle.name}の完成形から囲いの駒を組む前のマスに戻し、ちょうど${distance}手で完成する局面だけ採用（正解は合法手を読んで全部集める）`,
    sample: (rng) => {
      let chosen = undo.filter(() => rng.int(0, 1) === 1)
      if (chosen.length === 0) chosen = [rng.pick(undo)]
      const moved = chosen.map((u) => ({ from: rng.pick(u.priors), to: u.at }))
      const placements = base.map((p) => {
        const m = moved.find((mv) => samePos(mv.to, p.pos))
        return m ? { ...p, pos: m.from } : p
      })
      return { placements, subject: moved[0].from, params: { moved } }
    },
    reject: (ctx, raw) => {
      const params = raw as unknown as BuildParams
      if (isCheck(ctx.state.board, 'sente') || isCheck(ctx.state.board, 'gote')) {
        return '王手がかかっている'
      }
      for (let d = 1; d < distance; d++) {
        if (findCompletions(ctx.state, castle.formation, castle.fillers, d).length > 0) {
          return `${d}手で完成してしまう（指定の${distance}手より短い）`
        }
      }
      const sequences = findCompletions(ctx.state, castle.formation, castle.fillers, distance)
      if (sequences.length === 0) return `${distance}手では完成しない`
      if (sequences.length > maxPaths) return '正解の手順が多すぎる'
      for (const line of sequences) {
        const states = statesAlong(ctx.state, line)
        for (let i = 0; i < line.length; i++) {
          const before = states[i]
          if (i % 2 === 0) {
            // 自分の手: 指した後に駒を取られない（駒の損得が 0 より悪くならない）
            const m = legalMoves(withTurn(before, 'sente'), 'sente').find((x) => x.sfen === line[i])
            if (!m || moveGain(withTurn(before, 'sente'), m) < 0) return '組む途中で駒を取られる'
          } else {
            // 相手の手: 相手にとっていちばん良い手の1つ
            const replies = legalMoves(withTurn(before, 'gote'), 'gote')
            const best = Math.max(...replies.map((r) => replyGain(before, r)))
            const r = replies.find((x) => x.sfen === line[i])
            if (!r || replyGain(before, r) < best) return '相手の手が相手にいちばん良い手でない'
          }
        }
        if (isCheck(states[states.length - 1].board, 'sente')) return '組んだ後に王手がかかる'
      }
      params.sequences = sequences
      return null
    },
    solve: (ctx, raw): Step[][] =>
      sequencesOf(raw).map((line) => {
        const states = statesAlong(ctx.state, line)
        return line.map((mv, i) => {
          if (i === 0 || i % 2 === 1) return mv
          const left = distance - i / 2
          const text = `${replyText(line[i - 1])}あと${left}手で完成にゃ！${missingPieceText(states[i], castle.formation)}を動かすにゃ。`
          return { move: mv, instruction: text }
        })
      }),
    instruction: (ctx) => {
      const lead = opts.lead ?? `${castle.name}を組むにゃ！`
      const pieces = missingPieceText(ctx.state, castle.formation)
      const tail = distance >= 2 ? '相手も1手ずつ指してくるにゃ。' : ''
      const goal = opts.hideName ? '囲い' : castle.name
      return `${lead}${pieces}を動かして、あと${distance}手で${goal}を完成させるにゃ。${tail}`
    },
    explanation: () => castle.explanation,
    meta: (): BuildMeta => ({
      kind: 'castle-build',
      castle: castle.key,
      formation: castle.formation,
      distance,
      fillers: castle.fillers,
    }),
    marks: (ctx, raw): BoardMarks => {
      const params = raw as unknown as BuildParams
      return {
        from: params.moved.map((m) => m.from),
        to: missingSquares(ctx.state, castle.formation).map((f) => f.pos),
        targets: [],
      }
    },
  }
}

// =============================================================================
// 囲いの定義（完成形は先手番。後手は初期配置のまま）
// =============================================================================

/** 相手が指す手（端歩・飛車先の歩。囲いにも駒の取り合いにも関係しない） */
const FILLERS = ['9c9d', '1c1d', '8c8d']

/** 美濃囲い（四間飛車）: 玉２八・銀３八・金４九・金５八 */
export const MINO: CastleDef = {
  key: 'mino',
  name: '美濃囲い',
  completedSfen: 'lnsgkgsnl/1r5b1/ppppppppp/9/9/2PPPP3/PPB3PPP/2SRG1SK1/LN3G1NL b - 1',
  formation: [
    { type: 'ou', pos: sq(2, 8) },
    { type: 'gin', pos: sq(3, 8) },
    { type: 'kin', pos: sq(4, 9) },
    { type: 'kin', pos: sq(5, 8) },
  ],
  undo: [
    { at: sq(2, 8), priors: [sq(3, 8), sq(3, 9), sq(4, 8)] }, // 玉: ４八 → ３八 → ２八 と移る途中
    { at: sq(3, 8), priors: [sq(3, 9)] }, // 銀: 初期位置の３九から
    { at: sq(5, 8), priors: [sq(6, 9)] }, // 金: 初期位置の６九から
  ],
  fillers: FILLERS,
  explanation:
    '美濃囲いの完成にゃ！飛車を左に振って、玉を２八まで動かし、３八の銀と４九・５八の金で守る形にゃ。振り飛車でいちばんよく使う囲いで、横からの攻めに強いにゃ。少ない手数で組めるのもいいところにゃ。',
}

/** 舟囲い（居飛車）: 玉７八・金６九・金５八 */
export const FUNE: CastleDef = {
  key: 'fune',
  name: '舟囲い',
  completedSfen: 'lnsgkgsnl/1r5b1/ppppppppp/9/9/2P1P2P1/PP1P1PP1P/1BK1G2R1/LNSG2SNL b - 1',
  formation: [
    { type: 'ou', pos: sq(7, 8) },
    { type: 'kin', pos: sq(6, 9) },
    { type: 'kin', pos: sq(5, 8) },
  ],
  undo: [
    { at: sq(7, 8), priors: [sq(6, 8), sq(5, 9)] }, // 玉: 初期位置の５九 → ６八 → ７八
    { at: sq(5, 8), priors: [sq(4, 9)] }, // 金: 初期位置の４九から
  ],
  fillers: FILLERS,
  explanation:
    '舟囲いの完成にゃ！玉を７八に寄せて、６九・５八の金で守る形にゃ。居飛車で、少ない手数で組めるから、早く攻めたいときに使う囲いにゃ。ただし玉の上（７七や８七のあたり）があいていて、上からの攻めには弱いにゃ。',
}

/** 金矢倉（居飛車）: 玉８八・金７八・銀７七・金６七 */
export const YAGURA: CastleDef = {
  key: 'yagura',
  name: '矢倉囲い',
  completedSfen: 'lnsgkgsnl/1r5b1/ppppppppp/9/9/2PPP2P1/PPSG1PP1P/1KG2S1R1/LNB4NL b - 1',
  formation: [
    { type: 'ou', pos: sq(8, 8) },
    { type: 'kin', pos: sq(7, 8) },
    { type: 'gin', pos: sq(7, 7) },
    { type: 'kin', pos: sq(6, 7) },
  ],
  undo: [
    { at: sq(8, 8), priors: [sq(7, 8)] }, // 玉: ７八 → ８八（金より先に入る）
    { at: sq(7, 8), priors: [sq(6, 9)] }, // 金: 初期位置の６九から
    { at: sq(7, 7), priors: [sq(6, 8)] }, // 銀: ６八から７七へ
    { at: sq(6, 7), priors: [sq(5, 8)] }, // 金: ５八から６七へ
  ],
  fillers: FILLERS,
  explanation:
    '金矢倉の完成にゃ！玉を８八に入れて、７八の金・７七の銀・６七の金で守る形にゃ。金銀3枚が玉の上と横をしっかり守るから、正面（上）からの攻めに強いにゃ。居飛車どうしの戦いでよく使う、じっくり組む囲いにゃ。',
}

/** 居飛車穴熊: 玉９九・香９八・銀８八・金７九 */
export const ANAGUMA: CastleDef = {
  key: 'anaguma',
  name: '穴熊囲い',
  completedSfen: 'lnsgkgsnl/1r5b1/ppppppppp/9/9/2P1P2P1/PPBP1PP1P/LS2GS1R1/KNG4NL b - 1',
  formation: [
    { type: 'ou', pos: sq(9, 9) },
    { type: 'kyo', pos: sq(9, 8) },
    { type: 'gin', pos: sq(8, 8) },
    { type: 'kin', pos: sq(7, 9) },
  ],
  undo: [
    { at: sq(9, 9), priors: [sq(8, 8), sq(7, 8)] }, // 玉: ７八 → ８八 → ９九（香が上がった後に入る）
    { at: sq(9, 8), priors: [sq(9, 9)] }, // 香: ９九から９八へ上がって、玉の入るすき間を作る
    { at: sq(8, 8), priors: [sq(7, 9)] }, // 銀: ７九から８八へ（玉が入った後にふたをする）
    { at: sq(7, 9), priors: [sq(6, 9), sq(7, 8)] }, // 金: 初期位置の６九から、または７八から７九へ
  ],
  fillers: FILLERS,
  explanation:
    '居飛車穴熊の完成にゃ！香を９八に上げて、玉をいちばん隅の９九にもぐらせ、８八の銀と７九の金でふたをする形にゃ。玉が王手のかかりにくい隅にいるから、とても固い囲いにゃ。そのかわり組むのに手数がかかるにゃ。',
}

export const CASTLES = { mino: MINO, fune: FUNE, yagura: YAGURA, anaguma: ANAGUMA }
