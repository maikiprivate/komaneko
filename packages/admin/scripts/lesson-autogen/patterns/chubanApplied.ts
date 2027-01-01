/**
 * 第5章「中盤の戦い方」の応用・実戦の型（docs/plans/lesson-volume-up.md の4。オーナーの5つの決まり）
 *
 * 局面は chubanBank.json（chubanMine.ts がやねうら王で選んだもの）から取る。どの局面も:
 * - 両方の玉がある（相手の玉は遠くの隅に金・銀・歩で守ってある）
 * - 手順は ▲正解 △相手の最善（やねうら王の1番手） ▲次の正解 の3手
 * - 正解（1手目・3手目とも）は、ほかのどの手より200点以上よく、正解で負けにならない。成・不成の別解もない
 * - まぎれの手（考え方に合う見た目のよい手か、正解でない取る手・王手）が、相手の最善の応手で悪くなる
 * 指示文は答え（駒・向き・マス）を言わない。解説は、正解の手順を棋譜（▲○○ △○○ ▲○○）で書き、なぜ得か・
 * まぎれの手は相手に何をされるか（△○○ と何を取られるか）を書く。ヒントは考え方だけ（盤は光らせない）。
 *
 * 考え方ごとに、盤の駒の少ない半分を「応用」（applied）、多い半分を「実戦に近い」（real）にする。
 */

import type { MoveHint } from '@komaneko/shared'
import { isCheck } from '../../../src/lib/shogi/rules'
import { parseSfen } from '../../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Player, Position } from '../../../src/lib/shogi/types'
import { type Placement, squareName } from '../board'
import type { Level, Pattern, PatternContext, Sampled, Step } from '../generator'
import type { Rng } from '../rng'
import { type BankEntry, type Concept, VALUE, applyUsi, bankEntries, parseUsi } from './chubanBank'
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

interface Played {
  /** 棋譜（▲４四桂・△同銀・▲５二金打 など） */
  kifu: string
  player: Player
  /** 動かした駒（打つ手は打った駒）。成ったときは成る前の駒 */
  piece: PieceType
  /** 取った相手の駒（なければ null） */
  captured: PieceType | null
  to: Position
  promote: boolean
  drop: boolean
}

/** 手順を指して、1手ずつの棋譜と取った駒を返す（指せない手があれば null） */
export function playLine(state: BoardState, moves: string[], first: Player = 'sente') {
  let st = state
  let prev: Position | null = null
  const out: Played[] = []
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
      to: m.to,
      promote: m.promote,
      drop: !!m.drop,
    })
    prev = m.to
    st = next
  }
  return { moves: out, state: st }
}

const label = (t: PieceType) => PIECE_LABEL[t]
const pts = (t: PieceType) => VALUE[t]
const at = (st: BoardState, p: Position) => st.board[p.row][p.col]

/** 先手の得（取った駒の点数 − 取られた駒の点数） */
function net(moves: Played[]): number {
  let n = 0
  for (const m of moves) if (m.captured) n += (m.player === 'sente' ? 1 : -1) * pts(m.captured)
  return n
}

/** まぎれの手を指すと、相手に何をされるか（棋譜と取られる駒）。書けなければ null */
function decoyText(state: BoardState, e: BankEntry): string | null {
  if (!e.decoy) return null
  const line = playLine(state, [e.decoy.move, ...e.decoy.pv.slice(0, 3)])
  if (!line) return null
  const [d, r1, s2, r2] = line.moves
  const took = d.captured
    ? `${label(d.captured)}を取っても、`
    : d.drop
      ? '打っても、'
      : '指しても、'
  const v = (x?: Played) => (x?.captured ? pts(x.captured) : 0)
  // まぎれの手順の駒の損得（損なら「損をする」、得でも正解より小さければ「正解ほど得をしない」）
  const end = (n: number) => (n < 0 ? '損をするにゃ' : '正解ほど得をしないにゃ')
  if (r1?.captured)
    return `${d.kifu}と${took}${r1.kifu}と${label(r1.captured)}を取られて、${end(v(d) - v(r1))}`
  if (r1 && r2?.captured && s2)
    return `${d.kifu}と${took}${r1.kifu}と指されて、${s2.kifu}のあと${r2.kifu}と${label(r2.captured)}を取られて、${end(v(d) + v(s2) - v(r2))}`
  return null
}

// =============================================================================
// 考え方ごとの文
// =============================================================================

