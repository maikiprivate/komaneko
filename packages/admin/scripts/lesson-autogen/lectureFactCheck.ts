/**
 * 座学の盤の図・クイズの「事実」を、アプリ側のルール（app/lib/shogi）で確かめる部品（テスト用）
 *
 * komaRules.test.ts（第1章）と outeTsumi.test.ts（第2章）で使う。生成とは別に書いたもの。
 * appCheck.ts と同じく、アプリのコードを読むので Vitest からだけ使う。
 */

import type { BoardDiagram } from '@komaneko/shared'
import type { SequenceMove } from '../../../app/mocks/lessonData'
import type { BoardState, PieceType, Position } from '../../src/lib/shogi/types'
import {
  type AppYoseKind,
  appApply,
  appAttackers,
  appCovers,
  appDefends,
  appExchange,
  appGivesCheck,
  appHasMate1,
  appIsHisshi,
  appIsTsumero,
  appKingEscapes,
  appLegal,
  appMate3First,
  appMatesBy,
  appMoveGain,
  appPlay,
  appThreatened,
  appYoseKind,
  asTurn,
  findOwn,
  openingBest,
} from './appCheck'
import {
  appGetDropPositions,
  appGetPossibleMoves,
  appIsCheck,
  appIsCheckmate,
  appIsDropPawnMate,
  appParseSfen,
  appPieceValues,
  movesMatch,
  parseSfenMove,
} from './appLogic'
import type { Evasion, FactStep, LectureFact } from './patterns/komaRulesDiagram'

export const ZEN = ['', '１', '２', '３', '４', '５', '６', '７', '８', '９']
export const KANJI = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九']
export const LABEL: Record<string, string> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛車',
  ou: '玉',
  to: 'と金',
  narikyo: '成香',
  narikei: '成桂',
  narigin: '成銀',
  uma: '馬',
  ryu: '龍',
}
/** 棋譜の駒の名前 */
export const KIFU: Record<string, string> = { ...LABEL, hi: '飛' }

/** "5e" → 盤の位置（9筋が col 0、一段目が row 0） */
export const pos = (square: string): Position => ({
  row: square.charCodeAt(1) - 'a'.charCodeAt(0),
  col: 9 - Number(square[0]),
})
export const name = (square: string) => `${ZEN[Number(square[0])]}${KANJI[pos(square).row + 1]}`
export const key = (p: Position) => `${9 - p.col}${String.fromCharCode(97 + p.row)}`
export const sorted = (xs: string[]) => [...xs].sort()
const same = (a: string[], b: string[]) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))

export function appReach(state: BoardState, square: string): string[] {
  const p = pos(square)
  const piece = state.board[p.row][p.col]
  if (!piece) throw new Error(`${square} に駒がない`)
  return appGetPossibleMoves(state.board, p, piece).map(key)
}

/** 何もない盤に先手の駒を1つ置いたときの動ける先 */
export function appReachAlone(type: PieceType, square: string): string[] {
  const state = appParseSfen('9/9/9/9/9/9/9/9/9 b - 1')
  const p = pos(square)
  state.board[p.row][p.col] = { type, owner: 'sente' }
  return appReach(state, square)
}

export function parseMove(move: string): SequenceMove {
  const m = parseSfenMove(move)
  if (!m) throw new Error(`手が読めない: ${move}`)
  return m
}

export const isLegalFor = (state: BoardState, m: SequenceMove) =>
  appLegal(state, 'sente').some((l) => movesMatch(m, l))

/** 指すと相手（後手）の玉が詰むか */
export function matesApp(state: BoardState, m: SequenceMove): boolean {
  const next = asTurn(appApply(state, m), 'gote')
  return appIsCheck(next.board, 'gote') && appIsCheckmate(next, 'gote')
}

function ownKing(state: BoardState): Position {
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = state.board[row][col]
      if (p?.type === 'ou' && p.owner === 'sente') return { row, col }
    }
  }
  throw new Error('自分の玉がない')
}

/** 王手のかわし方の種類 */
export function evasionOf(state: BoardState, m: SequenceMove): Evasion {
  const king = ownKing(state)
  const target = state.board[m.to.row][m.to.col]
  if (target && target.owner === 'gote') {
    const attacks = appGetPossibleMoves(state.board, m.to, target).some(
      (p: Position) => p.row === king.row && p.col === king.col,
    )
    if (attacks) return 'toru'
  }
  const fromKing = m.type === 'move' && m.from && m.from.row === king.row && m.from.col === king.col
  return fromKing ? 'nige' : 'aigoma'
}

export function evasionKinds(state: BoardState): Set<Evasion> {
  return new Set(appLegal(state, 'sente').map((m) => evasionOf(state, m)))
}

// ---- 第3章「損をしない」で使う（駒の損得・ひも・両取り） ----

/** 手で動かす（打つ）駒の種類 */
function moverOf(state: BoardState, m: SequenceMove): PieceType | undefined {
  return m.type === 'drop'
    ? m.piece
    : m.from
      ? state.board[m.from.row][m.from.col]?.type
      : undefined
}

const coversApp = appCovers

/** square の駒にひもを付けている（利いている）自分の駒のマス */
export function himoOf(state: BoardState, square: string): string[] {
  const t = pos(square)
  const out: string[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = state.board[row][col]
      if (p?.owner !== 'sente' || (row === t.row && col === t.col)) continue
      if (coversApp(state, { row, col }, t)) out.push(key({ row, col }))
    }
  }
  return out
}

/**
 * square での取り合いだけを読んだ、player のいちばん大きい得（取らずにやめれば 0）。
 * ほかのマスの駒は数えない（「この駒はタダで取られるか」を、駒ごとに見るため）
 */
