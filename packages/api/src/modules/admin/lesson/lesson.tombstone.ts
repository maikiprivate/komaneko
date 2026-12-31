/**
 * 消したレッスンの控え（LessonTombstone）
 *
 * レッスンを消すとき（レッスン・セクション・コースの削除、上書きの取り込みで消えるもの）に、
 * ID と key を控えておく。あとで同じ key のレッスンを取り込むと、控えの ID で作り直すので、
 * ID で持っている学習記録（lesson_records）・ご意見（feedbacks）がそのまま戻る。
 * 設計: docs/designs/admin-safety.md の「取り込み直しで記録を戻す」
 */

import type { Prisma } from '@prisma/client'

import type { PrismaClientOrTx } from '../../../db/client.js'

/** 消す前に、対象のレッスンの ID と key を控える（同じ key の控えがあれば新しいほうで置きかえる） */
export async function tombstoneLessons(
  client: PrismaClientOrTx,
  where: Prisma.LessonWhereInput,
): Promise<number> {
  const lessons = await client.lesson.findMany({ where, select: { id: true, key: true } })
  if (lessons.length === 0) return 0
  await client.lessonTombstone.deleteMany({
    where: {
      OR: [
        { key: { in: lessons.map((l) => l.key) } },
        { lessonId: { in: lessons.map((l) => l.id) } },
      ],
    },
  })
  await client.lessonTombstone.createMany({
    data: lessons.map((l) => ({ lessonId: l.id, key: l.key })),
  })
  return lessons.length
}

/** key ごとの、控えてある ID（取り込みで作り直すときに使う） */
export async function findTombstonesByKeys(
  client: PrismaClientOrTx,
  keys: string[],
): Promise<Map<string, string>> {
  if (keys.length === 0) return new Map()
  const rows = await client.lessonTombstone.findMany({
    where: { key: { in: keys } },
    select: { key: true, lessonId: true },
  })
  return new Map(rows.map((r) => [r.key, r.lessonId]))
}

/** 作り直したレッスンの控えを消す */
export async function clearTombstones(
  client: PrismaClientOrTx,
  lessonIds: string[],
): Promise<void> {
  if (lessonIds.length === 0) return
  await client.lessonTombstone.deleteMany({ where: { lessonId: { in: lessonIds } } })
}
