import { MINO_CASTLES, defineStrategy } from '../strategy.js'

/**
 * 居飛車穴熊 vs 四間飛車（第7章では紹介だけ）
 * 居飛車が早く ▲２五歩 と突くと、四間飛車は △３三角・△２二飛 と向かい飛車に振り直すことが多いので、▲２五歩 は入れない
 */
export default defineStrategy({
  key: 'ibisha-anaguma-vs-shiken',
  label: '居飛車穴熊 vs 四間飛車（美濃）',
  group: 'taikou',
  tags: ['入門 第7章', '居飛車穴熊'],
  sente: {
    label: '居飛車・穴熊',
    lines: [
      [
        '7六歩',
        '2六歩',
        '4八銀',
        '6八玉',
        '7八玉',
        '5六歩',
        '7七角',
        '9八香',
        '8八玉',
        '9九玉',
        '8八銀',
        '7九金',
        '5八金',
      ],
      [
        '7六歩',
        '2六歩',
        '4八銀',
        '6八玉',
        '5六歩',
        '7八玉',
        '7七角',
        '9八香',
        '8八玉',
        '9九玉',
        '8八銀',
        '7九金',
        '5八金',
      ],
    ],
  },
  gote: {
    label: '四間飛車・美濃',
    lines: [
      [
        '3四歩',
        '4四歩',
        '4二飛',
        '6二玉',
        '7二玉',
        '8二玉',
        '7二銀',
        '5二金左',
        '9四歩',
        '1四歩',
        '5四歩',
        '3二銀',
        '4三銀',
      ],
    ],
  },
  fixedPlies: 6,
  // 1回目（全部の側 150 点）は先手の勝率が大きく傾いた。不利な側は早めに戦法の手をやめる
  margin: { gote: 40 },
  restrictUntilPly: 50,
  expect: {
    sente: { style: 'ibisha', castles: ['anaguma'] },
    gote: { style: 'shiken', castles: MINO_CASTLES },
  },
})
