import { MINO_CASTLES, defineStrategy } from '../strategy.js'

/** 向かい飛車（角を ▲７七角 と上がってから ▲８八飛・美濃）vs 居飛車（舟囲い） */
export default defineStrategy({
  key: 'mukai-vs-ibisha',
  label: '向かい飛車（美濃）vs 居飛車（舟囲い）',
  group: 'taikou',
  tags: ['向かい飛車'],
  sente: {
    label: '向かい飛車・美濃',
    lines: [
      [
        '7六歩',
        '6六歩',
        '7七角',
        '8八飛',
        '4八玉',
        '3八玉',
        '2八玉',
        '3八銀',
        '6八銀',
        '5八金左',
        '1六歩',
        '6七銀',
      ],
      [
        '7六歩',
        '6六歩',
        '7七角',
        '8八飛',
        '4八玉',
        '3八玉',
        '2八玉',
        '3八銀',
        '5八金左',
        '6八銀',
        '9六歩',
        '1六歩',
      ],
    ],
  },
  gote: {
    label: '居飛車・舟囲い',
    lines: [
      [
        '3四歩',
        '8四歩',
        '6二銀',
        '4二玉',
        '3二玉',
        '5二金右',
        '5四歩',
        '1四歩',
        '7四歩',
        '6四歩',
        '9四歩',
      ],
    ],
  },
  fixedPlies: 7,
  // 1回目（全部の側 150 点）は先手の勝率が大きく傾いた。不利な側は早めに戦法の手をやめる
  margin: { sente: 40 },
  restrictUntilPly: 40,
  expect: {
    sente: { style: 'mukai', castles: MINO_CASTLES },
    gote: { style: 'ibisha', castles: ['fune'] },
  },
})
