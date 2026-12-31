import { MINO_CASTLES, defineStrategy } from '../strategy.js'

/** 入門 第7章「中飛車」（先手中飛車。５筋の位・片美濃・銀を５筋へ） */
export default defineStrategy({
  key: 'naka-vs-ibisha',
  label: '先手中飛車（片美濃）vs 居飛車（舟囲い）',
  group: 'taikou',
  tags: ['入門 第7章', '中飛車'],
  sente: {
    label: '中飛車・片美濃',
    lines: [
      [
        '5六歩',
        '5八飛',
        '7六歩',
        '7七角',
        '5五歩',
        '4八玉',
        '3八玉',
        '2八玉',
        '3八銀',
        '6八銀',
        '5七銀',
      ],
      [
        '5六歩',
        '5八飛',
        '7六歩',
        '7七角',
        '4八玉',
        '5五歩',
        '3八玉',
        '2八玉',
        '3八銀',
        '6八銀',
        '1六歩',
      ],
    ],
  },
  gote: {
    label: '居飛車・舟囲い',
    lines: [
      ['8四歩', '8五歩', '3四歩', '6二銀', '4二玉', '3二玉', '5二金右', '1四歩', '7四歩', '6四歩'],
      ['8四歩', '8五歩', '3四歩', '6二銀', '4二玉', '3二玉', '5二金右', '7四歩', '9四歩', '6四歩'],
    ],
  },
  fixedPlies: 3,
  restrictUntilPly: 40,
  expect: {
    sente: { style: 'naka', castles: MINO_CASTLES },
    gote: { style: 'ibisha', castles: ['fune'] },
  },
})
