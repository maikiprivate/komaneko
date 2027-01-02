/**
 * 駒猫との対局（レッスンの中のステップ「対局」）。入門 第1〜7章に1本ずつ
 *
 * 局面・目的・駒猫のしぼり・ヒント・お手本は手で決める（自動では作らない）。
 * 作ったコースの JSON に withMatches で足す（乱数を使わないので、ほかの問題は変わらない）。
 * - append: レッスンの最後に足す
 * - replaceLast: レッスンの最後のステップを置きかえる（第2章「駒猫と対局してみよう」の「対局画面へ」のスライド）
 * 同じ題の対局がもうあれば置きかえる（何度かけても同じ）。
 *
 * 出力のファイルに足す（作り直さずに）: `pnpm add:matches`（packages/admin。generate:lesson も書くときに足す）
 * 達成率の表: `MATCH_RATES=1 npx vitest run scripts/lesson-autogen/matches.test.ts`（packages/admin）
 * 詳細: docs/designs/lesson-match.md
 */

import { type MatchStepContent, matchSideToPlayerTurn } from '@komaneko/shared'

export interface LessonMatchSpec {
  /** 入門の何章か（報告用） */
  chapter: number
  /** コースの JSON のファイル名（output/<file>.json） */
  file: string
  /** 足すレッスンの key（stableKeys） */
  lessonKey: string
  placement: 'append' | 'replaceLast'
  /** 始める局面（手番はあなたの側） */
  sfen: string
  content: MatchStepContent
}

/** 第4章・第7章の後手番の局面の目的のマス（後手から見た敵陣の3筋ぶん） */
const GOTE_ZONE_LEFT = ['9i', '8i', '7i', '9h', '8h', '7h', '9g', '8g', '7g']

