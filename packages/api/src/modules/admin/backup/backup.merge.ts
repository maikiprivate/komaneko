/**
 * レッスンの上書き取り込みで、DB にある項目と取り込む項目を対応づける
 *
 * 上書きでもセクション・レッスンの ID を変えないために使う。
 * 学習記録（LessonRecord.lessonId）やご意見（Feedback.lessonId）はレッスンの ID を
 * 外部キーなしで持っているので、ID が変わると「完了したレッスン」やロックの状態が消える。
 *
 * 対応づけの順:
 * 1. タイトルが同じもの（DB 側・取り込む側の両方でそのタイトルが1つだけのとき）
 * 2. 残りのうち、順番（order）が同じもの
 * 3. どちらにもない → 新しく作る（DB 側で余ったものは消す）
 */

export interface ExistingItem {
  id: string
  order: number
  title: string
}

export interface IncomingItem {
  order: number
  title: string
}

export interface MatchResult {
  /** 取り込む項目ごとの、使う DB の ID（新しく作るときは null） */
  matchedIds: (string | null)[]
  /** どれにも対応しなかった DB の ID（消す） */
  unusedIds: string[]
}

function countTitles(items: { title: string }[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const item of items) {
    counts.set(item.title, (counts.get(item.title) ?? 0) + 1)
  }
  return counts
}

export function matchItems(existing: ExistingItem[], incoming: IncomingItem[]): MatchResult {
  const matchedIds: (string | null)[] = incoming.map(() => null)
  const used = new Set<string>()

  // 1. タイトル（両方で1つだけのとき）
  const existingTitleCount = countTitles(existing)
  const incomingTitleCount = countTitles(incoming)
  const existingByTitle = new Map(existing.map((e) => [e.title, e]))
  incoming.forEach((item, i) => {
    if (existingTitleCount.get(item.title) !== 1 || incomingTitleCount.get(item.title) !== 1) {
      return
    }
    const found = existingByTitle.get(item.title)
    if (found && !used.has(found.id)) {
      matchedIds[i] = found.id
      used.add(found.id)
    }
  })

  // 2. 順番
  incoming.forEach((item, i) => {
    if (matchedIds[i] !== null) return
    const found = existing.find((e) => e.order === item.order && !used.has(e.id))
    if (found) {
      matchedIds[i] = found.id
      used.add(found.id)
    }
  })

  const unusedIds = existing.filter((e) => !used.has(e.id)).map((e) => e.id)
  return { matchedIds, unusedIds }
}
