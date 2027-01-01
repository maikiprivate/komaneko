/**
 * 解説・指示文の文の点検（盤と合っているか）
 *
 *   pnpm --filter @komaneko/admin audit:text [--all]
 *
 * 駒塾の盤の問題の解説・指示文を、盤と照らして確かめる。決まり文句のまちがい（レビュー 2026-12-31 の「すぐ直す」）を
 * もう出さないための点検。第2章は別のブランチで直しているので、既定では数に入れずに表だけ出す（--all で数に入れる）。
 *
 *  1. 使わない決まり文句（盤によってはうそになる文）
 *  2. 「味方の◯をとびこえ」の◯が、盤の上の自分の駒にある
 *  3. 馬・龍を動かす問題の解説が、角・飛車の文になっていない
 *  4. 解説が「両取り」と言う問題は、1手目の駒が相手の駒2つに直接利いている
 *  5. 解説が「逃げ道がない」「逃げられない」と言う問題は、ねらわれた駒に安全な逃げ先がない（escapeText と同じ見方）
 *  6. 解説の「成らずのままだと、玉に届かなくて王手にもならない」は、成らない手が本当に王手でない
 *  7. 正解が2つ以上ある問題: どの正解も指示文に合い、解説が一部の正解だけを言わない。
 *     正解ごとの解説（最後の手段。docs/designs/lesson-per-answer-explanation.md）を書いた問題は、
 *     解説ごとに、その解説が出る手順だけに合っていればよい（ほかの正解の手を言うと指摘する）
 *
 * 指摘があれば終了コード 1。
 */
import { parseArgs } from 'node:util'
import { findPathExplanation } from '@komaneko/shared'
import { applyMove, getPossibleMoves } from '../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../src/lib/shogi/rules'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Position } from '../../src/lib/shogi/types'
import { legalMoves } from '../lesson-autogen/board'
import { type AuditItem, loadLessonItems, loadSkipItems, stepMove } from './sources'
import { kifuLine } from './yaneuraou/choice'

/** 使わない決まり文句と、その理由 */
export const BANNED: { re: RegExp; why: string }[] = [
  {
    re: /取り返される駒はやめ/,
    why: '取り返されても得なことがある。もらう駒と渡す駒を点数でくらべる',
  },
  { re: /1マス以上離して打てば取られない/, why: '離しても、ほかの駒に取られることがある' },
  {
    re: /逃げようとしても、?次に取れる/,
    why: '逃げ先があることが多い。逃げ先と取る駒を盤から言う',
  },
  {
    re: /逃げても、?こちらの駒を取りに来ても/,
    why: '動けない駒にも使っていた。動けない理由を盤から言う',
  },
  { re: /逃げても助からない/, why: '逃げて助かる駒にも使っていた' },
  { re: /まっすぐ前に出るだけでは、角の道/, why: '角は斜めに利く。まっすぐ前に出れば角の道は開く' },
  { re: /角がまっすぐ/, why: '角は斜めに利く駒' },
  { re: /飛車は歩のうしろなので、まだ利いていない/, why: '取り合えば、うしろの飛車も数に入る' },
]

const LABEL: Record<string, PieceType[]> = {
  歩: ['fu'],
  香: ['kyo'],
  桂: ['kei'],
  銀: ['gin'],
  金: ['kin'],
  角: ['kaku'],
  飛車: ['hi'],
  玉: ['ou'],
}

export interface TextFinding {
  rule: string
  text: string
}

const stateOf = (sfen: string): BoardState => parseSfen(sfen)

function firstMove(state: BoardState, usi: string) {
  return legalMoves(state, state.turn).find((m) => m.sfen === usi)
}

function piecesOf(
  state: BoardState,
  owner: 'sente' | 'gote',
): { pos: Position; type: PieceType }[] {
  const out: { pos: Position; type: PieceType }[] = []
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) {
      const p = state.board[row][col]
      if (p?.owner === owner) out.push({ pos: { row, col }, type: p.type })
    }
  return out
}

/** 相手（後手）の駒 at が、取られずに動けるマスがあるか（盤の上の手だけ。成りは区別しない） */
function hasSafeEscape(state: BoardState, at: Position): boolean {
  const piece = state.board[at.row][at.col]
  if (!piece) return false
  const gState: BoardState = { ...state, turn: 'gote' }
  const moves = legalMoves(gState, 'gote').filter(
    (m) => m.move.type === 'move' && m.move.from.row === at.row && m.move.from.col === at.col,
  )
  return moves.some((m) => {
    const next = applyMove(gState, m.move)
    const to = m.move.to
    return !piecesOf(next, 'sente').some(({ pos }) => {
      const p = next.board[pos.row][pos.col]
      return (
        p && getPossibleMoves(next.board, pos, p).some((q) => q.row === to.row && q.col === to.col)
      )
    })
  })
}

