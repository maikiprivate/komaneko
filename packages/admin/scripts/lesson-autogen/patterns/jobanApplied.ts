/**
 * 第4章「序盤と作戦」の応用・実戦の型（docs/plans/lesson-volume-up.md の4。オーナーの5つの決まり）
 *
 * 局面は jobanBank.json（jobanMine.ts がやねうら王で選んだもの）から取る。どの局面も:
 * - 両方の玉がある（駒を置いた局面では、相手の玉は遠くの隅に金・銀・歩で守ってある。序盤の局面は初形から指した形）
 * - 手順は ▲正解 △相手の最善（やねうら王の1番手） ▲次の正解 の3手
 * - 正解（1手目・3手目とも）は、ほかのどの手より200点以上よく、正解で負けにならない。成・不成の別解もない
 * - まぎれの手（考え方に合う見た目のよい手か、正解でない取る手・王手）が、相手の最善の応手で悪くなる
 * 指示文は答え（駒・向き・マス）を言わない。解説は、正解の手順を棋譜（▲○○ △○○ ▲○○）で書き、なぜよいか
 * （相手のねらい・両取り・数の攻め）と、まぎれの手は相手に何をされるか（△○○ と何を取られるか）を書く。
 * 解説が書けない局面は使わない。ヒントは考え方だけ（盤は光らせない）。
 * 正解は1つだけ（成・不成の別解もない）なので、解説はその1つの正解に合わせて書く。
 *
 * 駒を置いた局面の考え方は、盤の駒の少ない半分を「応用」（applied）、多い半分を「実戦に近い」（real）にする。
 * 初形から指した序盤の局面は、どれも「実戦に近い」にする。
 * （第5章の chubanApplied.ts と同じ作り。ほかの章の作業とぶつからないように、第4章のファイルとして別に置く）
 */

import type { MoveHint } from '@komaneko/shared'
import { isCheck } from '../../../src/lib/shogi/rules'
import { parseSfen } from '../../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Player, Position } from '../../../src/lib/shogi/types'
import { type Placement, squareName } from '../board'
import type { Level, Pattern, PatternContext, Sampled, Step } from '../generator'
import type { Rng } from '../rng'
import {
  type BankEntry,
  type Concept,
  VALUE,
  applyUsi,
  bankEntries,
  parseUsi,
  squareCode,
} from './jobanBank'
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
  piece: PieceType
  captured: PieceType | null
  from?: Position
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
      ...(m.from && { from: m.from }),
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
const same = (a: Position, b: Position) => a.row === b.row && a.col === b.col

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
  const end = (n: number) => (n < 0 ? '損をするにゃ' : '正解ほど得をしないにゃ')
  if (r1?.captured)
    return `${d.kifu}${d.captured ? 'で' : 'と'}${took}${r1.kifu}と${label(r1.captured)}を取られて、${end(v(d) - v(r1))}`
  if (r1 && r2?.captured && s2)
    return `${d.kifu}${d.captured ? 'で' : 'と'}${took}${r1.kifu}と指されて、${s2.kifu}のあと${r2.kifu}と${label(r2.captured)}を取られて、${end(v(d) + v(s2) - v(r2))}`
  if (r1 && /成$/.test(r1.kifu))
    return `${d.kifu}${d.captured ? 'で' : 'と'}${took}${r1.kifu}と相手の駒に成りこまれて、正解ほどよくならないにゃ`
  // 駒の取り合いにならないときは、読み筋を書く（形勢は、やねうら王で正解より悪いと確かめてある）
  if (r1 && s2 && r2)
    return `${d.kifu}${d.captured ? 'で' : 'と'}${took}${r1.kifu}、${s2.kifu}、${r2.kifu}と進んで、正解ほどよくならないにゃ`
  return null
}

/** 指した駒 (usi) が、手のあとで新しくねらう相手の駒（玉と歩を除く） */
function forkTargets(state: BoardState, usi: string): { type: PieceType; pos: Position }[] {
  const after = applyUsi(state, usi, 'sente')
  if (!after) return []
  const m = parseUsi(usi)
  const me = after.board[m.to.row][m.to.col]
  if (!me) return []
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

/** owner の駒で、p に利いている駒の数（p に仮に相手の歩を置いて数える） */
function countOn(state: BoardState, p: Position, owner: Player): number {
  const b = state.board.map((row) => [...row])
  b[p.row][p.col] = { type: 'fu', owner: owner === 'sente' ? 'gote' : 'sente' }
  const st = { ...state, board: b, turn: owner }
  let n = 0
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++) {
      const x = b[r][c]
      if (x?.owner !== owner) continue
      const mv = `${squareCode({ row: r, col: c })}${squareCode(p)}`
      if (applyUsi(st, mv, owner) || applyUsi(st, `${mv}+`, owner)) n++
    }
  return n
}

