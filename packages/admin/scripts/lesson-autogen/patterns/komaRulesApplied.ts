/**
 * 第1章「駒とルール」の応用・実戦の型（docs/plans/lesson-volume-up.md の4。オーナーの5つの決まり）
 *
 * 局面は komaRulesBank.json（komaRulesMine.ts がやねうら王で選んだもの）から取る。どの局面も:
 * - 両方の玉がある（相手の玉は遠くの隅に金・銀・歩で守ってある。金・銀を習う前は香・桂・歩）
 * - 手順は ▲正解 △相手の最善（やねうら王の1番手） ▲次の正解 の3手
 * - 正解（1手目・3手目とも）は、ほかのどの手より200点以上よく、正解で負けにならない。成・不成の別解もない
 * - まぎれの手（考え方に合う見た目のよい手か、正解でない取る手・王手）が、相手の最善の応手で悪くなる
 * - 手順とまぎれの手順に、その段階でまだ習っていない駒・打つ手・成る手・王手が出ない（komaRulesBank.ts の stageOf）
 * 指示文は答え（駒・向き・マス）を言わない。解説は、正解の手順を棋譜（▲○○ △○○ ▲○○）で書き、なぜよいか・
 * まぎれの手は相手に何をされるか（△○○ と何を取られるか）を書く。ヒントは考え方だけ（盤は光らせない）。
 * 正解は1つだけ（ほかのどの手より200点以上よい）なので、解説が正解とずれることはない。
 *
 * 段階（stage）ごとに使える局面をしぼり、その中で盤の駒の少ない局面から「応用」（applied）に、多い局面から「実戦に近い」（real）に出す。
 * 第5章の patterns/chubanApplied.ts と同じ作り方（ファイルを分けて、ほかの章にさわらない）。
 */

import type { MoveHint } from '@komaneko/shared'
import { isCheck } from '../../../src/lib/shogi/rules'
import { parseSfen } from '../../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Player, Position } from '../../../src/lib/shogi/types'
import { type Placement, squareName } from '../board'
import type { Pattern, PatternContext, Sampled, Step } from '../generator'
import { isAllowedPiece } from '../pieces'
import type { Rng } from '../rng'
import {
  type BankEntry,
  type Concept,
  type Stage,
  VALUE,
  applyUsi,
  bankEntries,
  decoyMoves,
  entryTypes,
  minCandidatesOf,
  parseUsi,
  stageIndex,
  stageOf,
} from './komaRulesBank'
import { PIECE_LABEL } from './rule'
import { overSet } from './winningPatterns'

// =============================================================================
// 棋譜の書き方
// =============================================================================

const KIFU_NAME: Record<PieceType, string> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛',
  ou: '玉',
  to: 'と',
  narikyo: '成香',
  narikei: '成桂',
  narigin: '成銀',
  uma: '馬',
  ryu: '龍',
}
const PROMOTABLE: PieceType[] = ['fu', 'kyo', 'kei', 'gin', 'kaku', 'hi']

const inZone = (p: Position, player: Player) => (player === 'sente' ? p.row <= 2 : p.row >= 6)

export interface Played {
  kifu: string
  player: Player
  /** 動かした駒（打つ手は打った駒）。成ったときは成る前の駒 */
  piece: PieceType
  captured: PieceType | null
  from: Position | null
  to: Position
  promote: boolean
  drop: boolean
  check: boolean
}

