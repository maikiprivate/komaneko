/**
 * 駒塾レッスン自動生成スクリプト（試作）
 *
 * 使い方（packages/admin で実行）:
 *   pnpm generate:lesson -- --seed 42
 *   pnpm generate:lesson -- --seed 42 --out scripts/lesson-autogen/output
 *
 * 出力:
 *   <out>/kin-lesson.json       … 「金の動き」。管理画面のバックアップのアップロードで取り込める lessonFullExport
 *   <out>/kin-lesson.md         … 盤面図・指示文・正解手のレポート
 *   <out>/advanced-lesson.json  … 「手筋と囲い」（手筋3レッスン・囲い2レッスン）
 *   <out>/advanced-lesson.md
 *   <out>/minimum-course.json   … 最小コース「駒の動かし方」（15レッスン・88問）
 *   <out>/minimum-course.md
 *   <out>/winning-course.json   … 応用コース「勝ち方の基本」（6レッスン・30問。最小コースの次）
 *   <out>/winning-course.md
 *   <out>/castle-course.json    … コース「囲いを覚えよう」（13レッスン。座学42ステップ・指す問題29問。勝ち方の基本の次）
 *   <out>/castle-course.md
 *   <out>/koma-rules-course.json … コース「駒とルール」（入門 第1章。10ユニット・54レッスン。説明・クイズ・指す問題を混ぜる。応用・実戦は patterns/komaRulesBank.json）
 *   <out>/koma-rules-course.md   … 中身の一覧（ユニット・レッスン・ステップ数・座学の文章・盤面図）
 *   <out>/oute-tsumi-course.json … コース「王手と詰み」（入門 第2章。5ユニット・25レッスン。説明・クイズ・指す問題を混ぜる）
 *   <out>/oute-tsumi-course.md
 *   <out>/son-wo-shinai-course.json … コース「損をしない」（入門 第3章。5ユニット・25レッスン＋おさらい3つ）
 *   <out>/son-wo-shinai-course.md
 *   <out>/joban-sakusen-course.json … コース「序盤と作戦」（入門 第4章。4ユニット・20レッスン＋おさらい3つ）
 *   <out>/joban-sakusen-course.md
 *   <out>/chuban-course.json … コース「中盤の戦い方」（入門 第5章。5ユニット・21レッスン＋おさらい3つ）
 *   <out>/chuban-course.md
 *   <out>/shuban-course.json … コース「終盤の勝ち方」（入門 第6章。5ユニット・25レッスン＋おさらい2つ）
 *   <out>/shuban-course.md
 *   <out>/senpo-course.json … コース「戦法」（入門 第7章。6ユニット・29レッスン＋おさらい4つ）
 *   <out>/senpo-course.md
 *   <out>/skip-test.json … 飛び級テストの問題（第1〜3章。1章36問）。管理画面の「飛び級」から取り込む skipTestExport
 *   <out>/skip-test.md
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { generateCourse, generateLesson } from './generator'
import { withMatches } from './matches'
import { advancedCourse } from './patterns/advanced'
import { castleCourse } from './patterns/castleCourse'
import { chubanCourse } from './patterns/chuban'
import { jobanSakusenCourse } from './patterns/jobanSakusen'
import { kinLesson } from './patterns/kin'
import { komaRulesCourse } from './patterns/komaRules'
import { minimumCourse } from './patterns/minimum'
import { outeTsumiCourse } from './patterns/outeTsumi'
import { senpoCourse } from './patterns/senpo'
import { shubanCourse } from './patterns/shuban'
import { sonWoShinaiCourse } from './patterns/sonWoShinai'
import { winningCourse } from './patterns/winning'
import { renderCourseReport, renderMixedCourseReport, renderReport } from './report'
import { createRng } from './rng'
import { buildSkipTestPools, renderSkipTestReport, toSkipTestExport } from './skipTest'
import { withSoundness } from './soundness'
import { withStableKeys } from './stableKeys'
import { validateExport, validateSkipTestExport } from './validate'

const { values } = parseArgs({
  // `pnpm generate:lesson -- --seed 1` の `--` を読み飛ばす
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    seed: { type: 'string', default: '42' },
    out: { type: 'string', default: 'scripts/lesson-autogen/output' },
    // 作り直すコースだけ（例: --only shuban,senpo。skip は飛び級テストで、komaRules・outeTsumi・sonWoShinai も作る）。
    // 作らないコースのファイルはそのまま残す
    only: { type: 'string' },
  },
})

const seed = Number(values.seed)
if (!Number.isInteger(seed)) {
  console.error(`--seed は整数で指定してください: ${values.seed}`)
  process.exit(1)
}

// exportedAt も固定し、同じシードなら出力ファイルが完全に一致するようにする
// 入門 第1〜6章と飛び級テストは、問題の確かめ（soundness.ts）に通る問題だけを出す
const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const only = values.only ? new Set((values.only as string).split(',')) : null
if (only?.has('skip')) for (const c of ['komaRules', 'outeTsumi', 'sonWoShinai']) only.add(c)
const want = (name: string) => !only || only.has(name)
/** 作らないコースは空のコース（書き出さない） */
const EMPTY = { data: { items: [] }, lessons: [] } as unknown as ReturnType<typeof generateCourse>
const course = (name: string, spec: Parameters<typeof generateCourse>[0], sound = false) =>
  !want(name)
    ? EMPTY
    : sound
      ? withSoundness(() => generateCourse(spec, createRng(seed), EXPORTED_AT))
      : generateCourse(spec, createRng(seed), EXPORTED_AT)