export const LESSON_MATCHES: readonly LessonMatchSpec[] = [
  {
    chapter: 1,
    file: 'koma-rules-course',
    lessonKey: 'ag:駒とルール/応用練習とまとめテスト/練習（応用）: 駒を取る',
    placement: 'append',
    sfen: '9/9/2p1p1p2/9/9/9/9/1B5R1/9 b - 1',
    content: {
      title: '駒を3つ取ろう',
      intro: '飛車と角で、駒猫の歩を3つ取ってみるにゃ！駒猫は歩を動かして逃げるにゃ。',
      playerSide: 'sente',
      goal: { type: 'capture', count: 3 },
      maxMoves: 8,
      cpuLevel: 'hajimete',
      cpuPieces: ['fu'],
      hint: {
        text: '角はななめにどこまでも進めるにゃ。まず３三の歩をねらってみるにゃ',
        squares: ['3c'],
      },
      solution: ['8h3c+', '7c7d', '2h7h', '5c5d', '7h7d', '5d5e', '3c5e'],
      review: '大駒は遠くの駒も取れるにゃ。取ったあとの位置から、次にねらう駒も見ておくにゃ。',
    },
  },
  {
    chapter: 2,
    file: 'oute-tsumi-course',
    lessonKey: 'ag:王手と詰み/はじめての一局/駒猫と対局してみよう',
    placement: 'replaceLast',
    sfen: '4k4/9/9/9/9/9/9/9/4K4 b R2G 1',
    content: {
      title: '駒猫の玉を詰まそう',
      intro:
        'さあ、駒猫と対局するにゃ！持ち駒の飛車と金で、駒猫の玉を詰ましてみるにゃ。駒猫は玉だけ動かすにゃ。',
      playerSide: 'sente',
      goal: { type: 'mate' },
      maxMoves: 12,
      cpuLevel: 'hajimete',
      cpuPieces: ['ou'],
      hint: {
        text: '飛車を打って玉の逃げ道をふさいでから、金を玉の前に打つにゃ',
      },
      solution: ['R*7b', '5a4a', 'G*4b'],
      review:
        '飛車で逃げ道をふさぎ、金で詰ましたにゃ。本当の対局も、最後はこうして玉を詰ますにゃ。「ありがとうございました」にゃ！',
    },
  },
  {
    chapter: 3,
    file: 'son-wo-shinai-course',
    lessonKey: 'ag:損をしない/いろいろな両取りと受け/両取りのまとめ',
    placement: 'append',
    sfen: 'lnsgkgs1l/1r5b1/ppppppppp/9/9/9/PPPPPP1PP/1B3G1R1/LNSGK1SNL w Pn 1',
    content: {
      title: '桂の両取りで駒得しよう',
      intro: 'あなたは後手にゃ。持ち駒の桂で両取りをかけて、駒得してみるにゃ！',
      playerSide: 'gote',
      goal: { type: 'capture', material: 2 },
      maxMoves: 8,
      cpuLevel: 'hajimete',
      hint: {
        text: '桂は2つ先のマスに跳ぶにゃ。２八の飛車と４八の金に、いっぺんに跳べるマスはどこかにゃ？',
        squares: ['2h', '4h'],
      },
      solution: ['N*3f', '2h3h', '3f4h+', '3i4h'],
      review:
        '飛車と金の両取りで、どちらかは取れるにゃ。取り返されても、桂より金のほうが高いから駒得にゃ。',
    },
  },
  {
    chapter: 4,
    file: 'joban-sakusen-course',
    lessonKey: 'ag:序盤と作戦/美濃囲いと舟囲い/美濃と舟をくらべる',
    placement: 'append',
    sfen: 'lnsgkgsnl/5r1b1/ppppp2pp/5pp2/9/2P4P1/PP1PPPP1P/1B5R1/LNSGKGSNL w - 1',
    content: {
      title: '美濃囲いを作ろう',
      intro:
        'あなたは後手で、四間飛車にしたところにゃ。玉を８二、銀を７二に動かして、片美濃囲いを作るにゃ！',
      playerSide: 'gote',
      goal: {
        type: 'shape',
        placements: [
          { piece: 'ou', square: '8b' },
          { piece: 'gin', square: '7b' },
          { piece: 'kin', square: '6a' },
        ],
      },
      maxMoves: 12,
      cpuLevel: 'hajimete',
      cpuPieces: ['fu', 'gin', 'kin', 'ou'],
      hint: {
        text: '玉は５一→６二→７一→８二と動かすにゃ。銀は玉の通り道をあけるように７二へ',
        squares: ['8b', '7b', '6a'],
      },
      solution: ['5a6b', '2f2e', '7a7b', '9g9f', '6b7a', '2e2d', '7a8b'],
      review: '玉８二・銀７二・金６一が片美濃囲いにゃ。飛車と玉が離れて、玉が固くなったにゃ。',
    },
  },
  {
    chapter: 5,
    file: 'chuban-course',
    lessonKey: 'ag:中盤の戦い方/駒得の技/駒得の技のまとめ',
    placement: 'append',
    sfen: 'ln3gsnl/1rsg1k1b1/ppp1ppppp/3p5/9/9/PPPPPPPPP/1B5R1/LNSGKG1NL b S 1',
    content: {
      title: '持ち駒の銀で両取り',
      intro:
        '持ち駒の銀を使って、駒猫の駒をいっぺんにねらうにゃ！取ったあとに取り返されないかも見るにゃ。',
      playerSide: 'sente',
      goal: { type: 'capture', material: 3 },
      // 10手では、はじめて役の達成が7割に届かなかった（67%）。14手で7割台（77%前後）
      maxMoves: 14,
      cpuLevel: 'hajimete',
      hint: {
        text: '銀はななめ後ろにも動けるにゃ。８二の飛車と６二の金を、両方ねらえるマスはどこかにゃ？',
        squares: ['8b', '6b'],
      },
      solution: ['S*7a', '8b9b', '7a6b+', '4b3b'],
      review: '銀のななめ後ろの利きで両取りにゃ。飛車が逃げても、金がただで取れたにゃ。',
    },
  },
  {
    chapter: 6,
    file: 'shuban-course',
    lessonKey: 'ag:終盤の勝ち方/寄せの考え方/詰めろと必至',
    placement: 'append',
    sfen: 'lk7/9/pp7/9/9/9/9/9/K8 b RGS 1',
    content: {
      title: '逃げ道をふさいで寄せよう',
      intro:
        '駒猫の玉は隅にいるにゃ。王手ばかりでなく、逃げ道をふさいでから詰ますにゃ！こんどの駒猫は「やさしい」にゃ。',
      playerSide: 'sente',
      goal: { type: 'mate' },
      maxMoves: 10,
      cpuLevel: 'yasashii',
      hint: {
        text: '王手をかけなくてもいいにゃ。飛車を打って、玉のまわりのマスをふさいでみるにゃ',
        squares: ['8b', '7b', '7a'],
      },
      solution: ['R*4b', '8a7a', 'G*7b'],
      review:
        '飛車で逃げ道をふさぐと、王手でなくても次に詰む形（詰めろ）になるにゃ。寄せは逃げ道から考えるにゃ。',
    },
  },
  {
    chapter: 7,
    file: 'senpo-course',
    lessonKey: 'ag:戦法/居飛車で振り飛車と戦う/振り飛車と戦うまとめ',
    placement: 'append',
    sfen: 'ln3gsnl/1r2g1kb1/p1ppppppp/9/9/1s3P3/PPPPP1PPP/1BSRG1SK1/LN3G1NL w p 1',
    content: {
      title: '棒銀で龍を作ろう',
      intro:
        'あなたは後手で、居飛車の棒銀で攻めているところにゃ。飛車を敵陣に成りこませて、龍を作るにゃ！',
      playerSide: 'gote',
      goal: { type: 'reach', piece: 'hi', squares: GOTE_ZONE_LEFT, promote: true },
      maxMoves: 10,
      cpuLevel: 'hajimete',
      hint: {
        text: '銀で８七の歩を取ると、駒猫は取り返すにゃ。そのあとの飛車の通り道を見るにゃ',
        squares: ['8g'],
      },
      solution: ['8f8g', '7h8g', '8b8g+', '1g1f'],
      review: '銀を捨てても、飛車が成りこめば大きな得にゃ。棒銀のねらいはこれにゃ。',
    },
  },
]

