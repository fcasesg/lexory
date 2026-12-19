import type { Progress, WordProgress } from './schedule'

const time = (w: WordProgress) => (w.memory.last_review ? +new Date(w.memory.last_review) : 0)

function mergeMaps<T>(a: Record<string, T>, b: Record<string, T>, at: (v: T) => number): Record<string, T> {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()
  return Object.fromEntries(keys.map((k) => [k, !b[k] || (a[k] && at(a[k]) >= at(b[k])) ? a[k] : b[k]]))
}

/** The latest practice wins, but a proof earned on either device is kept. */
function mergeWords(a: Progress['words'], b: Progress['words']): Progress['words'] {
  const words = mergeMaps(a, b, time)
  return Object.fromEntries(Object.entries(words).map(([k, w]) => [k, {
    ...w, typed: Boolean(a[k]?.typed || b[k]?.typed), said: Boolean(a[k]?.said || b[k]?.said),
  }]))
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