/** 盤の駒の名前（指示文・解説で使う名前）。成った駒は、元の駒の名前でも呼ぶ */
const BASE: Record<string, string> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛車',
  ou: '玉',
  to: '歩',
  narikyo: '香',
  narikei: '桂',
  narigin: '銀',
  uma: '角',
  ryu: '飛車',
}

/** 自分の手番ごとの「分かれ目」: 同じ手順のあとで、正解の自分の手が2通り以上あるところ */
export function choicePoints(
  moveTree: AuditItem['problem']['moveTree'],
): { ply: number; prefix: string[]; moves: string[] }[] {
  const out = new Map<string, { ply: number; prefix: string[]; moves: Set<string> }>()
  for (const seq of moveTree) {
    const ms = seq.map(stepMove)
    for (let ply = 0; ply < ms.length; ply += 2) {
      const prefix = ms.slice(0, ply)
      const k = `${ply}|${prefix.join(' ')}`
      const e = out.get(k) ?? { ply, prefix, moves: new Set<string>() }
      e.moves.add(ms[ply])
      out.set(k, e)
    }
  }
  return [...out.values()]
    .filter((e) => e.moves.size > 1)
    .map((e) => ({ ...e, moves: [...e.moves] }))
}

/** 手の「名前」: ▲７八玉 の「７八玉」、▲２三銀成 の「２三銀」。解説に出てくるかを見る形。
 *  棋譜が「▲同龍」のときも、マスは USI の行き先から決める */
function moveNames(label: string, usi: string): RegExp[] {
  const m = label.match(
    /^[▲△](?:同)?\s*(?:[１-９][一二三四五六七八九])?(成銀|成桂|成香|と|馬|龍|飛|角|金|銀|桂|香|歩|玉)/,
  )
  const to = usi.match(/([1-9])([a-i])\+?$/)
  if (!m || !to) return []
  const sq = `${'１２３４５６７８９'[Number(to[1]) - 1]}${'一二三四五六七八九'['abcdefghi'.indexOf(to[2])]}`
  const pc = m[1]
  const name = pc === '飛' ? '飛車?' : pc
  return [
    new RegExp(`${sq}${name}(?![一二三四五六七八九])`),
    new RegExp(`${name}(?:が|を|は|で)?${sq}(?:へ|に|まで)`),
    new RegExp(`${name}で${sq}の`),
  ]
}

/** 棋譜の「▲同龍」「▲３一飛成」を、マスつきの形（３一龍・３一飛成）にする。打は外す */
function kifuCore(label: string, usi: string): string {
  const m = label.match(
    /^[▲△](?:同)?\s*(?:[１-９][一二三四五六七八九])?(成銀|成桂|成香|と|馬|龍|飛|角|金|銀|桂|香|歩|玉)(不成|成)?/,
  )
  const to = usi.match(/([1-9])([a-i])\+?$/)
  if (!m || !to) return ''
  const sq = `${'１２３４５６７８９'[Number(to[1]) - 1]}${'一二三四五六七八九'['abcdefghi'.indexOf(to[2])]}`
  return `${sq}${m[1]}${m[2] ?? ''}`
}