/** 手順を指して、1手ずつの棋譜と取った駒を返す（指せない手があれば null） */
export function playLine(state: BoardState, moves: string[], first: Player = 'sente') {
  let st = state
  let prev: Position | null = null
  const out: Played[] = []
  const states: BoardState[] = [state]
  for (const [i, usi] of moves.entries()) {
    const player: Player = (i % 2 === 0) === (first === 'sente') ? 'sente' : 'gote'
    const m = parseUsi(usi)
    const piece = m.drop ?? (m.from ? st.board[m.from.row][m.from.col]?.type : undefined)
    if (!piece) return null
    const target = st.board[m.to.row][m.to.col]
    const next = applyUsi(st, usi, player)
    if (!next) return null
    const mark = player === 'sente' ? '▲' : '△'
    const where = prev && prev.row === m.to.row && prev.col === m.to.col ? '同' : squareName(m.to)
    let suffix = ''
    if (m.drop) suffix = '打'
    else if (m.promote) suffix = '成'
    else if (
      m.from &&
      PROMOTABLE.includes(piece) &&
      (inZone(m.from, player) || inZone(m.to, player))
    )
      suffix = '不成'
    out.push({
      kifu: `${mark}${where}${KIFU_NAME[piece]}${suffix}`,
      player,
      piece,
      captured: target && target.owner !== player ? target.type : null,
      from: m.from ?? null,
      to: m.to,
      promote: m.promote,
      drop: !!m.drop,
      check: isCheck(next.board, player === 'sente' ? 'gote' : 'sente'),
    })
    prev = m.to
    st = next
    states.push(next)
  }
  return { moves: out, state: st, states }
}

const label = (t: PieceType) => PIECE_LABEL[t]
const pts = (t: PieceType) => VALUE[t]
const same = (a: Position, b: Position) => a.row === b.row && a.col === b.col
const squareCode = (p: Position) => `${9 - p.col}${String.fromCharCode(97 + p.row)}`

function net(moves: Played[]): number {
  let n = 0
  for (const m of moves) if (m.captured) n += (m.player === 'sente' ? 1 : -1) * pts(m.captured)
  return n
}

/** owner の駒で、p に利いている駒の種類（安い順） */
function attackersOf(state: BoardState, p: Position, owner: Player): PieceType[] {
  const out: PieceType[] = []
  const turn = { ...state, turn: owner }
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++) {
      const x = state.board[r][c]
      if (x?.owner !== owner) continue
      const mv = `${squareCode({ row: r, col: c })}${squareCode(p)}`
      if (applyUsi(turn, mv, owner) || applyUsi(turn, `${mv}+`, owner)) out.push(x.type)
    }
  return out.sort((a, b) => pts(a) - pts(b))
}

/** p の駒に守りがあるか（仮に相手の駒を置いて、持ち主の駒で取れるか） */
function guarded(state: BoardState, p: Position): boolean {
  const x = state.board[p.row][p.col]
  if (!x) return false
  const b = state.board.map((row) => [...row])
  b[p.row][p.col] = { type: 'fu', owner: x.owner === 'sente' ? 'gote' : 'sente' }
  return attackersOf({ ...state, board: b }, p, x.owner).length > 0
}

/** 指した駒が、手のあとで新しくねらう相手の駒（玉・歩を除く） */
function forkTargets(state: BoardState, usi: string): { type: PieceType; pos: Position }[] {
  const after = applyUsi(state, usi, 'sente')
  if (!after) return []
  const m = parseUsi(usi)
  const out: { type: PieceType; pos: Position }[] = []
  const turn = { ...after, turn: 'sente' as Player }
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++) {
      const x = after.board[r][c]
      if (x?.owner !== 'gote' || x.type === 'ou' || x.type === 'fu') continue
      const cap = `${squareCode(m.to)}${squareCode({ row: r, col: c })}`
      if (applyUsi(turn, cap, 'sente') || applyUsi(turn, `${cap}+`, 'sente'))
        out.push({ type: x.type, pos: { row: r, col: c } })
    }
  return out
}

// =============================================================================
// 解説の部品
// =============================================================================

