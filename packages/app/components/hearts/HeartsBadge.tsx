/**
 * ハートのバッジ（押すとハートのシート）
 *
 * 画面の上のハートの数。押すと次の回復まで・満タンまでの時間を出す。
 */

import { useState } from 'react'

import { StatusBadge } from '@/components/ui'
import type { HeartsCalculation } from '@/lib/hearts/heartsUtils'

import { HeartsInfoSheet } from './HeartsInfoSheet'

interface Props {
  hearts: HeartsCalculation | null
}

export function HeartsBadge({ hearts }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <StatusBadge kind="hearts" value={hearts?.current ?? null} onPress={() => setOpen(true)} />
      <HeartsInfoSheet visible={open} hearts={hearts} onClose={() => setOpen(false)} />
    </>
  )
}
