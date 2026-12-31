/**
 * 自動生成のコース・セクション・レッスンに、決まった key（変わらない目印）を付ける
 *
 * 取り込み（管理画面のバックアップ）は key で照らし合わせるので、作り直したファイルを取り込んでも
 * 同じレッスンは同じ ID のまま中身だけ入れ替わり、消したレッスンも同じ key で取り込めば記録が戻る。
 * 設計: docs/designs/admin-safety.md の「取り込み直しで記録を戻す」
 *
 * key はタイトルから作る（同じシードでなくても、同じタイトルなら同じ key）:
 *   コース     ag:<コース>
 *   セクション ag:<コース>/<セクション>
 *   レッスン   ag:<コース>/<セクション>/<レッスン>
 * 同じ名前が2つあれば、2つ目から #2, #3 … を付ける。
 * タイトルを変えると key も変わるが、取り込みは知らない key を今までどおり名前・順番で照らし合わせ、
 * いまのレッスンに新しい key を付けるので、順番が同じなら記録はそのまま。
 */

import type { LessonFullExport } from './generator'

export const AUTOGEN_KEY_PREFIX = 'ag:'

function uniqueKey(base: string, used: Set<string>): string {
  let key = base
  for (let n = 2; used.has(key); n++) key = `${base}#${n}`
  used.add(key)
  return key
}

/** すべてのコース・セクション・レッスンに key を付けたコピーを返す（key を先頭に置く） */
export function withStableKeys(data: LessonFullExport): LessonFullExport {
  const used = new Set<string>()
  return {
    ...data,
    items: data.items.map((course) => {
      const courseKey = uniqueKey(`${AUTOGEN_KEY_PREFIX}${course.title}`, used)
      return {
        key: courseKey,
        ...course,
        sections: course.sections.map((section) => {
          const sectionKey = uniqueKey(`${courseKey}/${section.title}`, used)
          return {
            key: sectionKey,
            ...section,
            lessons: section.lessons.map((lesson) => ({
              key: uniqueKey(`${sectionKey}/${lesson.title}`, used),
              ...lesson,
            })),
          }
        }),
      }
    }),
  }
}