export function exchangeOn(
  state: BoardState,
  square: string,
  player: 'sente' | 'gote',
  depth = 6,
): number {
  if (depth <= 0) return 0
  const t = pos(square)
  const target = state.board[t.row][t.col]
  if (!target || target.owner === player) return 0
  let best = 0
  for (const m of appLegal(state, player)) {
    if (m.to.row !== t.row || m.to.col !== t.col) continue
    const next = appApply(asTurn(state, player), m, player)
    const gain =
      appPieceValues[target.type] -
      exchangeOn(next, square, player === 'sente' ? 'gote' : 'sente', depth - 1)
    best = Math.max(best, gain)
  }
  return best
}

/** 相手の番なら、square の自分の駒を取られて損をする（その駒をめぐる取り合いで、相手が得をする） */
export function hangingApp(state: BoardState, square: string): boolean {
  return exchangeOn(state, square, 'gote') > 0
}

/** 自分の駒のうち、相手の番なら取られて損をする駒のマス */
function hangingAll(state: BoardState): string[] {
  const out: string[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      if (state.board[row][col]?.owner !== 'sente') continue
      const sq = key({ row, col })
      if (hangingApp(state, sq)) out.push(sq)
    }
  }
  return out
}

/** 手 m のあと、動かした駒がねらう（利いている）相手の駒のマス */
export function aimsAfter(state: BoardState, m: SequenceMove): string[] {
  const next = appApply(state, m)
  const piece = next.board[m.to.row][m.to.col]
  if (!piece) return []
  return appGetPossibleMoves(next.board, m.to, piece)
    .filter((p: Position) => next.board[p.row][p.col]?.owner === 'gote')
    .map(key)
}

/** 手 m が串刺し: ねらう相手の駒の1つがどくと、うしろの相手の駒をねらえる。[前, うしろ] */
export function skewerOf(state: BoardState, m: SequenceMove): [string, string] | null {
  const next = appApply(state, m)
  for (const front of aimsAfter(state, m)) {
    const f = pos(front)
    const board = next.board.map((r) => [...r])
    board[f.row][f.col] = null
    const piece = board[m.to.row][m.to.col]
    if (!piece) continue
    const before = new Set(aimsAfter(state, m))
    const back = appGetPossibleMoves(board, m.to, piece)
      .filter((p: Position) => board[p.row][p.col]?.owner === 'gote')
      .map(key)
      .find((sq: string) => !before.has(sq))
    if (back) return [front, back]
  }
  return null
}

/** 駒の損得の向き → 選択肢の言葉 */
function gainLabel(gain: number, labels: [string, string, string]): string {
  return gain > 0 ? labels[0] : gain < 0 ? labels[1] : labels[2]
}

const GAIN_LABELS: [string, string, string] = ['得をする', '損をする', '損得なし']
const TRADE_LABELS: [string, string, string] = ['得をした', '損をした', '損得なし']
const VALUE_TYPES = Object.fromEntries(Object.entries(LABEL).map(([t, l]) => [l, t as PieceType]))

/** 手の図: 動かす手は矢印、打つ手は行き先が濃く光る */
function moveMarked(d: BoardDiagram, move: string): boolean {
  // 成る手（末尾の +）も、行き先は2文字目からの2文字
  const to = move.replace(/\+$/, '').slice(-2)
  if (move[1] === '*')
    return (d.highlights ?? []).some((h) => h.square === to && h.tone === 'strong')
  return (d.arrows ?? []).some((a) => a.from === move.slice(0, 2) && a.to === to)
}

const tone = (d: BoardDiagram, t: 'strong' | 'soft') =>
  (d.highlights ?? []).filter((h) => h.tone === t).map((h) => h.square)

const EMPTY = '9/9/9/9/9/9/9/9/9 b - 1'
const EVASION_LABEL: Record<Evasion, string> = { nige: '逃げる', toru: '取る', aigoma: '合駒' }

// ---- 第4章「序盤と作戦」で使う（序盤の手順・棒銀の棋譜・囲いの形） ----

/** 平手の初期配置 */
export const INITIAL = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1'

/**
 * 棒銀の棋譜（生成の patterns/jobanPatterns.ts とは別に、棋譜の形で書いたもの）。
 * 相手は２筋を３二金で守る形。▲は先手、△は後手の手。相手のほかの手（ふつうの序盤の手）はこの間にはさまってよい
 */
export const BOGIN_KIFU = [
  '▲２六歩',
  '▲２五歩',
  '▲３八銀',
  '▲２七銀',
  '▲２六銀',
  '▲１五銀',
  '▲２四歩',
  '△同歩',
  '▲同銀',
  '△２三歩',
  '▲同銀成',
  '△同金',
  '▲同飛成',
]
/** 棒銀の手順の間に、先手がはさんでよい手 */
export const BOGIN_ALLOWED_EXTRAS = new Set(['▲７八金', '▲６八玉', '▲７八玉', '▲５八金', '▲９六歩'])

/** 局面 state で手 m を指したときの棋譜（「２六歩」。前の手と同じマスなら「同銀」。成るなら「成」） */
export function kifuLabel(state: BoardState, m: SequenceMove, prevTo?: Position): string {
  const piece = moverOf(state, m)
  if (!piece) throw new Error('動かす駒がない')
  const where =
    prevTo && prevTo.row === m.to.row && prevTo.col === m.to.col ? '同' : name(key(m.to))
  return `${where}${KIFU[piece]}${m.promote ? '成' : ''}`
}