const { data, problems } = generateLesson(kinLesson, createRng(seed), EXPORTED_AT)
const advanced = course('advanced', advancedCourse)
const minimum = course('minimum', minimumCourse)
const winning = course('winning', winningCourse)
const castle = course('castle', castleCourse)
const komaRules = course('komaRules', komaRulesCourse, true)
const outeTsumi = course('outeTsumi', outeTsumiCourse, true)
const sonWoShinai = course('sonWoShinai', sonWoShinaiCourse, true)
const jobanSakusen = course('jobanSakusen', jobanSakusenCourse, true)
const chuban = course('chuban', chubanCourse, true)
const shuban = course('shuban', shubanCourse, true)
const senpo = course('senpo', senpoCourse, true)

// 飛び級テスト: 章のコースと同じシードで作ったレッスンの局面を避ける
const courseBySpec = new Map([
  [komaRulesCourse, komaRules],
  [outeTsumiCourse, outeTsumi],
  [sonWoShinaiCourse, sonWoShinai],
])
const skipPools = want('skip')
  ? withSoundness(() => buildSkipTestPools(seed, (spec) => courseBySpec.get(spec.course)))
  : null
const skipExport = skipPools ? toSkipTestExport(skipPools, EXPORTED_AT) : null

const check = (name: string, f: () => string[]) => (want(name) ? f() : [])
const errors = [
  ...validateExport(data),
  ...check('advanced', () => validateExport(advanced.data)),
  ...check('minimum', () => validateExport(minimum.data, minimumCourse)),
  ...check('winning', () => validateExport(winning.data, winningCourse)),
  ...check('castle', () => validateExport(castle.data, castleCourse)),
  ...check('komaRules', () => validateExport(komaRules.data, komaRulesCourse)),
  ...check('outeTsumi', () => validateExport(outeTsumi.data, outeTsumiCourse)),
  ...check('sonWoShinai', () => validateExport(sonWoShinai.data, sonWoShinaiCourse)),
  ...check('jobanSakusen', () => validateExport(jobanSakusen.data, jobanSakusenCourse)),
  ...check('chuban', () => validateExport(chuban.data, chubanCourse)),
  ...check('shuban', () => validateExport(shuban.data, shubanCourse)),
  ...check('senpo', () => validateExport(senpo.data, senpoCourse)),
  ...(skipExport ? validateSkipTestExport(skipExport) : []),
]
if (errors.length > 0) {
  console.error('検証エラー:')
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}

