/**
 * 問題の確かめ（soundness.ts）のテスト
 *
 * 駒塾の問題の見直し（scripts/content-audit/REPORT.md）で見つかった問題が、
 * - 確かめで見つかること（前に出ていた局面は確かめに落ちる）
 * - 確かめつきで作ると、もう出ないこと（型ごとに、いくつかの乱数の種で作って確かめに通る）
 * を確かめる。
 */

import { describe, expect, it } from 'vitest'
import { parseSfen } from '../../src/lib/shogi/sfen'
import { type Pattern, type Step, generateProblem } from './generator'
import { nifuTarget, outeAigoma, outeGive, utsuFu, utsuKei } from './patterns/basicRules'
import { freeCaptureIssue } from './patterns/joban'
import { ouAwayIbisha } from './patterns/jobanPatterns'
import { addAttacker, addDefender, pawnBreak } from './patterns/kangaePatterns'
import { freeCapture } from './patterns/practice'
import { tsumero, tsumeroHisshi, uke } from './patterns/shubanPatterns'
import { defend, takeAttacker } from './patterns/sonPatterns'
import { outeEscapeOne, skewer } from './patterns/winningPatterns'
import { createRng } from './rng'
import { soundIssues, withSoundness } from './soundness'

interface OldProblem {
  name: string
  pattern: Pattern
  sfen: string
  instruction: string
  moveTree: Step[][]
}

/** 見直しの前に出ていた問題（報告の表の番号） */
const OLD: OldProblem[] = [
  {
    name: '1 持ち駒を打つ: 打った歩を銀に取られる',
    pattern: utsuFu,
    sfen: '9/9/9/9/9/6s2/9/9/9 b P 1',
    instruction: '持ち駒の歩を打って、相手の銀を取れるようにするにゃ！',
    moveTree: [['P*3g']],
  },
  {
    name: '2 持ち駒を打つ: 飛車に逃げられ、桂を取られる',
    pattern: utsuKei,
    sfen: '9/9/9/9/9/2r6/9/9/9 b N 1',
    instruction: '持ち駒の桂を打って、相手の飛車を取れるようにするにゃ！',
    moveTree: [['N*8h'], ['N*6h']],
  },
  {
    name: '3 二歩: 打った歩を取られる',
    pattern: nifuTarget,
    sfen: '9/9/7b1/4s4/9/4P4/9/9/9 b P 1',
    instruction: '持ち駒の歩を打って、相手の駒を取れるようにするにゃ！二歩に気をつけるにゃ。',
    moveTree: [['P*2d']],
  },
  {
    name: '4 合駒: 打った金をただで取られる',
    pattern: outeAigoma,
    sfen: '9/9/9/5l3/9/9/9/5K3/9 b G 1',
    instruction: '相手の香に王手されているにゃ！持ち駒の金を、玉と香の間に打って防ぐにゃ！',
    moveTree: [['G*4e'], ['G*4f'], ['G*4g']],
  },
  {
    name: '5 王手をかける: 王手した銀を玉に取られる',
    pattern: outeGive,
    sfen: '9/9/4k4/9/4S4/9/5G3/9/9 b - 1',
    instruction: '相手の玉に「王手」をかけるにゃ！王手は、次に玉を取るぞ、とねらう手のことにゃ。',
    moveTree: [['5e6d'], ['5e5d'], ['5e4d']],
  },
  {
    name: '7 逃げる: 逃げたあと詰まされる',
    pattern: outeEscapeOne,
    sfen: '9/9/1b7/6l2/9/9/4s4/6K2/r2r4b b - 1',
    instruction:
      '王手されているにゃ！玉が逃げられる安全なマスは、1つだけにゃ。相手の駒の利きをよく見て逃げるにゃ。',
    moveTree: [['3h2g']],
  },
  {
    name: '8 逃げる: 逃げた角が取られる',
    pattern: defend('escape'),
    sfen: '9/9/9/9/9/6s1p/6g1l/8B/9 b - 1',
    instruction: '相手の香が、角をねらっているにゃ。角を、取られない所へ逃がすにゃ！',
    moveTree: [['1h2i']],
  },
  {
    name: '9 おさらい: 銀を逃がすと桂が取られる',
    pattern: defend('find'),
    sfen: '9/9/9/9/4sN3/4ps3/4S4/9/6B2 b - 1',
    instruction:
      '相手の駒が、こちらのどれかの駒をねらっているにゃ。ねらわれている駒を見つけて、取られないようにするにゃ！',
    moveTree: [['5g6f'], ['5g4f'], ['5g6h'], ['5g4h']],
  },
  {
    name: '10 ひもを付ける: もう1枚の桂を取られる',
    pattern: defend('himo'),
    sfen: '9/9/9/9/9/3G5/9/2r1N1S2/3N5 b - 1',
    instruction:
      '相手の飛車が、桂をねらっているにゃ。桂は逃げても助からないにゃ。ほかの駒でひもを付けて守るにゃ！',
    moveTree: [['3h4g'], ['3h4i']],
  },
  {
    name: '12 串刺し: 相手の応手が最善でない',
    pattern: skewer(false),
    sfen: '5r3/k8/5b3/9/9/5P3/9/9/9 b L 1',
    instruction: '持ち駒の香を打って、たてに並んだ角と飛車を串刺しにするにゃ！',
    moveTree: [
      ['L*4d', '4c3b', { move: '4d4a+', instruction: '角がどいたにゃ。うしろの飛車を取るにゃ！' }],
      ['L*4e', '4c3b', { move: '4e4a+', instruction: '角がどいたにゃ。うしろの飛車を取るにゃ！' }],
    ],
  },
  {
    name: '13 ねらってきた駒を取る: 角を成るのも同じくらい得',
    pattern: takeAttacker,
    sfen: '9/9/9/3pR4/3B5/9/9/9/9 b - 1',
    instruction:
      '相手の歩が、角をねらっているにゃ。逃げるより得な手があるにゃ。いちばん得な手を指すにゃ！',
    moveTree: [['5d6d']],
  },
  {
    name: '11 歩で突破口を作る: 突いた歩を取られて損',
    pattern: pawnBreak,
    sfen: '9/9/9/4p1sp1/9/4P2P1/3N5/9/9 b - 1',
    instruction:
      '歩をぶつけて、突破口を作るにゃ！取られても取り返せる歩を選んで、1つ前に突くにゃ。',
    moveTree: [['5f5e']],
  },
  {
    name: '17 詰めろをかける: 王手の連続で詰む',
    pattern: tsumero,
    sfen: '9/5k3/5pn2/3G5/7+R1/5S3/9/9/9 b BS 1',
    instruction:
      '王手をしても、玉に逃げられてしまうにゃ。王手をしないで、玉の逃げ道をふさいで、詰めろをかけるにゃ！',
    moveTree: [['2e2a'], ['S*5b']],
  },
  {
    name: '22 詰めろをかける: 玉を置いて読むと、ほかの手のほうがずっと良い',
    pattern: tsumero,
    sfen: '2ks5/2ng5/5B3/5B3/9/9/9/9/9 b S 1',
    instruction:
      '王手をしても、玉に逃げられてしまうにゃ。王手をしないで、玉の逃げ道をふさいで、詰めろをかけるにゃ！',
    moveTree: [['4d5e']],
  },
  {
    name: '22 受ける: CPU で見ると、と金で攻めるほうが良い',
    pattern: uke,
    sfen: '6ks1/4+Ps3/3+B5/4R4/9/9/Gs7/9/2K6 b g 1',
    instruction:
      '自分の玉に詰めろがかかっているにゃ。相手の玉はすぐには詰まないにゃ。王手をしないで、まず自分の玉を受けるにゃ！',
    moveTree: [['5d5h'], ['5d7d'], ['9g8g'], ['7i6h'], ['7i6i']],
  },
]

