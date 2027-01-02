/**
 * 対局（LESSON_MATCHES）の確かめ
 *
 * - 形の検査・将棋のルールでの確かめ（局面・お手本）に通る
 * - コースの JSON に足すと、決めたレッスンの最後に入る（何度かけても同じ）
 *
 * 達成率の表（CPU 同士。各 100 局）: MATCH_RATES=1 npx vitest run scripts/lesson-autogen/matches.test.ts
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateMatchContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'

import { checkMatch } from '../../../app/lib/lesson/match/check'
import { judgeBalance, simulateMatch } from '../../../app/lib/lesson/match/simulate'
import { matchGoalText } from '../../../app/lib/lesson/match/text'
import { LESSON_MATCHES, withMatches } from './matches'

const OUTPUT = join(__dirname, 'output')

describe('LESSON_MATCHES', () => {
  it('第1〜7章に1本ずつ、約3分の1は後手番', () => {
    expect(LESSON_MATCHES.map((m) => m.chapter)).toEqual([1, 2, 3, 4, 5, 6, 7])
    const gote = LESSON_MATCHES.filter((m) => m.content.playerSide === 'gote').length
    expect(gote).toBeGreaterThanOrEqual(2)
    expect(gote).toBeLessThanOrEqual(3)
  })

  for (const spec of LESSON_MATCHES) {
    it(`第${spec.chapter}章「${spec.content.title}」は確かめに通る`, () => {
      expect(validateMatchContent(spec.content)).toEqual([])
      const problems = checkMatch(spec.sfen, spec.content).filter((i) => i.level !== 'ok')
      expect(problems).toEqual([])
    })
  }
})

describe('withMatches', () => {
  const lessonOf = (data: unknown, key: string) =>
    (
      data as {
        items: {
          sections: { lessons: { key: string; problems: { type?: string; order: number }[] }[] }[]
        }[]
      }
    ).items
      .flatMap((c) => c.sections.flatMap((s) => s.lessons))
      .find((l) => l.key === key)

  for (const spec of LESSON_MATCHES) {
    const path = join(OUTPUT, `${spec.file}.json`)
    it.skipIf(!existsSync(path))(
      `${spec.file}: 決めたレッスンの最後に入り、何度かけても同じ`,
      () => {
        const raw = JSON.parse(readFileSync(path, 'utf8'))
        const before = lessonOf(raw, spec.lessonKey)
        // 出力のファイルには対局がもう入っていることもあるので、入っていない形にもどして数える
        const withoutMatch = before?.problems.filter((p) => p.type !== 'match') ?? []
        const once = withMatches(spec.file, raw)
        const twice = withMatches(spec.file, once)
        expect(twice).toEqual(once)
        const after = lessonOf(once, spec.lessonKey)
        expect(after?.problems.at(-1)?.type).toBe('match')
        expect(after?.problems.map((p) => p.order)).toEqual(after?.problems.map((_, i) => i + 1))
        // 対局がもう入っているファイルは数が変わらない。入っていなければ、足す（append）か最後と入れかえる
        const already = (before?.problems.length ?? 0) > withoutMatch.length
        const expected = already
          ? before?.problems.length
          : spec.placement === 'append'
            ? withoutMatch.length + 1
            : withoutMatch.length
        expect(after?.problems.length).toBe(expected)
      },
    )
  }

  it('足すレッスンがなければエラー', () => {
    expect(() =>
      withMatches('koma-rules-course', { items: [{ sections: [{ lessons: [] }] }] }),
    ).toThrow(/対局を足すレッスンがありません/)
  })
})

describe.skipIf(!process.env.MATCH_RATES)('達成率の表', () => {
  it('CPU 同士で指す', () => {
    const games = Number(process.env.MATCH_GAMES ?? 100)
    const rows = LESSON_MATCHES.map((spec) => {
      const b = simulateMatch(spec.sfen, spec.content, 'beginner', games)
      const r = simulateMatch(spec.sfen, spec.content, 'random', games)
      const pct = (n: number) => `${Math.round((n / games) * 100)}%`
      return `| 第${spec.chapter}章 | ${spec.content.title} | ${matchGoalText(spec.content)} | ${spec.content.playerSide === 'sente' ? '先手' : '後手'} | ${pct(b.cleared)}（平均${b.averageMoves?.toFixed(1) ?? '-'}手） | ${pct(r.cleared)} | ${judgeBalance(b, r).text} |`
    })
    console.log(
      [
        '| 章 | 題 | 目的 | あなた | はじめて役 | でたらめ役 | 目安 |',
        '|---|---|---|---|---|---|---|',
        ...rows,
      ].join('\n'),
    )
  }, 1_800_000)
})
