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
 *   <out>/koma-rules-course.json … コース「駒とルール」（入門 第1章。9ユニット・40レッスン。説明・クイズ・指す問題を混ぜる）
 *   <out>/koma-rules-course.md   … 中身の一覧（ユニット・レッスン・ステップ数・座学の文章・盤面図）
 *   <out>/oute-tsumi-course.json … コース「王手と詰み」（入門 第2章。5ユニット・25レッスン。説明・クイズ・指す問題を混ぜる）
 *   <out>/oute-tsumi-course.md
 *   <out>/son-wo-shinai-course.json … コース「損をしない」（入門 第3章。5ユニット・25レッスン＋おさらい3つ）
 *   <out>/son-wo-shinai-course.md
 *   <out>/joban-sakusen-course.json … コース「序盤と作戦」（入門 第4章。4ユニット・20レッスン＋おさらい3つ）
 *   <out>/joban-sakusen-course.md
 *   <out>/chuban-course.json … コース「中盤の戦い方」（入門 第5章。2ユニット・10レッスン＋おさらい1つ）
 *   <out>/chuban-course.md
 *   <out>/shuban-course.json … コース「終盤の勝ち方」（入門 第6章。5ユニット・25レッスン＋おさらい2つ）
 *   <out>/shuban-course.md
 *   <out>/senpo-course.json … コース「戦法」（入門 第7章。4ユニット・20レッスン＋おさらい3つ）
 *   <out>/senpo-course.md
 *   <out>/skip-test.json … 飛び級テストの問題（第1〜3章。1章36問）。管理画面の「飛び級」から取り込む skipTestExport
 *   <out>/skip-test.md
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { generateCourse, generateLesson } from './generator'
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
const { data, problems } = generateLesson(kinLesson, createRng(seed), EXPORTED_AT)
const advanced = generateCourse(advancedCourse, createRng(seed), EXPORTED_AT)
const minimum = generateCourse(minimumCourse, createRng(seed), EXPORTED_AT)
const winning = generateCourse(winningCourse, createRng(seed), EXPORTED_AT)
const castle = generateCourse(castleCourse, createRng(seed), EXPORTED_AT)
const komaRules = withSoundness(() => generateCourse(komaRulesCourse, createRng(seed), EXPORTED_AT))
const outeTsumi = withSoundness(() => generateCourse(outeTsumiCourse, createRng(seed), EXPORTED_AT))
const sonWoShinai = withSoundness(() =>
  generateCourse(sonWoShinaiCourse, createRng(seed), EXPORTED_AT),
)
const jobanSakusen = withSoundness(() =>
  generateCourse(jobanSakusenCourse, createRng(seed), EXPORTED_AT),
)
const chuban = withSoundness(() => generateCourse(chubanCourse, createRng(seed), EXPORTED_AT))
const shuban = withSoundness(() => generateCourse(shubanCourse, createRng(seed), EXPORTED_AT))
const senpo = withSoundness(() => generateCourse(senpoCourse, createRng(seed), EXPORTED_AT))

// 飛び級テスト: 章のコースと同じシードで作ったレッスンの局面を避ける
const courseBySpec = new Map([
  [komaRulesCourse, komaRules],
  [outeTsumiCourse, outeTsumi],
  [sonWoShinaiCourse, sonWoShinai],
])
const skipPools = withSoundness(() =>
  buildSkipTestPools(seed, (spec) => courseBySpec.get(spec.course)),
)
const skipExport = toSkipTestExport(skipPools, EXPORTED_AT)