/** まぎれの手を指すと、相手に何をされるか（棋譜と取られる駒）。書けなければ null */
export function decoyText(state: BoardState, e: BankEntry): string | null {
  if (!e.decoy) return null
  const line = playLine(state, decoyMoves(e))
  if (!line) return null
  const [d, r1, s2, r2] = line.moves
  const took = d.captured
    ? `${label(d.captured)}を取っても、`
    : d.drop
      ? '打っても、'
      : '指しても、'
  const v = (x?: Played) => (x?.captured ? pts(x.captured) : 0)
  const end = (n: number) => (n < 0 ? '損をするにゃ' : '正解ほど得をしないにゃ')
  if (r1?.captured)
    return `${d.kifu}と${took}${r1.kifu}と${label(r1.captured)}を取られて、${end(v(d) - v(r1))}`
  if (r1 && r2?.captured && s2)
    return `${d.kifu}と${took}${r1.kifu}と指されて、${s2.kifu}のあと${r2.kifu}と${label(r2.captured)}を取られて、${end(v(d) + v(s2) - v(r2))}`
  // 駒を取られないときは、相手の応手だけ書く（まぎれはやねうら王で正解より200点以上わるい）
  if (r1) return `${d.kifu}と${took}${r1.kifu}と指されて、正解ほどよくならないにゃ`
  return null
}

/**
 * 3手目の理由（相手の応手のあと、なぜその手か）
 * - 駒を取る（取り返す）
 * - 相手の応手でねらわれた駒を逃がす
 * - 成って強くする
 * - どれでもないときは、手だけ書く（やねうら王でほかのどの手より200点以上よい手）
 */
export function thirdText(states: BoardState[], [a, r, z]: Played[]): string | null {
  const before = states[2]
  if (z.captured) {
    const back = same(z.to, r.to) && r.captured ? '取り返せる' : '取れる'
    return `${r.kifu}には、${z.kifu}で${label(z.captured)}を${back}にゃ。`
  }
  if (z.from && !z.drop) {
    const from = z.from
    const mine = before.board[from.row][from.col]
    if (mine && mine.type !== 'ou') {
      const att = attackersOf(before, from, 'gote')
      const danger = att.length > 0 && (!guarded(before, from) || pts(att[0]) < pts(mine.type))
      if (danger) {
        const after = states[3]
        const still = attackersOf(after, z.to, 'gote')
        if (still.length === 0 || (guarded(after, z.to) && pts(still[0]) >= pts(z.piece)))
          return `${r.kifu}で${squareName(from)}の${label(mine.type)}をねらわれたので、${z.kifu}と取られないマスへ逃げるにゃ。`
      }
    }
    if (z.promote) return `${r.kifu}のあと、${z.kifu}と成って、${label(z.piece)}を強くするにゃ。`
  }
  void a
  return `${r.kifu}には、${z.kifu}と指すのがいちばんよいにゃ。`
}

// =============================================================================
// 考え方ごとの文
// =============================================================================

interface Texts {
  instruction: string
  hint: string
  /** 1手目の理由（局面から書く）。書けない局面は null（その局面は使わない） */
  reason(state: BoardState, line: Played[], e: BankEntry, stage: Stage): string | null
  tip: string
}

/** 段階 D（ユニット「取る・打つ」）から点数を書く */
const withPoints = (stage: Stage) => stageIndex(stage) >= stageIndex('D')