/** 7. 正解が2つ以上ある問題の、指示文・解説の食い違い */
export function multiAnswerFindings(item: AuditItem): TextFinding[] {
  const p = item.problem
  if (item.kind !== 'board' || !p.sfen || p.moveTree.length < 2) return []
  const out: TextFinding[] = []
  const points = choicePoints(p.moveTree)
  if (points.length === 0) return out
  const state = stateOf(p.sfen)
  // a. 指示文（1手目の分かれ目だけ。2手目からの指示文はない）
  const first = points.find((c) => c.ply === 0)
  if (first) {
    // 相手の手を言う文（「相手は歩を打って守ったにゃ」）は見ない
    const ins = p.instruction
      .split(/(?<=[。！？])/)
      .filter((x) => !/^相手(?:は|が|も)/.test(x))
      .join('')
    const mv = first.moves.map((u) => ({ u, m: firstMove(state, u) }))
    const pieceName = (m: ReturnType<typeof firstMove>) =>
      !m
        ? ''
        : m.move.type === 'move'
          ? BASE[state.board[m.move.from.row][m.move.from.col]?.type ?? '']
          : BASE[m.move.piece]
    const bad = (why: string, xs: typeof mv) => {
      if (xs.length > 0)
        out.push({
          rule: '正解と指示',
          text: `${why}: ${xs.map((x) => kifuLine(p.sfen, [x.u])[0]).join('・')}`,
        })
    }
    if (/持ち駒の.{1,3}を、?打|を打って|に打つ|打ち込/.test(ins) && !/打たず|打てない所/.test(ins))
      bad(
        '指示は「打つ」なのに打たない正解',
        mv.filter((x) => x.m?.move.type !== 'drop'),
      )
    if (/「成らず」|成らずで|成らずに/.test(ins))
      bad(
        '指示は「成らず」なのに成る正解',
        mv.filter((x) => x.u.endsWith('+')),
      )
    else if (/成って|成りながら|成りこ|成るにゃ|「成り」/.test(ins))
      bad(
        '指示は「成る」なのに成らない正解',
        mv.filter((x) => !x.u.endsWith('+')),
      )
    // 「金と銀を動かして」のように駒を並べたときは、並べた駒のどれか
    const P = '(?:歩|香|桂|銀|金|角|飛車|玉)'
    const named =
      ins.match(
        new RegExp(
          `(?:持ち駒の)?(${P}(?:と${P})*)を、?(?:動か|逃が(?!すより)|打|進め|上が|寄|引|とば|前に|使)`,
        ),
      ) ?? ins.match(new RegExp(`(${P})で(?:その|相手の)?.{0,4}(?:を取|王手|詰ま)`))
    if (named) {
      const list = named[1].split('と')
      bad(
        `指示は「${named[1]}」なのに、ほかの駒の正解`,
        mv.filter((x) => !list.includes(pieceName(x.m))),
      )
    }
  }
  // b・b2 は、その解説が出る手順ごとに見る。正解ごとの解説（最後の手段）を書いた問題は、
  // 解説ごとに、その解説が出る手順だけに合っていればよい（書いていなければ、全部の手順と共通の解説）
  for (const g of explanationGroups(p)) {
    out.push(...explanationFindings(p.sfen, g.seqs, g.text, g.perAnswer, g.others))
  }
  return out
}

/** 解説（共通か、正解ごと）と、その解説が出る手順 */
interface ExplanationGroup {
  text: string
  seqs: string[][]
  /** 正解ごとの解説か */
  perAnswer: boolean
  /** ほかの解説が出る手順 */
  others: string[][]
}

/** 手順を、出る解説ごとに分ける（findPathExplanation と同じ決め方） */
export function explanationGroups(p: AuditItem['problem']): ExplanationGroup[] {
  const common = p.explanation ?? ''
  const groups = new Map<string, { perAnswer: boolean; seqs: string[][] }>()
  for (const seq of p.moveTree) {
    const text = findPathExplanation(
      seq.map((st) => ({ explanation: typeof st === 'string' ? undefined : st.explanation })),
      '',
    )
    const key = text ? `answer:${text}` : 'common'
    const g = groups.get(key) ?? { perAnswer: !!text, seqs: [] }
    g.seqs.push(seq.map(stepMove))
    groups.set(key, g)
  }
  const all = p.moveTree.map((s) => s.map(stepMove))
  return [...groups.entries()].map(([key, g]) => ({
    text: key === 'common' ? common : key.slice('answer:'.length),
    seqs: g.seqs,
    perAnswer: g.perAnswer,
    others: all.filter((ms) => !g.seqs.some((x) => x.join(' ') === ms.join(' '))),
  }))
}

