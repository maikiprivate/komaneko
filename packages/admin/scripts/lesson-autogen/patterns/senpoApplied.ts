/**
 * 第7章「戦法」の応用・実戦の問題（局面集 senpoBank.json から作る）
 *
 * 局面は senpoMine.ts がやねうら王で掘ったもの（戦法の手順を指した実戦の形。両方の玉が囲いの中にいる）。
 * 手順は ▲正解 △相手の最善 ▲次の正解 の3手で、1手目・3手目とも、正解でないどの手よりやねうら王で180点以上よく、
 * 正解の点が -300 より悪くない。
 *
 * 決まり（オーナーの決定）:
 *   1. 指示文は答えの駒・向き・マスを言わない（「四間飛車の局面にゃ。相手の応手まで読んで、いちばんよい手を指すにゃ！」）
 *   3. 相手の応手をつける（3手。3手目の前に「相手は△○○と指したにゃ」）
 *   4. 正解はやねうら王で確かめる（掘るときと、点検 audit:yaneuraou・audit:strict で）
 *   5. 解説に理由（手順の駒の取り合い・ねらい）と、相手の次の手を棋譜で、まぎれの手は何をされるか（棋譜と取られる駒）を書く。
 *      書けない局面は使わない
 */

import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { parseSfen } from '../../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Player } from '../../../src/lib/shogi/types'
import { kifuLine } from '../../content-audit/yaneuraou/choice'
import { legalMoves } from '../board'
import { difficultyIssues } from '../difficulty'
import { type Level, type Pattern, type Step, buildContext } from '../generator'
import { placementsOf } from './joban'
import { type BankRead, type SenpoBankEntry, loadSenpoBank } from './senpoBank'
import type { Senpo } from './senpoPatterns'

// =============================================================================
// 盤の小道具
// =============================================================================

