/**
 * 出力のコースの JSON に、駒猫との対局（matches.ts）を足す（作り直さずに。何度かけても同じ）
 *
 * 使い方（packages/admin で実行）:
 *   pnpm add:matches
 *   pnpm add:matches -- --out scripts/lesson-autogen/output
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { LESSON_MATCHES, withMatches } from './matches'

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: { out: { type: 'string', default: 'scripts/lesson-autogen/output' } },
})

for (const file of new Set(LESSON_MATCHES.map((m) => m.file))) {
  const path = join(values.out as string, `${file}.json`)
  const data = JSON.parse(readFileSync(path, 'utf8'))
  writeFileSync(path, `${JSON.stringify(withMatches(file, data), null, 2)}\n`)
  const titles = LESSON_MATCHES.filter((m) => m.file === file).map((m) => m.content.title)
  console.log(`${path}: ${titles.join('、')}`)
}
