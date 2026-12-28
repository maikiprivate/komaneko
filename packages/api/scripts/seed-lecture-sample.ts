/**
 * 座学のステップ（説明・クイズ）を試すための小さなサンプルのレッスンを、ローカルの DB に入れる
 *
 * 中身: コース「座学のサンプル」> セクション「美濃囲いを知る」> 2レッスン
 *   1. 美濃囲いの形と特徴: 説明3枚 → クイズ2問 → 指す問題1問（ハートを使う）
 *   2. 美濃囲いのおさらい: 説明1枚 → クイズ1問（指す問題なし。ハートを使わない）
 *
 * 使用方法:
 *   pnpm seed:lecture-sample            # 入れる（同じ名前のコースがあれば消して入れ直す）
 *   pnpm seed:lecture-sample --remove   # 消すだけ
 *
 * 本番には入れない: DATABASE_URL が localhost の komaneko_dev のときだけ動く。
 */

import 'dotenv/config'
import { parseArgs } from 'node:util'

import {
  type QuizStepContent,
  type SlideStepContent,
  validateLessonStepContent,
  validateMoveTree,
} from '@komaneko/shared'
import { Prisma, PrismaClient } from '@prisma/client'

const COURSE_TITLE = '座学のサンプル'
const ALLOWED_DATABASE = 'komaneko_dev'

/** 美濃囲い（先手。筋5〜1・段6〜9） */
const MINO_SFEN = '9/9/9/9/9/4P4/5PPPP/4G1SK1/5G1NL b - 1'
/** 玉が３八にいる（２八に寄れば美濃囲い） */
const BEFORE_MINO_SFEN = '9/9/9/9/9/4P4/5PPPP/4G1K2/5GSNL b - 1'
const EMPTY_SFEN = '9/9/9/9/9/9/9/9/9 b - 1'
const MINO_RANGE = { fileMin: 1, fileMax: 5, rankMin: 6, rankMax: 9 }

type SampleStep =
  | { type: 'slide'; content: SlideStepContent }
  | { type: 'quiz'; content: QuizStepContent }
  | {
      type: 'move'
      sfen: string
      moveTree: string[][]
      instruction: string
      explanation: string
    }

const LESSONS: { title: string; steps: SampleStep[] }[] = [
  {
    title: '美濃囲いの形と特徴',
    steps: [
      {
        type: 'slide',
        content: {
          title: '囲いってなに？',
          body: '王様のまわりを金や銀で固めて、攻められにくくした形を「囲い」と言うにゃ。戦いが始まる前に、まず王様を囲うのが大事なんだにゃ。',
        },
      },
      {
        type: 'slide',
        content: {
          title: '美濃囲いは、この形',
          body: '玉を右の端に寄せて、金2枚と銀1枚でくっつけて守るにゃ。横から攻められても、なかなか崩れないのが強いところだにゃ。',
          diagram: {
            sfen: MINO_SFEN,
            range: MINO_RANGE,
            highlights: [
              { square: '2h', tone: 'strong' },
              { square: '3h', tone: 'soft' },
              { square: '4i', tone: 'soft' },
              { square: '5h', tone: 'soft' },
            ],
          },
        },
      },
      {
        type: 'slide',
        content: {
          title: '弱いところもある',
          body: '美濃囲いは、玉の頭（２筋）と端（１筋）から歩で攻められると弱いにゃ。相手がこっちに歩を伸ばしてきたら、気をつけるんだにゃ。',
          diagram: {
            sfen: MINO_SFEN,
            range: MINO_RANGE,
            highlights: [
              { square: '1g', tone: 'soft' },
              { square: '2g', tone: 'soft' },
              { square: '2h', tone: 'strong' },
            ],
            arrows: [
              { from: '1f', to: '1g' },
              { from: '2f', to: '2g' },
            ],
          },
        },
      },
      {
        type: 'quiz',
        content: {
          question: 'この囲いの名前は？',
          diagram: { sfen: MINO_SFEN, range: MINO_RANGE },
          choices: ['美濃囲い', '舟囲い', '矢倉', '穴熊'],
          answerIndex: 0,
          explanation: '玉が２八にいて、金2枚と銀1枚がくっついて守るのが美濃囲いにゃ。',
        },
      },
      {
        type: 'quiz',
        content: {
          question: '美濃囲いが弱いのは、どこから攻められたとき？',
          diagram: {
            sfen: MINO_SFEN,
            range: MINO_RANGE,
            highlights: [{ square: '2h', tone: 'strong' }],
          },
          choices: ['横から', '玉の頭と端から'],
          answerIndex: 1,
          explanation: '横には強いけど、玉の頭（２筋）と端（１筋）の歩の攻めには弱いんだにゃ。',
        },
      },
      {
        type: 'move',
        sfen: BEFORE_MINO_SFEN,
        moveTree: [['3h2h']],
        instruction: '玉を２八に寄せて、美濃囲いを完成させるにゃ！',
        explanation: '玉が２八に入って、美濃囲いの完成にゃ！',
      },
    ],
  },
  {
    title: '美濃囲いのおさらい',
    steps: [
      {
        type: 'slide',
        content: {
          title: 'おさらい',
          body: '美濃囲いは、横からの攻めに強くて、早く組める囲いにゃ。振り飛車でよく使うんだにゃ。',
          diagram: { sfen: MINO_SFEN, range: MINO_RANGE },
        },
      },
      {
        type: 'quiz',
        content: {
          question: '美濃囲いで、玉がいるマスは？',
          diagram: { sfen: MINO_SFEN, range: MINO_RANGE },
          choices: ['２八', '５九', '７八'],
          answerIndex: 0,
          explanation: '玉は右の端に近い２八にいるにゃ。',
        },
      },
    ],
  },
]

