/**
 * 第3章「損をしない」の応用の1手詰め（飛車・龍、角・馬、桂、持ち駒）
 *
 * 第2章の応用の1手詰め（outeTsumiApplied.ts の appliedMate・mateSample）をそのまま使い、駒だけを第3章の
 * 「練習: 1手詰め②」（飛車・角・桂・持ち駒）に合わせる。
 * - 答えの駒の、詰まない王手（同じ駒・玉のとなりへの王手）が必ずある（まぎれ）
 * - 詰む手はちょうど1つ（成・不成は同じ手）。ソルバーでも確かめる（appliedMate）
 */

import type { PieceType, Position } from '../../../src/lib/shogi/types'
import type { LegalMove, PatternContext } from '../generator'
import { type Extra, MATE_INSTRUCTION, appliedMate, mateSample } from './outeTsumiApplied'

const pieceOf = (ctx: PatternContext, m: LegalMove): PieceType =>
  m.move.type === 'drop'
    ? m.move.piece
    : (ctx.state.board[m.move.from.row][m.move.from.col]?.type ?? 'fu')

const near = (m: LegalMove, k: Position) =>
  Math.max(Math.abs(m.move.to.row - k.row), Math.abs(m.move.to.col - k.col)) === 1

const own = (types: PieceType[]): Extra => ({
  types,
  rows: [1, 4],
  cols: [-3, 3],
  count: [2, 4],
})

/** 応用: 飛車か龍で詰む。同じ駒の、詰まない王手もある */
export const apMateHiSon = appliedMate({
  id: 'son-ap-mate-hi',
  description:
    '【応用】飛車か龍で詰む（たて横の長い利きで逃げ道をふさぐ）。飛車・龍のほかの王手や、玉のとなりへの王手は取られるか逃げられる',
  level: 'applied',
  sample: mateSample(
    [{ hi: 1 }, { hi: 1, fu: 1 }, {}, { gin: 1 }],
    own(['hi', 'ryu', 'kin', 'gin', 'fu']),
  ),
  intended: (m, ctx) => ['hi', 'ryu'].includes(pieceOf(ctx, m)),
  trap: (m, ctx, k) => ['hi', 'ryu'].includes(pieceOf(ctx, m)) || near(m, k),
  trapLabel: '詰まない飛車・龍の王手',
  minEscapes: 1,
  maxAttempts: 200_000,
  hint: '飛車・龍のたて横の利きで、玉の逃げ道を全部ふさげる王手をさがすにゃ。',
  instruction: MATE_INSTRUCTION,
})

/** 応用: 角か馬で詰む */
export const apMateKakuSon = appliedMate({
  id: 'son-ap-mate-kaku',
  description:
    '【応用】角か馬で詰む（斜めの長い利きで玉をしばる）。角・馬のほかの王手や、玉のとなりへの王手は取られるか逃げられる',
  level: 'applied',
  sample: mateSample(
    [{ kaku: 1 }, { kaku: 1, fu: 1 }, {}, { gin: 1 }],
    own(['kaku', 'uma', 'kin', 'gin', 'fu']),
  ),
  intended: (m, ctx) => ['kaku', 'uma'].includes(pieceOf(ctx, m)),
  trap: (m, ctx, k) => ['kaku', 'uma'].includes(pieceOf(ctx, m)) || near(m, k),
  trapLabel: '詰まない角・馬の王手',
  minEscapes: 1,
  maxAttempts: 200_000,
  hint: '角・馬の斜めの利きで、玉の逃げ道を全部ふさげる王手をさがすにゃ。',
  instruction: MATE_INSTRUCTION,
})

/** 応用: 桂で詰む（飛びこえる王手は合駒できない） */
export const apMateKeiSon = appliedMate({
  id: 'son-ap-mate-kei',
  description:
    '【応用】桂で詰む（駒を飛びこえる王手）。桂のほかの王手や、玉のとなりへの王手は取られるか逃げられる',
  level: 'applied',
  sample: mateSample(
    [{ kei: 1 }, { kei: 1, kin: 1 }, { kei: 1, gin: 1 }],
    own(['kei', 'kin', 'gin', 'fu', 'hi']),
    {
      kingRows: [0, 0],
      defenders: {
        types: ['fu', 'kyo', 'gin', 'kin', 'kei'],
        rows: [0, 1],
        cols: [-1, 1],
        count: [3, 5],
      },
    },
  ),
  intended: (m, ctx) => pieceOf(ctx, m) === 'kei',
  trap: (m, ctx, k) => pieceOf(ctx, m) === 'kei' || near(m, k),
  trapLabel: '詰まない桂・玉のとなりへの王手',
  // 桂の王手は玉のとなりに利かないので、もとの逃げ道はなくてよい（まわりの駒でふさがった形が桂の詰み）
  minEscapes: 0,
  samePieceTrap: false,
  maxAttempts: 200_000,
  hint: '玉のまわりがふさがっているときは、駒を飛びこえて王手できる駒を考えるにゃ。',
  instruction: MATE_INSTRUCTION,
})

/** 応用: 持ち駒を打って詰む（盤の駒の王手は詰まない） */
export const apMateDropSon = appliedMate({
  id: 'son-ap-mate-drop',
  description:
    '【応用】持ち駒を打って詰む。持ち駒は2種類以上。盤の駒の王手や、ほかの駒を打つ王手は取られるか逃げられる',
  level: 'applied',
  sample: mateSample(
    [
      { hi: 1, gin: 1 },
      { kaku: 1, kin: 1 },
      { kei: 1, gin: 1 },
      { kyo: 1, kin: 1 },
      { hi: 1, kei: 1 },
    ],
    own(['kin', 'gin', 'fu', 'kei', 'kyo']),
  ),
  intended: (m) => m.move.type === 'drop',
  trap: (m, _ctx, k) => m.move.type !== 'drop' || near(m, k),
  trapLabel: '詰まない王手（盤の駒か、ほかの持ち駒）',
  minEscapes: 1,
  samePieceTrap: false,
  maxAttempts: 200_000,
  hint: '持ち駒は好きな所に打てるにゃ。持ち駒ごとに、どこに打てば逃げ道が全部ふさがるか考えるにゃ。',
  instruction: MATE_INSTRUCTION,
})
