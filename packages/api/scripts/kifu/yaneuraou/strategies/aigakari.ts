import { defineStrategy } from '../strategy.js'

/** 相掛かり（お互いに飛車先の歩を交換し、▲２六飛・△８四飛の浮き飛車） */
export default defineStrategy({
  key: 'aigakari',
  label: '相掛かり（浮き飛車）',
  group: 'aiibisha',
  tags: ['相掛かり'],
  sente: {
    label: '居飛車・相掛かり',
    lines: [
      [
        '2六歩',
        '2五歩',
        '7八金',
        '2四歩',
        '同飛',
        '2六飛',
        '同歩',
        '8七歩',
        '3八銀',
        '1六歩',
        '6八玉',
        '3六歩',
        '3七銀',
        '9六歩',
      ],
    ],
  },
  gote: {
    label: '居飛車・相掛かり',
    lines: [
      [
        '8四歩',
        '8五歩',
        '3二金',
        '同歩',
        '2三歩',
        '8六歩',
        '同飛',
        '8四飛',
        '7二銀',
        '1四歩',
        '4二玉',
        '7四歩',
        '7三銀',
        '9四歩',
      ],
    ],
  },
  fixedPlies: 16,
  restrictUntilPly: 45,
  expect: {
    sente: { style: 'ibisha' },
    gote: { style: 'ibisha' },
  },
})
