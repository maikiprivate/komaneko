/**
 * 第7章「戦法」の手順と座学の「事実」を、アプリ側のルール（app/lib/shogi）で確かめる部品（テスト用）
 *
 * 生成（patterns/senpoPatterns.ts の手順）とは別に、戦法の手順を棋譜の形で書いた SENPO_KIFU とくらべる
 * （棒銀の BOGIN_KIFU・boginErrors と同じやり方）。第7章で足した事実（senpo-choice・rook-file・castle-shape）を扱い、
 * ほかは lectureFactCheck.ts の checkFact に任せる。アプリのコードを読むので Vitest からだけ使う。
 */

import type { BoardState, PieceType, Player } from '../../src/lib/shogi/types'
import { appParseSfen } from './appLogic'
import { ZEN, checkFact, isLegalFor, kifuLabel, parseMove, replayApp } from './lectureFactCheck'
import type { FactStep, LectureFact } from './patterns/komaRulesDiagram'

export type SenpoKey = 'shiken' | 'naka' | 'kyusen'

/**
 * 戦法の手順（先手の手と、決まった相手の応手）。▲は先手、△は後手。
 * ▲の手の間に、相手はふつうの手（SENPO_GOTE）を指してよい。△の手は、その前の▲の手のすぐあとに指す
 */
export const SENPO_KIFU: Record<SenpoKey, string[]> = {
  // 四間飛車: 角道を止めて、飛車を６筋へ。△８五歩には ▲７七角。玉は右へ（片美濃 → 本美濃 → 高美濃）
  shiken: [
    '▲７六歩',
    '▲６六歩',
    '▲６八飛',
    '△８五歩',
    '▲７七角',
    '▲４八玉',
    '▲３八玉',
    '▲２八玉',
    '▲３八銀',
    '▲５八金',
    '▲４六歩',
    '▲４七金',
  ],
  // 先手中飛車: ５筋の歩を伸ばし、飛車を５筋へ、５五歩で位を取る。玉は右へ（片美濃）、左の銀は５七へ
  naka: [
    '▲７六歩',
    '▲５六歩',
    '△８五歩',
    '▲７七角',
    '▲５八飛',
    '▲５五歩',
    '▲４八玉',
    '▲３八玉',
    '▲２八玉',
    '▲３八銀',
    '▲６八銀',
    '▲５七銀',
  ],
  // 居飛車の急戦（対四間飛車）: 舟囲い（玉７八・金６九・金５八）を組み、２五歩。相手は △３三角 で２筋を守る。
  // そのあと棒銀（第4章と同じ ▲３八銀 ▲２七銀 ▲２六銀）
  kyusen: [
    '▲７六歩',
    '▲２六歩',
    '▲３八銀',
    '▲６八玉',
    '▲７八玉',
    '▲５六歩',
    '▲５八金',
    '▲２五歩',
    '△３三角',
    '▲２七銀',
    '▲２六銀',
  ],
}

/** 先手がはさんでよい手（端歩） */
export const SENPO_EXTRAS = new Set(['▲９六歩', '▲１六歩'])

/** 相手のふつうの手（戦法ごと。棋譜の△の手のほかに、相手が指してよい手） */
export const SENPO_GOTE: Record<SenpoKey, Set<string>> = {
  // 相手は居飛車: 角道を開ける・飛車先・玉の囲い・端歩など
  shiken: new Set([
    '△３四歩',
    '△８四歩',
    '△４二玉',
    '△３二玉',
    '△６二銀',
    '△５二金',
    '△１四歩',
    '△９四歩',
    '△４四歩',
    '△６四歩',
    '△７四歩',
    '△７三桂',
    '△２四歩',
  ]),
  naka: new Set([
    '△８四歩',
    '△４二玉',
    '△３二玉',
    '△６二銀',
    '△５二金',
    '△１四歩',
    '△９四歩',
    '△４四歩',
    '△６四歩',
    '△７四歩',
    '△７三桂',
    '△２四歩',
  ]),
  // 相手は四間飛車・美濃囲い
  kyusen: new Set([
    '△３四歩',
    '△４四歩',
    '△４二飛',
    '△６二玉',
    '△７二玉',
    '△８二玉',
    '△７二銀',
    '△５二金',
    '△１四歩',
    '△９四歩',
    '△６四歩',
  ]),
}

