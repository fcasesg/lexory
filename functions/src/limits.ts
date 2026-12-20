// Two limits, both held in documents that clients cannot read or write:
//   checks/{uid}      how many checks this person has used today
//   spend/{yyyy-mm}   what the whole app has spent this month
// Money is in whole billionths of a dollar, so sums stay exact.

export const CHECKS_PER_DAY = 10
/** Failed checks are given back, so tries need their own, higher ceiling. */
export const TRIES_PER_DAY = 30
export const MONTH_BUDGET = 5_000_000_000

export type Doc = Record<string, unknown>
export interface Tx {
  get(path: string): Promise<Doc | undefined>
  set(path: string, data: Doc): void
}
/** Runs fn atomically, starting it again if a document it read has changed. */
export interface Store {
  transact<T>(fn: (tx: Tx) => Promise<T>): Promise<T>
}

export class LimitReached extends Error {
  constructor(readonly reason: 'day' | 'month') {
    super(`${reason} limit reached`)
  }
}

export interface Reservation {
  uid: string
  day: string
  month: string
  cost: number
  left: number
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

async function today(tx: Tx, uid: string, day: string) {
  const d = await tx.get(`checks/${uid}`)
  return d?.day === day ? { used: num(d.used), tries: num(d.tries) } : undefined
}

/** Takes one check and the worst-case cost before any money is spent. */
export function reserve(store: Store, uid: string, cost: number, now: Date): Promise<Reservation> {
  const day = now.toISOString().slice(0, 10)
  const month = day.slice(0, 7)
  return store.transact(async (tx) => {
    const { used, tries } = (await today(tx, uid, day)) ?? { used: 0, tries: 0 }
    const spent = num((await tx.get(`spend/${month}`))?.spent)
    if (used >= CHECKS_PER_DAY || tries >= TRIES_PER_DAY) throw new LimitReached('day')
    if (spent + cost > MONTH_BUDGET) throw new LimitReached('month')
    tx.set(`checks/${uid}`, { day, used: used + 1, tries: tries + 1 })
    tx.set(`spend/${month}`, { spent: spent + cost })
    return { uid, day, month, cost, left: CHECKS_PER_DAY - used - 1 }
  })
}

/** Swaps the reserved cost for the real one, and gives the check back if asked. */
export function settle(store: Store, r: Reservation, realCost: number, giveBack: boolean): Promise<void> {
  return store.transact(async (tx) => {
    const spent = num((await tx.get(`spend/${r.month}`))?.spent)
    const person = giveBack ? await today(tx, r.uid, r.day) : undefined
    tx.set(`spend/${r.month}`, { spent: Math.max(0, spent - r.cost + realCost) })
    if (person) tx.set(`checks/${r.uid}`, { day: r.day, ...person, used: Math.max(0, person.used - 1) })
  })
}