/** 相手のねらい（先手がパスしたときの相手の手）の文。「△２八角成と飛車を取る」など。書けなければ null */
function threatText(
  state: BoardState,
  threat: BankEntry['threat'],
  prefix: string[] = [],
  noPawn = false,
): string | null {
  if (!threat) return null
  let st = state
  for (const [i, u] of prefix.entries()) {
    const n = applyUsi(st, u, i % 2 === 0 ? 'sente' : 'gote')
    if (!n) return null
    st = n
  }
  const line = playLine({ ...st, turn: 'gote' }, [threat.move], 'gote')
  if (!line) return null
  const [t] = line.moves
  if (t.captured === 'fu' && noPawn && !t.promote) return null
  if (t.captured === 'fu' && t.promote) return `${t.kifu}と歩を取って成りこむ`
  if (t.captured) return `${t.kifu}と${label(t.captured)}を取る`
  if (t.promote) return `${t.kifu}と成りこむ`
  return null
}

// =============================================================================
// 解説の部品
// =============================================================================

/** 3手目の文（「▲同銀で金を取れるにゃ」「▲２七銀と、また受けるにゃ」）。書けなければ null */
function thirdText(state: BoardState, e: BankEntry, z: Played): string | null {
  if (z.captured) return `${z.kifu}で${label(z.captured)}を取れるにゃ。`
  if (z.promote) return `${z.kifu}と成りこめるにゃ。`
  // 3手目が、相手の次のねらいを本当に止める手のときだけ「受ける」と書く
  const before3 = playLine(state, e.line.slice(0, 2))?.state
  if (!e.threat2 || !before3 || !stops(before3, e.line[2], e.threat2.move)) return null
  const t2 = threatText(state, e.threat2, e.line.slice(0, 2))
  if (t2 && e.threat2.gain >= 250) return `また${t2}ねらいがあるので、${z.kifu}と受けるにゃ。`
  // 受けの考え方で、3手目が静かな受けの手（やねうら王で、ほかのどの手より170点以上よいと確かめてある）
  if (['uke', 'hachi', 'kakoi', 'bogin'].includes(e.concept) && e.threat2.gain >= 250)
    return `${z.kifu}と受けておけば、相手の攻めは続かないにゃ。`
  return null
}

/** 1手目が両取り・王手○取りなら、その文 */
function forkText(state: BoardState, e: BankEntry, line: Played[]): string | null {
  const [a, r, z] = line
  if (!z.captured) return null
  const ts = forkTargets(state, e.line[0])
  const verb = a.drop ? '打つ' : '指す'
  const after = applyUsi(state, e.line[0], 'sente')
  const check = !!after && isCheck(after.board, 'gote')
  const got = ts.find((x) => same(x.pos, z.to))
  if (check && got)
    return `${a.kifu}と${verb}と、王手をしながら${squareName(got.pos)}の${label(got.type)}もねらえるにゃ（王手${label(got.type)}取り）。${r.kifu}と王手をよけると、${z.kifu}で${label(z.captured)}を取れるにゃ。`
  if (ts.length >= 2 && got) {
    const other = ts.find((x) => !same(x.pos, z.to)) as { type: PieceType; pos: Position }
    const rm = parseUsi(e.line[1])
    const fled = rm.from && ts.some((x) => same(x.pos, rm.from as Position))
    return `${a.kifu}と${verb}と、${squareName(other.pos)}の${label(other.type)}と${squareName(got.pos)}の${label(got.type)}の両方をねらえるにゃ（両取り）。${r.kifu}と${fled ? '1つを逃げても' : '指されても'}、${z.kifu}で${label(z.captured)}を取れるにゃ。`
  }
  return null
}