const outDir = values.out as string
mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'kin-lesson.json'), `${JSON.stringify(withStableKeys(data), null, 2)}\n`)
writeFileSync(join(outDir, 'kin-lesson.md'), renderReport(kinLesson, problems, seed))
/** コースの JSON と中身の一覧を書く（--only で作らなかったコースは書かない） */
const write = (name: string, file: string, json: unknown, md: () => string) => {
  if (!want(name)) return
  // 駒猫との対局（手で決めたもの。matches.ts）を足す
  writeFileSync(
    join(outDir, `${file}.json`),
    `${JSON.stringify(withMatches(file, json), null, 2)}\n`,
  )
  writeFileSync(join(outDir, `${file}.md`), md())
}
write('advanced', 'advanced-lesson', withStableKeys(advanced.data), () =>
  renderCourseReport(advancedCourse, advanced.lessons, seed),
)
write('minimum', 'minimum-course', withStableKeys(minimum.data), () =>
  renderCourseReport(minimumCourse, minimum.lessons, seed),
)
write('winning', 'winning-course', withStableKeys(winning.data), () =>
  renderCourseReport(winningCourse, winning.lessons, seed),
)
write('castle', 'castle-course', withStableKeys(castle.data), () =>
  renderCourseReport(castleCourse, castle.lessons, seed),
)
write('komaRules', 'koma-rules-course', withStableKeys(komaRules.data), () =>
  renderMixedCourseReport(komaRulesCourse, komaRules.lessons, seed),
)
write('outeTsumi', 'oute-tsumi-course', withStableKeys(outeTsumi.data), () =>
  renderMixedCourseReport(outeTsumiCourse, outeTsumi.lessons, seed),
)
write('sonWoShinai', 'son-wo-shinai-course', withStableKeys(sonWoShinai.data), () =>
  renderMixedCourseReport(sonWoShinaiCourse, sonWoShinai.lessons, seed),
)
write('jobanSakusen', 'joban-sakusen-course', withStableKeys(jobanSakusen.data), () =>
  renderMixedCourseReport(jobanSakusenCourse, jobanSakusen.lessons, seed),
)
write('chuban', 'chuban-course', withStableKeys(chuban.data), () =>
  renderMixedCourseReport(chubanCourse, chuban.lessons, seed),
)
write('shuban', 'shuban-course', withStableKeys(shuban.data), () =>
  renderMixedCourseReport(shubanCourse, shuban.lessons, seed),
)
write('senpo', 'senpo-course', withStableKeys(senpo.data), () =>
  renderMixedCourseReport(senpoCourse, senpo.lessons, seed),
)
if (skipExport && skipPools)
  write('skip', 'skip-test', skipExport, () => renderSkipTestReport(skipPools, seed))

console.log(`seed=${seed}: 検証に通りました → ${outDir}`)
for (const [i, p] of problems.entries()) {
  console.log(
    `  金の動き 問${i + 1} [${p.patternId}] 試行${p.attempts}回 / 正解${p.moveTree.length}通り / ${p.sfen}`,
  )
}
for (const lesson of [
  ...advanced.lessons,
  ...minimum.lessons,
  ...winning.lessons,
  ...castle.lessons,
  ...komaRules.lessons,
  ...outeTsumi.lessons,
  ...sonWoShinai.lessons,
  ...jobanSakusen.lessons,
  ...chuban.lessons,
  ...shuban.lessons,
  ...senpo.lessons,
]) {
  for (const [i, p] of lesson.problems.entries()) {
    console.log(
      `  ${lesson.lessonTitle} 問${i + 1} [${p.patternId}] 試行${p.attempts}回 / 正解${p.moveTree.length}通り / ${p.sfen}`,
    )
    if (p.replaced) {
      console.log(`    作り直した: ${p.replaced.sfen}（${p.replaced.issues.join(' ')}）`)
    }
  }
}
