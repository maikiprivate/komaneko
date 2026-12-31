import { MINO_CASTLES, defineStrategy } from '../strategy.js'

/** 入門 第7章「居飛車で振り飛車と戦う」と同じ手順（舟囲い＋棒銀）。初級「急戦と受け」の棒銀にも使う */
export default defineStrategy({
  key: 'ibisha-bougin-vs-shiken',
  label: '居飛車の棒銀（舟囲い）vs 四間飛車（美濃）',
  group: 'taikou',
  tags: ['入門 第7章', '初級 急戦と受け', '棒銀'],
  note: '第7章の手順（patterns/senpoPatterns.ts）: ▲７六歩 ▲２六歩 ▲３八銀 ▲６八玉 ▲７八玉 ▲５六歩 ▲５八金右 ▲２五歩 ▲２七銀 ▲２六銀。後手は ３四歩・４四歩・４二飛 のあと美濃',
  sente: {
    label: '居飛車・舟囲い・棒銀',
    lines: [
      ['7六歩', '2六歩', '3八銀', '6八玉', '7八玉', '5六歩', '5八金右', '2五歩', '2七銀', '2六銀'],
      ['7六歩', '2六歩', '3八銀', '6八玉', '5六歩', '7八玉', '2五歩', '5八金右', '2七銀', '2六銀'],
    ],
  },
  gote: {
    label: '四間飛車・美濃',
    lines: [
      ['3四歩', '4四歩', '4二飛', '6二玉', '7二玉', '8二玉', '7二銀', '3三角', '5二金左', '9四歩'],
      ['3四歩', '4四歩', '4二飛', '6二玉', '7二玉', '8二玉', '7二銀', '3三角', '5二金左', '1四歩'],
    ],
  },
  fixedPlies: 6,
  restrictUntilPly: 40,
  // エンジンは ▲２六銀 を後回しにしがちなので、棒銀の形にこだわる
  margin: 250,
  expect: {
    sente: { style: 'ibisha', castles: ['fune'], attack: 'bougin' },
    gote: { style: 'shiken', castles: MINO_CASTLES },
  },
})
