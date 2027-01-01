import { describe, expect, it } from 'vitest'
import type { AuditItem, RawProblem } from './sources'
import { choicePoints, multiAnswerFindings } from './textCheck'

const item = (p: Partial<RawProblem>): AuditItem => ({
  chapter: '第6章',
  unit: 'u',
  lesson: 'l',
  step: 1,
  kind: 'board',
  problem: {
    order: 1,
    sfen: '4k4/9/9/9/9/9/9/9/3GK4 b G 1',
    playerTurn: 'black',
    moveTree: [],
    instruction: '',
    explanation: '',
    ...p,
  },
})

const rules = (i: AuditItem) => multiAnswerFindings(i).map((f) => f.rule)

describe('正解が2つ以上ある問題の点検', () => {
  it('分かれ目: 同じ手順のあとで、自分の手が2通り以上あるところ', () => {
    expect(
      choicePoints([
        ['5i4h', '5a4b', '6i5h'],
        ['5i4h', '5a4b', '6i6h'],
      ]),
    ).toEqual([{ ply: 2, prefix: ['5i4h', '5a4b'], moves: ['6i5h', '6i6h'] }])
  })

  it('解説が一部の正解だけを名前で言うと指摘する（▲４八玉 と ▲６八玉 が正解で、解説は ▲４八玉 だけ）', () => {
    const moveTree = [['5i4h'], ['5i6h']]
    expect(rules(item({ moveTree, explanation: '▲４八玉と受けると詰まないにゃ。' }))).toEqual([
      '正解と解説',
    ])
    expect(rules(item({ moveTree, explanation: '玉が４八へ逃げるので詰まないにゃ。' }))).toEqual([
      '正解と解説',
    ])
    expect(rules(item({ moveTree, explanation: '▲４八玉か▲６八玉と受けるにゃ。' }))).toEqual([])
    expect(rules(item({ moveTree, explanation: '玉を逃がせば詰まないにゃ。' }))).toEqual([])
  })

  it('成・成らずのちがいだけの正解は、同じ手に数える', () => {
    const moveTree = [['1c1b'], ['1c1b+']]
    const sfen = '4k4/9/8R/9/9/9/9/9/4K4 b - 1'
    expect(rules(item({ sfen, moveTree, explanation: '１二飛で王手にゃ。' }))).toEqual([])
  })

  it('どの順で指しても最後に指す手は、解説で言ってよい（囲いの完成形）', () => {
    const moveTree = [
      ['5i4h', '5a4b', '6i5h'],
      ['6i5h', '5a4b', '5i4h'],
    ]
    expect(
      rules(item({ moveTree, explanation: '玉を４八に寄せて、５八の金で守る形にゃ。' })),
    ).toEqual([])
  })

  it('指示文の「打つ」「駒」に合わない正解を指摘する', () => {
    const moveTree = [['G*5e'], ['6i5h']]
    expect(rules(item({ moveTree, instruction: '持ち駒の金を打って、王手するにゃ！' }))).toEqual([
      '正解と指示',
    ])
    expect(
      rules(item({ moveTree: [['5i4h'], ['6i5h']], instruction: '銀を動かすにゃ！' })),
    ).toEqual(['正解と指示'])
    // 駒を並べた指示（玉と金を動かして）は、並べた駒のどれでもよい
    expect(
      rules(item({ moveTree: [['5i4h'], ['6i5h']], instruction: '玉と金を動かして囲うにゃ！' })),
    ).toEqual([])
    // 相手の手を言う文は見ない
    expect(
      rules(
        item({
          moveTree: [['5i4h'], ['5i6h']],
          instruction: '相手は歩を打って守ったにゃ。玉を動かすにゃ！',
        }),
      ),
    ).toEqual([])
  })

  it('1手目の成・不成で3手目の手の名前が変わる問題: 解説が片方の名前だけなら指摘する（▲３一飛成 と ▲同龍）', () => {
    const sfen = '8k/7sg/9/5R1P1/9/9/9/9/9 b 2G 1'
    const moveTree = [
      ['4d4a', '2b3a', '4a3a+'],
      ['4d4a+', '2b3a', '4a3a'],
    ]
    expect(
      rules(
        item({ sfen, moveTree, explanation: '△３一銀と間に駒を入れても、▲３一飛成で詰みにゃ。' }),
      ),
    ).toEqual(['正解と解説'])
    expect(
      rules(
        item({
          sfen,
          moveTree,
          explanation:
            '△３一銀と間に駒を入れても、▲３一飛成で詰みにゃ。1手目を▲４一飛成と指したときは、▲３一龍で詰みにゃ。',
        }),
      ),
    ).toEqual([])
  })

  describe('正解ごとの解説（最後の手段）を書いた問題', () => {
    const sfen = '8k/7sg/9/5R1P1/9/9/9/9/9 b 2G 1'
    const common = '△３一銀と間に駒を入れても、▲３一飛成で詰みにゃ。'

    it('片方の手を言う共通の解説でも、もう片方に正解ごとの解説があれば、それぞれ合っていればよい', () => {
      const moveTree = [
        ['4d4a', '2b3a', '4a3a+'],
        [
          { move: '4d4a+', explanation: '飛車を成って王手。△３一銀には▲３一龍で詰みにゃ。' },
          '2b3a',
          '4a3a',
        ],
      ]
      expect(rules(item({ sfen, moveTree, explanation: common }))).toEqual([])
    })

    it('正解ごとの解説が、その手順にない手（ほかの正解の手）を言うと指摘する', () => {
      const moveTree = [
        ['4d4a', '2b3a', '4a3a+'],
        [{ move: '4d4a+', explanation: '▲３一飛成で詰みにゃ。' }, '2b3a', '4a3a'],
      ]
      expect(rules(item({ sfen, moveTree, explanation: common }))).toEqual(['正解ごとの解説'])
    })

    it('正解ごとの解説を書いていない問題は、今までどおり', () => {
      const moveTree = [
        ['4d4a', '2b3a', '4a3a+'],
        ['4d4a+', '2b3a', '4a3a'],
      ]
      expect(rules(item({ sfen, moveTree, explanation: common }))).toEqual(['正解と解説'])
    })
  })
})
