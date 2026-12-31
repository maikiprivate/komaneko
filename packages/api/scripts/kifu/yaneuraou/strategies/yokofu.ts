import { defineStrategy } from '../strategy.js'

/** 横歩取り（▲３四飛 と横歩を取り、△３三角 ▲３六飛 △８四飛） */
export default defineStrategy({
  key: 'yokofu',
  label: '横歩取り（△８四飛）',
  group: 'aiibisha',
  tags: ['横歩取り'],
  sente: {
    label: '居飛車・横歩取り',
    lines: [
      [
        '7六歩',
        '2六歩',
        '2五歩',
        '7八金',
        '2四歩',
        '同飛',
        '同歩',
        '3四飛',
        '3六飛',
        '2六飛',
        '8七歩',
        '3八銀',
        '5八玉',
        '3六歩',
      ],
    ],
  },
  gote: {
    label: '居飛車・横歩取り',
    lines: [
      [
        '3四歩',
        '8四歩',
        '8五歩',
        '3二金',
        '同歩',
        '8六歩',
        '同飛',
        '3三角',
        '8四飛',
        '2二銀',
        '2三銀',
        '5二玉',
        '6二銀',
      ],
    ],
  },
  fixedPlies: 17,
  restrictUntilPly: 45,
  expect: {
    sente: { style: 'ibisha' },
    gote: { style: 'ibisha' },
  },
})