/** 手 usi を指すと、相手のねらい threat（取る手・成る手）ができなくなるか、取っても同じ駒を取れなくなる */
function stops(state: BoardState, usi: string, threat: string): boolean {
  const after = applyUsi(state, usi, 'sente')
  if (!after) return false
  const t = parseUsi(threat)
  const before = state.board[t.to.row][t.to.col]
  const still = applyUsi({ ...after, turn: 'gote' }, threat, 'gote')
  if (!still) return true
  const now = after.board[t.to.row][t.to.col]
  if (!now || now.owner !== 'sente') return true
  // 同じ駒がまだ取られるなら、取り返せる（守りが足された）ときだけ受けたことにする
  if (
    before &&
    now.type === before.type &&
    countOn(after, t.to, 'sente') <= countOn(state, t.to, 'sente')
  )
    return false
  return true
}

/** 相手のねらいを受ける手の文 */
function ukeText(state: BoardState, e: BankEntry, line: Played[]): string | null {
  const [a, r, z] = line
  // 歩を取られるだけのねらいは「受け」とは言わない（駒得の文にする）
  const t = threatText(state, e.threat ?? null, [], true)
  if (!t || !e.threat || e.threat.gain < 250) return null
  if (!stops(state, e.line[0], e.threat.move)) return null
  const how = a.captured
    ? `${a.kifu}で${label(a.captured)}を取って受けるのが正解にゃ。`
    : a.drop
      ? `${a.kifu}と${label(a.piece)}を打って受けるのが正解にゃ。`
      : `${a.kifu}と受けるのが正解にゃ。`
  const third = thirdText(state, e, z)
  if (!third) return null
  return `相手は次に${t}ねらいにゃ。${how}${r.kifu}には、${third}`
}

/** 攻めの手が駒得になるなら駒得の文、そうでなければ受けの文、歩をぶつける手なら突破口の文 */
function attackOrUke(state: BoardState, e: BankEntry, line: Played[]): string | null {
  const [a] = line
  const attack = (a.captured || a.promote) && net(line) > 0
  return (
    ukeText(state, e, line) ??
    (attack ? gainText(state, e, line) : null) ??
    gainText(state, e, line) ??
    TEXTS.tsuki.reason(state, line, e)
  )
}

/** 駒を取る・成る手の文（とがめる） */
function gainText(state: BoardState, e: BankEntry, line: Played[]): string | null {
  const [a, r, z] = line
  const fork = forkText(state, e, line)
  if (fork) return fork
  const third = thirdText(state, e, z)
  if (!third) return null
  if (a.captured) {
    const back =
      r.captured && same(r.to, a.to) ? `${r.kifu}と取り返されても、` : `${r.kifu}のあと、`
    return `${a.kifu}で${label(a.captured)}を取れるにゃ。${back}${third}`
  }
  if (a.promote) return `${a.kifu}と成りこむのが正解にゃ。${r.kifu}のあと、${third}`
  // 駒を取らない手で、次に駒を取るねらいを作る（相手はその応手でも防げない）
  if (z.captured) {
    // 相手の応手でその駒が動いてきた（取り返しに来た）ときは、その流れを書く
    if (same(r.to, z.to))
      return `${a.kifu}と${a.drop ? '打つ' : '指す'}のが正解にゃ。${r.kifu}と${r.captured ? '取ってきたら' : '指してきたら'}、${third}`
    const verb = a.drop ? '打って' : '指して'
    return `${a.kifu}と${verb}、次に${squareName(z.to)}の${label(z.captured)}を取るねらいを作るのが正解にゃ。${r.kifu}と指されても、${third}`
  }
  return null
}

// =============================================================================
// 考え方ごとの文
// =============================================================================

interface Texts {
  instruction: string
  hint: string
  reason(state: BoardState, line: Played[], e: BankEntry): string | null
  tip: string
}

const GENERIC = '次の一手にゃ。相手の応手まで読んで、いちばんよい手を指すにゃ！'

