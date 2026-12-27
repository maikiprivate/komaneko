/**
 * 探索用の局面評価（単位はだいたい「歩 = 90」。手番の側から見た点数）
 *
 * - 駒の価値: 盤上の駒（成駒は成ったあとの価値）と持ち駒（打てる自由があるので盤上より1割ほど高い）
 * - 王の安全: 玉のまわりの金銀、玉のまわりで相手の駒が利いているマス、玉の近くの相手の駒、
 *   相手の持ち駒（守りが薄いほど怖い）、玉が上がりすぎていないか
 * - 駒の働き: 飛・角・龍・馬の動ける広さ、相手玉に近い駒、前に出た歩・銀
 */

import {
  FU,
  GI,
  GOTE,
  GOTE_BIT,
  HI,
  KA,
  KE,
  KI,
  KY,
  NB,
  NG,
  NK,
  NY,
  OU,
  RY,
  SENTE,
  type SearchPosition,
  TO,
  UM,
  colOf,
  rowOf,
} from './position'

/** 盤上の駒の価値（種類 0〜14） */
export const BOARD_VALUE = new Int32Array([
  0,
  90, // 歩
  315, // 香
  405, // 桂
  495, // 銀
  540, // 金
  855, // 角
  990, // 飛
  0, // 玉
  540, // と
  540, // 成香
  540, // 成桂
  540, // 成銀
  945 + 60, // 馬
  1100 + 60, // 龍
])

/** 持ち駒の価値（種類 1〜7） */
export const HAND_VALUE = new Int32Array([0, 100, 340, 440, 540, 590, 960, 1130, 0])

/** 取ったときの損得（相手の盤上の駒がなくなり、こちらの持ち駒が増える） */
export const CAPTURE_GAIN = new Int32Array(15)
const UNPROMOTED = [0, FU, KY, KE, GI, KI, KA, HI, OU, FU, KY, KE, GI, KA, HI]
for (let t = 1; t <= 14; t++) {
  CAPTURE_GAIN[t] = t === OU ? 20000 : BOARD_VALUE[t] + HAND_VALUE[UNPROMOTED[t]]
}

/** 玉を守る駒 */
const IS_GUARD = new Uint8Array(15)
for (const t of [KI, GI, TO, NY, NK, NG]) IS_GUARD[t] = 1

/** 玉の近く（2マス以内）にいると相手にとって怖い度合い */
const PRESSURE = new Int32Array([0, 12, 18, 25, 32, 35, 35, 40, 0, 35, 32, 32, 32, 55, 70])

/** 持ち駒が相手玉に与える怖さ（打てる駒） */
const HAND_THREAT = new Int32Array([0, 6, 10, 18, 24, 28, 22, 34])

/** 飛び駒の動ける広さ1マスあたり */
const MOBILITY = 4

const GUARD_ADJACENT = 45
const GUARD_NEAR = 18
const MAX_GUARDS = 3
const ATTACKED_NEIGHBOR = 28
const KING_RANK_PENALTY = 55

const DIAG_DIRS = [0, 2, 5, 7]
const ORTHO_DIRS = [1, 3, 4, 6]

function sliderMobility(pos: SearchPosition, sq: number, dirs: number[]): number {
  let n = 0
  const board = pos.board
  for (const d of dirs) {
    let s = NB[sq * 8 + d]
    while (s >= 0) {
      n++
      if (board[s]) break
      s = NB[s * 8 + d]
    }
  }
  return n
}