/** 初期配置から手順を指す（先手・後手の交互）。指せない手があれば null。棋譜と、最後の局面（先手番）を返す */
export function replayApp(
  line: string[],
): { state: BoardState; labels: string[]; lastTo?: Position } | null {
  let s = appParseSfen(INITIAL)
  const labels: string[] = []
  let lastTo: Position | undefined
  for (const [i, mv] of line.entries()) {
    const player = i % 2 === 0 ? 'sente' : 'gote'
    const m = parseMove(mv)
    const turn = asTurn(s, player)
    if (!appLegal(turn, player).some((l) => movesMatch(m, l))) return null
    labels.push(`${player === 'sente' ? '▲' : '△'}${kifuLabel(turn, m, lastTo)}`)
    s = appApply(turn, m, player)
    lastTo = m.to
  }
  return { state: asTurn(s, 'sente'), labels, lastTo }
}

/**
 * 手順 line のあとの先手の手 answer が、棒銀の棋譜（BOGIN_KIFU）の次の手か。ちがえば理由
 * 先手の手は棋譜どおり（はさんでよい手は BOGIN_ALLOWED_EXTRAS だけ）、後手の手は棋譜の△の手か、はさまったふつうの手
 */
export function boginErrors(line: string[], answer: string): string[] {
  const played = replayApp(line)
  if (!played) return ['手順が指せない']
  const ans = parseMove(answer)
  if (!isLegalFor(played.state, ans)) return [`${answer} が指せない`]
  const labels = [...played.labels, `▲${kifuLabel(played.state, ans, played.lastTo)}`]
  let r = 0
  for (const [i, label] of labels.entries()) {
    if (r < BOGIN_KIFU.length && label === BOGIN_KIFU[r]) {
      r++
      continue
    }
    if (i === labels.length - 1)
      return [`答えの ${label} が棒銀の棋譜の次の手（${BOGIN_KIFU[r]}）でない`]
    if (label.startsWith('▲') && !BOGIN_ALLOWED_EXTRAS.has(label))
      return [`${i + 1}手目の ${label} が棒銀の棋譜にない`]
    if (BOGIN_KIFU[r]?.startsWith('△'))
      return [`${i + 1}手目: 相手の手が棋譜の ${BOGIN_KIFU[r]} でない`]
  }
  return []
}

/** 囲いの形（生成の castleBuild.ts とは別に書いたもの）: [駒, 筋, 段] */
export const CASTLE_SHAPES: Record<
  string,
  { name: string; pieces: [PieceType, number, number][] }
> = {
  mino: {
    name: '美濃囲い',
    pieces: [
      ['ou', 2, 8],
      ['gin', 3, 8],
      ['kin', 4, 9],
      ['kin', 5, 8],
    ],
  },
  fune: {
    name: '舟囲い',
    pieces: [
      ['ou', 7, 8],
      ['kin', 6, 9],
      ['kin', 5, 8],
    ],
  },
  yagura: {
    name: '矢倉囲い',
    pieces: [
      ['ou', 8, 8],
      ['kin', 7, 8],
      ['gin', 7, 7],
      ['kin', 6, 7],
    ],
  },
  anaguma: {
    name: '穴熊囲い',
    pieces: [
      ['ou', 9, 9],
      ['kyo', 9, 8],
      ['gin', 8, 8],
      ['kin', 7, 9],
    ],
  },
}

export function hasCastle(state: BoardState, castle: string): boolean {
  return CASTLE_SHAPES[castle].pieces.every(([t, f, r]) => {
    const p = state.board[r - 1][9 - f]
    return p?.owner === 'sente' && p.type === t
  })
}

/** マス square に利いている side の駒の数 */
export function attackersOf(state: BoardState, square: string, side: 'sente' | 'gote'): number {
  return appAttackers(state, pos(square), side)
}

const sameState = (a: BoardState, b: BoardState) => {
  const hand = (h: Record<string, number | undefined>) =>
    Object.entries(h)
      .filter(([, n]) => n)
      .sort()
  return (
    JSON.stringify(a.board) === JSON.stringify(b.board) &&
    JSON.stringify(hand(a.capturedPieces.sente)) === JSON.stringify(hand(b.capturedPieces.sente)) &&
    JSON.stringify(hand(a.capturedPieces.gote)) === JSON.stringify(hand(b.capturedPieces.gote))
  )
}

/** 手の種類の名前（座学の言葉） */
export const YOSE_LABEL: Record<AppYoseKind, string> = {
  mate: '詰み',
  check: '王手',
  hisshi: '必至',
  tsumero: '詰めろ',
  none: 'どれでもない',
}

/** 図に手が描いてあるか（動かす手は矢印、打つ手は行き先が濃く光る） */
function shows(d: BoardDiagram, m: SequenceMove): boolean {
  if (m.type === 'drop') return tone(d, 'strong').includes(key(m.to))
  return (d.arrows ?? []).some((a) => m.from && a.from === key(m.from) && a.to === key(m.to))
}

