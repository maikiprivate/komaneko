/**
 * 駒猫と対局の終局演出: 結果ごとの見せ方と紙吹雪のパラメータ
 *
 * 画面に依存しない部分だけをここに置く（テストできるように）。
 * 動かすのは components/vs-cpu/GameResultOverlay.tsx
 */

import type { GameResult } from '@/lib/shogi/game'
import type { Player } from '@/lib/shogi/types'

export type ResultKind = 'win' | 'lose' | 'draw'

export interface ResultPresentation {
  kind: ResultKind
  /** 1文字ずつ弾ませる大きな見出し */
  title: string
  /** 見出しの下の短いひとこと */
  subtitle: string
}

const REASON_LABELS: Record<GameResult['reason'], string> = {
  checkmate: '詰み',
  resign: '投了',
  sennichite: '千日手',
  perpetualCheck: '連続王手の千日手',
}

export function reasonLabel(reason: GameResult['reason']): string {
  return REASON_LABELS[reason]
}

export function resultKind(result: GameResult, playerSide: Player): ResultKind {
  if (result.winner === null) return 'draw'
  return result.winner === playerSide ? 'win' : 'lose'
}

export function resultPresentation(result: GameResult, playerSide: Player): ResultPresentation {
  const kind = resultKind(result, playerSide)
  switch (kind) {
    case 'win':
      return {
        kind,
        title: 'あなたの勝ち！',
        subtitle: result.reason === 'checkmate' ? 'みごとな詰みにゃ！' : '駒猫が投了したにゃ',
      }
    case 'lose':
      return {
        kind,
        title: '駒猫の勝ち',
        subtitle:
          result.reason === 'resign' ? 'つぎは さいごまで指してみるにゃ' : 'おしかったにゃ！',
      }
    case 'draw':
      return {
        kind,
        title: 'ひきわけ',
        subtitle:
          result.reason === 'perpetualCheck'
            ? '王手のくりかえしは負けになるにゃ'
            : 'いい勝負だったにゃ',
      }
  }
}

/** 紙吹雪1枚ぶんの動き（単位: px と 秒） */
export interface ConfettiPiece {
  /** 出てくる位置（画面の左上から） */
  x0: number
  y0: number
  /** 初速（px/秒、上向きが負） */
  vx: number
  vy: number
  /** 横ゆれの幅と速さ */
  swayAmp: number
  swayFreq: number
  /** 回転（度/秒）とひらひら（裏返る速さ） */
  spin: number
  flip: number
  width: number
  height: number
  round: boolean
  colorIndex: number
  /** 出るまでの待ち時間（ミリ秒） */
  delay: number
  /** 見えている時間（秒） */
  duration: number
}

/** 紙吹雪の重力（px/秒²） */
export const CONFETTI_GRAVITY = 900

interface ConfettiOptions {
  width: number
  height: number
  /** まん中からはじける枚数 */
  burstCount?: number
  /** 上から降る枚数 */
  rainCount?: number
  /** はじける中心 */
  burstX: number
  burstY: number
  colorCount: number
  /** 0以上1未満の乱数（テストでは固定できる） */
  random?: () => number
}

/**
 * 紙吹雪を作る。まずまん中からはじけて、少し遅れて上から降ってくる
 */
export function createConfetti({
  width,
  height,
  burstCount = 36,
  rainCount = 28,
  burstX,
  burstY,
  colorCount,
  random = Math.random,
}: ConfettiOptions): ConfettiPiece[] {
  const between = (min: number, max: number) => min + (max - min) * random()
  const pieces: ConfettiPiece[] = []

  for (let i = 0; i < burstCount; i++) {
    // 上向きの扇形（真上 ±75°）にはじける
    const angle = -Math.PI / 2 + between(-1.3, 1.3)
    const speed = between(420, 820)
    pieces.push({
      x0: burstX,
      y0: burstY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      swayAmp: between(4, 14),
      swayFreq: between(3, 7),
      spin: between(-540, 540),
      flip: between(6, 14),
      width: between(9, 13),
      height: between(13, 20),
      round: random() < 0.25,
      colorIndex: Math.floor(random() * colorCount),
      delay: Math.round(between(0, 120)),
      duration: between(2.2, 3.0),
    })
  }

  for (let i = 0; i < rainCount; i++) {
    pieces.push({
      x0: between(0, width),
      y0: between(-60, -20),
      vx: between(-30, 30),
      vy: between(40, 140),
      swayAmp: between(12, 30),
      swayFreq: between(1.5, 3.5),
      spin: between(-360, 360),
      flip: between(4, 9),
      width: between(9, 13),
      height: between(13, 20),
      round: random() < 0.25,
      colorIndex: Math.floor(random() * colorCount),
      delay: Math.round(between(700, 1800)),
      // 画面の下まで落ちきる時間（重力は降る分だけ弱く見せる）
      duration: Math.sqrt((2 * height) / (CONFETTI_GRAVITY * 0.35)) + 0.3,
    })
  }

  return pieces
}

/**
 * 紙吹雪が s 秒後にいる位置（出てきた位置からのずれ）
 * gravityScale は降る紙吹雪だけ 0.35（空気抵抗でゆっくり落ちて見える）
 */
export function confettiOffset(
  piece: Pick<ConfettiPiece, 'vx' | 'vy' | 'swayAmp' | 'swayFreq'>,
  s: number,
  gravityScale: number,
): { x: number; y: number } {
  'worklet'
  return {
    x: piece.vx * s + piece.swayAmp * Math.sin(s * piece.swayFreq),
    y: piece.vy * s + 0.5 * CONFETTI_GRAVITY * gravityScale * s * s,
  }
}