describe('問題の確かめ: 前に出ていた問題は落ちる', () => {
  it.each(OLD)('$name', ({ pattern, ...p }) => {
    expect(soundIssues(pattern, p).length).toBeGreaterThan(0)
  })

  it('14 序盤: ▲４四角で歩がただで取れる局面を見つける', () => {
    const sfen = 'lnsg1gsnl/1r3k1b1/ppppp1ppp/5p3/9/2P4P1/PP1PPPP1P/1B5R1/LNSGKGSNL b - 1'
    expect(freeCaptureIssue(parseSfen(sfen), ['5i6h'])).toContain('8h4d')
    // 初期配置から角道を開けただけの局面には、ただで取れる駒はない
    const opening = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL b - 1'
    expect(freeCaptureIssue(parseSfen(opening), [])).toBeNull()
  })
})

/** 確かめつきで作って、確かめに通るか（見直しで直した型） */
const FIXED: { name: string; pattern: Pattern }[] = [
  { name: 'utsu-fu', pattern: utsuFu },
  { name: 'utsu-kei', pattern: utsuKei },
  { name: 'nifu-target', pattern: nifuTarget },
  { name: 'oute-aigoma', pattern: outeAigoma },
  { name: 'oute-give', pattern: outeGive },
  { name: 'oute-escape-one', pattern: outeEscapeOne },
  { name: 'defend-escape', pattern: defend('escape') },
  { name: 'defend-find', pattern: defend('find') },
  { name: 'defend-himo', pattern: defend('himo') },
  { name: 'skewer-kyo', pattern: skewer(false) },
  { name: 'take-attacker', pattern: takeAttacker },
  { name: 'free-capture-kyo', pattern: freeCapture('kyo') },
  { name: 'kangae-tsuki', pattern: pawnBreak },
  { name: 'kangae-tasu', pattern: addAttacker },
  { name: 'kangae-mamoru', pattern: addDefender },
  { name: 'joban-ou-away-ibisha', pattern: ouAwayIbisha },
  { name: 'yose-tsumero', pattern: tsumero },
  { name: 'yose-tsumero（必至のレッスン）', pattern: tsumeroHisshi },
  { name: 'yose-uke', pattern: uke },
]

describe('問題の確かめ: 確かめつきで作った問題は通る', () => {
  it.each(FIXED)(
    '$name',
    ({ pattern }) => {
      for (const seed of [1, 2]) {
        const p = withSoundness(() => generateProblem(pattern, createRng(seed)))
        expect(p.patternId).toBe(pattern.id)
        expect(soundIssues(pattern, p)).toEqual([])
      }
    },
    300_000,
  )
})
