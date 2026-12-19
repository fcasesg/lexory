import { upgrade, type Progress, type WordProgress } from './schedule'

const time = (w: WordProgress) => (w.memory.last_review ? +new Date(w.memory.last_review) : 0)

function mergeMaps<T>(a: Record<string, T>, b: Record<string, T>, at: (v: T) => number): Record<string, T> {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()
  return Object.fromEntries(keys.map((k) => [k, !b[k] || (a[k] && at(a[k]) >= at(b[k])) ? a[k] : b[k]]))
}

/** The latest practice wins, but anything proved on either device is kept. */
function mergeWords(a: Progress['words'], b: Progress['words']): Progress['words'] {
  const words = mergeMaps(a, b, time)
  return Object.fromEntries(Object.entries(words).map(([k, w]) => {
    const both = [a[k], b[k]].filter(Boolean).map(upgrade)
    return [k, {
      ...upgrade(w),
      typed: both.some((x) => x.typed),
      said: both.some((x) => x.said),
      rightDays: [...new Set(both.flatMap((x) => x.rightDays!))].sort().slice(0, 2),
    }]
  }))
}

/** Combines two devices. For each word the latest practice wins, and no goal day is ever lost. */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const goal = a.goalAt >= b.goalAt ? a : b
  return {
    goal: goal.goal,
    goalAt: goal.goalAt,
    words: mergeWords(a.words, b.words),
    known: mergeMaps(a.known, b.known, (k) => k.at),
    hits: [...new Set([...a.hits, ...b.hits])].sort(),
  }
}

/** Compares content, ignoring key order and whether dates are still objects. */
export const sameProgress = (a: Progress, b: Progress) =>
  JSON.stringify(mergeProgress(a, a)) === JSON.stringify(mergeProgress(b, b))
