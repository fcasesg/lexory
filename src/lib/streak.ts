/** Local calendar day as YYYY-MM-DD. */
export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Whole-day number, so day arithmetic is safe across clock changes. */
const dayNumber = (key: string) => Date.parse(`${key}T00:00:00Z`) / 86_400_000
const keyOf = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10)

export type DayState = 'hit' | 'free' | 'missed' | 'today' | 'before'

/**
 * Days on which the goal was reached, in a row. One missed day is forgiven,
 * then no other for seven days. A second miss inside that time resets to zero.
 * Today never counts as missed, because it is not over.
 */
export function streak(hits: string[], today: string): { count: number; week: DayState[] } {
  const done = new Set(hits)
  const end = dayNumber(today)
  const start = hits.length ? Math.min(...hits.map(dayNumber)) : end
  const states = new Map<number, DayState>()
  let count = 0
  let lastFree: number | null = null
  for (let d = start; d <= end; d++) {
    if (done.has(keyOf(d))) { count++; states.set(d, 'hit') }
    else if (d === end) states.set(d, 'today')
    else if (count > 0 && (lastFree === null || d - lastFree >= 7)) { lastFree = d; states.set(d, 'free') }
    else { count = 0; lastFree = null; states.set(d, 'missed') }
  }
  const week = Array.from({ length: 7 }, (_, i) => states.get(end - 6 + i) ?? 'before')
  return { count, week }
}