/** b・b2（と、正解ごとの解説の b3）: 1つの解説と、それが出る手順 */
function explanationFindings(
  sfen: string,
  seqs: string[][],
  expl: string,
  perAnswer: boolean,
  others: string[][],
): TextFinding[] {
  const out: TextFinding[] = []
  const label = perAnswer ? '正解ごとの解説' : '正解と解説'
  // b. 解説が、一部の正解の手順にしかない手を名前で言う（囲いの「玉を７八に寄せて」のように、
  //    どの順で指しても最後に指す手は、全部の手順にあるので数えない）
  for (const c of choicePoints(seqs)) {
    const labels = c.moves.map((u) => kifuLine(sfen, [...c.prefix, u]).at(-1) ?? u)
    const said = labels.map((l, i) => moveNames(l, c.moves[i]).some((re) => re.test(expl)))
    // 全部の正解を書いていれば、よい
    if (said.every(Boolean)) continue
    const partial = c.moves.filter((u, i) => {
      if (!said[i]) return false
      // 成・成らずのちがいだけの手は、同じ手に数える（名前も「１一飛」で同じ）
      const base = u.replace(/\+$/, '')
      return seqs.some((ms) => !ms.some((x, j) => j % 2 === 0 && x.replace(/\+$/, '') === base))
    })
    if (partial.length > 0)
      out.push({
        rule: label,
        text: `正解は ${labels.join('・')} なのに、解説は ${partial.map((u) => labels[c.moves.indexOf(u)]).join('・')} だけを言う`,
      })
  }
  // b2. 解説が棋譜の形（▲３一飛成・３一龍）で言う手は、どの正解の手順にもある（1手目の成・不成で、あとの手の名前が
  //     変わる問題: ▲４一飛 → ▲３一飛成 と ▲４一飛成 → ▲３一龍）
  const cores = seqs.map((ms) => {
    const labels = kifuLine(sfen, ms)
    return new Set(
      ms.flatMap((u, j) => (j % 2 === 0 ? [kifuCore(labels[j] ?? '', u)] : [])).filter(Boolean),
    )
  })
  // 「１二飛」と成・不成を言わない名前は、▲１二飛成 にも合う
  const hasCore = (x: Set<string>, core: string) =>
    x.has(core) || x.has(`${core}成`) || x.has(`${core}不成`)
  // 一部の手順にしかない手のうち、解説が言う手。どの手順にも、そのどれかがあればよい（全部の正解を書いた解説）
  const said = [...new Set(cores.flatMap((x) => [...x]))].filter(
    (core) =>
      !cores.every((x) => hasCore(x, core)) &&
      new RegExp(`${core}(?![成一二三四五六七八九])`).test(expl),
  )
  const missing = cores.findIndex((x) => said.length > 0 && !said.some((core) => hasCore(x, core)))
  if (missing >= 0 && !out.some((f) => f.rule === label))
    out.push({
      rule: label,
      text: `解説の「${said.join('・')}」が、正解の手順「${kifuLine(sfen, seqs[missing]).join(' ')}」にない`,
    })
  // b3. 正解ごとの解説が、その解説の出ない手順にしかない手を棋譜の形で言う
  if (perAnswer && others.length > 0) {
    const otherCores = others.map((ms) => {
      const labels = kifuLine(sfen, ms)
      return ms
        .flatMap((u, j) => (j % 2 === 0 ? [kifuCore(labels[j] ?? '', u)] : []))
        .filter(Boolean)
    })
    const foreign = [...new Set(otherCores.flat())].filter(
      (core) =>
        !cores.some((x) => hasCore(x, core)) &&
        new RegExp(`${core}(?![成一二三四五六七八九])`).test(expl),
    )
    if (foreign.length > 0 && !out.some((f) => f.rule === label))
      out.push({
        rule: label,
        text: `正解ごとの解説が、ほかの正解の手「${foreign.join('・')}」を言う（出るのは「${kifuLine(sfen, seqs[0]).join(' ')}」の手順）`,
      })
  }
  return out
}