const TEXTS: Record<Concept, Texts> = {
  tada: {
    instruction:
      '相手の駒が取れそうにゃ。取ったあとに取り返されないかも見て、いちばん得をする手を指すにゃ！',
    hint: '取れる相手の駒を全部さがして、それぞれ取ったあとに、相手の駒で取り返されないかを見るにゃ。',
    reason(state, [a]) {
      if (!a.captured || guarded(state, a.to)) return null
      return `${squareName(a.to)}の${label(a.captured)}は、相手のどの駒にも守られていないにゃ。${a.kifu}と取っても、取り返されないにゃ。`
    },
    tip: '取る前に、取り返されないかを見るにゃ。',
  },
  koukan: {
    instruction:
      '取り合いになりそうにゃ。取り返されたあとまで数えて、いちばん得をする手を指すにゃ！',
    hint: '取ったあとに取り返されるなら、取る駒と取られる駒の点数をくらべるにゃ。同じ駒を取れる自分の駒が2つあるなら、どちらで取るかもくらべるにゃ。',
    reason(_state, [a, r]) {
      if (!a.captured || r.captured !== a.piece || !same(r.to, a.to)) return null
      const n = pts(a.captured) - pts(a.piece)
      if (n <= 0) return null
      return `${a.kifu}と${label(a.captured)}（${pts(a.captured)}点）を取ると、${r.kifu}と${label(a.piece)}（${pts(a.piece)}点）を取り返されるにゃ。それでも${n}点の得にゃ。`
    },
    tip: '取り返されるときは、取る駒と取られる駒の点数をくらべるにゃ。安い駒で高い駒を取れば得にゃ。',
  },
  nigeru: {
    instruction:
      '相手の駒に、自分の駒をねらわれているにゃ。どうするのがいちばんよいか、読んで指すにゃ！',
    hint: 'ねらわれている自分の駒を見つけて、取られたら損をするかを考えるにゃ。逃げるなら、逃げた先でも取られないマスを選ぶにゃ。',
    reason(state, [a], _e, stage) {
      if (!a.from || a.piece === 'ou') return null
      const att = attackersOf(state, a.from, 'gote')
      if (att.length === 0) return null
      const g = guarded(state, a.from)
      const p = withPoints(stage)
      const why = !g
        ? '守りがないので、取られたら取り返せないにゃ'
        : pts(att[0]) < pts(a.piece)
          ? p
            ? `守りがあっても、${label(att[0])}（${pts(att[0])}点）で${label(a.piece)}（${pts(a.piece)}点）を取られて取り返すと、損にゃ`
            : `守りがあっても、${label(att[0])}で${label(a.piece)}を取られて取り返すと、${label(a.piece)}のほうが強いので損にゃ`
          : null
      if (!why) return null
      return `${squareName(a.from)}の${label(a.piece)}が、${label(att[0])}にねらわれているにゃ。${why}。${a.kifu}と、取られないマスへ逃げるのが正解にゃ。`
    },
    tip: '駒をねらわれたら、逃げる先も取られないかを見るにゃ。',
  },
  ryoutori: {
    instruction: '相手の駒の並びをよく見て、いちばん得をする手を指すにゃ！',
    hint: '1つの駒で、相手の駒2つに同時に利くマスがないかをさがすにゃ。',
    reason(state, [a, r, z], e) {
      const ts = forkTargets(state, e.line[0])
      const got = ts.find((x) => z.captured && same(x.pos, z.to))
      const other = ts.find((x) => !got || !same(x.pos, got.pos))
      if (!got || !other || !z.captured) return null
      const fled = r.from && ts.some((x) => same(x.pos, r.from as Position))
      return `${a.kifu}と動くと、${squareName(other.pos)}の${label(other.type)}と${squareName(got.pos)}の${label(got.type)}の両方をねらえるにゃ（両取り）。${r.kifu}と${fled ? '1つを逃げても' : '指されても'}、${z.kifu}で${label(z.captured)}を取れるにゃ。`
    },
    tip: '両取りは、相手が1手で両方を守れない形にゃ。',
  },
  uchiFork: {
    instruction: '持ち駒の使いどころにゃ。相手の駒の並びをよく見て、いちばん得をする手を指すにゃ！',
    hint: '持ち駒を打ったとき、その駒が相手の駒2つに同時に利くマスがないかを見るにゃ。打ったマスが取られないかも見るにゃ。',
    reason(state, [a, r, z], e) {
      const ts = forkTargets(state, e.line[0])
      const got = ts.find((x) => z.captured && same(x.pos, z.to))
      const other = ts.find((x) => !got || !same(x.pos, got.pos))
      if (!got || !other || !z.captured) return null
      const fled = r.from && ts.some((x) => same(x.pos, r.from as Position))
      return `${a.kifu}で、${squareName(other.pos)}の${label(other.type)}と${squareName(got.pos)}の${label(got.type)}の両方をねらえるにゃ（両取り）。${r.kifu}と${fled ? '1つを逃げても' : '指されても'}、${z.kifu}で${label(z.captured)}を取れるにゃ。`
    },
    tip: '持ち駒は、相手の駒2つに利くマスに打つと強いにゃ。',
  },
  nari: {
    instruction: '相手の陣地に入れる駒があるにゃ。どこに入ると、いちばんよいかを読んで指すにゃ！',
    hint: '成れるマスがいくつかあるにゃ。成ったあと、相手の駒に取られないか、次に何をねらえるかを見るにゃ。',
    reason(state, [a]) {
      if (!a.promote || a.piece !== 'hi') return null
      const after = applyUsi(state, parseUsiMove(a), 'sente')
      if (!after || attackersOf(after, a.to, 'gote').length > 0) return null
      const took = a.captured ? `${label(a.captured)}を取って` : ''
      return `${a.kifu}と${took}龍を作るのが正解にゃ。${squareName(a.to)}には相手の駒が利いていないので、龍は取られないにゃ。`
    },
    tip: '成る前に、そのマスが取られないかと、成ったあとのねらいを見るにゃ。',
  },
  uma: {
    instruction:
      '遠くまで動ける駒の使いどころにゃ。相手の陣地のどこに入ると、いちばんよいかを読んで指すにゃ！',
    hint: '成れるマスがいくつかあるにゃ。成ったあと、相手の駒に取られないか、次に何をねらえるかを見るにゃ。',
    reason(state, [a]) {
      if (!a.promote || a.piece !== 'kaku') return null
      const after = applyUsi(state, parseUsiMove(a), 'sente')
      if (!after || attackersOf(after, a.to, 'gote').length > 0) return null
      const took = a.captured ? `${label(a.captured)}を取って` : ''
      return `${a.kifu}と${took}馬を作るのが正解にゃ。${squareName(a.to)}には相手の駒が利いていないので、馬は取られないにゃ。馬は角の動きに、まわり1マスの動きが加わるにゃ。`
    },
    tip: '角が成ると馬になって、近くの守りにも使えるにゃ。',
  },
  tokin: {
    instruction: '相手の陣地の近くをよく見て、いちばん得をする手を指すにゃ！',
    hint: '相手の陣地に入って成ると、金と同じ動きになる駒があるにゃ。成ったあと、どの駒に利くかを見るにゃ。',
    reason(_state, [a]) {
      if (!a.promote || a.piece !== 'fu') return null
      const took = a.captured ? `${label(a.captured)}を取って` : ''
      return `${a.kifu}と${took}と金を作るのが正解にゃ。と金は金と同じ動きで、取られても相手は歩1枚しかもらえないにゃ。`
    },
    tip: 'と金は、取られても損が少ない強い駒にゃ。',
  },
  oute: {
    instruction: '王手されているにゃ。かわし方を全部くらべて、いちばんよい手を指すにゃ！',
    hint: '王手している駒を取れるか、玉が逃げられるかをくらべるにゃ。取ったあと・逃げたあとに、駒を取られないかも見るにゃ。',
    reason(state, [a]) {
      const king = findKing(state, 'sente')
      if (!king) return null
      const checkers = attackersOf(state, king, 'gote')
      if (checkers.length === 0) return null
      if (a.piece === 'ou' && !a.captured)
        return `${label(checkers[0])}で王手されているにゃ。${a.kifu}と、相手の駒が利いていないマスへ逃げるのが正解にゃ。`
      if (a.captured && checkers.includes(a.captured))
        return `${label(a.captured)}で王手されているにゃ。${a.kifu}と、王手している${label(a.captured)}を取るのが正解にゃ。`
      return null
    },
    tip: '王手されたら、取る・逃げるを全部くらべてから指すにゃ。',
  },
  joban: {
    instruction: 'はじめの並べ方から、何手か進んだ局面にゃ。相手の手のすきをとがめる手を指すにゃ！',
    hint: '相手が最後に動かした駒のまわりを見るにゃ。守られていない駒や、取れる駒がないかをさがすにゃ。',
    reason(state, [a, r], e) {
      if (a.captured) {
        const back = r.captured && same(r.to, a.to)
        if (!back)
          return `${a.kifu}と${label(a.captured)}を取るのが正解にゃ。${squareName(a.to)}の${label(a.captured)}は守られていないので、取り返されないにゃ。`
        const n = pts(a.captured) - pts(r.captured as PieceType)
        if (n <= 0) return null
        return `${a.kifu}と${label(a.captured)}（${pts(a.captured)}点）を取ると、${r.kifu}と${label(r.captured as PieceType)}（${pts(r.captured as PieceType)}点）を取り返されるけど、${n}点の得にゃ。`
      }
      if (a.drop) {
        const ts = forkTargets(state, e.line[0])
        if (ts.length < 2) return null
        return `${a.kifu}で、${squareName(ts[0].pos)}の${label(ts[0].type)}と${squareName(ts[1].pos)}の${label(ts[1].type)}の両方をねらえるにゃ（両取り）。`
      }
      return null
    },
    tip: '相手の手を見たら、まず「取れる駒がないか」を見るにゃ。',
  },
}

