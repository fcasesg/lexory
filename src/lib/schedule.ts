import { createEmptyCard, fsrs, Rating, type Card as Memory, type Grade } from 'ts-fsrs'
import { dayKey } from './streak'

export type Exercise = 'guess' | 'gap' | 'choice' | 'say'
export interface WordProgress {
  memory: Memory
  /** The exercise used last time, so the next one is different. */
  last: Exercise
}
export interface Progress {
  goal: number
  /** When the goal was last changed. The newest change wins across devices. */
  goalAt: number
  words: Record<string, WordProgress>
  /** Words marked "I know this one". The time lets two devices agree later. */
  known: Record<string, { on: boolean; at: number }>
  /** Days on which the goal was reached. */
  hits: string[]
}
export interface Step { kind: 'new' | Exercise; word: string; retry?: boolean }
export type Result = 'wrong' | 'helped' | 'right'
export type Strength = 'weak' | 'mid' | 'strong'
type Shuffle = <T>(a: T[]) => T[]

const ROUND = 5
const EXERCISES: Exercise[] = ['guess', 'gap', 'choice', 'say']
const GRADES: Record<Result, Grade> = { wrong: Rating.Again, helped: Rating.Hard, right: Rating.Good }
// Whole-day intervals: missed words already come back inside the same round.
const scheduler = fsrs({ enable_short_term: false })

export const emptyProgress = (): Progress => ({ goal: 5, goalAt: 0, words: {}, known: {}, hits: [] })

export const isKnown = (p: Progress, word: string) => p.known[word]?.on ?? false

/**
 * How many days the word should last before it starts to fade.
 * Under a week is weak, under a month is mid, a month or more is strong.
 */
export function strengthOf(w: WordProgress): Strength {
  return w.memory.stability < 7 ? 'weak' : w.memory.stability < 30 ? 'mid' : 'strong'
}

export const practisedOn = (p: Progress, day: string): number =>
  Object.values(p.words).filter((w) => w.memory.last_review && dayKey(new Date(w.memory.last_review)) === day).length

/** Spreads the four exercises evenly over a round, avoiding each word's last one. */
function mix(p: Progress, words: string[], shuffle: Shuffle): Step[] {
  const used: Record<Exercise, number> = { guess: 0, gap: 0, choice: 0, say: 0 }
  return words.map((word) => {
    const options = shuffle(EXERCISES.filter((e) => e !== p.words[word]?.last))
    const kind = options.reduce((best, e) => (used[e] < used[best] ? e : best))
    used[kind]++
    return { kind, word }
  })
}

/**
 * Due words first, most overdue at the front. New words fill the space left,
 * each using two cards: introduced at the start, then tested.
 */
export function buildRound(p: Progress, deck: string[], now: Date, shuffle: Shuffle): Step[] {
  const today = dayKey(now)
  const seen = learned(p, deck).sort((a, b) => dueAt(p, a) - dueAt(p, b))
  const due = seen.filter((w) => dayKey(new Date(dueAt(p, w))) <= today).slice(0, ROUND)
  const fresh = shuffle(deck.filter((w) => !p.words[w] && !isKnown(p, w)))
    .slice(0, Math.floor((ROUND - due.length + 1) / 2))
  // Nothing due and nothing new: practise what is coming up next.
  const reviews = due.length || fresh.length ? due : seen.slice(0, ROUND)
  return [
    ...fresh.map((word): Step => ({ kind: 'new', word })),
    ...mix(p, shuffle([...reviews, ...fresh]), shuffle),
  ]
}

/** A round from chosen words, for example only the weak ones. Weakest first. */
export function buildReview(p: Progress, words: string[], shuffle: Shuffle): Step[] {
  const weakest = [...words].sort((a, b) => p.words[a].memory.stability - p.words[b].memory.stability)
  return mix(p, shuffle(weakest.slice(0, ROUND)), shuffle)
}

const dueAt = (p: Progress, word: string) => +new Date(p.words[word].memory.due)

export const learned = (p: Progress, deck: string[]): string[] => deck.filter((w) => p.words[w] && !isKnown(p, w))

export function record(p: Progress, word: string, kind: Exercise, result: Result, now: Date): Progress {
  const before = p.words[word]?.memory ?? createEmptyCard(now)
  const { card: memory } = scheduler.next(before, now, GRADES[result])
  return checkGoal({ ...p, words: { ...p.words, [word]: { memory, last: kind } } }, now)
}

export const setKnown = (p: Progress, word: string, on: boolean, now: Date): Progress =>
  ({ ...p, known: { ...p.known, [word]: { on, at: +now } } })

export const setGoal = (p: Progress, goal: number, now: Date): Progress => checkGoal({ ...p, goal, goalAt: +now }, now)

/** A day that reached its goal stays reached, even if the goal goes up later. */
export function checkGoal(p: Progress, now: Date): Progress {
  const day = dayKey(now)
  return practisedOn(p, day) >= p.goal && !p.hits.includes(day) ? { ...p, hits: [...p.hits, day] } : p
}