/** 座学の図の手順で、相手が指してよい手（問題の手のほかに。角道を開ける・５筋の歩・棒銀の銀） */
export const SENPO_DIAGRAM_GOTE = new Set(['△３四歩', '△５四歩', '△７二銀', '△８三銀', '△８四銀'])

/**
 * 手順 line のあとの先手の手 answer が、戦法 senpo の棋譜（SENPO_KIFU）の次の手か。ちがえば理由
 * 先手の手は棋譜どおり（はさんでよい手は SENPO_EXTRAS だけ）、後手の手は棋譜の△の手か、相手のふつうの手（gote）
 */
export function senpoErrors(
  senpo: SenpoKey,
  line: string[],
  answer: string,
  gote: Set<string> = SENPO_GOTE[senpo],
): string[] {
  const kifu = SENPO_KIFU[senpo]
  const played = replayApp(line)
  if (!played) return ['手順が指せない']
  const ans = parseMove(answer)
  if (!isLegalFor(played.state, ans)) return [`${answer} が指せない`]
  const labels = [...played.labels, `▲${kifuLabel(played.state, ans, played.lastTo)}`]
  let r = 0
  for (const [i, label] of labels.entries()) {
    if (r < kifu.length && label === kifu[r]) {
      r++
      continue
    }
    if (i === labels.length - 1) return [`答えの ${label} が棋譜の次の手（${kifu[r]}）でない`]
    if (label.startsWith('▲') && !SENPO_EXTRAS.has(label))
      return [`${i + 1}手目の ${label} が棋譜にない`]
    if (kifu[r]?.startsWith('△')) return [`${i + 1}手目: 相手の手が棋譜の ${kifu[r]} でない`]
    if (label.startsWith('△') && !gote.has(label))
      return [`${i + 1}手目の ${label} が相手のふつうの手でない`]
  }
  return []
}

// =============================================================================
// 囲いの形（生成とは別に書いたもの。先手から見た [駒, 筋, 段]。後手は盤を180度回して読む）
// =============================================================================

type Shape = [PieceType, number, number][]

export const SENPO_CASTLES: Record<
  'kata-mino' | 'hon-mino' | 'taka-mino' | 'fune',
  { name: string; has: Shape; not: Shape }
> = {
  // 片美濃: 玉２八・銀３八・金４九（５八・４七に金がない）
  'kata-mino': {
    name: '片美濃囲い',
    has: [
      ['ou', 2, 8],
      ['gin', 3, 8],
      ['kin', 4, 9],
    ],
    not: [
      ['kin', 5, 8],
      ['kin', 4, 7],
    ],
  },
  // 本美濃: 片美濃 ＋ 金５八
  'hon-mino': {
    name: '本美濃囲い',
    has: [
      ['ou', 2, 8],
      ['gin', 3, 8],
      ['kin', 4, 9],
      ['kin', 5, 8],
    ],
    not: [],
  },
  // 高美濃: 玉２八・銀３八・金４九・金４七・歩４六
  'taka-mino': {
    name: '高美濃囲い',
    has: [
      ['ou', 2, 8],
      ['gin', 3, 8],
      ['kin', 4, 9],
      ['kin', 4, 7],
      ['fu', 4, 6],
    ],
    not: [],
  },
  // 舟囲い: 玉７八・金６九・金５八
  fune: {
    name: '舟囲い',
    has: [
      ['ou', 7, 8],
      ['kin', 6, 9],
      ['kin', 5, 8],
    ],
    not: [],
  },
}

const at = (state: BoardState, side: Player, file: number, rank: number) => {
  // 後手は盤を180度回して読む（後手の２八 = 先手から見た８二）
  const f = side === 'sente' ? file : 10 - file
  const r = side === 'sente' ? rank : 10 - rank
  return state.board[r - 1][9 - f]
}

export function hasSenpoCastle(
  state: BoardState,
  side: Player,
  castle: keyof typeof SENPO_CASTLES,
): boolean {
  const { has, not } = SENPO_CASTLES[castle]
  const own = (t: PieceType, f: number, r: number) => {
    const p = at(state, side, f, r)
    return p?.owner === side && p.type === t
  }
  return has.every(([t, f, r]) => own(t, f, r)) && !not.some(([t, f, r]) => own(t, f, r))
}

