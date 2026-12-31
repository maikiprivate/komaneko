/**
 * 直した詰将棋の初期データを2通りのやり方で確かめる
 * - 管理画面の確かめ（verify.ts。アプリの将棋エンジン ＋ 無駄合を数えない読み ruleSolver.ts）
 * - 総当たり（bruteForce.ts の analyzeRuleBrute。管理画面の盤のルールで別に書いたもの）
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { analyzeRuleBrute } from './bruteForce'
import { FIXED_SEED_PROBLEMS } from './fixedProblems'
import { verifyTsumeshogi } from './verify'

const TIMEOUT = 120_000

describe('余詰・無駄合を直した初期データ', () => {
  for (const f of FIXED_SEED_PROBLEMS) {
    describe(`${f.moveCount}手詰め 第${f.problemNumber}問（${f.kind}）`, () => {
      it(
        '直す前は、2つのやり方のどちらでも問題がある',
        () => {
          const v = verifyTsumeshogi(f.before, f.moveCount, f.beforeLine)
          expect(v.issues.filter((i) => i.level !== 'info').length).toBeGreaterThan(0)
          expect(
            analyzeRuleBrute(f.before, f.moveCount, f.beforeLine).issues.length,
          ).toBeGreaterThan(0)
        },
        TIMEOUT,
      )

      it(
        '直したあと（将棋エンジン）: 手数どおりに詰み、正解手順が正しく、余詰・無駄合の注意がない',
        () => {
          const r = verifyTsumeshogi(f.after, f.moveCount, f.solution)
          expect(r.ok).toBe(true)
          expect(r.mateLength).toBe(f.moveCount)
          expect(r.issues.filter((i) => i.level !== 'info')).toEqual([])
        },
        TIMEOUT,
      )

      it(
        '直したあと（総当たり）: 無駄合を数えなくても手数どおりで、余詰がなく、手順もルールどおり',
        () => {
          const b = analyzeRuleBrute(f.after, f.moveCount, f.solution)
          expect(b.ruleLength).toBe(f.moveCount)
          expect(b.issues).toEqual([])
          expect(b.line).toEqual(f.solution)
        },
        TIMEOUT,
      )

      if (f.kind === 'moved') {
        it('作意はそのまま', () => expect(f.solution).toEqual(f.beforeLine))
      }
    })
  }

  it('seed.ts と本番用の取り込みファイルが、直した局面・正解手順と同じ', () => {
    const root = join(__dirname, '../../../../api')
    const seed = readFileSync(join(root, 'prisma/seed.ts'), 'utf8')
    const fixes = JSON.parse(
      readFileSync(
        join(root, 'scripts/tsumeshogi/output/fixes/seed-fixes-2026-12-31.json'),
        'utf8',
      ),
    ) as { items: { sfen: string; moveCount: number; problemNumber: number; solution: string[] }[] }
    expect(fixes.items).toHaveLength(FIXED_SEED_PROBLEMS.length)
    for (const f of FIXED_SEED_PROBLEMS) {
      const entries = [
        ...seed.matchAll(new RegExp(`\\{ sfen: '([^']+)', moveCount: ${f.moveCount},`, 'g')),
      ]
      expect(entries[f.problemNumber - 1]?.[1]).toBe(f.after)
      const item = fixes.items.find(
        (x) => x.moveCount === f.moveCount && x.problemNumber === f.problemNumber,
      )
      expect(item?.sfen).toBe(f.after)
      expect(item?.solution).toEqual(f.solution)
    }
  })
})
