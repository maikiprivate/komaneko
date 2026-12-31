import { defineStrategy } from '../strategy.js'

/** 相矢倉（矢倉の24手組みから、▲８八玉・△２二玉まで。金矢倉） */
export default defineStrategy({
  key: 'yagura',
  label: '相矢倉（金矢倉）',
  group: 'aiibisha',
  tags: ['矢倉'],
  sente: {
    label: '居飛車・矢倉',
    lines: [
      [
        '7六歩',
        '6八銀',
        '6六歩',
        '5六歩',
        '4八銀',
        '5八金右',
        '7八金',
        '6九玉',
        '6七金右',
        '7七銀',
        '7九角',
        '3六歩',
        '6八角',
        '7九玉',
        '8八玉',
        '3七銀',
      ],
    ],
  },
  gote: {
    label: '居飛車・矢倉',
    lines: [
      [
        '8四歩',
        '3四歩',
        '6二銀',
        '5四歩',
        '4二銀',
        '3二金',
        '4一玉',
        '5二金',
        '3三銀',
        '3一角',
        '4四歩',
        '7四歩',
        '4三金右',
        '6四角',
        '3一玉',
        '2二玉',
      ],
    ],
  },
  fixedPlies: 7,
  restrictUntilPly: 45,
  expect: {
    sente: { style: 'ibisha', castles: ['yagura'] },
    gote: { style: 'ibisha', castles: ['yagura'] },
  },
})
