import { defineStrategy } from '../strategy.js'

/** 角換わり腰掛け銀（▲７七角 △同角成 ▲同銀 で角を換え、銀を ▲５六銀 と腰掛ける） */
export default defineStrategy({
  key: 'kakugawari',
  label: '角換わり腰掛け銀',
  group: 'aiibisha',
  tags: ['角換わり'],
  sente: {
    label: '居飛車・角換わり腰掛け銀',
    lines: [
      [
        '7六歩',
        '2六歩',
        '7八金',
        '7七角',
        '8八銀',
        '同銀',
        '4八銀',
        '4六歩',
        '6八玉',
        '4七銀',
        '5六銀',
        '7九玉',
        '3六歩',
        '3七桂',
        '5八金',
        '2五歩',
      ],
    ],
  },
  gote: {
    label: '居飛車・角換わり腰掛け銀',
    lines: [
      [
        '8四歩',
        '3二金',
        '8五歩',
        '3四歩',
        '7七角成',
        '2二銀',
        '3三銀',
        '6二銀',
        '6四歩',
        '4二玉',
        '6三銀',
        '5四銀',
        '3一玉',
        '7四歩',
        '7三桂',
      ],
    ],
  },
  fixedPlies: 11,
  restrictUntilPly: 45,
  expect: {
    sente: { style: 'ibisha', attack: 'koshikake' },
    gote: { style: 'ibisha' },
  },
})
