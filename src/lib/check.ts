// Asks the server to check a sentence. Nothing is sent until someone taps Check.

/** Off unless the app is built with VITE_CHECKS=on, so nothing is sent before the server is ready. */
export const CHECKS_ON = import.meta.env.VITE_CHECKS === 'on'
export const MAX_SENTENCE = 200

export interface Verdict { correct: boolean; fixed: string; why: string; left: number }

/** Says what went wrong in plain words. Rating your own sentence always still works. */
export function problemText(e: unknown): string {
  const { code = '', details } = (e ?? {}) as { code?: string; details?: { reason?: string } }
  if (code.endsWith('resource-exhausted')) {
    return details?.reason === 'month' ? 'Sentence checks are used up for this month.' : 'You have used all your checks for today.'
  }
  if (code.endsWith('unauthenticated')) return 'Sign in again to have your sentence checked.'
  return 'Could not check it just now.'
}

export async function checkSentence(word: string, sentence: string): Promise<Verdict> {
  const [{ getFunctions, httpsCallable }, { app }] = await Promise.all([import('firebase/functions'), import('./firebase')])
  const call = httpsCallable<{ word: string; sentence: string }, Verdict>(getFunctions(app, 'europe-west2'), 'checkSentence', { timeout: 45_000 })
  return (await call({ word, sentence: sentence.trim() })).data
}