function findKing(state: BoardState, owner: Player): Position | null {
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++) {
      const x = state.board[r][c]
      if (x?.type === 'ou' && x.owner === owner) return { row: r, col: c }
    }
  return null
}

function parseUsiMove(a: Played): string {
  if (!a.from) return `${KIFU_NAME[a.piece]}*${squareCode(a.to)}`
  return `${squareCode(a.from)}${squareCode(a.to)}${a.promote ? '+' : ''}`
}

// =============================================================================
// 型
// =============================================================================

const piecesOf = (e: BankEntry) => e.sfen.split(' ')[0].replace(/[0-9/+]/g, '').length

function placementsOf(sfen: string): Sampled {
  const st = parseSfen(sfen)
  const placements: Placement[] = []
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++) {
      const x = st.board[r][c]
      if (x) placements.push({ type: x.type, owner: x.owner, pos: { row: r, col: c } })
    }
  const king = placements.find((p) => p.type === 'ou' && p.owner === 'sente')
  return {
    placements,
    subject: king?.pos ?? { row: 8, col: 8 },
    hand: st.capturedPieces.sente,
    goteHand: st.capturedPieces.gote,
  }
}

/** 局面と手順から、解説の文（書けなければ null） */
export function explainEntry(e: BankEntry, stage: Stage): string | null {
  const st = parseSfen(e.sfen)
  const line = playLine(st, e.line)
  if (!line) return null
  const gain = net(line.moves)
  const t = TEXTS[e.concept]
  if (e.concept === 'nigeru' || e.concept === 'oute' ? gain < 0 : gain <= 0) return null
  const reason = t.reason(st, line.moves, e, stage)
  if (!reason) return null
  // 1手目の理由に3手目まで書いてあるとき（両取り・打って両取り）は、くり返さない
  const third = reason.includes(line.moves[2].kifu) ? '' : thirdText(line.states, line.moves)
  if (third === null) return null
  const decoy = decoyText(st, e)
  if (!decoy) return null
  return `${reason}${third}${decoy}。${t.tip}`
}

