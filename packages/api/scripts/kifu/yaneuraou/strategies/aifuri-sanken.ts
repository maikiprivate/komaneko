import { MINO_CASTLES, defineStrategy } from '../strategy.js'

/** 相振り飛車（先手 三間飛車 vs 後手 三間飛車。どちらも美濃） */
export default defineStrategy({
  key: 'aifuri-sanken',
  label: '相振り飛車（相三間飛車・美濃）',
  group: 'aifuri',
  tags: ['相振り飛車'],
  sente: {
    label: '三間飛車・美濃',
    lines: [
      ['7六歩', '6六歩', '7八飛', '4八玉', '3八玉', '2八玉', '3八銀', '5八金左', '1六歩', '6八銀'],
    ],
  },
  gote: {
    label: '三間飛車・美濃',
    lines: [
      ['3四歩', '4四歩', '3二飛', '6二玉', '7二玉', '8二玉', '7二銀', '5二金左', '9四歩', '4二銀'],
    ],
  },
  fixedPlies: 6,
  restrictUntilPly: 40,
  expect: {
    sente: { style: 'sankan', castles: MINO_CASTLES },
    gote: { style: 'sankan', castles: MINO_CASTLES },
  },
})
