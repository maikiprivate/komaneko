import { MINO_CASTLES, defineStrategy } from '../strategy.js'

/** 後手ゴキゲン中飛車（角道を開けたまま △５四歩・△５二飛・△５五歩）vs 先手居飛車（超速 ▲３七銀） */
export default defineStrategy({
  key: 'gokigen-vs-ibisha',
  label: '居飛車（超速）vs ゴキゲン中飛車（後手・美濃）',
  group: 'taikou',
  tags: ['入門 第7章', '中飛車', 'ゴキゲン中飛車'],
  sente: {
    label: '居飛車・超速',
    lines: [
      ['7六歩', '2六歩', '2五歩', '4八銀', '6八玉', '7八玉', '5八金右', '3六歩', '3七銀', '4六銀'],
      ['7六歩', '2六歩', '2五歩', '4八銀', '6八玉', '3六歩', '3七銀', '7八玉', '5八金右', '4六銀'],
    ],
  },
  gote: {
    label: 'ゴキゲン中飛車・美濃',
    lines: [
      ['3四歩', '5四歩', '5二飛', '5五歩', '3三角', '6二玉', '7二玉', '8二玉', '7二銀', '4二銀'],
      ['3四歩', '5四歩', '5二飛', '5五歩', '3三角', '6二玉', '7二玉', '4二銀', '8二玉', '7二銀'],
    ],
  },
  fixedPlies: 6,
  // 1回目（全部の側 150 点）は先手の勝率が大きく傾いた。不利な側は早めに戦法の手をやめる
  margin: { gote: 40 },
  restrictUntilPly: 40,
  expect: {
    sente: { style: 'ibisha' },
    gote: { style: 'naka', castles: MINO_CASTLES },
  },
})
