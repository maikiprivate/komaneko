/**
 * 戦法の定義（1戦法1ファイル。strategies/*.ts）と、その読み方
 *
 * 1つの戦法は、先手・後手それぞれの「最初の手順」（分かれをいくつか書ける）と、
 * 「最初の何手を決めて指すか（fixedPlies）」「何手目まで戦法の手にしぼるか（restrictUntilPly）」、
 * 「できた棋譜で確かめること（期待する戦型・囲い・攻め方）」で決める。
 *
 * 手は KI2 の書き方（7六歩・5八金右・同銀 など。数字は半角でも全角でもよい）か、USI（7g7f・P*2c）で書く。
 * 先手の手順と後手の手順は、▲△▲△…と交互に並べて1本の手順にしてから読む（分かれは全部の組み合わせを読む）。
 */

import { Move, importKI2 } from 'tsshogi'

import type {
  KifuAttack,
  KifuCastle,
  KifuStyle,
} from '../../../src/modules/admin/kifu/kifu.classify.js'

export const MINO_CASTLES: KifuCastle[] = ['kata_mino', 'hon_mino', 'taka_mino', 'gin_kanmuri']

export interface StrategySide {
  /** 表示名（例: 四間飛車・美濃）。KIF の対局者名にも入れる */
  label: string
  /** その側の手だけを順に書いた手順。複数あれば分かれ（対局ごとに1つ選ぶ） */
  lines: string[][]
}

export interface SideExpectation {
  /** 判定コードで出てほしい戦型 */
  style: KifuStyle
  /** 80手目までに、このどれかの囲いになること（書かなければ見ない） */
  castles?: KifuCastle[]
  /** 判定コードで出てほしい攻め方（書かなければ見ない） */
  attack?: KifuAttack
}

export interface StrategyDef {
  /** URL・ファイル名・DB に入れる key（英小文字・数字・ハイフン） */
  key: string
  /** 名前（例: 居飛車の棒銀 vs 四間飛車） */
  label: string
  group: 'taikou' | 'aiibisha' | 'aifuri'
  /** どのコースで使うか（参考棋譜のタグにも入れる） */
  tags: string[]
  /** 説明・出典など */
  note?: string
  sente: StrategySide
  gote: StrategySide
  /** はじめに決めて指す手数（両者合わせて）。戦型が決まるところまで */
  fixedPlies: number
  /** この手数までは、手順に出てくる自分の手だけにしぼる（しぼると大きく悪いときを除く） */
  restrictUntilPly: number
  /**
   * しぼるのをやめる点数（書かなければ generate.ts の --margin。戦法の形にこだわりたいときは大きく）。
   * 側ごとにも書ける（{ gote: 40 } など）。勝率が片方に傾くときは、不利な側を小さくして、
   * 損な戦法の手を早めにやめさせる
   */
  margin?: number | { sente?: number; gote?: number }
  expect: { sente: SideExpectation; gote: SideExpectation }
}

export const defineStrategy = (def: StrategyDef): StrategyDef => def

/** 1本の手順（分かれの組み合わせ1つ）を読んだもの */
export interface StrategyLine {
  senteBranch: number
  goteBranch: number
  /** 手順（USI）。偶数番目が先手、奇数番目が後手 */
  moves: string[]
}

