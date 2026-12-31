/**
 * 戦法の組み合わせ（先手・後手の戦法と、序盤の手順）
 *
 * - line: 序盤の手順（USI）。やり方A ではこの手順をそのまま指してから、エンジンに任せる。
 *   やり方B では、この手順に出てくる「自分の手」だけを指せる手にして、順番はエンジンに選ばせる。
 * - shape: 形が保たれているかを見るための目印（飛車の筋・囲い）。
 */

import type { KifuCastle } from './classify.ts'

export interface SideShape {
  /** 表示名（KIF の先手・後手の名前に入れる） */
  label: string
  /** 飛車の筋（盤の実際の筋）。居飛車は 'ibisha'（自分から見て１〜４筋） */
  rookFile: number | 'ibisha'
  /** この囲いのどれかになれば「囲いができた」 */
  castles: KifuCastle[]
  /** 判定コードで出てほしい戦型 */
  expectStyle: 'ibisha' | 'naka' | 'shiken' | 'sankan' | 'mukai'
  /** 棒銀: 銀がここまで出たら「棒銀に出た」（盤の実際のマス、USI 表記） */
  bouginSquares?: string[]
}

export interface Matchup {
  key: string
  label: string
  sente: SideShape
  gote: SideShape
  /** 序盤の手順（USI。コメントは KI2 の読み） */
  line: string[]
  /** やり方C で決めて指す最初の手数（戦型が決まるところまで） */
  core: number
}

const MINO: KifuCastle[] = ['kata_mino', 'hon_mino', 'taka_mino', 'gin_kanmuri']

/** "7g7f ▲7六歩" のような行から USI だけを取り出す */
const usi = (rows: string[]) => rows.map((r) => r.trim().split(/\s+/)[0] ?? '')

export const MATCHUPS: Matchup[] = [
  {
    key: 'shiken-vs-bougin',
    label: '先手 四間飛車・美濃 vs 後手 居飛車・棒銀（急戦）',
    sente: { label: '四間飛車・美濃', rookFile: 6, castles: MINO, expectStyle: 'shiken' },
    gote: {
      label: '居飛車・棒銀',
      rookFile: 'ibisha',
      castles: ['fune'],
      expectStyle: 'ibisha',
      // 後手の棒銀: ７二→８三→８四、そのあと７五・９五・８五 など
      bouginSquares: ['8d', '7e', '9e', '8e', '8f', '7f', '9f'],
    },
    core: 5,
    line: usi([
      '7g7f ▲7六歩',
      '3c3d △3四歩',
      '6g6f ▲6六歩',
      '8c8d △8四歩',
      '2h6h ▲6八飛',
      '8d8e △8五歩',
      '8h7g ▲7七角',
      '7a7b △7二銀',
      '5i4h ▲4八玉',
      '5a4b △4二玉',
      '4h3h ▲3八玉',
      '4b3b △3二玉',
      '3h2h ▲2八玉',
      '6a5b △5二金右',
      '3i3h ▲3八銀',
      '5c5d △5四歩',
      '6i5h ▲5八金左',
      '7b8c △8三銀',
      '1g1f ▲1六歩',
      '1c1d △1四歩',
      '7i7h ▲7八銀',
      '8c8d △8四銀',
    ]),
  },
  {
    key: 'naka-vs-ibisha',
    label: '先手 中飛車・片美濃 vs 後手 居飛車・舟囲い',
    sente: { label: '中飛車・片美濃', rookFile: 5, castles: MINO, expectStyle: 'naka' },
    gote: { label: '居飛車・舟囲い', rookFile: 'ibisha', castles: ['fune'], expectStyle: 'ibisha' },
    core: 3,
    line: usi([
      '5g5f ▲5六歩',
      '8c8d △8四歩',
      '2h5h ▲5八飛',
      '8d8e △8五歩',
      '7g7f ▲7六歩',
      '3c3d △3四歩',
      '8h7g ▲7七角',
      '7a6b △6二銀',
      '5f5e ▲5五歩',
      '5a4b △4二玉',
      '5i4h ▲4八玉',
      '4b3b △3二玉',
      '4h3h ▲3八玉',
      '6a5b △5二金右',
      '3h2h ▲2八玉',
      '1c1d △1四歩',
      '3i3h ▲3八銀',
      '7c7d △7四歩',
      '7i6h ▲6八銀',
      '6c6d △6四歩',
    ]),
  },
  {
    key: 'yagura',
    label: '相居飛車 矢倉（先手・後手とも金矢倉をめざす）',
    sente: { label: '居飛車・矢倉', rookFile: 'ibisha', castles: ['yagura'], expectStyle: 'ibisha' },
    gote: { label: '居飛車・矢倉', rookFile: 'ibisha', castles: ['yagura'], expectStyle: 'ibisha' },
    core: 7,
    line: usi([
      '7g7f ▲7六歩',
      '8c8d △8四歩',
      '7i6h ▲6八銀',
      '3c3d △3四歩',
      '6g6f ▲6六歩',
      '7a6b △6二銀',
      '5g5f ▲5六歩',
      '5c5d △5四歩',
      '3i4h ▲4八銀',
      '3a4b △4二銀',
      '4i5h ▲5八金右',
      '4a3b △3二金',
      '6i7h ▲7八金',
      '5a4a △4一玉',
      '5i6i ▲6九玉',
      '6a5b △5二金',
      '5h6g ▲6七金',
      '4b3c △3三銀',
      '6h7g ▲7七銀',
      '2b3a △3一角',
      '8h7i ▲7九角',
      '4c4d △4四歩',
      '3g3f ▲3六歩',
      '7c7d △7四歩',
      '7i6h ▲6八角',
      '5b4c △4三金右',
      '6i7i ▲7九玉',
      '3a6d △6四角',
      '7i8h ▲8八玉',
      '4a3a △3一玉',
      '4h3g ▲3七銀',
      '3a2b △2二玉',
    ]),
  },
]

export function findMatchup(key: string): Matchup {
  const m = MATCHUPS.find((x) => x.key === key)
  if (!m) throw new Error(`戦法の組み合わせが見つかりません: ${key}（${MATCHUPS.map((x) => x.key).join(', ')}）`)
  return m
}
