import { HttpsError } from 'firebase-functions/v2/https'
import { LimitReached, reserve, settle, type Reservation, type Store } from './limits.js'
import { ModelFailed, WORST_COST, type Model } from './model.js'

export const MAX_SENTENCE = 200

export interface Result { correct: boolean; fixed: string; why: string; left: number }
export interface Caller { uid: string; provider?: string }
export interface Deps {
  store: Store
  model: Model
  meanings: Record<string, string>
  now: () => Date
  /** Must never be given a sentence or anything about the person. */
  log: (message: string) => void
}

const plain = (s: string) =>
  s.normalize('NFC').toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().replace(/[\s.!?…]+$/, '')
export const sameSentence = (a: string, b: string) => plain(a) === plain(b)

function verdict(text: string, sentence: string): Omit<Result, 'left'> | undefined {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return
  }
  if (typeof v !== 'object' || v === null) return
  const { correct, fixed, why } = v as Record<string, unknown>
  if (typeof correct !== 'boolean' || typeof fixed !== 'string' || typeof why !== 'string') return
  if (correct || sameSentence(fixed, sentence)) return { correct: true, fixed: '', why: '' }
  if (!fixed.trim() || !why.trim()) return
  return { correct: false, fixed: fixed.trim(), why: why.trim() }
}

export async function checkSentence(caller: Caller | undefined, data: unknown, deps: Deps): Promise<Result> {
  const { store, model, meanings, now, log } = deps
  if (!caller || caller.provider !== 'google.com') throw new HttpsError('unauthenticated', 'Sign in with Google first.')

  const input = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>
  const word = typeof input.word === 'string' ? input.word.trim().toLowerCase() : ''
  const sentence = typeof input.sentence === 'string' ? input.sentence.trim() : ''
  if (!Object.hasOwn(meanings, word)) throw new HttpsError('invalid-argument', 'Unknown word.')
  if (!sentence) throw new HttpsError('invalid-argument', 'The sentence is empty.')
  if (sentence.length > MAX_SENTENCE) throw new HttpsError('invalid-argument', `The sentence is over ${MAX_SENTENCE} characters.`)

  const unavailable = () => new HttpsError('unavailable', 'The check did not work. Try again later.')

  let held: Reservation
  try {
    held = await reserve(store, caller.uid, WORST_COST, now())
  } catch (e) {
    if (e instanceof LimitReached) throw new HttpsError('resource-exhausted', 'No checks left.', { reason: e.reason })
    log('could not reserve a check')
    throw unavailable()
  }

  // If settling fails, the worst-case cost stays counted, which is the safe side.
  const close = (cost: number, giveBack: boolean) =>
    settle(store, held, cost, giveBack).catch(() => log('could not settle a check'))

  let cost = WORST_COST
  let result: ReturnType<typeof verdict>
  try {
    const reply = await model({ word, meaning: meanings[word], sentence })
    cost = reply.cost
    result = verdict(reply.text, sentence)
    if (!result) log('model failed: malformed reply')
  } catch (e) {
    if (e instanceof ModelFailed) cost = e.cost
    log(`model failed: ${e instanceof ModelFailed ? e.message : 'unexpected error'}`)
  }
  await close(cost, !result)
  if (!result) throw unavailable()
  return { ...result, left: held.left }
}
