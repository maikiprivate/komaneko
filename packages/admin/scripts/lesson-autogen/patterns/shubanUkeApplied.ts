/**
 * 第6章「終盤の勝ち方」の応用: 受け（受けの手筋）と、受けるか攻めるかの速さ比べ（両方の玉がある実戦の形）
 *
 * 受けは shubanPatterns.ts の ukeOf（やねうら王で「正しく受ければ負けでなく、ほかのどの手より300点以上よい」局面だけ）。
 * 読みは choice-ch6.json に残す（choice.json とは分ける）。
 * 受けの手筋: 早逃げ（玉が逃げる）・取って受ける・駒を打って受ける（金打ち・合駒）
 */

import type { CapturedPieces, PieceType, Position } from '../../../src/lib/shogi/types'
import { type Placement, samePos } from '../board'
import type { Pattern, Sampled } from '../generator'
import type { Rng } from '../rng'
import { GOTE_CASTLES, addAround, placeCastle } from './outeTsumiApplied'
import { add, sq } from './rule'
import { CHOICE_CH6, mate1Of } from './shubanApplied'
import { type UkeKind, ukeOf } from './shubanPatterns'
import { senteThreatened } from './yose'

const S = 'sente' as const
const G = 'gote' as const

/**
 * 自分の玉が危ない実戦の形: 自分の玉は下の段で、金・銀・歩に守られているが、頭（すぐ前のマス）を相手の駒がささえていて、
 * 相手の持ち駒の金（か銀）を頭に打たれると詰む形（頭金の詰めろ）。相手の玉は囲いの中で、こちらの攻めの駒が近くにいる
 */
export function threatSample(
  opts: {
    hands?: CapturedPieces[]
    attackers?: [number, number]
    /** 自陣の大駒（駒の損得をつりあわせる。受けの問題で、受ければ負けでない局面にする） */
    bigPiece?: number
  } = {},
) {
  return (rng: Rng): Sampled & { params: { king: Position } } => {
    const placements: Placement[] = []
    const king = placeCastle(rng, rng.pick(GOTE_CASTLES), G, placements)
    // 自分の玉（下の段。相手の玉から離れた筋）
    let own: Position = sq(8, king.col < 4 ? 7 : 1)
    for (let tries = 0; tries < 10; tries++) {
      const p = sq(8, rng.int(0, 8))
      if (Math.abs(p.col - king.col) >= 3 && !placements.some((x) => samePos(x.pos, p))) {
        own = p
        break
      }
    }
    placements.push({ type: 'ou', owner: S, pos: own })
    // 頭をささえる相手の駒
    const support = rng.pick<[PieceType, number, number]>([
      ['fu', -2, 0],
      ['to', -2, 0],
      ['kei', -3, -1],
      ['kei', -3, 1],
      ['gin', -2, -1],
      ['gin', -2, 1],
      ['ryu', -3, 0],
      ['kaku', -3, 2],
      ['kaku', -3, -2],
      ['uma', -3, 2],
    ])
    putAt(placements, support[0], G, add(own, support[1], support[2]))
    // 自分の守りの駒（金・銀・歩）
    addAround(
      rng,
      own,
      {
        types: ['kin', 'gin', 'fu', 'fu', 'fu', 'kyo', 'kei'],
        rows: [-2, 0],
        cols: [-2, 2],
        count: [3, 4],
      },
      S,
      placements,
    )
    // こちらの攻め（相手の玉の近く）
    addAround(
      rng,
      king,
      {
        types: ['to', 'fu', 'kei', 'gin', 'kin', 'ryu', 'uma', 'kyo'],
        rows: [1, 3],
        cols: [-3, 3],
        count: opts.attackers ?? [2, 3],
      },
      S,
      placements,
    )
    // 戦いに関係しない筋の歩（実戦らしく、駒の数をふやす）
    for (let col = 0; col < 9; col++) {
      const far = Math.abs(col - king.col) >= 2 && Math.abs(col - own.col) >= 2
      if (!far) continue
      const hasFu = (owner: 'sente' | 'gote') =>
        placements.some((x) => x.type === 'fu' && x.owner === owner && x.pos.col === col)
      if (rng.next() < 0.6 && !hasFu(G)) putAt(placements, 'fu', G, sq(2, col))
      if (rng.next() < 0.6 && !hasFu(S)) putAt(placements, 'fu', S, sq(6, col))
    }
    if (opts.bigPiece && rng.next() < opts.bigPiece) {
      const col = rng.int(0, 8)
      if (Math.abs(col - own.col) >= 2)
        putAt(placements, rng.pick<PieceType>(['hi', 'kaku']), S, sq(7, col))
    }
    const hand = rng.pick(opts.hands ?? [{}, { fu: 1 }, { gin: 1 }, { kin: 1 }])
    const goteHand: CapturedPieces = rng.pick<CapturedPieces>([
      { kin: 1 },
      { kin: 1 },
      { kin: 1, fu: 1 },
      { gin: 1 },
    ])
    return {
      placements,
      subject: king,
      hand: { ...hand },
      goteHand: { ...goteHand },
      params: { king },
    }
  }
}

function putAt(placements: Placement[], type: PieceType, owner: 'sente' | 'gote', p: Position) {
  if (p.row < 0 || p.row > 8 || p.col < 0 || p.col > 8) return
  if (placements.some((x) => samePos(x.pos, p))) return
  placements.push({ type, owner, pos: p })
}

/** 応用: 受ける（受けの種類は kinds。省略はどれでも） */
export function apUke(kinds?: UkeKind[]): Pattern {
  const name = kinds ? kinds.join('-') : 'any'
  return ukeOf({
    id: `ch6-ap-uke-${name}`,
    description: `【応用】自分の玉に詰めろがかかっていて、相手の玉は王手の連続では詰まない。王手をせずに受ける${kinds ? `（受けの手: ${kinds.join('・')}）` : ''}。両方の玉がある実戦の形。やねうら王で確かめる`,
    sample: threatSample({ hands: [{}, {}, { fu: 1 }], attackers: [1, 2], bigPiece: 0.7 }),
    kinds,
    maxDefenses: 4,
    keepWithin: 140,
    level: 'applied',
    minPieces: 16,
    kindText: true,
    choicePath: CHOICE_CH6,
    maxAttempts: 200_000,
  })
}

/** 応用: 速いほうが勝つ（自分の玉に詰めろがかかっているが、相手の玉を1手で詰ませられる） */
export const apJigyoku = mate1Of({
  id: 'ch6-ap-jigyoku',
  description:
    '【応用】自分の玉に詰めろがかかっている。でも相手の囲いを1手で詰ませられる（受けるより詰ませるほうが速い）。両方の玉がある',
  level: 'applied',
  sample: threatSample({
    hands: [{ kin: 1 }, { gin: 1 }, { kin: 1, gin: 1 }, { kei: 1, gin: 1 }],
    attackers: [2, 3],
  }),
  extra: (ctx) => (senteThreatened(ctx.state) ? null : '自分の玉に詰めろがかかっていない'),
  lead: () => '自分の玉も危ないけど、相手の玉を先に詰ませれば勝ちにゃ。',
  instruction: () =>
    '自分の玉に詰めろがかかっているにゃ。受けるか、先に詰ませるか。いちばんよい手を指すにゃ！',
  hint: '相手が次に指すと詰む手をさがして、自分の王手で先に詰むかもくらべるにゃ。',
  maxAttempts: 200_000,
})
