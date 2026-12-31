/**
 * レッスンの上書き取り込みで、DB にある項目と取り込む項目を対応づける
 *
 * 上書きでもセクション・レッスンの ID を変えないために使う。
 * 学習記録（LessonRecord.lessonId）やご意見（Feedback.lessonId）はレッスンの ID を
 * 外部キーなしで持っているので、ID が変わると「完了したレッスン」やロックの状態が消える。
 *
 * 対応づけの順:
 * 0. key が同じもの（変わらない目印。docs/designs/admin-safety.md）
 * 1. タイトルが同じもの（DB 側・取り込む側の両方でそのタイトルが1つだけのとき）
 * 2. 残りのうち、順番（order）が同じもの
 * 3. どちらにもない → 新しく作る（DB 側で余ったものは消す）
 *
 * 1・2（名前・順番での照らし合わせ）は、key がない今までのファイルのため。ただし
 * - DB 側で、その key を取り込むファイルのどこかが使っている（claimedKeys）ものは選ばない
 * - 取り込む側で、その key が DB（別の場所・消したレッスンの控え）にある（knownKeys）ものは選ばない
 * （別のものに取りちがえて、目印がずれるのを防ぐ）
 */

export interface ExistingItem {
  id: string
  order: number
  title: string
  key?: string
}

export interface IncomingItem {
  order: number
  title: string
  key?: string
}

export interface MatchOptions {
  /** 取り込むファイルが使っている key（DB 側でこの key を持つものは名前・順番では選ばない） */
  claimedKeys?: ReadonlySet<string>
  /** DB のどこかにある key（取り込む側でこの key を持つものは名前・順番では照らし合わせない） */
  knownKeys?: ReadonlySet<string>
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

export function matchItems(
  existing: ExistingItem[],
  incoming: IncomingItem[],
  options: MatchOptions = {},
): MatchResult {
  const matchedIds: (string | null)[] = incoming.map(() => null)
  const used = new Set<string>()

  // 0. key
  const existingByKey = new Map(existing.flatMap((e) => (e.key ? [[e.key, e] as const] : [])))
  incoming.forEach((item, i) => {
    const found = item.key ? existingByKey.get(item.key) : undefined
    if (found && !used.has(found.id)) {
      matchedIds[i] = found.id
      used.add(found.id)
    }
  })

  // 名前・順番で選んでよいもの
  const claimed = options.claimedKeys ?? new Set<string>()
  const known = options.knownKeys ?? new Set<string>()
  const pool = existing.filter((e) => !used.has(e.id) && !(e.key && claimed.has(e.key)))
  const canFallback = (item: IncomingItem, i: number) =>
    matchedIds[i] === null && !(item.key && known.has(item.key))

  // 1. タイトル（両方で1つだけのとき）
  const existingTitleCount = countTitles(existing)
  const incomingTitleCount = countTitles(incoming)
  const poolByTitle = new Map(pool.map((e) => [e.title, e]))
  incoming.forEach((item, i) => {
    if (!canFallback(item, i)) return
    if (existingTitleCount.get(item.title) !== 1 || incomingTitleCount.get(item.title) !== 1) {
      return
    }
    const found = poolByTitle.get(item.title)
    if (found && !used.has(found.id)) {
      matchedIds[i] = found.id
      used.add(found.id)
    }
  })

  // 2. 順番
  incoming.forEach((item, i) => {
    if (!canFallback(item, i)) return
    const found = pool.find((e) => e.order === item.order && !used.has(e.id))
    if (found) {
      matchedIds[i] = found.id
      used.add(found.id)
    }
  })

  const unusedIds = existing.filter((e) => !used.has(e.id)).map((e) => e.id)
  return { matchedIds, unusedIds }
}