/** ローカルの komaneko_dev だけを許す */
function assertLocalDevDatabase(): void {
  const raw = process.env.DATABASE_URL
  if (!raw) throw new Error('DATABASE_URL がありません')
  const url = new URL(raw)
  const database = url.pathname.replace(/^\//, '')
  const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (!isLocal || database !== ALLOWED_DATABASE) {
    throw new Error(
      `ローカルの ${ALLOWED_DATABASE} だけに入れます（いまは ${url.hostname}/${database}）`,
    )
  }
}

/** 入れる前に中身を検査する（管理画面・取り込みと同じ規則） */
function validateSteps(): void {
  const errors: string[] = []
  for (const lesson of LESSONS) {
    lesson.steps.forEach((step, i) => {
      const label = `${lesson.title} ${i + 1}: `
      const messages =
        step.type === 'move'
          ? validateMoveTree(step.moveTree)
          : validateLessonStepContent(step.type, step.content)
      errors.push(...messages.map((m) => label + m))
    })
  }
  if (errors.length > 0) throw new Error(`サンプルの中身が正しくありません:\n${errors.join('\n')}`)
}

async function main() {
  const { values } = parseArgs({ options: { remove: { type: 'boolean', default: false } } })
  assertLocalDevDatabase()
  validateSteps()

  const prisma = new PrismaClient()
  try {
    const removed = await prisma.course.deleteMany({ where: { title: COURSE_TITLE } })
    if (removed.count > 0) console.log(`「${COURSE_TITLE}」を消しました（${removed.count}件）`)
    if (values.remove) return

    const max = await prisma.course.aggregate({ _max: { order: true } })
    const course = await prisma.course.create({
      data: {
        order: (max._max.order ?? 0) + 1,
        title: COURSE_TITLE,
        description: '説明・クイズ・指す問題を混ぜたレッスンの動作確認用',
        status: 'published',
        sections: {
          create: [
            {
              order: 1,
              title: '美濃囲いを知る',
              lessons: {
                create: LESSONS.map((lesson, lessonIndex) => ({
                  order: lessonIndex + 1,
                  title: lesson.title,
                  problems: {
                    create: lesson.steps.map((step, stepIndex) =>
                      step.type === 'move'
                        ? {
                            order: stepIndex + 1,
                            type: 'move',
                            sfen: step.sfen,
                            moveTree: step.moveTree,
                            instruction: step.instruction,
                            explanation: step.explanation,
                            content: Prisma.DbNull,
                          }
                        : {
                            order: stepIndex + 1,
                            type: step.type,
                            // 盤の図の局面（なければ空の盤）。アプリは content.diagram を使う
                            sfen: step.content.diagram?.sfen ?? EMPTY_SFEN,
                            moveTree: [],
                            content: step.content as unknown as Prisma.InputJsonValue,
                          },
                    ),
                  },
                })),
              },
            },
          ],
        },
      },
      include: { sections: { include: { lessons: { include: { problems: true } } } } },
    })

    const lessons = course.sections.flatMap((s) => s.lessons)
    console.log(`「${COURSE_TITLE}」を入れました（コース ${course.id}）`)
    for (const lesson of lessons) {
      console.log(`  - ${lesson.title}: ${lesson.problems.length}ステップ（${lesson.id}）`)
    }
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