// =============================================================================
// コースの JSON に足す
// =============================================================================

interface ExportProblem {
  order: number
  type?: string
  content?: unknown
  [key: string]: unknown
}
interface ExportLesson {
  key?: string
  problems: ExportProblem[]
}
interface ExportCourse {
  sections: { lessons: ExportLesson[] }[]
}

/** 対局のステップ（lessonFullExport の問題） */
export function matchToExport(spec: LessonMatchSpec, order: number) {
  return {
    order,
    sfen: spec.sfen,
    playerTurn: matchSideToPlayerTurn(spec.content.playerSide),
    // 古いアプリは知らない種類を「指す」として読み、手順がないのでとばす
    moveTree: [],
    instruction: '',
    explanation: '',
    type: 'match',
    content: spec.content,
  }
}

/**
 * file の JSON（lessonFullExport）に、そのファイルの対局を足した新しい JSON を返す。
 * 足すレッスンが見つからなければエラー（key が変わったら、ここを直す）
 */
export function withMatches<T>(file: string, data: T, specs = LESSON_MATCHES): T {
  const mine = specs.filter((s) => s.file === file)
  if (mine.length === 0) return data
  const copy = structuredClone(data) as T & { items: ExportCourse[] }
  const lessons = copy.items.flatMap((c) => c.sections.flatMap((s) => s.lessons))
  for (const spec of mine) {
    const lesson = lessons.find((l) => l.key === spec.lessonKey)
    if (!lesson) throw new Error(`対局を足すレッスンがありません: ${spec.lessonKey}（${file}）`)
    const title = spec.content.title
    const same = lesson.problems.findIndex(
      (p) => p.type === 'match' && (p.content as { title?: string } | null)?.title === title,
    )
    let problems = lesson.problems
    if (same >= 0) {
      problems = problems.filter((_, i) => i !== same)
    } else if (spec.placement === 'replaceLast') {
      problems = problems.slice(0, -1)
    }
    problems = [...problems, matchToExport(spec, 0)]
    lesson.problems = problems.map((p, i) => ({ ...p, order: i + 1 }))
  }
  return copy
}
