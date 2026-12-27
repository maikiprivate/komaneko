import { describe, expect, it } from 'vitest'

import {
  confettiOffset,
  createConfetti,
  reasonLabel,
  resultKind,
  resultPresentation,
} from './presentation'

describe('resultKind', () => {
  it('勝った側と自分の手番で勝ち・負けを決める', () => {
    expect(resultKind({ winner: 'sente', reason: 'checkmate' }, 'sente')).toBe('win')
    expect(resultKind({ winner: 'sente', reason: 'checkmate' }, 'gote')).toBe('lose')
    expect(resultKind({ winner: 'gote', reason: 'resign' }, 'gote')).toBe('win')
  })

  it('勝者なしは引き分け', () => {
    expect(resultKind({ winner: null, reason: 'sennichite' }, 'sente')).toBe('draw')
  })
})

describe('resultPresentation', () => {
  it('勝ちの見出しと、理由に合ったひとこと', () => {
    const p = resultPresentation({ winner: 'sente', reason: 'checkmate' }, 'sente')
    expect(p).toEqual({ kind: 'win', title: 'あなたの勝ち！', subtitle: 'みごとな詰みにゃ！' })
  })

  it('負けは励ますひとこと', () => {
    const p = resultPresentation({ winner: 'gote', reason: 'checkmate' }, 'sente')
    expect(p.kind).toBe('lose')
    expect(p.title).toBe('ねこの勝ち')
    expect(p.subtitle).toContain('おしかった')
  })

  it('連続王手の千日手は理由を説明する', () => {
    const p = resultPresentation({ winner: null, reason: 'perpetualCheck' }, 'sente')
    expect(p.kind).toBe('draw')
    expect(p.subtitle).toContain('王手')
  })
})

describe('reasonLabel', () => {
  it('理由を日本語にする', () => {
    expect(reasonLabel('checkmate')).toBe('詰み')
    expect(reasonLabel('sennichite')).toBe('千日手')
  })
})

describe('createConfetti', () => {
  // 決まった並びの乱数
  const seeded = (seed: number) => {
    let state = seed
    return () => {
      state = (state * 16807) % 2147483647
      return (state - 1) / 2147483646
    }
  }

  const options = {
    width: 390,
    height: 844,
    burstX: 195,
    burstY: 300,
    colorCount: 6,
  }

  it('はじける分と降る分の枚数を作る', () => {
    const pieces = createConfetti({ ...options, burstCount: 10, rainCount: 5, random: seeded(1) })
    expect(pieces).toHaveLength(15)
  })

  it('はじける紙吹雪は中心から上向きに飛ぶ', () => {
    const pieces = createConfetti({ ...options, rainCount: 0, random: seeded(2) })
    for (const p of pieces) {
      expect(p.x0).toBe(195)
      expect(p.y0).toBe(300)
      expect(p.vy).toBeLessThan(0)
    }
  })

  it('降る紙吹雪は画面の上の外から出て、あとから降りはじめる', () => {
    const pieces = createConfetti({ ...options, burstCount: 0, random: seeded(3) })
    for (const p of pieces) {
      expect(p.y0).toBeLessThan(0)
      expect(p.x0).toBeGreaterThanOrEqual(0)
      expect(p.x0).toBeLessThanOrEqual(390)
      expect(p.delay).toBeGreaterThanOrEqual(700)
    }
  })

  it('降る紙吹雪は見えている間に画面の下まで落ちる', () => {
    const pieces = createConfetti({ ...options, burstCount: 0, random: seeded(4) })
    for (const p of pieces) {
      const { y } = confettiOffset(p, p.duration, 0.35)
      expect(p.y0 + y).toBeGreaterThan(options.height)
    }
  })

  it('色の番号は色の数の範囲に収まる', () => {
    const pieces = createConfetti({ ...options, random: seeded(5) })
    for (const p of pieces) {
      expect(p.colorIndex).toBeGreaterThanOrEqual(0)
      expect(p.colorIndex).toBeLessThan(6)
    }
  })
})