/** side の玉の安全さ（大きいほど安全） */
function kingSafety(pos: SearchPosition, side: number): number {
  const king = pos.kingSq[side]
  if (king < 0) return 0
  const board = pos.board
  const sideBit = side === SENTE ? 0 : GOTE_BIT
  const enemy = side ^ 1
  const kr = rowOf(king)
  const kc = colOf(king)
  let guards = 0
  let nearGuards = 0
  let pressure = 0
  for (let r = kr - 2; r <= kr + 2; r++) {
    if (r < 0 || r > 8) continue
    for (let c = kc - 2; c <= kc + 2; c++) {
      if (c < 0 || c > 8) continue
      const p = board[r * 9 + c]
      if (!p) continue
      const t = p & 15
      const adjacent = r - kr <= 1 && kr - r <= 1 && c - kc <= 1 && kc - c <= 1
      if ((p & GOTE_BIT) === sideBit) {
        if (IS_GUARD[t]) {
          if (adjacent) guards++
          else nearGuards++
        }
      } else {
        pressure += adjacent ? PRESSURE[t] * 2 : PRESSURE[t]
      }
    }
  }
  // 玉のまわりで相手の駒が利いているマス
  let attacked = 0
  for (let d = 0; d < 8; d++) {
    const s = NB[king * 8 + d]
    if (s < 0) continue
    const p = board[s]
    if (p && (p & GOTE_BIT) === sideBit) continue
    if (pos.isAttacked(s, enemy)) attacked++
  }
  // 相手の持ち駒（守りが薄いほど、打ち込まれると怖い）
  let handThreat = 0
  const hb = enemy * 8
  for (let t = 1; t <= 7; t++) handThreat += pos.hands[hb + t] * HAND_THREAT[t]
  const guardCount = Math.min(guards, MAX_GUARDS)
  handThreat = ((handThreat * (5 - guardCount)) / 5) | 0

  const rel = side === SENTE ? 8 - kr : kr // 自陣の一番下から何段上か
  const rankPenalty = Math.max(0, rel - 2) * KING_RANK_PENALTY
  // 囲い: 玉が自陣の下2段で、真ん中から2筋以上よっていると良い（居玉は少し悪い）
  const fromCenter = kc > 4 ? kc - 4 : 4 - kc
  let castle = 0
  if (rel <= 1) {
    if (fromCenter >= 2) castle = 30 + (fromCenter - 2) * 10
    else if (fromCenter === 0 && rel === 0) castle = -15
  }
  // 玉の前（1〜2段上）の自分の歩
  let shield = 0
  const fwd = side === SENTE ? -1 : 1
  for (let dc = -1; dc <= 1; dc++) {
    const c = kc + dc
    if (c < 0 || c > 8) continue
    for (let k = 1; k <= 2; k++) {
      const r = kr + fwd * k
      if (r < 0 || r > 8) continue
      if (board[r * 9 + c] === (FU | sideBit)) {
        shield += 10
        break
      }
    }
  }

  return (
    guardCount * GUARD_ADJACENT +
    Math.min(nearGuards, 2) * GUARD_NEAR -
    attacked * ATTACKED_NEIGHBOR * (1 + (attacked > 2 ? 1 : 0)) -
    pressure -
    handThreat -
    rankPenalty +
    castle +
    shield
  )
}

/** 先手から見た駒の価値と働き */
function materialAndActivity(pos: SearchPosition): number {
  const board = pos.board
  let score = 0
  for (let sq = 0; sq < 81; sq++) {
    const p = board[sq]
    if (!p) continue
    const t = p & 15
    if (t === OU) continue
    const gote = (p & GOTE_BIT) !== 0
    let v = BOARD_VALUE[t]
    const rel = gote ? rowOf(sq) : 8 - rowOf(sq) // 自陣の一番下から何段上か
    const col = colOf(sq)
    const edge = col === 0 || col === 8
    switch (t) {
      case FU:
        // 五段目より先の歩は少し良い（と金になりやすい）
        if (rel >= 4) v += (rel - 3) * 6
        break
      case KY:
        // 序盤に香を上がっても働かない（9八香・1八香など）
        if (edge && rel >= 1 && rel <= 4) v -= 25
        break
      case GI:
        if (rel >= 2 && rel <= 5) v += 8
        break
      case KI:
        // 金は守りの駒。前に出すぎると玉が薄くなる
        if (rel >= 3) v -= (rel - 2) * 15
        break
      case KE:
        // 3七桂・7七桂のように一つ跳ねた桂は良い。跳ねすぎた桂は取られやすい
        if (rel === 2) v += 8
        if (rel >= 6) v -= 30
        break
      case KA:
      case UM:
        v += sliderMobility(pos, sq, DIAG_DIRS) * MOBILITY
        break
      case HI:
        v += sliderMobility(pos, sq, ORTHO_DIRS) * MOBILITY
        // 自陣の真ん中あたりに浮いた飛車は目標になりやすい
        if (rel >= 2 && rel <= 4) v -= 15
        break
      case RY:
        v += sliderMobility(pos, sq, ORTHO_DIRS) * MOBILITY
        break
    }
    score += gote ? -v : v
  }
  for (let t = 1; t <= 7; t++) {
    score += (pos.hands[t] - pos.hands[8 + t]) * HAND_VALUE[t]
  }
  return score
}

/** 局面の評価（手番の側から見た点数） */
export function evaluatePosition(pos: SearchPosition): number {
  const sente = materialAndActivity(pos) + kingSafety(pos, SENTE) - kingSafety(pos, GOTE)
  return pos.side === SENTE ? sente : -sente
}

/** 駒の価値だけ（並べ替え・枝刈り用） */
export function pieceValue(type: number): number {
  return BOARD_VALUE[type]
}