/** 1問の文の点検 */
export function textFindings(item: AuditItem): TextFinding[] {
  const p = item.problem
  const out: TextFinding[] = []
  // クイズ・スライドの文は content の中にある
  const text = `${p.instruction}\n${p.explanation ?? ''}\n${JSON.stringify(p.content ?? {})}`
  for (const b of BANNED) {
    if (b.re.test(text)) out.push({ rule: '決まり文句', text: `「${b.re.source}」: ${b.why}` })
  }
  // 同じマスを2回続けて書いている（成る・成らないの2通りを別々に数えた）
  const dup = text.match(/([１-９][一二三四五六七八九])・\1(?![一二三四五六七八九])/)
  if (dup) out.push({ rule: '同じマス', text: `「${dup[0]}」と同じマスを2回書いている` })
  if (item.kind !== 'board' || !p.sfen || p.moveTree.length === 0) return out
  out.push(...multiAnswerFindings(item))
  const state = stateOf(p.sfen)
  const own = piecesOf(state, state.turn)
  // 2. 味方の◯をとびこえ
  for (const m of (p.explanation ?? '').matchAll(/味方の(飛車|角|金|銀|桂|香|歩)をとびこえ/g)) {
    const types = LABEL[m[1]] ?? []
    if (!own.some((x) => types.includes(x.type)))
      out.push({ rule: '駒の名前', text: `「味方の${m[1]}」が盤にない` })
  }
  const usi = stepMove(p.moveTree[0][0])
  const first = firstMove(state, usi)
  if (!first) return out
  const mover =
    first.move.type === 'move'
      ? state.board[first.move.from.row][first.move.from.col]?.type
      : first.move.piece
  // 3. 馬・龍の問題に角・飛車の文
  const expl = p.explanation ?? ''
  if (mover === 'uma' && /角は斜めに利く駒にゃ|角が取られないか/.test(expl))
    out.push({ rule: '駒の名前', text: '馬を動かす問題に、角の文' })
  if (mover === 'ryu' && /飛車はたてと横に|飛車が取られないか/.test(expl))
    out.push({ rule: '駒の名前', text: '龍を動かす問題に、飛車の文' })
  const next = applyMove(state, first.move)
  const to = first.move.to
  const moved = next.board[to.row][to.col]
  // 4. 両取り
  if (
    moved &&
    /「両取り」|同時にねらって|一度にねらって/.test(`${p.instruction}${expl}`) &&
    !/串刺し/.test(expl)
  ) {
    const aims = getPossibleMoves(next.board, to, moved).filter((q) => {
      const x = next.board[q.row][q.col]
      return x && x.owner !== moved.owner
    })
    if (aims.length < 2)
      out.push({ rule: '両取り', text: '1手目の駒が相手の駒2つに直接利いていない' })
  }
  // 5. 逃げ道がない
  if (
    moved &&
    // 両取りの「どちらか1つしか逃げられない」は数えない
    /逃げ道がないにゃ|(?<!1つしか)逃げられないにゃ|1マスも動けない/.test(expl) &&
    !/両取り|同時にねらって|一度にねらって/.test(expl) &&
    !/玉/.test(expl.split(/逃げ道がない|逃げられない/)[0].slice(-12))
  ) {
    const targets = getPossibleMoves(next.board, to, moved)
      .map((q) => ({ q, x: next.board[q.row][q.col] }))
      .filter(({ x }) => x && x.owner !== moved.owner && x.type !== 'ou')
    if (targets.length > 0 && targets.every(({ q }) => hasSafeEscape(next, q)))
      out.push({
        rule: '逃げ道',
        text: '「逃げ道がない」と言うが、ねらった駒に取られない逃げ先がある',
      })
  }
  // 6. 成らずは王手にならない
  if (/成らずのままだと、玉に届かなくて王手にもならない/.test(expl) && first.move.type === 'move') {
    const plain = legalMoves(state, state.turn).find(
      (m) =>
        m.move.type === 'move' && first.move.type === 'move' && m.sfen === usi.replace(/\+$/, ''),
    )
    if (plain && isCheck(applyMove(state, plain.move).board, 'gote'))
      out.push({ rule: '成らず', text: '成らない手も王手になる' })
  }
  return out
}

function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((a) => a !== '--'),
    options: { all: { type: 'boolean', default: false } },
  })
  const items = [...loadLessonItems(), ...loadSkipItems()]
  const rows = new Map<string, { seen: number; hit: number }>()
  let hits = 0
  for (const item of items) {
    const f = textFindings(item)
    const r = rows.get(item.chapter) ?? { seen: 0, hit: 0 }
    r.seen++
    if (f.length > 0) {
      r.hit++
      const counted = values.all || !item.chapter.startsWith('第2章')
      if (counted) hits++
      console.log(
        `${counted ? '' : '（数えない）'}${item.chapter} ${item.unit} ${item.lesson} [${item.step}]: ${f.map((x) => `${x.rule}: ${x.text}`).join(' / ')}`,
      )
    }
    rows.set(item.chapter, r)
  }
  console.log('\n| 章 | 点検した | 指摘 |\n|---|---|---|')
  for (const [c, r] of rows) console.log(`| ${c} | ${r.seen} | ${r.hit} |`)
  console.log(`\n指摘 ${hits} 問${values.all ? '' : '（第2章を除く）'}`)
  if (hits > 0) process.exitCode = 1
}

if (process.argv[1]?.endsWith('textCheck.ts')) main()
