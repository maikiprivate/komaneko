/**
 * 1問をやねうら王で読む（judge.ts が判定に使う）
 *
 * moveTree を木にして、手番ごとに読む。
 * - 自分（先手）の番: MultiPV 8 で読み、正解の手が上位にないときは searchmoves で正解の手だけ読み直す
 * - 相手（後手）の番: MultiPV 3 で読み、moveTree の応手が上位にないときは searchmoves で読み直す
 * 玉がない局面は kings.ts で玉を置いてから読む。置いた玉に王手をかける手が上位にあれば、
 * その手を除いて読み直す（noCheck）。置いた玉はもとの問題にはないので、その玉への王手は数えない。
 */

import { encodeUsi, parseSfen, toPosition, toUsi } from '../engine'
import { legalMoves } from '../matSearch'
import { type Step, stepMove } from '../sources'
import { type Spot, placeKings } from './kings'
import type { Candidate, UsiEngine } from './usi'

export interface NodeResult {
  /** はじめの局面からの手（USI） */
  prefix: string[]
  side: 'sente' | 'gote'
  /** その番で moveTree にある手（先手なら正解、後手なら応手） */
  listed: string[]
  /** やねうら王の上位の手（手番から見た点数） */
  top: Candidate[]
  /** 上位にない moveTree の手を searchmoves で読んだ点数 */
  extra: Candidate[]
  /** 置いた玉に王手をかける手（成・不成の両方） */
  checking?: string[]
  /** 置いた玉に王手をかける手を除いて読み直した上位の手 */
  noCheck?: Candidate[]
}

export interface EngineResult {
  id: string
  origin: string
  where: string
  chapter: string
  unit: string
  lesson: string
  step: number
  sfen: string
  /** 玉を置いて読んだときの局面 */
  readSfen: string
  addedKings: string[]
  instruction: string
  explanation: string
  moveTree: string[][]
  nodes: NodeResult[]
  skippedPaths?: number[]
  error?: string
}

export interface ReadTarget {
  id: string
  origin?: string
  where?: string
  chapter?: string
  unit?: string
  lesson?: string
  step?: number
  sfen: string
  instruction: string
  explanation?: string
  moveTree: Step[][]
}

/** その節で、置いた玉に王手をかける手と、それ以外の手 */
function checkingMoves(
  readSfen: string,
  addedKings: string[],
  prefix: string[],
): { checking: Set<string>; rest: string[] } {
  const placed = new Set<number>()
  for (const k of addedKings) placed.add(k.startsWith('先玉') ? 0 : 1)
  const pos = toPosition(parseSfen(readSfen))
  for (const m of prefix) pos.doMove(encodeUsi(m))
  const target = pos.side ^ 1
  const checking = new Set<string>()
  const rest: string[] = []
  if (!placed.has(target)) return { checking, rest }
  for (const m of legalMoves(pos)) {
    const usi = toUsi(m)
    pos.doMove(m)
    const chk = pos.inCheck(target)
    pos.undoMove(m)
    if (chk) {
      checking.add(usi)
      checking.add(usi.endsWith('+') ? usi.slice(0, -1) : `${usi}+`)
    } else rest.push(usi)
  }
  return { checking, rest }
}

/** 1問を読む。nodes は1局面に読む局面の数 */
export async function readProblem(
  eng: UsiEngine,
  p: ReadTarget,
  opts: { nodes: number; spot?: Spot },
): Promise<EngineResult> {
  const tree = p.moveTree.map((path) => path.map(stepMove))
  const base: EngineResult = {
    id: p.id,
    origin: p.origin ?? '',
    where: p.where ?? '',
    chapter: p.chapter ?? '',
    unit: p.unit ?? '',
    lesson: p.lesson ?? '',
    step: p.step ?? 0,
    sfen: p.sfen,
    readSfen: '',
    addedKings: [],
    instruction: p.instruction,
    explanation: p.explanation ?? '',
    moveTree: tree,
    nodes: [],
  }
  try {
    const placed = placeKings(p.sfen, p.moveTree, opts.spot ?? 'best')
    base.readSfen = placed.sfen
    base.addedKings = placed.added
    base.skippedPaths = placed.badPaths
    // 木の節（手の並びの頭）ごとに、次に来る手を集める
    const nodes = new Map<string, { prefix: string[]; listed: Set<string> }>()
    const rootLegal = new Set(
      legalMoves(toPosition(parseSfen(placed.sfen))).map((m) => toUsi(m).replace('+', '')),
    )
    for (const [pi, path] of tree.entries())
      for (let i = 0; i < path.length; i++) {
        // 置いた玉のせいでこわれる手順は、はじめの手（正解の手）だけ数える
        if (placed.badPaths.includes(pi) && i > 0) break
        if (i === 0 && !rootLegal.has(path[0].replace('+', ''))) break
        const prefix = path.slice(0, i)
        const k = prefix.join(' ')
        if (!nodes.has(k)) nodes.set(k, { prefix, listed: new Set() })
        nodes.get(k)?.listed.add(path[i])
      }
    for (const { prefix, listed } of nodes.values()) {
      const side = prefix.length % 2 === 0 ? 'sente' : 'gote'
      const multipv = side === 'sente' ? 8 : 3
      const top = await eng.search(placed.sfen, prefix, { nodes: opts.nodes, multipv })
      const missing = [...listed].filter((m) => !top.some((c) => c.move === m))
      const extra =
        missing.length > 0
          ? await eng.search(placed.sfen, prefix, {
              nodes: Math.round(opts.nodes / 2),
              multipv: missing.length,
              searchmoves: missing,
            })
          : []
      const node: NodeResult = { prefix, side, listed: [...listed], top, extra }
      if (placed.added.length > 0) {
        const { checking, rest } = checkingMoves(placed.sfen, placed.added, prefix)
        if (checking.size > 0 && top.some((c) => checking.has(c.move))) {
          node.checking = [...checking]
          node.noCheck =
            rest.length > 0
              ? await eng.search(placed.sfen, prefix, {
                  nodes: opts.nodes,
                  multipv: Math.min(multipv, rest.length),
                  searchmoves: rest,
                })
              : []
        }
      }
      base.nodes.push(node)
    }
  } catch (e) {
    base.error = String(e)
  }
  return base
}