const TEXTS: Record<Concept, Texts> = {
  kazu: {
    instruction:
      '相手の駒が取れそうにゃ。でも取り合いになるにゃ。利いている駒の数と、どの駒から取るかを読んで、いちばん得をする手を指すにゃ！',
    hint: '取るマスに利いている自分の駒と相手の駒を数えるにゃ。数で勝っていたら、安い駒から取るにゃ。',
    reason(state, [a, r, z]) {
      if (!a.captured || !r.captured || !same(r.to, a.to)) return null
      const mine = countOn(state, a.to, 'sente')
      const theirs = countOn(state, a.to, 'gote')
      if (mine <= theirs) return null
      const n = pts(a.captured) - pts(r.captured) + (z.captured ? pts(z.captured) : 0)
      if (n <= 0 || !z.captured) return null
      const zt = same(z.to, a.to)
        ? `${z.kifu}と取り返して`
        : `${z.kifu}で${label(z.captured)}を取って`
      return `${squareName(a.to)}には、自分の駒が${mine}枚、相手の駒が${theirs}枚利いているにゃ（数の攻め）。安い${label(a.piece)}から先に取る${a.kifu}が正解にゃ。${r.kifu}と取り返されても、${zt}、${n}点の得にゃ。`
    },
    tip: '数で勝つ所は、安い駒から取るにゃ。',
  },
  tasu: {
    instruction:
      'ねらいたい相手の駒があるにゃ。でも、いま取ると損かもしれないにゃ。数で勝つ形を読んで、いちばんよい手を指すにゃ！',
    hint: 'ねらう駒に利いている自分の駒と相手の駒を数えるにゃ。同じ数なら、先に攻めの駒を足すにゃ。',
    reason(state, [a, r, z]) {
      if (!z.captured || a.captured) return null
      const t = z.to
      const before = countOn(state, t, 'sente')
      const theirs = countOn(state, t, 'gote')
      if (before > theirs) return null
      const target = `${squareName(t)}の${label(z.captured)}`
      if (before === 0)
        return `${target}には、まだ自分の駒が利いていないにゃ。${a.kifu}と攻めの駒を近づけて、${target}をねらうのが正解にゃ。${r.kifu}のあと、${z.kifu}で${label(z.captured)}を取れるにゃ。`
      return `${target}には、いま自分の駒が${before}枚、相手の駒が${theirs}枚利いていて、いま取ると取り返されて損にゃ。${a.kifu}で攻めの駒を足すと、数で勝てるにゃ。${r.kifu}のあと、${z.kifu}で${label(z.captured)}を取れるにゃ。`
    },
    tip: '取る前に、攻めの駒を足して、数で勝つ形を作るにゃ。',
  },
  tsuki: {
    instruction:
      '相手の陣地を破る突破口を作りたいにゃ。どこで戦いを起こすと数で負けないかを読んで、いちばんよい手を指すにゃ！',
    hint: '相手の駒とぶつかるマスで、利いている自分の駒と相手の駒を数えるにゃ。歩どうしの交換なら、同じ数でも損をしないにゃ。',
    reason(_state, [a, r, z]) {
      if (a.piece !== 'fu' || !r.captured || !same(r.to, a.to) || !same(z.to, a.to)) return null
      if (!z.captured) return null
      const n = pts(z.captured) - pts('fu')
      const gain = n > 0 ? `${n}点の得にゃ` : '歩どうしの交換で、損はしないにゃ'
      return `${a.kifu}と歩をぶつけるのが正解にゃ（突破口）。${r.kifu}と取られても、${z.kifu}と取り返せて、${gain}。攻めの駒が前に出られるにゃ。`
    },
    tip: '歩をぶつける前に、そのマスの攻めと守りを数えるにゃ。',
  },
  mamoru: {
    instruction:
      '自分の駒がねらわれているにゃ。逃げるか、守りを足すか、いちばんよい手を読んで指すにゃ！',
    hint: 'ねらわれた駒の逃げ道と、守りを足せる駒を見るにゃ。取られても取り返せれば、相手は取りにくいにゃ。',
    reason(state, line, e) {
      const [a, r, z] = line
      const t = threatText(state, e.threat ?? null)
      if (!t || a.captured) return null
      const third = thirdText(state, e, z)
      if (!third) return null
      return `相手は次に${t}ねらいにゃ。${a.kifu}と守りの駒を足すのが正解にゃ。取られても取り返せるので、相手は得をできないにゃ。${r.kifu}には、${third}`
    },
    tip: '逃げ道がせまいときは、守りの駒を足すにゃ。',
  },
  nari: {
    instruction: '大駒を働かせるチャンスにゃ。相手の応手まで読んで、いちばんよい手を指すにゃ！',
    hint: '成れるマスがいくつかあるにゃ。成ったあと、相手の駒に取られないか、次に何をねらえるかを見るにゃ。',
    reason(_state, [a, r, z]) {
      if (!a.promote || !z.captured) return null
      const made = a.piece === 'hi' ? '龍' : '馬'
      const took = a.captured ? `${label(a.captured)}を取って` : ''
      return `${a.kifu}と${took}${made}を作るのが正解にゃ（攻めのゴール）。${r.kifu}のあと、${z.kifu}で${label(z.captured)}を取れるにゃ。`
    },
    tip: '成る前に、そのマスが取られないかと、成ったあとのねらいを見るにゃ。',
  },
  uchikomi: {
    instruction: '相手の陣形に、すきがあるにゃ。相手の応手まで読んで、いちばんよい手を指すにゃ！',
    hint: '持ち駒は、盤のどこにでも打てるにゃ。相手の駒2つに同時に利くマスや、王手をしながら駒をねらえるマスがないかを見るにゃ。',
    reason: (state, line, e) => forkText(state, e, line),
    tip: '持ち駒の角は、2つの駒に同時に利くマスに打つと強いにゃ。打ちこまれるすきがないか、おたがいに気をつけるにゃ。',
  },
  outehisha: {
    instruction: '相手の玉と飛車の並びをよく見て、いちばんよい手を指すにゃ！',
    hint: '相手の玉と飛車が、1つの駒で同時にねらえる線の上にないかを見るにゃ。',
    reason: (state, line, e) => forkText(state, e, line),
    tip: '玉と飛車が近いと、王手飛車取りをかけられやすいにゃ。玉は飛車から離して囲うにゃ。',
  },
  togame: {
    instruction: '相手の指した手に、すきがあるにゃ。とがめる手を読んで、いちばんよい手を指すにゃ！',
    hint: 'ただで取れる駒や、相手の駒2つを同時にねらえる手がないかを見るにゃ。取ったあと、取り返されないかも読むにゃ。',
    reason: (state, line, e) => gainText(state, e, line),
    tip: '相手の手のすきは、見のがさずにとがめるにゃ。',
  },
  uke: {
    instruction: '相手の次のねらいを読んで、いちばんよい手を指すにゃ！',
    hint: 'もし自分が1手パスしたら、相手はどの駒を取りにくるかを考えるにゃ。',
    reason: (state, line, e) => ukeText(state, e, line),
    tip: '攻める前に、相手のねらいを先に見るにゃ。',
  },
  hachi: {
    instruction: '相手は８筋から攻めてきたにゃ。相手のねらいを読んで、いちばんよい手を指すにゃ！',
    hint: '相手の飛車が８筋に出てきたら、どの駒をねらっているかを見るにゃ。歩を打って飛車の前をふさぐ手もあるにゃ。',
    reason: (state, line, e) => attackOrUke(state, e, line),
    tip: '８筋の歩を交換されたら、飛車の利きをふさいで受けるにゃ。',
  },
  bogin: {
    instruction:
      '棒銀の途中で、相手がちがう手を指してきたにゃ。相手の手をよく見て、いちばんよい手を指すにゃ！',
    hint: '相手の手で、どこの守りが増えたか、どの駒がねらわれたかを見るにゃ。棒銀の手順どおりがいつも正しいとはかぎらないにゃ。',
    reason: (state, line, e) => attackOrUke(state, e, line),
    tip: '相手の手に合わせて、手順を変えるのが大事にゃ。',
  },
  kakoi: {
    instruction:
      '玉を囲っている途中にゃ。このまま囲いを続けてよいか、相手の手をよく見て、いちばんよい手を指すにゃ！',
    hint: '囲いを続ける前に、相手の次のねらい（どの駒を取りにくるか）と、相手の陣形のすきを見るにゃ。',
    reason: (state, line, e) => attackOrUke(state, e, line),
    tip: '囲いを組む途中でも、相手のねらいには先に手を打つにゃ。',
  },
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

/**
 * 解説の最後のひとこと。序盤の局面の考え方（受け・攻め・突破口のどれにもなる）は、解説の理由に合わせる
 * （受けの手の解説に「すきを見のがさない」と書かない）
 */
function tipFor(concept: Concept, reason: string): string {
  if (!['bogin', 'kakoi', 'hachi'].includes(concept)) return TEXTS[concept].tip
  if (reason.startsWith('相手は次に')) return TEXTS[concept].tip
  if (reason.includes('（突破口）')) return TEXTS.tsuki.tip
  return '相手の手のすきは、見のがさずにとがめるにゃ。'
}

/** 局面と手順から、解説の文（書けなければ null） */
export function explainEntry(e: BankEntry): string | null {
  const t = TEXTS[e.concept]
  const st = parseSfen(e.sfen)
  const line = playLine(st, e.line)
  if (!line) return null
  const gain = net(line.moves)
  const defensive = ['uke', 'hachi', 'kakoi', 'mamoru', 'bogin', 'tsuki'].includes(e.concept)
  if (defensive ? gain < 0 : gain <= 0) return null
  const reason = t.reason(st, line.moves, e)
  if (!reason) return null
  const decoy = decoyText(st, e)
  if (!decoy) return null
  return `${reason}${decoy}。${tipFor(e.concept, reason)}`
}

/** 序盤の局面を、あまり悪くない（正解でも負けに近くない）ものにしぼる */
const promoted = (e: BankEntry) => (e.sfen.split(' ')[0].match(/\+/g) ?? []).length
const reasonable = (e: BankEntry) =>
  e.answer >= -400 &&
  e.answer2 >= -400 &&
  // 序盤の局面は、成駒が1つまでで、まだ勝ちが決まりきっていない（実戦に近い）ものにしぼる
  (!e.moves || (promoted(e) <= 1 && e.answer <= 2200))

/** 正解と、正解でないいちばんよい手の差（大きいほど、正解がはっきりしていてやさしい） */
const marginOf = (e: BankEntry) => e.answer - (e.other?.score ?? e.answer - 3000)

/**
 * 応用と実戦の分け方（考え方ごとに、半分ずつ）:
 *   - 駒を置いた局面: 駒の少ないほうが応用
 *   - 初形から指した序盤の局面（moves がある）: 正解とほかの手の差が大きい（正解がはっきりしている）ほうが応用
 */
function usable(concept: Concept, level: Level): BankEntry[] {
  const ok = bankEntries(concept).filter(
    (e) => !overSet(parseSfen(e.sfen)) && reasonable(e) && !!explainEntry(e) && !e.skip,
  )
  const split = (list: BankEntry[]) => {
    const half = Math.ceil(list.length / 2)
    return level === 'applied' ? list.slice(0, half) : list.slice(half)
  }
  const placed = ok
    .filter((e) => !e.moves)
    .sort((a, b) => piecesOf(a) - piecesOf(b) || a.sfen.localeCompare(b.sfen))
  const opening = ok
    .filter((e) => !!e.moves)
    .sort((a, b) => marginOf(b) - marginOf(a) || a.sfen.localeCompare(b.sfen))
  return [...split(placed), ...split(opening)]
}

/**
 * 第4章の応用・実戦の型。mixed なら指示文を「次の一手」だけにする（練習・まとめテストで、考え方を言わない）
 */
export function bankPattern(concept: Concept, level: 'applied' | 'real', mixed = false): Pattern {
  const t = TEXTS[concept]
  const instruction = mixed ? GENERIC : t.instruction
  let pool: BankEntry[] | null = null
  const entries = () => {
    pool ??= usable(concept, level)
    if (pool.length === 0) throw new Error(`jobanBank.json に ${concept}（${level}）の局面がない`)
    return pool
  }
  const entryOf = (sfen: string) => entries().find((e) => e.sfen === sfen) as BankEntry
  return {
    id: `joban4-bank-${concept}-${level}${mixed ? '-mixed' : ''}`,
    description: `第4章の${level === 'real' ? '実戦に近い' : '応用'}問題（${concept}）。やねうら王で選んだ局面（jobanBank.json）`,
    level,
    difficulty: 3,
    maxAttempts: 400,
    sample(rng: Rng) {
      const e = rng.pick(entries())
      return { ...placementsOf(e.sfen), params: { sfen: e.sfen } }
    },
    reject: (ctx: PatternContext, params) =>
      ctx.sfen === params.sfen ? null : '局面が jobanBank.json と合わない',
    solve: (ctx) => {
      const e = entryOf(ctx.sfen)
      const reply = playLine(parseSfen(e.sfen), e.line)?.moves[1].kifu ?? ''
      const instruction = `相手は${reply}と指したにゃ。続けて、いちばんよい手を指すにゃ！`
      return [[e.line[0], e.line[1], { move: e.line[2], instruction }] as Step[]]
    },
    instruction: () => instruction,
    explanation: (ctx) => explainEntry(entryOf(ctx.sfen)) ?? '',
    hint: (): MoveHint => ({ text: t.hint }),
    // やねうら王で選んだ局面なので、自作の駒の損得の読みでは確かめない（やねうら王の点検は別に回す）
    soundness: ['mated'],
    signature: (ctx) => ctx.sfen,
  }
}

/** 使える局面の数（テスト・レポート用） */
export function bankCount(concept: Concept, level: 'applied' | 'real'): number {
  return usable(concept, level).length
}