/** 段階 stage で使える局面（文が書ける・駒1組を超えない）を、駒の少ない順に */
function usableAt(concept: Concept, stage: Stage): BankEntry[] {
  return bankEntries(concept)
    .filter((e) => {
      const s = stageOf(e)
      return !!s && stageIndex(s) <= stageIndex(stage)
    })
    .filter((e) => !overSet(parseSfen(e.sfen)) && !!explainEntry(e, stage))
    .sort((a, b) => piecesOf(a) - piecesOf(b) || a.sfen.localeCompare(b.sfen))
}

/**
 * 出す順: 応用は駒の少ない局面から、実戦に近いは駒の多い局面から（skip の局面は使わない）。
 * 局面は選ぶ段の片方に分けず、順番の先ほど出やすくする（同じ局面はコースで1回しか出ないので、
 * 片方の段が使い切っても、もう片方の段の局面で作れる）
 */
function usable(concept: Concept, level: 'applied' | 'real', stage: Stage): BankEntry[] {
  const ok = usableAt(concept, stage).filter((e) => !e.skip)
  return level === 'applied' ? ok : [...ok].reverse()
}

/** 練習・まとめテストの指示文（どの考え方の問題かを言わない） */
export const MIXED_INSTRUCTION = '次の一手にゃ。相手の応手まで読んで、いちばんよい手を指すにゃ！'