/** side の飛車（龍）の筋 */
export function rookFile(state: BoardState, side: Player): number | null {
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) {
      const p = state.board[row][col]
      if (p?.owner === side && (p.type === 'hi' || p.type === 'ryu')) return 9 - col
    }
  return null
}

/** 第7章で足した事実の種類 */
export const SENPO_FACTS = ['senpo-choice', 'rook-file', 'castle-shape'] as const

const sameBoard = (a: BoardState, b: BoardState) =>
  JSON.stringify(a.board) === JSON.stringify(b.board)

/** 事実を確かめる。第7章で足した事実でなければ checkFact に任せる */
export function checkSenpoFact(step: FactStep, fact: LectureFact): string[] {
  if (!(SENPO_FACTS as readonly string[]).includes(fact.kind)) return checkFact(step, fact)
  const errors: string[] = []
  const need = (cond: boolean, msg: string) => {
    if (!cond) errors.push(msg)
  }
  const d = step.content.diagram
  if (!d) return ['図がない']
  const s = appParseSfen(d.sfen)
  const isQuiz = step.type === 'quiz'
  const choices = step.type === 'quiz' ? step.content.choices : []
  const answer = step.type === 'quiz' ? step.content.answerIndex : -1

  switch (fact.kind) {
    case 'senpo-choice': {
      const played = replayApp(fact.line)
      if (!played) return ['手順が指せない']
      need(sameBoard(played.state, s), '図が、手順を指した局面と同じでない')
      need(isQuiz, 'クイズでない')
      need(fact.moves.length === choices.length, '選択肢と手の数が合わない')
      fact.moves.forEach((mv, i) => {
        const m = parseMove(mv)
        if (!isLegalFor(s, m)) {
          errors.push(`選択肢${i + 1}の ${mv} が指せない`)
          return
        }
        const label = kifuLabel(s, m, played.lastTo)
        need(choices[i] === label, `選択肢${i + 1}が ${label} でない`)
        // 図の手順は座学のもの（相手は角道を開けるなどもする）
        const gote = new Set([...SENPO_GOTE[fact.senpo], ...SENPO_DIAGRAM_GOTE])
        const ok = senpoErrors(fact.senpo, fact.line, mv, gote).length === 0
        need(ok === (i === answer), `${label}: 棋譜の次の手かどうかが答えと合わない`)
      })
      break
    }
    case 'rook-file': {
      const f = rookFile(s, fact.side)
      if (f === null) return ['飛車がない']
      need(fact.files.length === choices.length, '選択肢と筋の数が合わない')
      fact.files.forEach((file, i) => {
        need(choices[i] === `${ZEN[file]}筋`, `選択肢${i + 1}が ${ZEN[file]}筋 でない`)
        need((file === f) === (i === answer), `${ZEN[file]}筋: 飛車の筋かどうかが答えと合わない`)
      })
      break
    }
    case 'castle-shape': {
      const names = fact.castles.map((c) => SENPO_CASTLES[c].name)
      if (isQuiz) {
        need(fact.castles.length === choices.length, '選択肢と囲いの数が合わない')
        fact.castles.forEach((c, i) => {
          need(choices[i] === names[i], `選択肢${i + 1}が ${names[i]} でない`)
          need(
            hasSenpoCastle(s, fact.side, c) === (i === answer),
            `${names[i]}: 形があるかが答えと合わない`,
          )
        })
      } else {
        need(fact.castles.length === 1, '説明の囲いが1つでない')
        need(hasSenpoCastle(s, fact.side, fact.castles[0]), `図に${names[0]}の形がない`)
        need(
          `${step.content.title}${step.content.body}`.includes(names[0]),
          `本文に${names[0]}がない`,
        )
        for (const other of Object.keys(SENPO_CASTLES) as (keyof typeof SENPO_CASTLES)[])
          if (other !== fact.castles[0])
            need(!hasSenpoCastle(s, fact.side, other), `図に${SENPO_CASTLES[other].name}の形もある`)
      }
      break
    }
  }
  return errors
}
