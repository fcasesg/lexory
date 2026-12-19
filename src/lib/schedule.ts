import { createEmptyCard, fsrs, Rating, type Card as Memory, type Grade } from 'ts-fsrs'
import { dayKey } from './streak'

export type Exercise = 'guess' | 'gap' | 'choice' | 'say'
export interface WordProgress {
  memory: Memory
  /** The exercise used last time, so the next one is different. */
  last: Exercise
  /** Typed correctly from memory, without a hint. */
  typed?: boolean
  /** Recalled without help, used in the person's own sentence, and rated as gone well. */
  said?: boolean
  /** The first two different days with a right answer. */
  rightDays?: string[]
  /** Levels lost to misses. Each right answer wins one back. */
  drops?: number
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
export interface Step {
  kind: 'new' | Exercise
  word: string
  retry?: boolean
  /** Speaking from memory: the word is hidden and has to be recalled. */
  recall?: boolean
}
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

const LEVELS: Strength[] = ['weak', 'mid', 'strong']
const FADING = 0.8

/** Fills in what older versions did not save. A memory of two days or more means it was right before. */
export function upgrade(w: WordProgress): WordProgress {
  if (w.rightDays) return w
  const { memory, last, typed, said } = w
  const right = memory.stability >= 2 && memory.last_review
  return { memory, last, typed: !!typed, said: !!said, drops: 0, rightDays: right ? [dayKey(new Date(memory.last_review!))] : [] }
}

/** What the person has shown they can do: 0 weak, 1 mid, 2 strong. */
function earned(w: WordProgress): number {
  const days = w.rightDays!.length
  return days >= 2 && w.typed && w.said ? 2 : days >= 1 ? 1 : 0
}

/** Level after misses, before fading. */
export const baseLevel = (w: WordProgress): Strength => {
  const u = upgrade(w)
  return LEVELS[Math.max(0, earned(u) - u.drops!)]
}

/** True once there is less than an 80% chance the word is still remembered. */
export const isFading = (w: WordProgress, now: Date): boolean =>
  scheduler.get_retrievability(w.memory, now, false) < FADING

/** The level to show. A word left too long shows one level lower until its next good review. */
export const strengthOf = (w: WordProgress, now: Date): Strength =>
  LEVELS[Math.max(0, LEVELS.indexOf(baseLevel(w)) - (isFading(w, now) ? 1 : 0))]

/** Exercises a word still needs to become strong: typing first, then speaking. */
export function missingProofs(w: WordProgress): Exercise[] {
  const u = upgrade(w)
  if (!u.rightDays!.length) return []
  return [...(u.typed ? [] : ['gap' as const]), ...(u.said ? [] : ['say' as const])]
}

/** The word is hidden in the speaking exercise once it has been right before. */
const canRecall = (w?: WordProgress): boolean => Boolean(w && upgrade(w).rightDays!.length)

export const practisedOn = (p: Progress, day: string): number =>
  Object.values(p.words).filter((w) => w.memory.last_review && dayKey(new Date(w.memory.last_review)) === day).length

/**
 * Spreads the four exercises evenly over a round, avoiding each word's last one.
 * A word that still needs typing or speaking gets that first, up to two of each per round.
 */
function mix(p: Progress, words: string[], shuffle: Shuffle): Step[] {
  const step = (kind: Exercise, word: string): Step =>
    kind === 'say' && canRecall(p.words[word]) ? { kind, word, recall: true } : { kind, word }
  const used: Record<Exercise, number> = { guess: 0, gap: 0, choice: 0, say: 0 }
  return words.map((word) => {
    const w = p.words[word]
    const proof = w && missingProofs(w).find((e) => e !== w.last && used[e] < 2)
    if (proof) {
      used[proof]++
      return step(proof, word)
    }
    const options = shuffle(EXERCISES.filter((e) => e !== p.words[word]?.last))
    const kind = options.reduce((best, e) => (used[e] < used[best] ? e : best))
    used[kind]++
    return step(kind, word)
  })
}

/**
 * Due words first, most overdue at the front. New words fill the space left,
 * each using two cards: introduced at the start, then tested.
 */
export function buildRound(p: Progress, deck: string[], now: Date, shuffle: Shuffle, startWith?: ReadonlySet<string>): Step[] {
  const today = dayKey(now)
  const seen = learned(p, deck).sort((a, b) => dueAt(p, a) - dueAt(p, b))
  const due = seen.filter((w) => dayKey(new Date(dueAt(p, w))) <= today).slice(0, ROUND)
  const unseen = shuffle(deck.filter((w) => !p.words[w] && !isKnown(p, w)))
  const fresh = [...unseen.filter((w) => startWith?.has(w)), ...unseen.filter((w) => !startWith?.has(w))]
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

export function record(
  p: Progress, word: string, kind: Exercise, result: Result, now: Date, proved = result === 'right',
): Progress {
  const old = p.words[word] && upgrade(p.words[word])
  const { card: memory } = scheduler.next(old?.memory ?? createEmptyCard(now), now, GRADES[result])
  const next: WordProgress = {
    memory,
    last: kind,
    typed: Boolean(old?.typed || (kind === 'gap' && proved)),
    said: Boolean(old?.said || (kind === 'say' && proved && canRecall(old))),
    rightDays: old?.rightDays ?? [],
    drops: old?.drops ?? 0,
  }
  if (proved) {
    next.rightDays = [...new Set([...next.rightDays!, dayKey(now)])].slice(0, 2)
    next.drops = Math.max(0, next.drops! - 1)
  } else if (result === 'wrong') {
    // One level below what was showing, so a fading word moves too.
    // Even a first miss counts, in case another device had it right before.
    next.drops = Math.min(Math.max(1, earned(next)), next.drops! + (old && isFading(old, now) ? 2 : 1))
  }
  return checkGoal({ ...p, words: { ...p.words, [word]: next } }, now)
}

export const setKnown = (p: Progress, word: string, on: boolean, now: Date): Progress =>
  ({ ...p, known: { ...p.known, [word]: { on, at: +now } } })

export const setGoal = (p: Progress, goal: number, now: Date): Progress => checkGoal({ ...p, goal, goalAt: +now }, now)

/** A day that reached its goal stays reached, even if the goal goes up later. */
export function checkGoal(p: Progress, now: Date): Progress {
  const day = dayKey(now)
  return practisedOn(p, day) >= p.goal && !p.hits.includes(day) ? { ...p, hits: [...p.hits, day] } : p
}
