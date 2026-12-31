/**
 * ダッシュボードの数字・グラフの決まり
 */

export type DeltaDirection = 'up' | 'down' | 'flat'

/** 増減（今と、くらべる前の値） */
export function deltaOf(
  current: number,
  previous: number,
): { diff: number; direction: DeltaDirection } {
  const diff = current - previous
  return { diff, direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat' }
}

/** 増減の表示「▲3」「▼2」「±0」 */
export function formatDelta(diff: number): string {
  if (diff > 0) return `▲${diff.toLocaleString('ja-JP')}`
  if (diff < 0) return `▼${Math.abs(diff).toLocaleString('ja-JP')}`
  return '±0'
}

/** 正解率の増減（ポイント）「▲12pt」。どちらかがなければ null */
export function rateDeltaPoints(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null) return null
  return Math.round(current * 100) - Math.round(previous * 100)
}

/** 「2026-12-02」→「12/2」 */
export function formatShortDate(date: string): string {
  const [, m, d] = date.split('-')
  if (!m || !d) return date
  return `${Number(m)}/${Number(d)}`
}

/** 「2026-12-02」→「12月2日（水）」 */
export function formatLongDate(date: string): string {
  const d = new Date(`${date}T00:00:00+09:00`)
  if (Number.isNaN(d.getTime())) return date
  const weekday = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    weekday: 'short',
  }).format(d)
  const [, m, day] = date.split('-')
  return `${Number(m)}月${Number(day)}日（${weekday}）`
}

/**
 * 目盛りの上限ときざみ（1・2・5 の倍数のきりのよい数。0〜max が入る）
 * @param max データの最大値
 * @param tickCount ほしい目盛りの数（だいたい）
 */
export function niceScale(
  max: number,
  tickCount = 3,
): { max: number; step: number; ticks: number[] } {
  if (max <= 0) return { max: 1, step: 1, ticks: [0, 1] }
  const rough = max / tickCount
  const pow = 10 ** Math.floor(Math.log10(rough))
  const unit = [1, 2, 5, 10].find((u) => u * pow >= rough) ?? 10
  const step = Math.max(1, unit * pow)
  const top = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let v = 0; v <= top; v += step) ticks.push(v)
  return { max: top, step, ticks }
}

/** 最後の n 日分 */
export function lastDays<T>(days: T[], n: number): T[] {
  return days.slice(Math.max(0, days.length - n))
}