interface Texts {
  instruction: string
  hint: string
  /** 正解の理由（局面から書く）。書けない局面は null（その局面は使わない） */
  reason(state: BoardState, line: Played[], e: BankEntry): string | null
  /** 最後のひとこと */
  tip: string
}

const same = (a: Position, b: Position) => a.row === b.row && a.col === b.col

/** 指した駒 (line[0]) が、手のあとで新しくねらう相手の駒（玉を除く） */
function forkTargets(state: BoardState, usi: string): { type: PieceType; pos: Position }[] {
  const after = applyUsi(state, usi, 'sente')
  if (!after) return []
  const m = parseUsi(usi)
  const me = at(after, m.to)
  if (!me) return []
  const out: { type: PieceType; pos: Position }[] = []
  // 行き先から、その駒が1手で取れる相手の駒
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

/**
 * 王手をしながら駒をねらう手（王手○取り）の文。王手でない・3手目でその駒を取らない手順は null
 */
function outeTori(state: BoardState, e: BankEntry, z: Played, verb: string): string | null {
  const after = applyUsi(state, e.line[0], 'sente')
  if (!after || !isCheck(after.board, 'gote') || !z.captured) return null
  const ts = forkTargets(state, e.line[0])
  const got = ts.find((x) => same(x.pos, z.to))
  if (!got) return null
  const line = playLine(state, e.line)
  if (!line) return null
  const [a, r] = line.moves
  return `${a.kifu}と${verb}と、王手をしながら${squareName(got.pos)}の${label(got.type)}もねらえるにゃ（王手${label(got.type)}取り）。${r.kifu}と王手をよけると、${z.kifu}で${label(z.captured)}を取れるにゃ。`
}

/** 両取りの2つ（取るほうを後に） */
function forkPair(ts: { type: PieceType; pos: Position }[], taken: Position): string {
  const other = ts.find((x) => !same(x.pos, taken)) as { type: PieceType; pos: Position }
  const got = ts.find((x) => same(x.pos, taken)) as { type: PieceType; pos: Position }
  return `${squareName(other.pos)}の${label(other.type)}と${squareName(got.pos)}の${label(got.type)}`
}

/** 両取りのあとの相手の手（ねらわれた駒を逃げたか） */
function replyText(e: BankEntry, ts: { pos: Position }[]): string {
  const st = parseSfen(e.sfen)
  const line = playLine(st, e.line.slice(0, 2))
  const r = parseUsi(e.line[1])
  const kifu = line?.moves[1].kifu ?? ''
  const fled = r.from && ts.some((x) => same(x.pos, r.from as Position))
  return fled ? `${kifu}と1つを逃げても` : `${kifu}と指されても`
}

const squareCode = (p: Position) => `${9 - p.col}${String.fromCharCode(97 + p.row)}`

const TEXTS: Record<Concept, Texts> = {
  junban: {
    instruction:
      '相手の駒を取れそうにゃ。でも取り合いになるにゃ。どの駒から取ると、いちばん得をするかを読んで指すにゃ！',
    hint: '同じマスに利いている自分の駒をくらべて、取り返されたあとにどちらが残るかを考えるにゃ。',
    reason(_state, [a, r, z]) {
      if (!a.captured || !r.captured || !z.captured) return null
      const n = pts(a.captured) - pts(r.captured) + pts(z.captured)
      if (n <= 0) return null
      return `安い${label(a.piece)}から先に取るのが正解にゃ。${a.kifu}で${label(a.captured)}を取り、${r.kifu}と取り返されても、${z.kifu}と取り返せるにゃ。${label(a.captured)}と${label(z.captured)}を取って${label(r.captured)}を渡すので、${n}点の得にゃ。`
    },
    tip: '取り合いは、安い駒から取るにゃ。',
  },
  honmono: {
    instruction:
      '相手の駒が、自分の駒をねらっているにゃ。タダで取れそうな相手の駒もあるにゃ。どうするのがいちばんよいか、読んで指すにゃ！',
    hint: 'ねらわれた駒と、ねらっている駒の点数をくらべるにゃ。守りがあっても、安い駒に取られると損にゃ。',
    reason(state, [a, r, z]) {
      const from = parseUsiFrom(state, a)
      if (!from) return null
      const attackers = attackersOf(state, from, 'gote')
      const cheap = attackers.find((t) => pts(t) < pts(a.piece))
      if (!cheap || !z.captured) return null
      return `${label(cheap)}に${label(a.piece)}をねらわれているにゃ。守りがあっても、${label(cheap)}（${pts(cheap)}点）で${label(a.piece)}（${pts(a.piece)}点）を取られて取り返すと、${pts(a.piece) - pts(cheap)}点の損にゃ。だから狙いは本物で、${a.kifu}と逃げるのが正解にゃ。${r.kifu}には${z.kifu}で${label(z.captured)}を取れるにゃ。`
    },
    tip: '安い駒に高い駒をねらわれたら、守りがあっても逃げるにゃ。',
  },
  uchiFork: {
    instruction: '持ち駒の使いどころにゃ。相手の駒の並びをよく見て、いちばん得をする手を指すにゃ！',
    hint: '持ち駒を打ったとき、その駒が相手の駒2つに同時に利くマスがないか、相手の駒の間を見るにゃ。',
    reason(state, [a, _r, z], e) {
      const ts = forkTargets(state, e.line[0])
      if (ts.length < 2 || !z.captured || !ts.some((x) => same(x.pos, z.to)))
        return outeTori(state, e, z, '打つ')
      return `${a.kifu}と打つと、${forkPair(ts, z.to)}の両方をねらえるにゃ（両取り）。${replyText(e, ts)}、${z.kifu}で${label(z.captured)}を取れるにゃ。`
    },
    tip: '持ち駒は、相手の駒2つに利くマスに打つと強いにゃ。',
  },
  tokin: {
    instruction: '歩の使い方がポイントにゃ。相手の陣地をよく見て、いちばん得をする手を指すにゃ！',
    hint: '歩が相手の陣地に入ると、成って金と同じ動きになるにゃ。成ったあと、どの駒に利くかを見るにゃ。',
    reason(_state, [a, r, z]) {
      if (!a.promote || !z.captured) return null
      const took = a.captured ? `${label(a.captured)}を取って` : ''
      return `${a.kifu}と${took}と金を作るのが正解にゃ。と金は金と同じ動きで、取られても歩1枚の損ですむにゃ。${r.kifu}のあと、${z.kifu}で${label(z.captured)}を取れるにゃ。`
    },
    tip: 'と金は、安い駒で相手の金・銀と戦える強い駒にゃ。',
  },
  tataki: {
    instruction: '持ち駒の歩が、いい働きをするにゃ。いちばん得をする手を読んで指すにゃ！',
    hint: '相手の駒の頭に歩を打つと、相手は取るか逃げるかを選ぶにゃ。取ったらどうなるか、逃げたらどうなるかを読むにゃ。',
    reason(state, [a, r, z]) {
      const above = at(state, { row: a.to.row - 1, col: a.to.col })
      if (!above || above.owner !== 'gote' || !z.captured) return null
      // 3手目で取るのは、叩かれた駒（逃げた先でも）か、歩を取った駒
      const hit = { row: a.to.row - 1, col: a.to.col }
      if (!same(z.to, r.to) && !same(z.to, hit)) return null
      const took =
        r.captured === 'fu' && same(r.to, a.to) ? `${r.kifu}と歩を取ると` : `${r.kifu}と指されても`
      return `${label(above.type)}の頭に歩を打つ${a.kifu}が「叩きの歩」にゃ。${took}、${z.kifu}で${label(z.captured)}を取れるにゃ。歩1枚で、相手の駒の形をくずせるにゃ。`
    },
    tip: '叩きの歩は、取っても取らなくても相手が困る所に打つにゃ。',
  },
  tare: {
    instruction: '持ち駒の歩が、いい働きをするにゃ。次の手まで読んで、いちばんよい手を指すにゃ！',
    hint: '相手の陣地の一歩手前に歩を打つと、次に成ってと金を作れるにゃ。相手が止められるかを読むにゃ。',
    reason(_state, [a, r, z]) {
      if (!z.captured && !z.promote) return null
      const next = z.captured ? `で${label(z.captured)}を取れる` : 'と、と金ができる'
      return `${a.kifu}が「垂れ歩」にゃ。次に成ってと金を作るのがねらいにゃ。${r.kifu}と受けても、${z.kifu}${next}にゃ。`
    },
    tip: '垂れ歩は、相手の陣地の一歩手前に打って、と金をねらう手にゃ。',
  },
  tsukisute: {
    instruction: '大駒を働かせるチャンスにゃ。相手の応手まで読んで、いちばんよい手を指すにゃ！',
    hint: '歩をぶつけて取らせると、うしろの大駒の道が開くにゃ。取られたあと、どの駒で取り返せるかを見るにゃ。',
    reason(_state, [a, r, z]) {
      // 取り返すのは、うしろの大駒（指示文の「大駒を働かせる」と合わせる）
      if (!r.captured || !['hi', 'kaku', 'ryu', 'uma'].includes(z.piece)) return null
      return `${a.kifu}と歩をぶつけるのが正解にゃ（突き捨て）。${r.kifu}と取られても、${z.kifu}と${label(z.piece)}で取り返して、${label(z.piece)}が前に出て働くにゃ。`
    },
    tip: '歩を突き捨てて、大駒の道を開けるにゃ。',
  },
  nari: {
    instruction: '大駒を働かせるチャンスにゃ。相手の応手まで読んで、いちばんよい手を指すにゃ！',
    hint: '成れるマスがいくつかあるにゃ。成ったあと、相手の駒に取られないか、次に何をねらえるかを見るにゃ。',
    reason(_state, [a, r, z]) {
      if (!a.promote || !z.captured) return null
      const made = a.piece === 'hi' ? '龍' : '馬'
      const took = a.captured ? `${label(a.captured)}を取って` : ''
      return `${a.kifu}と${took}${made}を作るのが正解にゃ。${r.kifu}のあと、${z.kifu}で${label(z.captured)}を取れるにゃ。`
    },
    tip: '成る前に、そのマスが取られないかと、成ったあとのねらいを見るにゃ。',
  },
  mise: {
    instruction:
      '相手の駒が、自分の駒をねらっているにゃ。タダで取れそうな相手の駒もあるにゃ。どうするのがいちばんよいか、読んで指すにゃ！',
    hint: 'ねらわれた駒に守りがあるか、ねらっている駒の点数が高いかを見るにゃ。取られても取り返せるなら、相手は得をしないにゃ。',
    reason(state, [a, r, z]) {
      if (!a.captured || !z.captured) return null
      const threat = fakeThreat(state, parseUsiFrom(state, a))
      if (!threat) return null
      return `${squareName(threat.pos)}の${label(threat.mine)}をねらう${label(threat.by)}は、${label(threat.mine)}と同じか高い駒にゃ。守りがあるので、取られても取り返せば相手は得をしない（見せかけの狙い）にゃ。だから${a.kifu}と${label(a.captured)}を取るのが正解にゃ。${r.kifu}には${z.kifu}で${label(z.captured)}も取れるにゃ。`
    },
    tip: '見せかけの狙いなら、気にせず駒得するにゃ。',
  },
  ryoutori: {
    instruction: '相手の駒の並びをよく見て、いちばん得をする手を指すにゃ！',
    hint: '1つの駒で、相手の駒2つに同時に利くマスがないかをさがすにゃ。',
    reason(state, [a, _r, z], e) {
      const ts = forkTargets(state, e.line[0])
      if (ts.length < 2 || !z.captured || !ts.some((x) => same(x.pos, z.to)))
        return outeTori(state, e, z, '指す')
      return `${a.kifu}と動くと、${forkPair(ts, z.to)}の両方をねらえるにゃ（両取り）。${replyText(e, ts)}、${z.kifu}で${label(z.captured)}を取れるにゃ。`
    },
    tip: '両取りは、相手が1手で両方を守れない形にゃ。',
  },
}

function parseUsiFrom(state: BoardState, a: Played): Position | null {
  // a は playLine の結果なので、元の位置は持っていない。局面から、その駒がいた所をさがす（解説用）
  void state
  return (a as Played & { from?: Position }).from ?? null
}

/** 相手の owner の駒で、p に利いている駒の種類 */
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
  return out
}

