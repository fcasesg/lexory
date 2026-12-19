import { createEmptyCard, fsrs, Rating, type Card as Memory, type Grade } from 'ts-fsrs'
import { dayKey } from './streak'

export type Exercise = 'guess' | 'gap' | 'choice' | 'say'
export interface WordProgress {
  memory: Memory
  /** The exercise used last time, so the next one is different. */
  last: Exercise
  /** Earned level, before fading. Missing on words saved by older versions. */
  level?: Strength
  /** Typed correctly from memory, without a hint. */
  typed?: boolean
  /** Used in the person's own sentence, and rated as gone well. */
  said?: boolean
  /** Level lost to a miss. A right answer on a later day wins it back. */
  lost?: { level: Strength; day: string }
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

const LEVELS: Strength[] = ['weak', 'mid', 'strong']
const MID_DAYS = 7
const STRONG_DAYS = 21
const FADING = 0.8
const below = (s: Strength): Strength => LEVELS[Math.max(0, LEVELS.indexOf(s) - 1)]
const higher = (a: Strength, b: Strength): Strength => (LEVELS.indexOf(a) >= LEVELS.indexOf(b) ? a : b)

/** Moving up takes both a lasting memory and proof that the word was produced. */
function earned(w: WordProgress): Strength {
  const days = w.memory.stability
  if (days >= STRONG_DAYS && w.typed && w.said) return 'strong'
  return days >= MID_DAYS && w.typed ? 'mid' : 'weak'
}

/** True once there is less than an 80% chance the word is still remembered. */
export const isFading = (w: WordProgress, now: Date): boolean =>
  scheduler.get_retrievability(w.memory, now, false) < FADING

/** The level to show. A word left too long shows one level lower until its next good review. */
export function strengthOf(w: WordProgress, now: Date): Strength {
  const level = w.level ?? 'weak'
  return isFading(w, now) ? below(level) : level
}

/** The exercise that is the only thing between this word and its next level. */
export function missingProof(w: WordProgress): Exercise | null {
  if (w.memory.stability >= MID_DAYS && !w.typed) return 'gap'
  if (w.memory.stability >= STRONG_DAYS && !w.said) return 'say'
  return null
}

export const practisedOn = (p: Progress, day: string): number =>
  Object.values(p.words).filter((w) => w.memory.last_review && dayKey(new Date(w.memory.last_review)) === day).length

/**
 * Spreads the four exercises evenly over a round, avoiding each word's last one.
 * A word that only lacks its proof gets that exercise, up to two of a kind per round.
 */
function mix(p: Progress, words: string[], shuffle: Shuffle): Step[] {
  const used: Record<Exercise, number> = { guess: 0, gap: 0, choice: 0, say: 0 }
  return words.map((word) => {
    const proof = p.words[word] && missingProof(p.words[word])
    if (proof && used[proof] < 2) {
      used[proof]++
      return { kind: proof, word }
    }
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

export function record(
  p: Progress, word: string, kind: Exercise, result: Result, now: Date, proved = result === 'right',
): Progress {
  const old = p.words[word]
  const { card: memory } = scheduler.next(old?.memory ?? createEmptyCard(now), now, GRADES[result])
  const next: WordProgress = {
    memory,
    last: kind,
    typed: Boolean(old?.typed || (kind === 'gap' && proved)),
    said: Boolean(old?.said || (kind === 'say' && proved)),
  }
  if (result === 'wrong') {
    const shown = old ? strengthOf(old, now) : 'weak'
    next.level = below(shown)
    if (shown !== 'weak') next.lost = { level: shown, day: dayKey(now) }
    else if (old?.lost) next.lost = { ...old.lost, day: dayKey(now) }
  } else {
    const won = result === 'right' && old?.lost && old.lost.day < dayKey(now)
    next.level = higher(old?.level ?? 'weak', won ? old.lost!.level : 'weak')
    // On the day of a miss the word stays down, however often it is practised.
    if (old?.lost && !won) next.lost = old.lost
    else next.level = higher(next.level, earned(next))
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