const VALUE: Record<PieceType, number> = {
  fu: 1,
  kyo: 3,
  kei: 4,
  gin: 5,
  kin: 6,
  kaku: 8,
  hi: 10,
  ou: 0,
  to: 1,
  narikyo: 3,
  narikei: 4,
  narigin: 5,
  uma: 8,
  ryu: 10,
}
const NAME: Record<PieceType, string> = {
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

interface Played {
  /** 手を指した側 */
  by: Player
  /** 取った駒（なければ null） */
  took: PieceType | null
  /** 動かした駒 */
  piece: PieceType
}

/** sfen から moves を指し、1手ごとに取った駒を返す（指せない手があれば null） */
function play(sfen: string, moves: readonly string[]): Played[] | null {
  let s: BoardState = parseSfen(sfen)
  const out: Played[] = []
  for (const u of moves) {
    const m = legalMoves(s, s.turn).find((x) => x.sfen === u)
    if (!m) return null
    const by = s.turn
    const target = m.move.type === 'move' ? s.board[m.move.to.row][m.move.to.col] : null
    const piece =
      m.move.type === 'move'
        ? (s.board[m.move.from.row][m.move.from.col]?.type ?? 'fu')
        : m.move.piece
    out.push({ by, took: target ? target.type : null, piece })
    s = applyMove(s, m.move)
  }
  return out
}

/** 先手から見た駒の損得（取った駒の価値の合計 − 取られた駒の価値の合計） */
const net = (ps: Played[]) =>
  ps.reduce((n, p) => n + (p.took ? (p.by === 'sente' ? 1 : -1) * VALUE[p.took] : 0), 0)

/** 取った駒（成った駒は、持ち駒になる元の駒の名前） */
const BASE: Partial<Record<PieceType, PieceType>> = {
  to: 'fu',
  narikyo: 'kyo',
  narikei: 'kei',
  narigin: 'gin',
  uma: 'kaku',
  ryu: 'hi',
}
const took = (ps: Played[], by: Player) =>
  ps
    .filter((p) => p.by === by && p.took)
    .map((p) => NAME[BASE[p.took as PieceType] ?? (p.took as PieceType)])

const listJa = (xs: string[]) => [...new Set(xs)].join('と')
const sameSet = (a: string[], b: string[]) => listJa([...a].sort()) === listJa([...b].sort())

// =============================================================================
// 解説
// =============================================================================

/** 1手目の考え方（解説の最初の一言） */
export type SenpoIdea =
  /** 歩をぶつけて交換する（△同歩 ▲同飛 など） */
  | 'fu-koukan'
  /** 角道を開けて角をさばく（四間飛車の ▲６五歩） */
  | 'sabaki'
  /** 歩を突いて仕掛ける */
  | 'shikake'
  /** 駒を取る */
  | 'toru'
  /** そのほか（相手の手に応じる・駒を働かせる） */
  | 'other'

/** 解説に使う3手（2手の問題は、3手目にやねうら王のいちばんよい手を足す） */
export const line3 = (e: SenpoBankEntry): string[] =>
  e.moves.length >= 3 ? e.moves.slice(0, 3) : [...e.moves, ...(e.follow ? [e.follow.move] : [])]

export function ideaOf(e: SenpoBankEntry): SenpoIdea {
  const ps = play(e.sfen, line3(e))
  if (!ps) return 'other'
  const [a, b, c] = ps
  const to1 = e.moves[0].slice(2, 4)
  if (a.took) return 'toru'
  if (e.senpo === 'shiken' && e.moves[0] === '6f6e') return 'sabaki'
  if (a.piece === 'fu' && b?.took && e.moves[1].slice(2, 4) === to1 && c?.took) return 'fu-koukan'
  if (a.piece === 'fu') return 'shikake'
  return 'other'
}

const IDEA_TEXT: Record<SenpoIdea, string> = {
  'fu-koukan':
    '歩をぶつけて交換する手にゃ。取り合いのあと、飛車や銀が前に出て、持ち駒に歩も入るにゃ。',
  sabaki:
    '止めていた角道を開けて、角を働かせる手にゃ（さばき）。四間飛車は、守ってから大駒をさばいて戦うにゃ。',
  shikake: '歩を突いて、相手の陣地に仕掛ける手にゃ。',
  toru: '相手の駒を取る手にゃ。',
  other: '',
}

/** まぎれの手の説明（▲まぎれ △応手 … と進むと、◯を取られる）。書けなければ null */
function decoyText(e: SenpoBankEntry, d: BankRead): string | null {
  // 損は読み筋の終わりまで残ること（あとで取り返せる損は、損と書かない）
  const whole = play(e.sfen, d.pv.slice(0, Math.min(d.pv.length, 8)))
  if (!whole || net(whole) >= 0) return null
  for (const k of [2, 4]) {
    if (d.pv.length < k) break
    const line = d.pv.slice(0, k)
    const ps = play(e.sfen, line)
    if (!ps) return null
    const lost = took(ps, 'gote')
    if (net(ps) < 0 && lost.length > 0) {
      const kifu = kifuLine(e.sfen, line).join(' ')
      const got = took(ps, 'sente')
      return got.length > 0
        ? `${kifu}と進むと、${listJa(got)}を取っても${listJa(lost)}を取られて、損をしてしまうにゃ。`
        : `${kifu}と進むと、${listJa(lost)}を取られてしまうにゃ。`
    }
  }
  return null
}

/** 解説で説明するまぎれ（正解でないいちばんよい手 → 取る手・王手のうち損をする手） */
export function chooseDecoy(e: SenpoBankEntry): { move: string; text: string } | null {
  for (const d of [e.first.other, ...(e.decoys ?? [])]) {
    if (d.move === e.moves[0]) continue
    const text = decoyText(e, d)
    if (text) return { move: d.move, text }
  }
  // 駒の損で言えないときは、まぎれの手（取る手・王手）に相手がどう指すかを棋譜で書く（やねうら王の読み筋。正解より180点以上悪い）
  for (const d of [...(e.decoys ?? []), e.first.other]) {
    if (d.move === e.moves[0] || d.pv.length < 2 || d.pv[0] !== d.move) continue
    if (d.score > e.first.answer.score - 180) continue
    const [k1, k2] = kifuLine(e.sfen, d.pv.slice(0, 2))
    return { move: d.move, text: `${k1}は、${k2}と指されて、正解より悪くなるにゃ。` }
  }
  return null
}

/** 正解の手順の説明（取り合いと、そのあと）。理由が書けなければ null */
export function answerText(e: SenpoBankEntry): string | null {
  const idea = ideaOf(e)
  const line = line3(e)
  if (line.length < 3) return null
  const [k1, k2, k3] = kifuLine(e.sfen, line)
  const ps = play(e.sfen, line)
  if (!ps) return null
  const gain = net(ps)
  const got = took(ps, 'sente')
  const lost = took(ps, 'gote')
  const trade =
    got.length === 0
      ? lost.length === 0
        ? ''
        : null
      : lost.length === 0
        ? `${listJa(got)}を取って、駒得にゃ。`
        : gain > 0
          ? `${listJa(lost)}を渡しても、${listJa(got)}を取って駒得にゃ。`
          : gain === 0
            ? sameSet(lost, got)
              ? `${listJa(got)}の交換にゃ。`
              : `${listJa(lost)}と${listJa(got)}の交換にゃ。`
            : null
  if (trade === null) return null
  // 理由が取り合いでも考え方でも言えないときは使わない
  if (idea === 'other' && got.length === 0) return null
  const head = `${k1}が正解にゃ。${IDEA_TEXT[idea]}`
  const reply =
    e.moves.length >= 3
      ? `相手が${k2}と指したら、${k3}にゃ。${trade}`
      : `相手は${k2}と応じるにゃ。そこで${k3}と指せば、${trade || '攻めが続くにゃ。'}`
  return `${head}${reply}`
}

// =============================================================================
// 型
// =============================================================================

export const INSTRUCTION: Record<Senpo, string> = {
  shiken: '四間飛車の局面にゃ。相手の応手まで読んで、いちばんよい手を指すにゃ！',
  naka: '中飛車の局面にゃ。相手の応手まで読んで、いちばんよい手を指すにゃ！',
  kyusen: '居飛車で四間飛車と戦う局面にゃ。相手の応手まで読んで、いちばんよい手を指すにゃ！',
}

const HINT: Record<SenpoIdea, string> = {
  'fu-koukan': '飛車や銀の前の歩をぶつけると、どう取り合いになるかを読むにゃ。',
  sabaki: '止めている角道を開けたら、角がどこまで利くかを見るにゃ。',
  shikake: '相手の陣地のうすい所はどこかにゃ？歩を突いて、取られたらどう取り返すかまで読むにゃ。',
  toru: '取れる駒を取ったあと、取り返されないか、次に何をされるかまで読むにゃ。',
  other: '相手が次にねらっている手と、自分の駒が働いていない所を見るにゃ。',
}

export interface SenpoAppliedSpec {
  id: string
  level: Level
  /** 使う局面（局面集から） */
  filter: (e: SenpoBankEntry) => boolean
  /** なるべく使いたい局面（仕掛けのレッスンの考え方など）。足りなければ filter の局面から */
  prefer?: (e: SenpoBankEntry) => boolean
  /** 指示文（省略時は戦法ごとの決まった文） */
  instruction?: string
}

/** 問題にできる局面か（解説が書ける・まぎれの手がある） */
const usableCache = new WeakMap<SenpoBankEntry, boolean>()
export function usable(e: SenpoBankEntry): boolean {
  const hit = usableCache.get(e)
  if (hit !== undefined) return hit
  const ok = usableRaw(e)
  usableCache.set(e, ok)
  return ok
}
/** 正解の手順（▲正解 △応手 ▲次の正解。2手の問題は ▲正解 △応手） */
export function treeOf(e: SenpoBankEntry): Step[][] {
  if (e.moves.length < 3) return [[e.moves[0], e.moves[1]]]
  const [k2] = kifuLine(e.sfen, e.moves).slice(1, 2)
  return [
    [
      e.moves[0],
      e.moves[1],
      {
        move: e.moves[2],
        instruction: `相手は${k2}と指したにゃ。続けて、いちばんよい手を指すにゃ！`,
      },
    ],
  ]
}

function usableRaw(e: SenpoBankEntry): boolean {
  if (e.skip || !e.decoys) return false
  // 応用・実戦の難しさ（候補の数・取る手や王手のまぎれ）に合う局面だけ
  const s = parseSfen(e.sfen)
  const ctx = buildContext(
    placementsOf(s),
    { row: 8, col: 4 },
    s.capturedPieces.sente,
    s.capturedPieces.gote,
  )
  if (difficultyIssues(ctx, treeOf(e), INSTRUCTION[e.senpo]).length > 0) return false
  return answerText(e) !== null && chooseDecoy(e) !== null
}

/** 局面集の、段に合う局面（応用は手数の少ない半分、実戦に近いは多い半分。戦法ごとに分ける） */
export function bankFor(level: Level, filter: (e: SenpoBankEntry) => boolean): SenpoBankEntry[] {
  const all = loadSenpoBank().filter((e) => usable(e) && filter(e))
  const out: SenpoBankEntry[] = []
  for (const senpo of ['shiken', 'naka', 'kyusen'] as Senpo[]) {
    const xs = all
      .filter((e) => e.senpo === senpo)
      .sort((a, b) => a.line.length - b.line.length || a.sfen.localeCompare(b.sfen))
    const half = Math.ceil(xs.length / 2)
    out.push(...(level === 'real' ? xs.slice(half) : xs.slice(0, half)))
  }
  return out
}

export function senpoApplied(spec: SenpoAppliedSpec): Pattern {
  let cached: SenpoBankEntry[] | null = null
  const pool = () => {
    cached ??= bankFor(spec.level, spec.filter)
    return cached
  }
  const entryOf = (raw: Record<string, unknown>) => raw.entry as SenpoBankEntry
  return {
    id: spec.id,
    description: `戦法の応用（局面集から。${spec.level}）`,
    level: spec.level,
    difficulty: 3,
    maxAttempts: 2000,
    // やねうら王で掘った局面（senpoMine.ts）。駒の損得の浅い読み（auditCore）では比べない。
    // やねうら王の点検（audit:yaneuraou・audit:strict）のキャッシュは、soundIssues がいつも見る
    soundness: false,
    sample: (rng) => {
      const xs = pool()
      if (xs.length === 0) throw new Error(`${spec.id}: 使える局面がない`)
      const preferred = spec.prefer ? xs.filter(spec.prefer) : []
      const entry = preferred.length > 0 && rng.next() < 0.7 ? rng.pick(preferred) : rng.pick(xs)
      const s = parseSfen(entry.sfen)
      return {
        placements: placementsOf(s),
        subject: { row: 8, col: 4 },
        hand: { ...s.capturedPieces.sente },
        goteHand: { ...s.capturedPieces.gote },
        params: { entry },
      }
    },
    reject: (ctx, raw) => {
      const e = entryOf(raw)
      if (ctx.sfen.split(' ')[0] !== e.sfen.split(' ')[0]) return '局面集の局面と違う'
      return null
    },
    solve: (_ctx, raw): Step[][] => treeOf(entryOf(raw)),
    instruction: (_ctx, raw) => spec.instruction ?? INSTRUCTION[entryOf(raw).senpo],
    explanation: (_ctx, raw) => {
      const e = entryOf(raw)
      const d = chooseDecoy(e)
      return `${answerText(e) ?? ''}${d ? d.text : ''}`
    },
    hint: (_ctx, raw) => ({ text: HINT[ideaOf(entryOf(raw))] }),
    meta: (_ctx, raw) => {
      const e = entryOf(raw)
      return { kind: 'senpo-bank', senpo: e.senpo, idea: ideaOf(e), sfen: e.sfen }
    },
  }
}