/** 見せかけの狙い（自分の駒を、同じか高い相手の駒がねらうが、守りがある）。moved は正解で動かした駒の元の位置 */
function fakeThreat(
  state: BoardState,
  moved: Position | null,
): { pos: Position; mine: PieceType; by: PieceType } | null {
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++) {
      const x = state.board[r][c]
      const p = { row: r, col: c }
      if (x?.owner !== 'sente' || x.type === 'ou' || (moved && same(p, moved))) continue
      const att = attackersOf(state, p, 'gote')
      if (att.length === 0 || !att.every((t) => pts(t) >= pts(x.type))) continue
      // 守りがあるか（仮に相手の駒を置いて、自分の駒で取れるか）
      const b = state.board.map((row) => [...row])
      b[r][c] = { type: 'fu', owner: 'gote' }
      if (attackersOf({ ...state, board: b }, p, 'sente').length === 0) continue
      return { pos: p, mine: x.type, by: att.sort((a, b2) => pts(a) - pts(b2))[0] }
    }
  return null
}

// =============================================================================
// 型
// =============================================================================

/** 盤の上の駒の数（多いほど実戦に近い） */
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
function explain(e: BankEntry, t: Texts): string | null {
  const st = parseSfen(e.sfen)
  const line = playLine(st, e.line)
  if (!line) return null
  const first = parseUsi(e.line[0])
  const moves = line.moves.map((m, i) => (i === 0 ? { ...m, from: first.from } : m))
  // 3手の駒の損得が、解説の筋書き（得をする・損をしない）と合わない手順は使わない
  const gain = net(line.moves)
  const concept = e.concept
  if (concept === 'honmono' && same(line.moves[1].to, line.moves[0].to)) return null
  if (concept === 'honmono' || concept === 'tsukisute' || concept === 'tare' ? gain < 0 : gain <= 0)
    return null
  const reason = t.reason(st, moves, e)
  if (!reason) return null
  const decoy = decoyText(st, e)
  if (!decoy) return null
  return `${reason}${decoy}。${t.tip}`
}