const errors = [
  ...validateExport(data),
  ...validateExport(advanced.data),
  ...validateExport(minimum.data, minimumCourse),
  ...validateExport(winning.data, winningCourse),
  ...validateExport(castle.data, castleCourse),
  ...validateExport(komaRules.data, komaRulesCourse),
  ...validateExport(outeTsumi.data, outeTsumiCourse),
  ...validateExport(sonWoShinai.data, sonWoShinaiCourse),
  ...validateExport(jobanSakusen.data, jobanSakusenCourse),
  ...validateExport(chuban.data, chubanCourse),
  ...validateExport(shuban.data, shubanCourse),
  ...validateExport(senpo.data, senpoCourse),
  ...validateSkipTestExport(skipExport),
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
writeFileSync(
  join(outDir, 'advanced-lesson.json'),
  `${JSON.stringify(withStableKeys(advanced.data), null, 2)}\n`,
)
writeFileSync(
  join(outDir, 'advanced-lesson.md'),
  renderCourseReport(advancedCourse, advanced.lessons, seed),
)

writeFileSync(
  join(outDir, 'minimum-course.json'),
  `${JSON.stringify(withStableKeys(minimum.data), null, 2)}\n`,
)
writeFileSync(
  join(outDir, 'minimum-course.md'),
  renderCourseReport(minimumCourse, minimum.lessons, seed),
)
writeFileSync(
  join(outDir, 'winning-course.json'),
  `${JSON.stringify(withStableKeys(winning.data), null, 2)}\n`,
)
writeFileSync(
  join(outDir, 'winning-course.md'),
  renderCourseReport(winningCourse, winning.lessons, seed),
)
writeFileSync(
  join(outDir, 'castle-course.json'),
  `${JSON.stringify(withStableKeys(castle.data), null, 2)}\n`,
)
writeFileSync(
  join(outDir, 'castle-course.md'),
  renderCourseReport(castleCourse, castle.lessons, seed),
)
writeFileSync(
  join(outDir, 'koma-rules-course.json'),
  `${JSON.stringify(withStableKeys(komaRules.data), null, 2)}\n`,
)
writeFileSync(
  join(outDir, 'koma-rules-course.md'),
  renderMixedCourseReport(komaRulesCourse, komaRules.lessons, seed),
)
writeFileSync(
  join(outDir, 'oute-tsumi-course.json'),
  `${JSON.stringify(withStableKeys(outeTsumi.data), null, 2)}\n`,
)
writeFileSync(
  join(outDir, 'oute-tsumi-course.md'),
  renderMixedCourseReport(outeTsumiCourse, outeTsumi.lessons, seed),
)
writeFileSync(
  join(outDir, 'son-wo-shinai-course.json'),
  `${JSON.stringify(withStableKeys(sonWoShinai.data), null, 2)}\n`,
)
writeFileSync(
  join(outDir, 'son-wo-shinai-course.md'),
  renderMixedCourseReport(sonWoShinaiCourse, sonWoShinai.lessons, seed),
)
writeFileSync(
  join(outDir, 'joban-sakusen-course.json'),
  `${JSON.stringify(withStableKeys(jobanSakusen.data), null, 2)}\n`,
)
writeFileSync(
  join(outDir, 'joban-sakusen-course.md'),
  renderMixedCourseReport(jobanSakusenCourse, jobanSakusen.lessons, seed),
)
writeFileSync(
  join(outDir, 'chuban-course.json'),
  `${JSON.stringify(withStableKeys(chuban.data), null, 2)}\n`,
)
writeFileSync(
  join(outDir, 'chuban-course.md'),
  renderMixedCourseReport(chubanCourse, chuban.lessons, seed),
)
writeFileSync(
  join(outDir, 'shuban-course.json'),
  `${JSON.stringify(withStableKeys(shuban.data), null, 2)}\n`,
)
writeFileSync(
  join(outDir, 'shuban-course.md'),
  renderMixedCourseReport(shubanCourse, shuban.lessons, seed),
)
writeFileSync(
  join(outDir, 'senpo-course.json'),
  `${JSON.stringify(withStableKeys(senpo.data), null, 2)}\n`,
)
writeFileSync(
  join(outDir, 'senpo-course.md'),
  renderMixedCourseReport(senpoCourse, senpo.lessons, seed),
)

writeFileSync(join(outDir, 'skip-test.json'), `${JSON.stringify(skipExport, null, 2)}\n`)
writeFileSync(join(outDir, 'skip-test.md'), renderSkipTestReport(skipPools, seed))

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