/**
 * 第1章の応用・実戦の型
 * @param stage 使える駒とルールの段階（komaRulesBank.ts）
 * @param mixed 指示文を「いちばんよい手」だけにする（練習・まとめテストで、考え方を言わない）
 */
export function komaPattern(
  concept: Concept,
  level: 'applied' | 'real',
  stage: Stage,
  mixed = false,
): Pattern {
  const t = TEXTS[concept]
  const instruction = mixed && concept !== 'oute' ? MIXED_INSTRUCTION : t.instruction
  let pool: BankEntry[] | null = null
  const entries = () => {
    pool ??= usable(concept, level, stage)
    if (pool.length === 0)
      throw new Error(`komaRulesBank.json に ${concept}（${level}・${stage}）の局面がない`)
    return pool
  }
  const entryOf = (sfen: string) => entries().find((e) => e.sfen === sfen) as BankEntry
  return {
    id: `koma-${concept}-${level}-${stage}${mixed ? '-mixed' : ''}`,
    description: `第1章の${level === 'real' ? '実戦に近い' : '応用'}問題（${concept}・段階${stage}）。やねうら王で選んだ局面（komaRulesBank.json）`,
    level,
    difficulty: 3,
    minCandidates: minCandidatesOf(concept),
    maxAttempts: 400,
    sample(rng: Rng) {
      // レッスンで置いてよい駒（まだ習っていない駒）の局面は出さない
      const ok = entries().filter((x) => [...entryTypes(x)].every(isAllowedPiece))
      if (ok.length === 0)
        throw new Error(
          `komaRulesBank.json に ${concept}（${level}・${stage}）の、このレッスンの駒だけの局面がない`,
        )
      // 並びの先ほど出やすくする（応用は駒の少ない局面、実戦は多い局面。usable の順）
      const e = ok[Math.floor(rng.next() ** 2 * ok.length)]
      return { ...placementsOf(e.sfen), params: { sfen: e.sfen } }
    },
    reject: (ctx: PatternContext, params) =>
      ctx.sfen === params.sfen ? null : '局面が komaRulesBank.json と合わない',
    solve: (ctx) => {
      const e = entryOf(ctx.sfen)
      const reply = playLine(parseSfen(e.sfen), e.line)?.moves[1].kifu ?? ''
      const next = `相手は${reply}と指したにゃ。続けて、いちばんよい手を指すにゃ！`
      return [[e.line[0], e.line[1], { move: e.line[2], instruction: next }] as Step[]]
    },
    instruction: () => instruction,
    explanation: (ctx) => explainEntry(entryOf(ctx.sfen), stage) ?? '',
    hint: (): MoveHint => ({ text: t.hint }),
    // やねうら王で選んだ局面なので、自作の駒の損得の読みでは確かめない（やねうら王の点検は generator がいつも見る）
    soundness: ['mated'],
    signature: (ctx) => ctx.sfen,
  }
}

/** 使える局面の数（テスト・レポート用） */
export function komaBankCount(concept: Concept, level: 'applied' | 'real', stage: Stage): number {
  return usable(concept, level, stage).length
}

/** 段階 stage までに使える局面の数（skip を除く。レポート用） */
export function komaUsableCount(concept: Concept, stage: Stage = 'F'): number {
  return usableAt(concept, stage).filter((e) => !e.skip).length
}