/** 使える局面（文が書ける・駒1組を超えない） */
function usable(concept: Concept, level: Level): BankEntry[] {
  // 駒の少ない半分を応用、多い半分を実戦に近い問題にする（考え方ごとに、どちらの段にも局面があるように）
  const ok = bankEntries(concept)
    .filter((e) => !overSet(parseSfen(e.sfen)) && !!explain(e, TEXTS[concept]))
    .sort((a, b) => piecesOf(a) - piecesOf(b) || a.sfen.localeCompare(b.sfen))
  const half = Math.ceil(ok.length / 2)
  // やねうら王の点検で「要確認」になった局面（skip）は使わない。段の分け方は変えない（ほかの問題が変わらないように）
  return (level === 'applied' ? ok.slice(0, half) : ok.slice(half)).filter((e) => !e.skip)
}

/**
 * 第5章の応用・実戦の型。mixed なら指示文を「いちばんよい手」だけにする（練習・まとめテストで、考え方を言わない）
 */
export function bankPattern(concept: Concept, level: 'applied' | 'real', mixed = false): Pattern {
  const t = TEXTS[concept]
  const instruction = mixed
    ? '次の一手にゃ。相手の応手まで読んで、いちばん得をする手を指すにゃ！'
    : t.instruction
  let pool: BankEntry[] | null = null
  const entries = () => {
    pool ??= usable(concept, level)
    if (pool.length === 0) throw new Error(`chubanBank.json に ${concept}（${level}）の局面がない`)
    return pool
  }
  const entryOf = (sfen: string) => entries().find((e) => e.sfen === sfen) as BankEntry
  return {
    id: `chuban-${concept}-${level}${mixed ? '-mixed' : ''}`,
    description: `第5章の${level === 'real' ? '実戦に近い' : '応用'}問題（${concept}）。やねうら王で選んだ局面（chubanBank.json）`,
    level,
    difficulty: 3,
    maxAttempts: 400,
    sample(rng: Rng) {
      const e = rng.pick(entries())
      return { ...placementsOf(e.sfen), params: { sfen: e.sfen } }
    },
    reject: (ctx: PatternContext, params) =>
      ctx.sfen === params.sfen ? null : '局面が chubanBank.json と合わない',
    solve: (ctx) => {
      const e = entryOf(ctx.sfen)
      const reply = playLine(parseSfen(e.sfen), e.line)?.moves[1].kifu ?? ''
      // 3手目の前に、相手の応手を見せて続きをうながす（答えは言わない）
      const instruction = `相手は${reply}と指したにゃ。続けて、いちばんよい手を指すにゃ！`
      return [[e.line[0], e.line[1], { move: e.line[2], instruction }] as Step[]]
    },
    instruction: () => instruction,
    explanation: (ctx) => explain(entryOf(ctx.sfen), t) ?? '',
    hint: (): MoveHint => ({ text: t.hint }),
    // やねうら王で選んだ局面なので、自作の駒の損得の読みでは確かめない（やねうら王の点検は generator がいつも見る）
    soundness: ['mated'],
    signature: (ctx) => ctx.sfen,
  }
}

/** 使える局面の数（テスト・レポート用） */
export function bankCount(concept: Concept, level: 'applied' | 'real'): number {
  return usable(concept, level).length
}
