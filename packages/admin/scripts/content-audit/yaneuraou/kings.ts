/**
 * 玉が片方・両方ない局面に、玉を置く
 *
 * やねうら王（NNUE）は玉の位置を前提に評価するので、玉のない局面の点数はあてにならない。
 * そこで、ない側の玉を「駒からいちばん遠い、自陣の2段」に置いて読む。
 * 置いた玉が王手になっている・正解の手順のどこかで王手になる場所は使わない。
 */

import { encodeUsi, moveKey, parseSfen, toPosition } from '../engine'
import { legalMoves } from '../matSearch'
import { type Step, stepMove } from '../sources'

type Grid = (string | null)[][]

function parseBoard(board: string): Grid {
  return board.split('/').map((row) => {
    const out: (string | null)[] = []
    let promo = ''
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) out.push(null)
      else if (ch === '+') promo = '+'
      else {
        out.push(promo + ch)
        promo = ''
      }
    }
    return out
  })
}

function toBoard(g: Grid): string {
  return g
    .map((row) => {
      let s = ''
      let empty = 0
      for (const c of row) {
        if (!c) empty++
        else {
          if (empty) s += empty
          empty = 0
          s += c
        }
      }
      return s + (empty ? empty : '')
    })
    .join('/')
}

export interface Placed {
  sfen: string
  /** 置いた玉のせいで読めない手順の番号（moveTree の何本目か） */
  badPaths: number[]
  /** 置いた玉（例: 先玉9九）。置かなければ空 */
  added: string[]
}

const ZEN = '０１２３４５６７８９'
const KAN = '一二三四五六七八九'
const sqName = (r: number, c: number) => `${ZEN[9 - c]}${KAN[r]}`

/**
 * 手順ごとに、置いた玉でこわれないか（どの手も合法で、置いた玉が王手にならない）。こわれる手順の番号を返す。
 * はじめの局面で置いた玉が王手なら、全部こわれる
 */
function badPaths(sfen: string, paths: Step[][], placed: Set<number>): number[] {
  const check = (pos: ReturnType<typeof toPosition>) =>
    [...placed].some((side) => pos.kingSq[side] >= 0 && pos.inCheck(side))
  const all = paths.map((_, i) => i)
  try {
    if (check(toPosition(parseSfen(sfen)))) return all
  } catch {
    return all
  }
  const bad: number[] = []
  for (const [i, path] of paths.entries()) {
    try {
      const pos = toPosition(parseSfen(sfen))
      for (const s of path) {
        const m = encodeUsi(stepMove(s))
        // アプリの手の生成は歩・角・飛の不成を作らないので、成・不成は同じに見る
        if (!legalMoves(pos).some((x) => moveKey(x) === moveKey(m))) throw new Error('illegal')
        pos.doMove(m)
        if (check(pos)) throw new Error('check')
      }
    } catch {
      bad.push(i)
    }
  }
  return bad
}

/**
 * spot: 置く場所の選び方。
 * - best: 駒からいちばん遠い所（既定）
 * - alt: best と反対の側（筋が4つ以上はなれた所）でいちばん遠い所
 * - mid: なるべく５筋に近い所
 * 置いた玉の場所で点数が変わることがあるので、片方の玉を置いた局面は3通りで読んで、どれでも出る差だけを数える
 */
export type Spot = 'best' | 'alt' | 'mid'

export function placeKings(sfen: string, paths: Step[][], spot: Spot = 'best'): Placed {
  const parts = sfen.trim().split(/\s+/)
  if (parts.length === 3) parts.push('1')
  const grid = parseBoard(parts[0])
  const has = (k: string) => grid.some((row) => row.includes(k))
  const need: ('K' | 'k')[] = []
  if (!has('K')) need.push('K')
  if (!has('k')) need.push('k')
  if (need.length === 0) return { sfen: parts.join(' '), added: [], badPaths: [] }
  const placed = new Set(need.map((k) => (k === 'K' ? 0 : 1)))

  const pieces = () => {
    const out: [number, number][] = []
    grid.forEach((row, r) => row.forEach((c, col) => c && out.push([r, col])))
    return out
  }
  const added: string[] = []
  for (const k of need) {
    const rows = k === 'K' ? [8, 7, 6] : [0, 1, 2]
    const cands: { r: number; c: number; d: number }[] = []
    const ps = pieces()
    for (const r of rows)
      for (let c = 0; c < 9; c++) {
        if (grid[r][c]) continue
        const d = Math.min(
          99,
          ...ps.map(([pr, pc]) => Math.max(Math.abs(pr - r), Math.abs(pc - c))),
        )
        // 自陣のいちばん奥を少し好む
        cands.push({ r, c, d: d * 10 - rows.indexOf(r) * 3 })
      }
    cands.sort((a, b) => b.d - a.d)
    if (spot === 'alt' && cands.length > 0) {
      const c0 = cands[0].c
      cands.sort(
        (a, b) => Number(Math.abs(b.c - c0) >= 4) - Number(Math.abs(a.c - c0) >= 4) || b.d - a.d,
      )
    }
    if (spot === 'mid') cands.sort((a, b) => Math.abs(a.c - 4) - Math.abs(b.c - 4) || b.d - a.d)
    let pick: { r: number; c: number; bad: number[] } | null = null
    for (const x of cands) {
      grid[x.r][x.c] = k
      const trial = [toBoard(grid), ...parts.slice(1)].join(' ')
      const bad = badPaths(trial, paths, placed)
      grid[x.r][x.c] = null
      if (bad.length < paths.length && (!pick || bad.length < pick.bad.length)) pick = { ...x, bad }
      if (bad.length === 0) break
    }
    if (!pick) throw new Error(`玉を置ける場所がない: ${sfen}`)
    grid[pick.r][pick.c] = k
    added.push(`${k === 'K' ? '先玉' : '後玉'}${sqName(pick.r, pick.c)}`)
  }
  const finalSfen = [toBoard(grid), ...parts.slice(1)].join(' ')
  return { sfen: finalSfen, added, badPaths: badPaths(finalSfen, paths, placed) }
}