/** 事実が正しければ空の配列、まちがいがあれば理由 */
export function checkFact(step: FactStep, fact: LectureFact): string[] {
  const errors: string[] = []
  const d = step.content.diagram
  const isQuiz = step.type === 'quiz'
  const choices = step.type === 'quiz' ? step.content.choices : []
  const answer = step.type === 'quiz' ? step.content.answerIndex : -1
  const need = (cond: boolean, msg: string) => {
    if (!cond) errors.push(msg)
  }
  // 図のいらない事実
  if (fact.kind === 'drop-ranks') {
    const empty = appParseSfen(EMPTY)
    const ranks = new Set(
      appGetDropPositions(empty.board, fact.piece, 'sente').map((p: Position) => p.row + 1),
    )
    fact.ranks.forEach((r, i) => {
      need(choices[i] === `${KANJI[r]}段目`, `選択肢${i + 1}が ${KANJI[r]}段目 でない`)
      need(!ranks.has(r) === (i === answer), `${KANJI[r]}段目: 打てないかどうかが答えと合わない`)
    })
    return errors
  }
  if (fact.kind === 'value-chart') {
    const bars = step.type === 'slide' ? (step.content.chart?.bars ?? []) : []
    need(bars.length > 0, '図解がない')
    for (const b of bars) {
      const t = VALUE_TYPES[b.label]
      need(t !== undefined, `棒 ${b.label} が駒の名前でない`)
      if (t)
        need(b.value === appPieceValues[t] * 10, `${b.label} の棒が ${appPieceValues[t]}点でない`)
    }
    return errors
  }
  if (fact.kind === 'value-choice') {
    const vals = fact.pieces.map((t) => appPieceValues[t])
    const best = fact.pick === 'max' ? Math.max(...vals) : Math.min(...vals)
    fact.pieces.forEach((t, i) => {
      need(choices[i] === LABEL[t], `選択肢${i + 1}が ${LABEL[t]} でない`)
      need((vals[i] === best) === (i === answer), `${LABEL[t]}: いちばんかどうかが答えと合わない`)
    })
    return errors
  }
  if (fact.kind === 'trade') {
    const sum = (xs: PieceType[]) => xs.reduce((n, t) => n + appPieceValues[t], 0)
    const want = gainLabel(sum(fact.got) - sum(fact.gave), TRADE_LABELS)
    need(choices[answer] === want, `答えが ${want} でない`)
    need(new Set(choices).size === choices.length, '選択肢が重なっている')
    need(
      choices.every((c) => TRADE_LABELS.includes(c)),
      '選択肢が「得をした・損をした・損得なし」でない',
    )
    return errors
  }
  if (!d) return ['図がない']
  const s = appParseSfen(d.sfen)
  const pieceAt = (square: string) => s.board[pos(square).row][pos(square).col]

  switch (fact.kind) {
    case 'reach': {
      need(same(tone(d, 'strong'), fact.from), '濃く光ったマスが、動かす駒のマスでない')
      const want = [...new Set(fact.from.flatMap((sq) => appReach(s, sq)))]
      need(
        same(tone(d, 'soft'), want),
        `淡く光ったマスが、駒の動ける先（${sorted(want)}）と同じでない`,
      )
      break
    }
    case 'which-piece': {
      need(isQuiz, 'クイズでない')
      need(d.sfen === EMPTY, '何もない盤でない')
      need(same(tone(d, 'strong'), [fact.at]), '濃いマスが at でない')
      fact.pieces.forEach((t, i) => {
        need(choices[i] === LABEL[t], `選択肢${i + 1}が ${LABEL[t]} でない`)
        const ok = same(appReachAlone(t, fact.at), tone(d, 'soft'))
        need(ok === (i === answer), `${LABEL[t]}: 光ったマスとの一致が答えと合わない`)
      })
      break
    }
    case 'square-name': {
      const strong = tone(d, 'strong')
      need(strong.length === 1, '濃く光ったマスが1つでない')
      const n = name(strong[0])
      if (step.type === 'quiz') {
        need(choices[answer] === n, `答えが ${n} でない`)
        need(choices.filter((c) => c === n).length === 1, `${n} の選択肢が1つでない`)
      } else {
        need(step.content.body.includes(`「${n}」`), `本文に「${n}」がない`)
      }
      break
    }
    case 'file':
    case 'rank': {
      const squares =
        fact.kind === 'file'
          ? Array.from({ length: 9 }, (_, i) => `${fact.file}${String.fromCharCode(97 + i)}`)
          : Array.from({ length: 9 }, (_, i) => `${i + 1}${String.fromCharCode(96 + fact.rank)}`)
      need(same(tone(d, 'soft'), squares), '淡く光ったマスが、その筋・段のマスでない')
      const label = fact.kind === 'file' ? `${ZEN[fact.file]}筋` : `${KANJI[fact.rank]}段目`
      if (isQuiz) {
        need(choices[answer] === label, `答えが ${label} でない`)
        need(choices.filter((c) => c === label).length === 1, `${label} の選択肢が1つでない`)
      }
      break
    }
    case 'reach-count': {
      const n = appReach(s, fact.from).length
      need(fact.counts[answer] === n, `答えが ${n}マス でない`)
      fact.counts.forEach((c, i) => {
        need(choices[i] === `${c}マス`, `選択肢${i + 1}が ${c}マス でない`)
        if (i !== answer) need(c !== n, `選択肢${i + 1}も正しい`)
      })
      break
    }
    case 'drop-files': {
      need((s.capturedPieces.sente[fact.piece] ?? 0) > 0, '持ち駒にない')
      const files = new Set(
        appGetDropPositions(s.board, fact.piece, 'sente').map((p: Position) => 9 - p.col),
      )
      fact.files.forEach((f, i) => {
        need(choices[i] === `${ZEN[f]}筋`, `選択肢${i + 1}が ${ZEN[f]}筋 でない`)
        need(files.has(f) === (i === answer), `${ZEN[f]}筋: 打てるかどうかが答えと合わない`)
      })
      break
    }
    case 'can-drop': {
      need((s.capturedPieces.sente[fact.piece] ?? 0) > 0, '持ち駒にない')
      const can = appGetDropPositions(s.board, fact.piece, 'sente').some(
        (p: Position) => 9 - p.col === fact.file,
      )
      need(choices[answer].startsWith('打てる') === can, '打てるかどうかが答えと合わない')
      break
    }
    case 'check': {
      need(appIsCheck(s.board, fact.side) === fact.inCheck, '王手かどうかが図と合わない')
      if (isQuiz) {
        need(
          (choices[answer] === 'されている') === fact.inCheck,
          '「王手されているか」の答えが図と合わない',
        )
      }
      break
    }
    case 'piece-at': {
      fact.squares.forEach((sq, i) => {
        need(choices[i] === name(sq), `選択肢${i + 1}が ${name(sq)} でない`)
        const p = pieceAt(sq)
        const has = p?.owner === 'sente' && p.type === fact.piece
        need(
          has === (i === answer),
          `${name(sq)}: 自分の${LABEL[fact.piece]}があるかが答えと合わない`,
        )
      })
      break
    }
    case 'mate': {
      const mated = appIsCheck(s.board, 'gote') && appIsCheckmate(asTurn(s, 'gote'), 'gote')
      need(mated === fact.mated, '詰んでいるかどうかが図と合わない')
      if (isQuiz) {
        need(
          (choices[answer] === '詰んでいる') === fact.mated,
          '「詰んでいるか」の答えが図と合わない',
        )
      }
      break
    }
    case 'mate-move': {
      const m = parseMove(fact.move)
      need(isLegalFor(s, m), `${fact.move} が指せない`)
      need(matesApp(s, m), `${fact.move} で詰まない`)
      if (m.type === 'drop') need(m.piece !== 'fu', '持ち駒の歩を打って詰ませている（打ち歩詰め）')
      need(tone(d, 'strong').includes(key(m.to)), '行き先が光っていない')
      break
    }
    case 'mate-choice': {
      need(fact.moves.length === choices.length, '選択肢の数と手の数が合わない')
      fact.moves.forEach((mv, i) => {
        const m = parseMove(mv)
        need(isLegalFor(s, m), `選択肢${i + 1}（${mv}）が指せない`)
        need(matesApp(s, m) === (i === answer), `選択肢${i + 1}: 詰むかどうかが答えと合わない`)
        need(choices[i].includes(name(key(m.to))), `選択肢${i + 1}に ${name(key(m.to))} がない`)
      })
      break
    }
    case 'evasion': {
      need(appIsCheck(s.board, 'sente'), '自分の玉が王手されていない')
      const m = parseMove(fact.move)
      need(isLegalFor(s, m), `${fact.move} が指せない`)
      need(evasionOf(s, m) === fact.how, `${fact.move} のかわし方が ${fact.how} でない`)
      need(
        (d.arrows ?? []).some((a) => a.from === fact.move.slice(0, 2) && a.to === key(m.to)),
        '手の矢印がない',
      )
      break
    }
    case 'evasion-set': {
      need(appIsCheck(s.board, 'sente'), '自分の玉が王手されていない')
      need(same([...evasionKinds(s)], fact.available), 'できるかわし方が図と合わない')
      break
    }
    case 'evasion-kinds': {
      need(appIsCheck(s.board, 'sente'), '自分の玉が王手されていない')
      const kinds = evasionKinds(s)
      fact.kinds.forEach((k, i) => {
        need(choices[i] === EVASION_LABEL[k], `選択肢${i + 1}が ${EVASION_LABEL[k]} でない`)
        need(kinds.has(k) === (i === answer), `${EVASION_LABEL[k]}: できるかどうかが答えと合わない`)
      })
      break
    }
    case 'escapes': {
      need(appIsCheck(s.board, 'sente'), '自分の玉が王手されていない')
      const from = pos(fact.from)
      need(pieceAt(fact.from)?.type === 'ou', 'from に玉がない')
      const dests = appLegal(s, 'sente')
        .filter((m) => m.type === 'move' && m.from?.row === from.row && m.from?.col === from.col)
        .map((m) => key(m.to))
      need(same(tone(d, 'strong'), [fact.from]), '濃く光ったマスが玉でない')
      need(same(tone(d, 'soft'), dests), `淡く光ったマスが逃げられるマス（${sorted(dests)}）でない`)
      break
    }
    case 'escape-choice': {
      need(appIsCheck(s.board, 'sente'), '自分の玉が王手されていない')
      const reach = appGetPossibleMoves(s.board, pos(fact.from), {
        type: 'ou',
        owner: 'sente',
      }).map(key)
      fact.squares.forEach((sq, i) => {
        need(choices[i] === name(sq), `選択肢${i + 1}が ${name(sq)} でない`)
        need(reach.includes(sq), `${name(sq)} は玉の動ける先でない`)
        const m: SequenceMove = { type: 'move', from: pos(fact.from), to: pos(sq) }
        need(
          (isLegalFor(s, m) === fact.legal) === (i === answer),
          `${name(sq)}: 逃げられるかどうかが答えと合わない`,
        )
      })
      break
    }
    case 'block-drops': {
      need(appIsCheck(s.board, 'sente'), '自分の玉が王手されていない')
      const drops = appLegal(s, 'sente')
        .filter((m) => m.type === 'drop' && m.piece === fact.piece)
        .map((m) => key(m.to))
      need(drops.length > 0, '打てるマスがない')
      need(same(tone(d, 'soft'), drops), `淡く光ったマスが打てるマス（${sorted(drops)}）でない`)
      break
    }
    case 'legal-choice': {
      need(fact.moves.length === choices.length, '選択肢の数と手の数が合わない')
      fact.moves.forEach((mv, i) => {
        const m = parseMove(mv)
        need(
          isLegalFor(s, m) === (i === answer),
          `選択肢${i + 1}（${mv}）: 指せるかどうかが答えと合わない`,
        )
        const type =
          m.type === 'drop' ? m.piece : m.from ? s.board[m.from.row][m.from.col]?.type : undefined
        need(type !== undefined && choices[i].includes(LABEL[type]), `選択肢${i + 1}の駒が合わない`)
      })
      break
    }
    case 'uchifuzume': {
      const to = pos(fact.to)
      need((s.capturedPieces.sente.fu ?? 0) > 0, '持ち駒に歩がない')
      need(!s.board[to.row][to.col], '打つマスがふさがっている')
      need(appIsDropPawnMate(s, to, 'sente'), '歩を打っても詰まない（打ち歩詰めでない）')
      need(!isLegalFor(s, { type: 'drop', piece: 'fu', to }), '打ち歩詰めの手が合法手に入っている')
      if (isQuiz) need(choices[answer].startsWith('打てない'), '答えが「打てない」でない')
      break
    }
    case 'drop-check': {
      const to = pos(fact.to)
      const drop: SequenceMove = { type: 'drop', piece: 'fu', to }
      need(isLegalFor(s, drop), '歩を打てない')
      if (isLegalFor(s, drop)) {
        need(appIsCheck(appApply(s, drop).board, 'gote'), '歩を打っても王手にならない')
        need(!matesApp(s, drop), '歩を打つと詰む（打ち歩詰め）')
      }
      if (isQuiz) need(choices[answer].startsWith('打てる'), '答えが「打てる」でない')
      break
    }
    case 'kifu': {
      const piece = pieceAt(fact.from)
      if (!piece) return ['from に駒がない']
      const label = `${name(fact.to)}${KIFU[piece.type]}`
      need(
        (d.arrows ?? []).some((a) => a.from === fact.from && a.to === fact.to),
        '手の矢印がない',
      )
      need(
        isLegalFor(s, { type: 'move', from: pos(fact.from), to: pos(fact.to) }),
        '矢印の手が指せない',
      )
      if (isQuiz) {
        need(choices[answer] === label, `答えが ${label} でない`)
        need(choices.filter((c) => c === label).length === 1, `${label} の選択肢が1つでない`)
      } else {
        need(step.content.body.includes(`「${label}」`), `本文に「${label}」がない`)
      }
      break
    }
    case 'gain': {
      const m = parseMove(fact.move)
      need(isLegalFor(s, m), `${fact.move} が指せない`)
      if (isLegalFor(s, m))
        need(
          appMoveGain(s, m) === fact.gain,
          `${fact.move} の損得が ${fact.gain} でない（${appMoveGain(s, m)}）`,
        )
      need(moveMarked(d, fact.move), '手の矢印（行き先の光）がない')
      break
    }
    case 'capture-result': {
      const m = parseMove(fact.move)
      need(isLegalFor(s, m), `${fact.move} が指せない`)
      if (isLegalFor(s, m)) {
        const want = gainLabel(appMoveGain(s, m), GAIN_LABELS)
        need(choices[answer] === want, `答えが ${want} でない`)
      }
      need(
        choices.every((c) => GAIN_LABELS.includes(c)),
        '選択肢が「得をする・損をする・損得なし」でない',
      )
      need(new Set(choices).size === choices.length, '選択肢が重なっている')
      need(moveMarked(d, fact.move), '手の矢印（行き先の光）がない')
      break
    }
    case 'gain-choice': {
      need(fact.moves.length === choices.length, '選択肢の数と手の数が合わない')
      const ms = fact.moves.map(parseMove)
      ms.forEach((m, i) => need(isLegalFor(s, m), `選択肢${i + 1}（${fact.moves[i]}）が指せない`))
      if (ms.every((m) => isLegalFor(s, m))) {
        const gains = ms.map((m) => appMoveGain(s, m))
        const best = Math.max(...gains)
        gains.forEach((g, i) => {
          const ok = fact.mode === 'best' ? g === best : g >= 0
          need(ok === (i === answer), `選択肢${i + 1}: 損得（${g}）が答えと合わない`)
          const t = moverOf(s, ms[i])
          const label = choices[i] ?? ''
          need(
            label.includes(name(key(ms[i].to))) || (t !== undefined && label.includes(LABEL[t])),
            `選択肢${i + 1}に、行き先のマスか動かす駒の名前がない`,
          )
        })
      }
      break
    }
    case 'himo-choice': {
      fact.squares.forEach((sq, i) => {
        const p = pieceAt(sq)
        need(p?.owner === 'sente', `${sq} に自分の駒がない`)
        if (p) need(choices[i] === LABEL[p.type], `選択肢${i + 1}が ${LABEL[p.type]} でない`)
        const himo = himoOf(s, sq).length > 0
        need(
          (himo === (fact.want === 'himo')) === (i === answer),
          `${name(sq)}: ひもが付いているかが答えと合わない`,
        )
      })
      break
    }
    case 'hanging-choice': {
      fact.squares.forEach((sq, i) => {
        const p = pieceAt(sq)
        need(p?.owner === 'sente', `${sq} に自分の駒がない`)
        if (p) need(choices[i] === LABEL[p.type], `選択肢${i + 1}が ${LABEL[p.type]} でない`)
        need(
          hangingApp(s, sq) === (i === answer),
          `${name(sq)}: 取られて損をするかが答えと合わない`,
        )
      })
      break
    }
    case 'hanging': {
      need(
        same(hangingAll(s), fact.squares),
        `取られて損をする駒が ${sorted(fact.squares)} でない（${sorted(hangingAll(s))}）`,
      )
      need(same(tone(d, 'strong'), fact.squares), '濃く光ったマスが、取られて損をする駒でない')
      break
    }
    case 'himo': {
      need(pieceAt(fact.square)?.owner === 'sente', `${fact.square} に自分の駒がない`)
      need(same(himoOf(s, fact.square), fact.by), `ひもを付けている駒が ${sorted(fact.by)} でない`)
      need(same(tone(d, 'strong'), [fact.square]), '濃く光ったマスが、ひもの付いた駒でない')
      need(same(tone(d, 'soft'), fact.by), '淡く光ったマスが、ひもを付けている駒でない')
      break
    }
    case 'safe-move': {
      const m = parseMove(fact.move)
      need(hangingAll(s).length > 0, '取られて損をする駒がない（守る必要がない）')
      need(isLegalFor(s, m), `${fact.move} が指せない`)
      if (isLegalFor(s, m)) {
        need(appMoveGain(s, m) >= 0, `${fact.move} のあと、相手が取り合いで得をできる`)
        need(
          appExchange(asTurn(appApply(s, m), 'gote'), 'gote') === 0,
          `${fact.move} のあとも駒を取られて損をする`,
        )
      }
      need(moveMarked(d, fact.move), '手の矢印（行き先の光）がない')
      break
    }
    case 'fork': {
      const m = parseMove(fact.move)
      need(isLegalFor(s, m), `${fact.move} が指せない`)
      if (isLegalFor(s, m)) {
        need(
          same(aimsAfter(s, m), fact.targets),
          `ねらう駒が ${sorted(fact.targets)} でない（${sorted(aimsAfter(s, m))}）`,
        )
        need(fact.targets.length >= 2, 'ねらう駒が2つより少ない')
        need(appMoveGain(s, m) >= 0, `${fact.move} の駒が取られて損をする`)
      }
      need(moveMarked(d, fact.move), '手の矢印（行き先の光）がない')
      break
    }
    case 'fork-choice':
    case 'skewer-choice': {
      need(fact.moves.length === choices.length, '選択肢の数と手の数が合わない')
      fact.moves.forEach((mv, i) => {
        const m = parseMove(mv)
        need(isLegalFor(s, m), `選択肢${i + 1}（${mv}）が指せない`)
        if (!isLegalFor(s, m)) return
        const shape =
          fact.kind === 'fork-choice' ? aimsAfter(s, m).length >= 2 : skewerOf(s, m) !== null
        const ok = shape && appMoveGain(s, m) >= 0
        need(
          ok === (i === answer),
          `選択肢${i + 1}: ${fact.kind === 'fork-choice' ? '両取り' : '串刺し'}で取られないかが答えと合わない`,
        )
        need(choices[i].includes(name(key(m.to))), `選択肢${i + 1}に ${name(key(m.to))} がない`)
      })
      break
    }
    case 'skewer': {
      const m = parseMove(fact.move)
      need(isLegalFor(s, m), `${fact.move} が指せない`)
      if (isLegalFor(s, m)) {
        const sk = skewerOf(s, m)
        need(
          sk?.[0] === fact.front && sk?.[1] === fact.back,
          `串刺しが ${fact.front}→${fact.back} でない`,
        )
        need(appMoveGain(s, m) >= 0, `${fact.move} の駒が取られて損をする`)
      }
      need(moveMarked(d, fact.move), '手の矢印（行き先の光）がない')
      break
    }
    case 'opening-line': {
      const played = replayApp(fact.moves)
      if (!played) return ['手順が指せない']
      need(sameState(played.state, s), '図が、手順を指した局面と同じでない')
      if (fact.next) {
        const m = parseMove(fact.next)
        need(isLegalFor(s, m), `${fact.next} が指せない`)
        if (m.type === 'move' && m.from) {
          const from = key(m.from)
          const to = key(m.to)
          need(
            (d.arrows ?? []).some((a) => a.from === from && a.to === to),
            '手の矢印がない',
          )
        }
        if (isLegalFor(s, m)) {
          const label = kifuLabel(s, m, played.lastTo)
          if (isQuiz) need(choices[answer] === label, `答えが ${label} でない`)
          else need(step.content.body.includes(`「${label}」`), `本文に「${label}」がない`)
        }
      }
      break
    }
    case 'opening-choice': {
      const played = replayApp(fact.line)
      if (!played) return ['手順が指せない']
      need(sameState(played.state, s), '図が、手順を指した局面と同じでない')
      need(fact.moves.length === choices.length, '選択肢と手の数が合わない')
      const best = fact.rule === 'bogin' ? [] : openingBest(s, fact.rule)
      fact.moves.forEach((mv, i) => {
        const m = parseMove(mv)
        if (!isLegalFor(s, m)) {
          errors.push(`選択肢${i + 1}の ${mv} が指せない`)
          return
        }
        const label = kifuLabel(s, m, played.lastTo)
        need(choices[i] === label, `選択肢${i + 1}が ${label} でない`)
        if (fact.rule === 'bogin') {
          const ok = boginErrors(fact.line, mv).length === 0
          need(ok === (i === answer), `${label}: 棒銀の次の手かどうかが答えと合わない`)
        } else {
          const ok = best.some((b) => movesMatch(b, m))
          need(ok === (i === answer), `${label}: 規則（${fact.rule}）に合うかが答えと合わない`)
        }
      })
      break
    }
    case 'castle': {
      const names = fact.castles.map((c) => CASTLE_SHAPES[c].name)
      const king = findOwn(s, ['ou'])
      for (const h of d.highlights ?? []) {
        if (h.tone === 'strong')
          need(!!king && key(king) === h.square, `濃く光った ${h.square} が玉のマスでない`)
      }
      if (isQuiz) {
        fact.castles.forEach((c, i) => {
          need(choices[i] === names[i], `選択肢${i + 1}が ${names[i]} でない`)
          need(hasCastle(s, c) === (i === answer), `${names[i]}: 形があるかが答えと合わない`)
        })
      } else {
        need(fact.castles.length === 1, '説明の囲いが1つでない')
        need(hasCastle(s, fact.castles[0]), `図に${names[0]}の形がない`)
        need(
          step.content.title.includes(names[0].replace('囲い', '')) ||
            step.content.body.includes(names[0]),
          `本文に${names[0]}がない`,
        )
        for (const other of Object.keys(CASTLE_SHAPES).filter((c) => c !== fact.castles[0]))
          need(!hasCastle(s, other), `図に${CASTLE_SHAPES[other].name}の形もある`)
      }
      break
    }
    case 'attackers': {
      const n = attackersOf(s, fact.square, fact.side)
      need(fact.counts[answer] === n, `答えが ${n}枚 でない`)
      fact.counts.forEach((c, i) => {
        need(choices[i] === `${c}枚`, `選択肢${i + 1}が ${c}枚 でない`)
        if (i !== answer) need(c !== n, `選択肢${i + 1}も正しい`)
      })
      break
    }
    case 'king-side': {
      const hi = findOwn(s, ['hi'])
      if (!hi) return ['自分の飛車がない']
      const file = 9 - hi.col
      need(file !== 5, '飛車がまん中にいる')
      const want = file < 5 ? '左' : '右'
      need(choices[answer].includes(want), `答えが「${want}」のほうでない`)
      need(choices.filter((c) => c.includes(want)).length === 1, `「${want}」の選択肢が1つでない`)
      break
    }
    case 'senkei': {
      const hi = findOwn(s, ['hi', 'ryu'])
      if (!hi) return ['自分の飛車がない']
      const want = 9 - hi.col === 2 ? '居飛車' : '振り飛車'
      need(choices[answer] === want, `答えが ${want} でない`)
      need(
        choices.includes('居飛車') && choices.includes('振り飛車'),
        '選択肢が居飛車・振り飛車でない',
      )
      break
    }
    // ---- 第6章「終盤の勝ち方」 ----
    case 'yose-kind': {
      const m = parseMove(fact.move)
      if (!isLegalFor(s, m)) return [`${fact.move} が指せない`]
      need(shows(d, m), '手の矢印（打つ手なら行き先の光）がない')
      const want = YOSE_LABEL[appYoseKind(s, m)]
      if (isQuiz) {
        need(choices[answer] === want, `答えが ${want} でない`)
        need(
          choices.every((c) => Object.values(YOSE_LABEL).includes(c)),
          '選択肢が手の種類の名前でない',
        )
        need(new Set(choices).size === choices.length, '選択肢が重なっている')
      } else need(step.content.body.includes(want), `本文に「${want}」がない`)
      break
    }
    case 'yose-choice': {
      need(fact.moves.length === choices.length, '選択肢の数と手の数が合わない')
      fact.moves.forEach((mv, i) => {
        const m = parseMove(mv)
        need(isLegalFor(s, m), `選択肢${i + 1}（${mv}）が指せない`)
        if (!isLegalFor(s, m)) return
        const ok =
          fact.want === 'mate'
            ? appMatesBy(s, m)
            : fact.want === 'tsumero'
              ? !appGivesCheck(s, m) && appIsTsumero(s, m)
              : fact.want === 'hisshi'
                ? !appGivesCheck(s, m) && appIsHisshi(s, m)
                : appThreatened(s) && !appGivesCheck(s, m) && appDefends(s, m)
        need(ok === (i === answer), `選択肢${i + 1}: ${fact.want} かどうかが答えと合わない`)
        need(choices[i].includes(name(key(m.to))), `選択肢${i + 1}に ${name(key(m.to))} がない`)
      })
      break
    }
    case 'threat': {
      const t = appThreatened(s)
      need(t === fact.threatened, `自分の玉の詰めろが図と合わない（${t}）`)
      if (isQuiz) {
        need(
          choices[answer] === (fact.threatened ? 'かかっている' : 'かかっていない'),
          '答えが図と合わない',
        )
        need(
          sorted(choices).join() === sorted(['かかっている', 'かかっていない']).join(),
          '選択肢が「かかっている・かかっていない」でない',
        )
      }
      break
    }
    case 'king-escapes': {
      let at = s
      if (fact.move) {
        const m = parseMove(fact.move)
        if (!isLegalFor(s, m)) return [`${fact.move} が指せない`]
        need(shows(d, m), '手の矢印（打つ手なら行き先の光）がない')
        at = appPlay(s, m)
      }
      const n = appKingEscapes(at)
      need(fact.counts[answer] === n, `答えが ${n}マス でない`)
      fact.counts.forEach((c, i) => {
        need(choices[i] === `${c}マス`, `選択肢${i + 1}が ${c}マス でない`)
        if (i !== answer) need(c !== n, `選択肢${i + 1}も正しい`)
      })
      break
    }
    case 'mate3-choice': {
      need(fact.moves.length === choices.length, '選択肢の数と手の数が合わない')
      need(!appHasMate1(s), '1手で詰む')
      fact.moves.forEach((mv, i) => {
        const m = parseMove(mv)
        need(isLegalFor(s, m), `選択肢${i + 1}（${mv}）が指せない`)
        if (!isLegalFor(s, m)) return
        need(appGivesCheck(s, m), `選択肢${i + 1}が王手でない`)
        need(
          appMate3First(s, m) === (i === answer),
          `選択肢${i + 1}: 3手で詰むかどうかが答えと合わない`,
        )
        need(choices[i].includes(name(key(m.to))), `選択肢${i + 1}に ${name(key(m.to))} がない`)
      })
      break
    }
    case 'mate3-line': {
      const [a, b, c] = fact.moves.map(parseMove)
      if (!isLegalFor(s, a)) return [`${fact.moves[0]} が指せない`]
      need(!appHasMate1(s), '1手で詰む')
      need(appMate3First(s, a), `${fact.moves[0]} のあと、どの応手にも詰むわけではない`)
      need(shows(d, a), '1手目の矢印（打つ手なら行き先の光）がない')
      const s1 = appPlay(s, a)
      if (!appLegal(s1, 'gote').some((r) => movesMatch(r, b)))
        return [`${fact.moves[1]} が指せない`]
      const s2 = appPlay(s1, b, 'gote')
      if (!isLegalFor(s2, c)) return [`${fact.moves[2]} が指せない`]
      need(appMatesBy(s2, c), `${fact.moves[2]} で詰まない`)
      break
    }
    default:
      return [`確かめ方がない事実: ${(fact as LectureFact).kind}`]
  }
  return errors
}