const USI_MOVE = /^([1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/

/** 手順の文字（KI2 か USI）を、▲△を交互に付けて USI にする。読めなければ Error */
export function toUsiLine(tokens: readonly string[]): string[] | Error {
  // USI の手は KI2 に直せないので、USI が混じっていたら USI だけで書かれているとみなす
  if (tokens.every((t) => USI_MOVE.test(t))) return [...tokens]
  if (tokens.some((t) => USI_MOVE.test(t))) {
    return new Error('1本の手順の中で KI2 と USI を混ぜて書けません')
  }
  const text = `手合割：平手\n${tokens.map((t, i) => `${i % 2 === 0 ? '▲' : '△'}${t}`).join(' ')}\n`
  const record = importKI2(text)
  if (record instanceof Error) return record
  const moves = record.moves.filter((n) => n.move instanceof Move).map((n) => (n.move as Move).usi)
  if (moves.length !== tokens.length) {
    return new Error(`${moves.length + 1}手目「${tokens[moves.length]}」が読めません`)
  }
  return moves
}

/** 先手・後手の手順を交互に並べる（先手の手が1つ多いか、同じ数） */
export function interleave(sente: readonly string[], gote: readonly string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < Math.max(sente.length, gote.length); i++) {
    if (i < sente.length) out.push(sente[i] as string)
    else break
    if (i < gote.length) out.push(gote[i] as string)
    else break
  }
  return out
}

/** 分かれの組み合わせを全部読む。読めない組み合わせがあれば Error（どの組み合わせか書く） */
export function strategyLines(def: StrategyDef): StrategyLine[] | Error {
  const lines: StrategyLine[] = []
  for (const [si, s] of def.sente.lines.entries()) {
    for (const [gi, g] of def.gote.lines.entries()) {
      if (s.length !== g.length && s.length !== g.length + 1) {
        return new Error(
          `${def.key}: 先手の分かれ${si + 1}（${s.length}手）と後手の分かれ${gi + 1}（${g.length}手）の数が合いません（先手は後手と同じか1つ多く）`,
        )
      }
      const moves = toUsiLine(interleave(s, g))
      if (moves instanceof Error) {
        return new Error(
          `${def.key}: 先手の分かれ${si + 1} × 後手の分かれ${gi + 1}: ${moves.message}`,
        )
      }
      lines.push({ senteBranch: si, goteBranch: gi, moves })
    }
  }
  return lines
}

/** 定義そのものの決まり（key の形・手数） */
export function strategyProblems(def: StrategyDef): string[] {
  const problems: string[] = []
  if (!/^[a-z0-9-]{1,60}$/.test(def.key)) problems.push('key は英小文字・数字・ハイフン')
  const lines = strategyLines(def)
  if (lines instanceof Error) problems.push(lines.message)
  else {
    const shortest = Math.min(...lines.map((l) => l.moves.length))
    if (def.fixedPlies < 1 || def.fixedPlies > shortest) {
      problems.push(`fixedPlies（${def.fixedPlies}）は 1〜${shortest}`)
    }
  }
  if (def.restrictUntilPly < def.fixedPlies) problems.push('restrictUntilPly は fixedPlies 以上')
  return problems
}

// ---------------------------------------------------------------------------
// しぼる手（やり方C の後半）
// ---------------------------------------------------------------------------

/** USI のマス（"7g"）→ [筋, 段] */
const sq = (s: string): [number, number] => [Number(s[0]), s.charCodeAt(1) - 96]

/** その手が使うマス（動く前・動いたあと・途中のマス）。駒打ちは打つマスだけ */
export function squaresOf(move: string): string[] {
  if (move[1] === '*') return [move.slice(2, 4)]
  const [f1, r1] = sq(move.slice(0, 2))
  const [f2, r2] = sq(move.slice(2, 4))
  const out = [move.slice(0, 2), move.slice(2, 4)]
  const df = Math.sign(f2 - f1)
  const dr = Math.sign(r2 - r1)
  if (f1 === f2 || r1 === r2 || Math.abs(f2 - f1) === Math.abs(r2 - r1)) {
    let f = f1 + df
    let r = r1 + dr
    while (f !== f2 || r !== r2) {
      out.push(`${f}${String.fromCharCode(96 + r)}`)
      f += df
      r += dr
    }
  }
  return out
}

/**
 * 手順の中で、同じ側の手どうしの「先にこれを指しておく」関係。
 * 同じマスを使う手は、手順に書いた順番を守る（例: 飛車を振る前に玉を４八へ上がると、飛車が通れない）
 */
export function dependencies(line: readonly string[]): number[][] {
  return line.map((m, j) => {
    const mine = new Set(squaresOf(m))
    const deps: number[] = []
    for (let i = j - 2; i >= 0; i -= 2) {
      if (squaresOf(line[i] as string).some((s) => mine.has(s))) deps.push(i)
    }
    return deps
  })
}
