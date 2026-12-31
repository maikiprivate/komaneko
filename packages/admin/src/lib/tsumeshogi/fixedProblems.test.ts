/**
 * 直した3手詰めを2通りのやり方で確かめる
 * - 将棋エンジンの探索（verify.ts。アプリの詰将棋の探索）
 * - 総当たり（bruteForce.ts。管理画面の盤のルールで、すべての王手・応手を読む）
 */

import { describe, expect, it } from 'vitest'

import { matingMovesBrute, shortestMateBrute } from './bruteForce'
import { FIXED_MATE3 } from './fixedProblems'
import { verifyTsumeshogi } from './verify'

/** 成・不成の違いを除いた手 */
const shape = (usi: string) => usi.replace(/\+$/, '')

describe('余詰を直した3手詰め', () => {
  for (const f of FIXED_MATE3) {
    describe(`もとの第${f.problemNumber}問`, () => {
      it('直す前は、総当たりでも初手に余詰がある', () => {
        const firsts = new Set(matingMovesBrute(f.before, 3).map(shape))
        expect(firsts).toEqual(new Set([f.solution[0], f.removedAlternative].map(shape)))
      })

      it('将棋エンジン: 3手で詰み、作意が正しく、余詰・無駄合の注意がない', () => {
        const r = verifyTsumeshogi(f.after, 3, f.solution)
        expect(r.ok).toBe(true)
        expect(r.mateLength).toBe(3)
        expect(r.issues.filter((i) => i.level !== 'info')).toEqual([])
      })

      it('総当たり: 1手では詰まず、3手で詰む。3手で詰ませる初手は作意の1つだけ', () => {
        expect(shortestMateBrute(f.after, 3)).toBe(3)
        expect(new Set(matingMovesBrute(f.after, 3).map(shape))).toEqual(new Set([f.solution[0]]))
      })
    })
  }
})
